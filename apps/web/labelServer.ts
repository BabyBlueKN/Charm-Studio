/**
 * Local preview server route for AI feature labelling (`/__charm_label`). Same trust model as the
 * dimension assistant: loopback origin, the browser pairing code, provider keys only in this
 * process, a model allowlist and the shared request limit. The reply is validated against the
 * labelling contract before it reaches the browser; nothing here edits the document.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { labelInstructions, labelSchema, labelToolName, parseLabels, validPicture, MAX_LABEL_FEATURES, MAX_PICTURE_CHARS } from './src/ai/labelContract.ts';

type Provider = 'OpenAI' | 'Claude';
export interface LabelRequest { provider: Provider; model: string; summary: string; count: number; prompt?: string; picture?: string }

const MAX_SUMMARY_CHARS = 60_000;
const MAX_OUTPUT_TOKENS = 12_000;

export async function proposeLabels(data: LabelRequest, key: string, signal: AbortSignal, send = fetch) {
  const open = data.provider === 'OpenAI';
  const text = JSON.stringify({ request: data.prompt || 'Label every feature.', draft: JSON.parse(data.summary) })
    + (data.picture ? ' The attached picture is the numbered map of these features.' : ' No picture is attached; use colours, sizes and positions.');
  const spec = { name: labelToolName, description: 'Name each traced feature and propose one treatment role per feature for review' };
  const headers: Record<string, string> = open ? { Authorization: 'Bearer ' + key } : { 'x-api-key': key, 'anthropic-version': '2023-06-01' };
  const body = open ? {
    model: data.model, store: false, instructions: labelInstructions, max_output_tokens: MAX_OUTPUT_TOKENS, parallel_tool_calls: false,
    tools: [{ type: 'function', ...spec, parameters: labelSchema(), strict: true }],
    input: [{ role: 'user', content: [{ type: 'input_text', text }, ...(data.picture ? [{ type: 'input_image', image_url: data.picture }] : [])] }],
  } : {
    model: data.model, system: labelInstructions, max_tokens: MAX_OUTPUT_TOKENS,
    tools: [{ ...spec, input_schema: labelSchema() }],
    messages: [{ role: 'user', content: [
      ...(data.picture ? [{ type: 'image', source: { type: 'base64', media_type: data.picture.slice(5, data.picture.indexOf(';')), data: data.picture.slice(data.picture.indexOf(',') + 1) } }] : []),
      { type: 'text', text },
    ] }],
  };
  const response = await send(open ? 'https://api.openai.com/v1/responses' : 'https://api.anthropic.com/v1/messages', {
    method: 'POST', redirect: 'error', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
  });
  if (!response.ok) throw new Error('Provider rejected the request');
  const result = await response.json();
  if (open ? result.status !== 'completed' : !['tool_use', 'end_turn'].includes(result.stop_reason)) throw new Error('Incomplete response');
  const blocks = open ? result.output : result.content;
  const calls = blocks.filter((b: { type: string }) => b.type === (open ? 'function_call' : 'tool_use'));
  const usage = { input: result.usage.input_tokens, output: result.usage.output_tokens };
  if (calls.length !== 1 || calls[0].name !== labelToolName) {
    if (calls.length) throw new Error('Unexpected tool');
    const texts = open ? blocks.find((b: { type: string }) => b.type === 'message')?.content : blocks;
    return { usage, reply: texts?.find((b: { text?: string }) => typeof b.text === 'string')?.text || 'No labels proposed.' };
  }
  return { usage, proposal: parseLabels(open ? JSON.parse(calls[0].arguments) : calls[0].input, data.count) };
}

export interface LabelRouteOptions {
  host: string;
  secret: string;
  /** Allowed model IDs per provider (comma-separated), or empty when the provider has no key. */
  models: Record<Provider, string | undefined | ''>;
  /** Takes one slot of the shared request limit; false when the limit or rate is reached. */
  take: () => boolean;
  remaining: () => number;
}

export function labelRoute(o: LabelRouteOptions) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    const fail = (code: number) => { res.statusCode = code; res.end('{}'); };
    if (req.method !== 'POST' || req.socket.remoteAddress !== '127.0.0.1' || req.headers.host !== o.host ||
        req.headers.origin !== 'http://' + o.host || req.headers.authorization !== 'Bearer ' + o.secret ||
        req.headers['content-type'] !== 'application/json') return fail(403);
    try {
      let text = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        text += chunk;
        if (text.length > MAX_SUMMARY_CHARS + MAX_PICTURE_CHARS + 4000) return fail(413);
      }
      const data: LabelRequest = JSON.parse(text);
      if (!['OpenAI', 'Claude'].includes(data.provider) || typeof data.model !== 'string' || !data.model ||
          !o.models[data.provider]?.split(',').includes(data.model) ||
          typeof data.summary !== 'string' || data.summary.length > MAX_SUMMARY_CHARS ||
          !Number.isSafeInteger(data.count) || data.count < 1 || data.count > MAX_LABEL_FEATURES ||
          (data.prompt !== undefined && (typeof data.prompt !== 'string' || data.prompt.length > 2000)) ||
          (data.picture !== undefined && !validPicture(data.picture))) return fail(400);
      JSON.parse(data.summary);
      if (!o.take()) return fail(429);
      const abort = new AbortController();
      res.on('close', () => abort.abort());
      const key = data.provider === 'OpenAI' ? process.env.OPENAI_API_KEY : process.env.ANTHROPIC_API_KEY;
      const answer = await proposeLabels(data, key!, AbortSignal.any([abort.signal, AbortSignal.timeout(120_000)]));
      res.end(JSON.stringify({ ...answer, remaining: o.remaining() }));
    } catch { fail(502); }
  };
}
