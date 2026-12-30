/* Story teller — the offline voice.
 *
 * Piper (rhasspy) is a small neural text-to-speech that runs on the phone
 * itself: no account, no key, no signal. The Czech voice is Jirka, a man, and
 * it is the only Czech voice anyone has published for it.
 *
 * It does not come cheap in bytes — ~90 MB once — and inference takes seconds,
 * which is why all of it lives in this worker: the screen must stay alive while
 * the phone is thinking.
 *
 * The chain, for anyone reading this later:
 *   text → espeak-ng (compiled to wasm) → phoneme ids → VITS model (onnx) → samples
 *
 * Messages in:  {type:'state'} {type:'download'} {type:'synth', id, text, scales}
 * Messages out: {type:'state', have} {type:'progress', loaded, total, what}
 *               {type:'audio', id, pcm, rate} {type:'error', id, message}
 */

const JD = 'https://cdn.jsdelivr.net/npm/';
const PP = JD + '@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize';
const ORT = JD + 'onnxruntime-web@1.18.0/dist/';
const VOICE = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/cs/cs_CZ/jirka/medium/cs_CZ-jirka-medium.onnx';
const CACHE = 'story-voice-v1';

let session = null, cfg = null, loading = null;

const cache = () => caches.open(CACHE);

async function cached(url) {
  try { return await (await cache()).match(url); } catch (e) { return undefined; }
}

/* Fetch with progress, and keep it. The model is 60 MB — nobody should have to
   download that twice, and nobody should stare at a dead screen while it
   happens either. */
async function grab(url, what) {
  const hit = await cached(url);
  if (hit) return hit.arrayBuffer();
  const r = await fetch(url);
  if (!r.ok) throw new Error(what + ': ' + r.status);
  const total = +(r.headers.get('Content-Length') || 0);
  const parts = []; let loaded = 0;
  const reader = r.body && r.body.getReader();
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); loaded += value.length;
      postMessage({ type: 'progress', what: what, loaded: loaded, total: total });
    }
  } else {
    parts.push(new Uint8Array(await r.arrayBuffer()));
  }
  const blob = new Blob(parts);
  const buf = await blob.arrayBuffer();
  try { await (await cache()).put(url, new Response(buf.slice(0), {
    headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(buf.byteLength) } })); } catch (e) {}
  return buf;
}

async function have() {
  return !!(await cached(VOICE)) && !!(await cached(VOICE + '.json'));
}

async function load() {
  if (session) return;
  if (loading) return loading;
  loading = (async () => {
    postMessage({ type: 'progress', what: 'engine', loaded: 0, total: 0 });
    importScripts(ORT + 'ort.min.js');
    /* Threads need cross-origin isolation, which GitHub Pages cannot send, so
       this runs on one core. It is slower but it works everywhere. */
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.simd = true;
    ort.env.wasm.wasmPaths = ORT;
    ort.env.logLevel = 'error';
    const cfgBuf = await grab(VOICE + '.json', 'config');
    cfg = JSON.parse(new TextDecoder().decode(cfgBuf));
    const model = await grab(VOICE, 'voice');
    postMessage({ type: 'progress', what: 'starting', loaded: 0, total: 0 });
    session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
    importScripts(PP + '.js');
  })();
  try { await loading; } finally { loading = null; }
}

/* espeak-ng, in wasm. It prints one JSON line per sentence it finds, so a
   clause with two sentences in it comes back as two sets of ids. */
function phonemize(text) {
  return new Promise((resolve, reject) => {
    const lines = [];
    createPiperPhonemize({
      print: l => { try { lines.push(JSON.parse(l).phoneme_ids); } catch (e) {} },
      printErr: e => reject(new Error(String(e))),
      locateFile: f => f.endsWith('.wasm') ? PP + '.wasm' : f.endsWith('.data') ? PP + '.data' : f
    }).then(mod => {
      mod.callMain(['-l', cfg.espeak.voice, '--input', JSON.stringify([{ text: text.trim() }]),
        '--espeak_data', '/espeak-ng-data']);
      lines.length ? resolve(lines) : reject(new Error('nothing to say'));
    }).catch(reject);
  });
}

async function synth(id, text, scales) {
  await load();
  const sets = await phonemize(text);
  const inf = cfg.inference;
  const chunks = [];
  for (const ids of sets) {
    const feeds = {
      input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)])),
      scales: new ort.Tensor('float32', Float32Array.from([
        scales.noise != null ? scales.noise : inf.noise_scale,
        scales.length != null ? scales.length : inf.length_scale,
        scales.noiseW != null ? scales.noiseW : inf.noise_w]))
    };
    if (cfg.speaker_id_map && Object.keys(cfg.speaker_id_map).length)
      feeds.sid = new ort.Tensor('int64', BigInt64Array.from([0n]));
    const out = await session.run(feeds);
    chunks.push(out.output.data);
  }
  let pcm;
  if (chunks.length === 1) pcm = chunks[0];
  else {
    const gap = Math.round(cfg.audio.sample_rate * 0.12);
    const n = chunks.reduce((a, c) => a + c.length + gap, -gap);
    pcm = new Float32Array(n);
    let at = 0;
    chunks.forEach((c, i) => { pcm.set(c, at); at += c.length + (i < chunks.length - 1 ? gap : 0); });
  }
  const copy = new Float32Array(pcm);       /* detachable, so it moves for free */
  postMessage({ type: 'audio', id: id, pcm: copy, rate: cfg.audio.sample_rate }, [copy.buffer]);
}

onmessage = async e => {
  const m = e.data || {};
  try {
    if (m.type === 'state') postMessage({ type: 'state', have: await have() });
    else if (m.type === 'download') { await load(); postMessage({ type: 'state', have: true, ready: true }); }
    else if (m.type === 'synth') await synth(m.id, m.text, m.scales || {});
  } catch (err) {
    postMessage({ type: 'error', id: m.id, message: String(err && err.message || err) });
  }
};
