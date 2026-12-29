/* Story teller — voice relay.
 *
 * A Cloudflare Worker whose only job is to hold the Azure Speech key. The app
 * is a page anyone can read, including whoever it is shared with, so the key
 * can never live in it: the page asks this Worker for audio, the Worker asks
 * Azure, and the key stays here as a secret.
 *
 * Deploy:  see ../VOICES.md — it is three commands and one secret.
 *
 * It deliberately does very little, because everything it accepts is a thing a
 * stranger could send once the URL is known:
 *   · only POST, only from the origins listed below
 *   · only the voices in VOICES — no arbitrary SSML reaches Azure
 *   · text is capped and stripped of anything that could close a tag
 *   · the answer is an MP3 with a long cache lifetime, so Cloudflare serves a
 *     repeated line without touching Azure at all
 */

const ALLOWED_ORIGINS = [
  'https://smao41-online.github.io',
  'http://localhost:8755'            // the test server; harmless, remove if you like
];

// The Czech neural voices. Anything not on this list is refused, so a stranger
// cannot run up the account's character budget on some other language.
const VOICES = {
  'f': 'cs-CZ-VlastaNeural',
  'm': 'cs-CZ-AntoninNeural'
};

const MAX_CHARS = 1200;

const cors = origin => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
  'Vary': 'Origin'
});

const xml = s => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&apos;');

const clamp = (n, lo, hi, dflt) => {
  const v = Number(n);
  return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : dflt;
};

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const ok = ALLOWED_ORIGINS.includes(origin);

    if (request.method === 'OPTIONS')
      return new Response(null, { status: ok ? 204 : 403, headers: ok ? cors(origin) : {} });

    if (request.method === 'GET')          // a browser opening the URL: say what this is
      return new Response('Story teller voice relay. POST {text, sex, rate, pitch}.',
        { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

    if (request.method !== 'POST') return new Response('POST only', { status: 405 });
    if (!ok) return new Response('origin not allowed', { status: 403 });
    if (!env.AZURE_KEY || !env.AZURE_REGION)
      return new Response('relay not configured: set AZURE_KEY and AZURE_REGION', { status: 500, headers: cors(origin) });

    let body;
    try { body = await request.json(); } catch (e) { return new Response('bad json', { status: 400, headers: cors(origin) }); }

    const text = String(body.text || '').slice(0, MAX_CHARS).trim();
    if (!text) return new Response('empty text', { status: 400, headers: cors(origin) });

    const voice = VOICES[body.sex === 'm' ? 'm' : 'f'];
    const rate = clamp(body.rate, -40, 60, 0);        // percent
    const pitch = clamp(body.pitch, -30, 40, 0);      // percent

    const ssml =
      `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="cs-CZ">` +
      `<voice name="${voice}"><prosody rate="${rate}%" pitch="${pitch}%">${xml(text)}</prosody></voice></speak>`;

    // Cloudflare's own cache: the same clause in the same voice is free after
    // the first time, which matters most for a card read twice in an evening.
    const key = new Request('https://tts.cache/' + encodeURIComponent(
      voice + '|' + rate + '|' + pitch + '|' + text), { method: 'GET' });
    const cache = caches.default;
    const hit = await cache.match(key);
    if (hit) {
      const h = new Headers(hit.headers);
      for (const [k, v] of Object.entries(cors(origin))) h.set(k, v);
      h.set('X-Relay-Cache', 'hit');
      return new Response(hit.body, { headers: h });
    }

    const res = await fetch(
      `https://${env.AZURE_REGION}.tts.speech.microsoft.com/cognitiveservices/v1`, {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': env.AZURE_KEY,
          'Content-Type': 'application/ssml+xml',
          'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
          'User-Agent': 'storyteller'
        },
        body: ssml
      });

    if (!res.ok) {
      const why = (await res.text().catch(() => '')).slice(0, 300);
      // 429 on the free tier means the monthly half-million characters are gone,
      // or too many requests in a minute. The app falls back to the phone's own
      // voice when it sees this, so say which it is.
      return new Response(JSON.stringify({ error: 'azure', status: res.status, detail: why }),
        { status: res.status === 429 ? 429 : 502,
          headers: { ...cors(origin), 'Content-Type': 'application/json' } });
    }

    const audio = await res.arrayBuffer();
    const headers = new Headers({
      ...cors(origin),
      'Content-Type': 'audio/mpeg',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Relay-Cache': 'miss'
    });
    await cache.put(key, new Response(audio, { headers: new Headers({
      'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=31536000, immutable' }) }));
    return new Response(audio, { headers });
  }
};
