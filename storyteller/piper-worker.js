/* Story teller — the offline voices.
 *
 * Piper (rhasspy) is a small neural text-to-speech that runs on the phone
 * itself: no account, no key, no signal. Two Czech voices have been published
 * for it and this worker holds both:
 *
 *   jirka     — male,   length_scale 1.0, noise 0.5,   noise_w 0.333
 *   kasandra  — female, length_scale 1.2, noise 0.667, noise_w 0.8
 *
 * Their own defaults differ, so the page sends *multipliers* and this file
 * applies them to whichever model is speaking. Sending absolute scales tuned
 * against one voice would make the other drag or gabble.
 *
 * Neither comes cheap in bytes — ~63 MB each, plus ~30 MB of shared machinery
 * once — and inference takes seconds, which is why all of it lives in this
 * worker: the screen must stay alive while the phone is thinking.
 *
 * The chain, for anyone reading this later:
 *   text → espeak-ng (compiled to wasm) → phoneme ids → VITS model (onnx) → samples
 *
 * Only ONE model is kept in memory at a time. Two sessions is ~130 MB of live
 * tensors and an iPhone SE will not stand for it; a story never changes voice
 * mid-way, so the swap costs a few seconds once, when the reader changes sex.
 *
 * Messages in:  {type:'state'}
 *               {type:'download', voice}
 *               {type:'synth', id, voice, text, scales}
 * Messages out: {type:'state', have:{jirka,kasandra}, ready?, voice?}
 *               {type:'progress', voice, what, loaded, total}
 *               {type:'audio', id, pcm, rate}
 *               {type:'error', id, voice, message}
 */

const JD = 'https://cdn.jsdelivr.net/npm/';
const PP = JD + '@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize';
const ORT = JD + 'onnxruntime-web@1.18.0/dist/';
const HF = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/cs/cs_CZ/';
const VOICES = {
  jirka:    { url: HF + 'jirka/medium/cs_CZ-jirka-medium.onnx' },
  kasandra: { url: HF + 'kasandra/medium/cs_CZ-kasandra-medium.onnx' }
};
const CACHE = 'story-voice-v1';

let engine = null;              /* the ORT + espeak import, done once */
let cur = null;                 /* {id, session, cfg} — the one live model */

const cache = () => caches.open(CACHE);

async function cached(url) {
  try { return await (await cache()).match(url); } catch (e) { return undefined; }
}

/* Fetch with progress, and keep it. The model is 63 MB — nobody should have to
   download that twice, and nobody should stare at a dead screen while it
   happens either. */
async function grab(url, what, voice) {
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
      postMessage({ type: 'progress', what: what, voice: voice, loaded: loaded, total: total });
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

/* Which voices does this phone already carry? The worker only looks in the
   cache; it downloads nothing to answer. */
async function have() {
  const out = {};
  for (const id of Object.keys(VOICES)) {
    const u = VOICES[id].url;
    out[id] = !!(await cached(u)) && !!(await cached(u + '.json'));
  }
  return out;
}

function loadEngine() {
  if (engine) return engine;
  engine = (async () => {
    postMessage({ type: 'progress', what: 'engine', loaded: 0, total: 0 });
    importScripts(ORT + 'ort.min.js');
    /* Threads need cross-origin isolation, which GitHub Pages cannot send, so
       this runs on one core. It is slower but it works everywhere. */
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.simd = true;
    ort.env.wasm.wasmPaths = ORT;
    ort.env.logLevel = 'error';
    importScripts(PP + '.js');
  })();
  engine.catch(() => { engine = null; });
  return engine;
}

/* Make `id` the live voice, swapping out whatever was there. */
async function ensure(id) {
  if (!VOICES[id]) throw new Error('neznámý hlas: ' + id);
  if (cur && cur.id === id) return cur;
  await loadEngine();
  if (cur) {
    const old = cur; cur = null;
    try { await old.session.release(); } catch (e) {}
  }
  const url = VOICES[id].url;
  const cfgBuf = await grab(url + '.json', 'config', id);
  const cfg = JSON.parse(new TextDecoder().decode(cfgBuf));
  const model = await grab(url, 'voice', id);
  postMessage({ type: 'progress', what: 'starting', voice: id, loaded: 0, total: 0 });
  const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
  cur = { id: id, session: session, cfg: cfg };
  return cur;
}

/* espeak-ng, in wasm. It prints one JSON line per sentence it finds, so a
   clause with two sentences in it comes back as two sets of ids. */
function phonemize(text, cfg) {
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

/* The page sends multipliers, never absolute scales: each model's own defaults
   are the baseline a character is tuned against. */
function scalesFor(cfg, sc) {
  const inf = cfg.inference || {};
  const base = [inf.noise_scale != null ? inf.noise_scale : 0.667,
                inf.length_scale != null ? inf.length_scale : 1,
                inf.noise_w != null ? inf.noise_w : 0.8];
  const mul = [sc.noiseMul || 1, sc.lengthMul || 1, sc.noiseWMul || 1];
  const lo = [0.05, 0.3, 0.05], hi = [1.5, 3, 1.6];
  return Float32Array.from([0, 1, 2].map(i =>
    Math.max(lo[i], Math.min(hi[i], base[i] * mul[i]))));
}

async function synth(id, voice, text, sc) {
  const v = await ensure(voice);
  const cfg = v.cfg;
  const sets = await phonemize(text, cfg);
  const chunks = [];
  for (const ids of sets) {
    const feeds = {
      /* int64 wants real BigInts — BigInt64Array.from([n]) throws on a Number. */
      input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)])),
      scales: new ort.Tensor('float32', scalesFor(cfg, sc))
    };
    if (cfg.speaker_id_map && Object.keys(cfg.speaker_id_map).length)
      feeds.sid = new ort.Tensor('int64', BigInt64Array.from([0n]));
    const out = await v.session.run(feeds);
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

/* One job at a time. The page fetches a clause ahead while the current one
   plays, and the wasm runtime is single-threaded anyway — but more to the
   point, two jobs for different voices must not race over which model is
   loaded. */
let tail = Promise.resolve();
function serial(fn) {
  const p = tail.then(fn);
  tail = p.then(() => {}, () => {});
  return p;
}

onmessage = e => {
  const m = e.data || {};
  const fail = err => postMessage({ type: 'error', id: m.id, voice: m.voice,
    message: String(err && err.message || err) });
  if (m.type === 'state') {
    have().then(h => postMessage({ type: 'state', have: h })).catch(fail);
  } else if (m.type === 'download') {
    serial(async () => {
      await ensure(m.voice);
      postMessage({ type: 'state', have: await have(), ready: true, voice: m.voice });
    }).catch(fail);
  } else if (m.type === 'synth') {
    serial(() => synth(m.id, m.voice, m.text, m.scales || {})).catch(fail);
  }
};
