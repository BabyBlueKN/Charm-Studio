import { randomBytes } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { chatBridge, devChatEnabled, localDevRequest } from './chatServer.ts';
import { mcpBridge } from './mcpBridge.ts';
import { splitterBridge } from './splitterBridge.ts';
import { redrawProviders, redrawBridge } from './redrawServer.ts';
import { generateBridge } from './generateServer.ts';
import { assistBridge } from './assistServer.ts';
import type { Plugin } from 'vite';
import { parseChanges, schema, toolName, units, type Kind } from './src/ai/contract.ts';
import { designInstructions, designSchema, designToolName, looksLikeDesignEdit } from './src/ai/designContract.ts';
import { isStockTool } from './src/ai/stockContract.ts';

type Provider = 'OpenAI' | 'Claude';
type RequestData = { provider: Provider; model: string; prompt: string; kind: Kind | 'design'; summary: string; review?: boolean };
/** Request limits; a design summary lists every piece, so it gets more room. */
export const limits = { body: 16000, summary: 1000, designSummary: 12000 };
const instructions = units + ' Propose only explicitly requested changes to this selected part. Use absolute values. If ambiguous or unsupported, ask for clarification. Never claim that changes have been applied.';

export async function propose(data: RequestData, key: string, signal: AbortSignal, send = fetch) {
  const open = data.provider === 'OpenAI';
  const input = JSON.stringify({ selection: data.summary, request: data.prompt });
  const design = data.kind === 'design';
  const system = data.review ? units + ' Read-only second opinion. Review the original dimensions, proposed changes and measured draft data. Report defects, constraints, tradeoffs and missing evidence. Do not claim manufacturing approval.' : design ? designInstructions : instructions;
  const spec = design ? { name: designToolName, description: 'Propose one set of edits to the stamp\'s artwork pieces' } : { name: toolName, description: 'Propose new dimensions for the selected part' };
  const parameters = design ? designSchema() : schema(data.kind as Kind);
  const maxTokens = design ? 2500 : 900;
  const headers: Record<string, string> = open ? { Authorization: 'Bearer ' + key } : { 'x-api-key': key, 'anthropic-version': '2023-06-01' };
  const body = open ? {
    model: data.model, store: false, instructions: system, input, max_output_tokens: maxTokens,
    ...(data.review ? {} : { parallel_tool_calls: false, tools: [{ type: 'function', ...spec, parameters, strict: true }] }),
  } : {
    model: data.model, system, messages: [{ role: 'user', content: input }], max_tokens: maxTokens,
    ...(data.review ? {} : { tools: [{ ...spec, input_schema: parameters }] }),
  };
  const response = await send(open ? 'https://api.openai.com/v1/responses' : 'https://api.anthropic.com/v1/messages', {
    method: 'POST', redirect: 'error', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
  });
  if (!response.ok) throw new Error('Provider rejected the request');
  const result = await response.json();
  if (open ? result.status !== 'completed' : !['tool_use', 'end_turn'].includes(result.stop_reason)) throw new Error('Incomplete response');
  const blocks = open ? result.output : result.content;
  const calls = blocks.filter((item: { type: string }) => item.type === (open ? 'function_call' : 'tool_use'));
  const usage = { input: result.usage.input_tokens, output: result.usage.output_tokens };
  if (!calls.length) {
    const texts = open ? blocks.find((b: { type: string }) => b.type === 'message')?.content : blocks;
    return { usage, reply: texts?.find((b: { text?: string }) => typeof b.text === 'string')?.text || 'No proposal.' };
  }
  if (data.review || calls.length !== 1 || calls[0].name !== spec.name) throw new Error('Unexpected tool');
  const args = open ? JSON.parse(calls[0].arguments) : calls[0].input;
  if (design) {
    if (!looksLikeDesignEdit(args)) throw new Error('Invalid design edit');
  } else parseChanges(data.kind as Kind, args);
  return { usage, args };
}

// API keys are preview-only. Keys are read at runtime and never passed into the web build.
export function assistantServer(): Plugin {
  return {
    name: 'charm-local-assistant',
    configureServer(server) {
      const listener = server.httpServer;
      if (!listener) return;
      const own = randomBytes(32).toString('base64url'), bridge = chatBridge(own, undefined, localDevRequest), generate = generateBridge(own, localDevRequest), assist = assistBridge(own, localDevRequest);
      server.middlewares.use((req, res, next) => {
        if (!['/__charm_status', '/__charm_pair', '/__charm_chat', '/__charm_generate', '/__charm_assist'].includes(req.url ?? '')) return next();
        const bound = listener.address();
        if (!bound || typeof bound === 'string' || !devChatEnabled(server.config.server.host, bound.address, process.env.CHARM_CHAT)) return next();
        if (req.url !== '/__charm_status') return bridge(req, res, () => void (req.url === '/__charm_assist' ? assist : generate)(req, res, next));
        res.setHeader('Cache-Control', 'no-store');
        if (req.method !== 'GET' || !localDevRequest(req)) {
          res.statusCode = 403;
          return res.end();
        }
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ chat: true, mcp: false, redraw: false, generate: true, providers: [] }));
      });
    },
    configurePreviewServer(server) {
      if (process.env.CHARM_ASSISTANT !== '1') return;
      const client = process.env.CHARM_MCP_TOKEN;
      const chat = process.env.CHARM_CHAT === '1' && !!client;
      const models: Partial<Record<Provider, string>> = chat ? {} : {
        OpenAI: process.env.OPENAI_API_KEY && process.env.CHARM_OPENAI_MODELS,
        Claude: process.env.ANTHROPIC_API_KEY && process.env.CHARM_CLAUDE_MODELS,
      };
      const secret = process.env.CHARM_PAIRING_CODE;
      if (!secret || !/^[a-zA-Z0-9_-]{32,128}$/.test(secret)) throw new Error('Set a random CHARM_PAIRING_CODE of at least 32 characters');
      if (chat) server.middlewares.use(chatBridge(secret));
      if (client) {
        if (client === secret || !/^[a-zA-Z0-9_-]{32,128}$/.test(client)) throw new Error('Use a separate random MCP token');
        server.middlewares.use('/__charm_mcp', mcpBridge(secret, client));
        server.middlewares.use('/__charm_splitter', splitterBridge(secret, client));
        server.middlewares.use('/__charm_inventory', splitterBridge(secret, client, { known: isStockTool }));
      }
      server.middlewares.use('/__charm_redraw', redrawBridge(secret, '127.0.0.1:4173'));
      const host = '127.0.0.1:4173', here = (req: IncomingMessage) => req.socket.remoteAddress === '127.0.0.1' && req.headers.host === host && req.headers.origin === 'http://' + host;
      server.middlewares.use('/__charm_generate', generateBridge(secret, here));
      if (chat) server.middlewares.use('/__charm_assist', assistBridge(secret, here));
      console.info('Open http://' + host + '/.');
      server.middlewares.use('/__charm_status', (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        if (req.method !== 'GET' || req.socket.remoteAddress !== '127.0.0.1' || req.headers.host !== host) {
          res.statusCode = 403;
          return res.end();
        }
        res.setHeader('Content-Type', 'application/json');
        const helpers = redrawProviders();
        res.end(JSON.stringify({ chat, mcp: !!client, redraw: helpers.length > 0, redrawProviders: helpers, generate: true, providers: chat ? [] : Object.keys(models).filter(name => models[name as Provider]) }));
      });
      if (chat) return;
      let remaining = Number(process.env.CHARM_REQUEST_LIMIT ?? 10);
      if (!Number.isSafeInteger(remaining) || remaining < 1 || remaining > 100) throw new Error('Invalid request limit');
      let next = 0;
      server.middlewares.use('/__charm', async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Type', 'application/json');
        const fail = (code: number) => { res.statusCode = code; res.end('{}'); };
        if (req.method !== 'POST' || req.socket.remoteAddress !== '127.0.0.1' || req.headers.host !== host ||
            req.headers.origin !== 'http://' + host || req.headers.authorization !== 'Bearer ' + secret ||
            req.headers['content-type'] !== 'application/json') return fail(403);
        try {
          let text = '';
          req.setEncoding('utf8');
          for await (const chunk of req) {
            text += chunk;
            if (text.length > limits.body) return fail(413);
          }
          const data: RequestData = JSON.parse(text);
          if (!['OpenAI', 'Claude'].includes(data.provider) || !['stamp', 'cutter', 'region', 'design'].includes(data.kind) ||
              typeof data.model !== 'string' || !data.model || !models[data.provider]?.split(',').includes(data.model) ||
              typeof data.prompt !== 'string' || !data.prompt.trim() || data.prompt.length > 2000 ||
              typeof data.summary !== 'string' || data.summary.length > (data.kind === 'design' ? limits.designSummary : limits.summary)) return fail(400);
          if (remaining <= 0 || Date.now() < next) return fail(429);
          remaining--;
          next = Date.now() + 2000;
          const abort = new AbortController();
          res.on('close', () => abort.abort());
          const key = data.provider === 'OpenAI' ? process.env.OPENAI_API_KEY : process.env.ANTHROPIC_API_KEY;
          const answer = await propose(data, key!, AbortSignal.any([abort.signal, AbortSignal.timeout(45000)]));
          res.end(JSON.stringify({ ...answer, remaining }));
        } catch { fail(502); }
      });
    },
  };
}
