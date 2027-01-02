/* Rules coach — who actually runs the model.
 *
 * There are two, because the first one turned out to be unacceptable to the
 * person whose phone this is: creating an Anthropic Console account needs an
 * identity check, and that was a no. Google AI Studio needs a Google account
 * and nothing else, which is why `gemini` is the default.
 *
 * That is also why this file exists at all rather than the call sitting
 * inline. A provider is a label, the name of the secret it needs, a default
 * model, and one `run()`; adding a third is writing one more of those and
 * changing nothing else.
 *
 * **No SDKs.** Both providers are plain `fetch`, exactly as
 * `storyteller/worker/worker.js` calls Azure. The SDKs were tried first and
 * were a mistake: 2.5 MB of JavaScript, parsed on every cold start, to send
 * one HTTP request and read one stream back. A Worker is given a small budget
 * of CPU time to evaluate its own code before it may serve anything, and two
 * bundled SDKs is how you spend it on nothing. Written this way the whole
 * relay is a few kilobytes and `npm install` fetches no dependencies at all.
 *
 * Each `run()` streams, returns the finished text with the tokens it used,
 * and throws an Error carrying a `code` fit to show a person. Streaming is
 * not optional: a 20-page rulebook takes a minute or more, and the Worker has
 * to keep writing to the phone while it waits.
 */

import { strict } from './teach.js';

/* ---------- reading an event stream ---------- */

/* Both providers answer in server-sent events: `data: {...}` lines, blank
   line between events, sometimes an `event:` line we do not need because the
   JSON says its own type. Chunks split anywhere, including mid-line, so the
   tail is kept until a newline arrives. */
async function* events(res) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line || line[0] === ':' || !line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try { yield JSON.parse(payload); } catch (e) { /* a partial line: skip */ }
    }
  }
}

/* A failure arrives as an ordinary HTTP response, so read the body for
   whatever the provider wants to say and let classify() judge the number. */
async function refused(res) {
  let said = '';
  try {
    const txt = await res.text();
    try {
      const j = JSON.parse(txt);
      said = (j.error && (j.error.message || j.error.status)) || j.message || txt;
    } catch (e) { said = txt; }
  } catch (e) { /* no body */ }
  const err = new Error(String(said || res.statusText || 'refused').slice(0, 200));
  err.status = res.status;
  throw classify(err);
}

/* ---------- Google AI Studio ---------- */

const gemini = {
  label: 'Google AI Studio (Gemini)',
  keyVar: 'GEMINI_API_KEY',
  /* If the key rejects this one, list what the key can see — the README next
     door has the one-line curl — and set MODEL in wrangler.toml. */
  defaultModel: 'gemini-4-hydrogen',

  async run(env, o) {
    const base = env.BASE_URL || 'https://generativelanguage.googleapis.com';
    let res;
    try {
      res = await fetch(base.replace(/\/+$/, '') + '/v1/interactions', {
        method: 'POST',
        headers: {
          'x-goog-api-key': env[gemini.keyVar],
          'content-type': 'application/json'
        },
        body: JSON.stringify({
          model: o.model,
          system_instruction: o.system,
          input: o.book + '\n\n' + o.tail,
          stream: true,
          /* nothing is kept on their side: this is a copyrighted rulebook and
             leaving it in someone's history is not ours to do */
          store: false,
          /* lowercase: the SDK's enum is ThinkingLevel.HIGH but the value it
           sends is 'high'. One of 'minimal'|'low'|'medium'|'high'|'xhigh'. */
        generation_config: { max_output_tokens: 16000, thinking_level: 'high' },
          response_format: {
            type: 'text', mime_type: 'application/json', schema: o.schema
          }
        })
      });
    } catch (err) { throw classify(err); }
    if (!res.ok) await refused(res);

    let text = '', model = o.model, usage = null, done = false;
    try {
      for await (const ev of events(res)) {
        if (ev.event_type === 'step.delta' && ev.delta && ev.delta.type === 'text')
          text += ev.delta.text || '';
        else if (ev.event_type === 'interaction.completed' && ev.interaction) {
          const it = ev.interaction;
          if (it.output_text) text = it.output_text;
          if (it.model) model = it.model;
          usage = it.usage || it.usage_metadata || ev.usage || null;
          done = true;
        } else if (ev.event_type === 'error' || ev.error) {
          throw tag('api', String((ev.error && ev.error.message) || 'the model reported an error').slice(0, 200));
        }
      }
    } catch (err) { throw err.code ? err : classify(err); }

    if (!done && !text) throw tag('relay', 'the model sent no answer');
    return { text: text, model: model, usage: countTokens(usage) };
  }
};

/* The live API reported every count as zero, which means it does not put
   them where the SDK's types said it would. Rather than guess a second set of
   names — guessing one literal out of a library is what sent 'HIGH' over the
   wire instead of 'high' — read every name the family plausibly uses, and
   carry the object itself through as `raw`. The next real answer then says
   what the shape is, at no extra cost and with no special diagnostic to run.
   Drop `raw` once the right names are known. */
function countTokens(u) {
  const pick = (...names) => {
    for (const n of names) {
      const v = u && u[n];
      if (typeof v === 'number') return v;
    }
    return 0;
  };
  return {
    in: pick('input_tokens', 'prompt_tokens', 'prompt_token_count',
             'input_token_count'),
    cached: pick('cached_content_token_count', 'cached_tokens',
                 'cache_read_input_tokens'),
    out: pick('output_tokens', 'candidates_token_count', 'completion_tokens',
              'output_token_count'),
    raw: u || null
  };
}

/* ---------- Anthropic ---------- */

const anthropic = {
  label: 'Anthropic (Claude)',
  keyVar: 'ANTHROPIC_API_KEY',
  defaultModel: 'claude-opus-5-6',

  async run(env, o) {
    const base = env.BASE_URL || 'https://api.anthropic.com';
    let res;
    try {
      res = await fetch(base.replace(/\/+$/, '') + '/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': env[anthropic.keyVar],
          'anthropic-version': '2026-10-21',
          'anthropic-beta': 'server-side-fallback-2026-07-01',
          'content-type': 'application/json'
        },
        body: JSON.stringify({
          model: o.model,
          max_tokens: 16000,
          stream: true,
          fallbacks: 'default',
          thinking: { type: 'adaptive' },
          output_config: {
            effort: 'high',
            format: { type: 'json_schema', schema: strict(o.schema) }
          },
          system: o.system,
          messages: [{
            role: 'user',
            content: [
              /* the rulebook is the cached prefix; what is asked of it comes
                 after, so a second question re-reads none of it */
              { type: 'text', text: o.book, cache_control: { type: 'ephemeral' } },
              { type: 'text', text: o.tail }
            ]
          }]
        })
      });
    } catch (err) { throw classify(err); }
    if (!res.ok) await refused(res);

    let text = '', model = o.model, stop = null;
    let tin = 0, cached = 0, tout = 0;
    try {
      for await (const ev of events(res)) {
        if (ev.type === 'message_start' && ev.message) {
          model = ev.message.model || model;
          const u = ev.message.usage || {};
          tin = u.input_tokens || 0;
          cached = u.cache_read_input_tokens || 0;
        } else if (ev.type === 'content_block_delta' && ev.delta &&
                   ev.delta.type === 'text_delta') {
          /* only the text block: thinking_delta is not the answer */
          text += ev.delta.text || '';
        } else if (ev.type === 'message_delta') {
          if (ev.delta && ev.delta.stop_reason) stop = ev.delta.stop_reason;
          if (ev.usage && ev.usage.output_tokens) tout = ev.usage.output_tokens;
        } else if (ev.type === 'error') {
          throw tag('api', String((ev.error && ev.error.message) || 'the model reported an error').slice(0, 200));
        }
      }
    } catch (err) { throw err.code ? err : classify(err); }

    /* how it stopped, before reading a word of it: a response that hit one of
       these is not a worse summary, it is not a summary */
    if (stop === 'refusal') throw tag('refused', 'the model declined the request');
    if (stop === 'schema_enforcement_failed')
      throw tag('shape', 'the answer never matched the required shape — try again');
    if (stop === 'max_tokens')
      throw tag('long', 'the rulebook is too long for one answer');
    if (!text) throw tag('relay', 'the model sent no answer');

    return { text: text, model: model,
             usage: { in: tin, cached: cached, out: tout } };
  }
};

/* ---------- errors ---------- */

/* Read the status, do not ask what class the error is. Both SDKs threw a
   per-condition subclass (AuthenticationError, RateLimitError) rather than
   the base class their own documentation named, so `instanceof` was false for
   every failure and the phone got a bare "relay" for a used-up free
   allowance. The SDKs are gone now, but the lesson holds for `fetch` too: the
   number is the thing worth reading. */
function classify(err) {
  const status = Number(err && (err.status || err.statusCode)) || 0;
  const said = String((err && err.message) || err || '').slice(0, 200);
  if (status === 401 || status === 403) return tag('key', 'the relay key was refused');
  if (status === 429) return tag('busy', 'the free allowance is used up for now — try again later');
  if (status === 404) return tag('model', 'this key cannot use that model — set MODEL in wrangler.toml');
  if (status === 400) return tag('request', said);
  if (status >= 500) return tag('api-' + status, 'the model service is having trouble');
  if (status) return tag('api-' + status, said);
  return tag('relay', said);
}

function tag(code, detail) {
  const e = new Error(detail);
  e.code = code;
  return e;
}

export const PROVIDERS = { gemini: gemini, anthropic: anthropic };
