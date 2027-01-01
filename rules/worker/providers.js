/* Rules coach — who actually runs the model.
 *
 * There are two, because the first one turned out to be unacceptable to the
 * person whose phone this is: creating an Anthropic Console account needs an
 * identity check, and that was a no. Google AI Studio needs a Google account
 * and nothing else, which is why `gemini` is the default.
 *
 * That is also why this file exists at all rather than the call being inlined
 * where it started. A provider is a label, the name of the secret it needs, a
 * default model, and one `run()`; adding a third is writing one more of those
 * and changing nothing else.
 *
 * Each `run()` streams, returns the finished text with the tokens it used,
 * and throws a plain Error whose message is fit to show a person. Streaming
 * is not optional: a 20-page rulebook takes a minute or more, and the Worker
 * has to keep writing to the phone while it waits.
 */

import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import Anthropic from '@anthropic-ai/sdk';
import { SCHEMA, strict, system, user } from './teach.js';

/* ---------- Google AI Studio ---------- */

const gemini = {
  label: 'Google AI Studio (Gemini)',
  keyVar: 'GEMINI_API_KEY',
  /* The SDK's own examples use this one. If the key rejects it, list what the
     key can see — the README next door has the one-line curl — and set MODEL
     in wrangler.toml. */
  defaultModel: 'gemini-4-hydrogen',

  async run(env, o) {
    const ai = new GoogleGenAI({
      apiKey: env[gemini.keyVar],
      httpOptions: env.BASE_URL ? { baseUrl: env.BASE_URL } : undefined
    });
    let stream;
    try {
      stream = await ai.interactions.create({
        model: o.model,
        system_instruction: system(o.lang),
        input: user(o.title, o.book),
        stream: true,
        /* nothing is kept on their side: this is a copyrighted rulebook and
           it is not ours to leave lying about */
        store: false,
        generation_config: {
          max_output_tokens: 16000,
          thinking_level: ThinkingLevel.HIGH
        },
        response_format: {
          type: 'text', mime_type: 'application/json', schema: SCHEMA
        }
      });
    } catch (err) { throw classify(err); }

    let text = '', model = o.model, usage = null, done = false;
    try {
      for await (const ev of stream) {
        if (ev.event_type === 'step.delta' && ev.delta && ev.delta.type === 'text')
          text += ev.delta.text || '';
        else if (ev.event_type === 'interaction.completed' && ev.interaction) {
          const it = ev.interaction;
          if (it.output_text) text = it.output_text;
          if (it.model) model = it.model;
          usage = it.usage || null;
          done = true;
        }
      }
    } catch (err) { throw classify(err); }

    if (!done && !text) throw new Error('the model sent no answer');
    return {
      text: text, model: model,
      usage: { in: (usage && usage.input_tokens) || 0, cached: 0,
               out: (usage && usage.output_tokens) || 0 }
    };
  }
};

/* Read the status off the error, do not ask what class it is. Both SDKs
   throw a per-condition subclass (AuthenticationError, RateLimitError, ...)
   rather than the base class their docs name, and `instanceof` across a
   bundled dependency is one duplicated copy away from being false anyway.
   A number on `.status` is neither of those things. This was a real bug:
   every failure came back to the phone as a bare "relay" with the provider's
   own wording, so a used-up free allowance read like a broken relay. */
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

/* ---------- Anthropic ---------- */

const anthropic = {
  label: 'Anthropic (Claude)',
  keyVar: 'ANTHROPIC_API_KEY',
  defaultModel: 'claude-opus-5-6',

  async run(env, o) {
    const client = new Anthropic({
      apiKey: env[anthropic.keyVar],
      baseURL: env.BASE_URL || undefined
    });
    let msg;
    try {
      const stream = client.beta.messages.stream({
        model: o.model,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        output_config: {
          effort: 'high',
          format: { type: 'json_schema', schema: strict(SCHEMA) }
        },
        system: system(o.lang),
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: 'Rulebook' + (o.title ? ' — ' + o.title : '') +
                '\n\n' + o.book, cache_control: { type: 'ephemeral' } },
            { type: 'text', text: 'Teach me this game.' }
          ]
        }]
      });
      msg = await stream.finalMessage();
    } catch (err) { throw classify(err); }

    /* how it stopped, before reading a word of it: a response that hit one of
       these is not a worse summary, it is not a summary */
    if (msg.stop_reason === 'refusal')
      throw tag('refused', 'the model declined: ' +
        ((msg.stop_details && msg.stop_details.category) || 'no reason given'));
    if (msg.stop_reason === 'schema_enforcement_failed')
      throw tag('shape', 'the answer never matched the required shape — try again');
    if (msg.stop_reason === 'max_tokens')
      throw tag('long', 'the rulebook is too long for one answer');

    return {
      text: msg.content.filter(b => b.type === 'text').map(b => b.text).pop() || '',
      model: msg.model,
      usage: { in: msg.usage.input_tokens || 0,
               cached: msg.usage.cache_read_input_tokens || 0,
               out: msg.usage.output_tokens || 0 }
    };
  }
};

function tag(code, detail) {
  const e = new Error(detail);
  e.code = code;
  return e;
}

export const PROVIDERS = { gemini: gemini, anthropic: anthropic };
