// Local MCP stdio adapter. No provider key, file access, or arbitrary URL.
import { fields, schema } from '../apps/web/src/ai/contract.ts';
import { designInstructions, designSchema } from '../apps/web/src/ai/designContract.ts';
import { isSplitTool, splitTools } from '../apps/web/src/ai/splitContract.ts';
import { isStockTool, stockTools } from '../apps/web/src/ai/stockContract.ts';

import { loadSecrets } from './mcp-secrets.mjs';
import { shortLines } from './short-lines.mjs';

// From the client's settings if given, else the kept secrets file (so clients need no token).
const token = process.env.CHARM_MCP_TOKEN || loadSecrets()?.token;
if (!token || !/^[a-zA-Z0-9_-]{32,128}$/.test(token)) throw new Error('Missing local MCP credential');
const version = '2026-07-28';
const legacy = '2025-11-25';
const info = { name: 'charm-dimensions', version: '1.0.0' };
const spec = schema('stamp');
spec.properties.changes.items.properties.field.enum = [...fields.stamp, ...fields.cutter, ...fields.region];
spec.properties.ticket = { type: 'string' };
spec.required.push('ticket');
const design = designSchema();
design.properties.ticket = { type: 'string' };
design.required.push('ticket');
const tools = [
  { name: 'inspect_selection', description: 'Read the currently shared dimensions and one-use ticket.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'set_dimensions', description: 'Submit one dimension proposal for manual review using the inspected ticket. Millimetres and degrees.', inputSchema: spec },
  { name: 'edit_design', description: 'When the shared selection has kind "design": submit one set of artwork piece edits using the inspected ticket. ' + designInstructions, inputSchema: design },
  ...splitTools,
  ...stockTools,
];
const AWAY = {
  __charm_splitter: 'The 3D Splitter is not connected. Ask the user to open a model in the 3D Splitter and turn on "Let Claude or Codex work on this model".',
  __charm_inventory: 'The Inventory is not connected. Ask the user to open Inventory, "Add filaments", "With Claude or Codex", and turn it on.',
};
/** A question for the 3D Splitter or the Inventory: the app answers in words, and with pictures if the user allows them. */
async function inApp(path, name, args) {
  let response;
  try {
    response = await fetch(`http://127.0.0.1:4173/${path}`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(59_000),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ name, args }),
    });
  } catch { /* Offline */ }
  if (!response?.ok) {
    const why = { 409: AWAY[path], 429: 'Another request is still being answered. Try again in a moment.', 504: `The app did not answer in time.${path === '__charm_splitter' ? ' Call splitter_state.' : ''}` };
    return { isError: true, content: [{ type: 'text', text: why[response?.status] ?? 'Charm Studio is not running with its link. Ask the user to start it with "npm run mcp".' }] };
  }
  const { ok, text, pictures = [] } = await response.json();
  return { isError: !ok, content: [{ type: 'text', text: String(text) }, ...pictures.map((data) => ({ type: 'image', data, mimeType: 'image/jpeg' }))] };
}
let initialized = false;
/** The longest message in characters. While it is read only bytes are known: at most three for each. */
const MOST = 32768;
for await (const line of shortLines(process.stdin, MOST * 3)) {
  let id = null;
  const send = (response) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, ...response }) + '\n');
  try {
    if (line === null || line.length > MOST) throw new Error();
    const message = JSON.parse(line);
    if (message.jsonrpc !== '2.0' || typeof message.method !== 'string') throw new Error();
    if (!Object.hasOwn(message, 'id')) continue;
    id = message.id;
    const { method, params = {} } = message;
    const requested = params._meta?.['io.modelcontextprotocol/protocolVersion'];
    const modern = requested === version;
    const result = (value) => send({ result: modern ? { resultType: 'complete', ...value } : value });
    // Required in version 2026-07-28: Codex ends the connection without them.
    const fresh = modern ? { ttlMs: 0, cacheScope: 'private' } : {};
    if (requested && !modern) {
      send({ error: { code: -32022, message: 'Unsupported protocol version', data: { requested, supported: [version, legacy] } } });
    } else if (method === 'server/discover') {
      result({ ...fresh, supportedVersions: [version, legacy], capabilities: { tools: {} }, _meta: { 'io.modelcontextprotocol/serverInfo': info } });
    } else if (method === 'initialize') {
      initialized = true;
      result({ protocolVersion: legacy, capabilities: { tools: {} }, serverInfo: info });
    } else if (method === 'ping') result({});
    else if (!initialized && !modern) send({ error: { code: -32600, message: 'Initialize first' } });
    else if (method === 'tools/list') result({ ...fresh, tools });
    else if (method === 'tools/call' && isSplitTool(params.name)) result(await inApp('__charm_splitter', params.name, params.arguments));
    else if (method === 'tools/call' && isStockTool(params.name)) result(await inApp('__charm_inventory', params.name, params.arguments));
    else if (method === 'tools/call' && tools.some((t) => t.name === params.name)) {
      let response;
      try {
        response = await fetch('http://127.0.0.1:4173/__charm_mcp', {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(3000),
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: params.name, ticket: params.arguments?.ticket, changes: params.arguments?.changes, operations: params.arguments?.operations }),
        });
      } catch { /* Offline */ }
      result({ isError: !response?.ok, content: [{ type: 'text', text: response?.ok ? await response.text() : 'No authorized selection or invalid proposal.' }] });
    } else send({ error: { code: -32601, message: 'Unknown method or tool' } });
  } catch { send({ error: { code: -32600, message: 'Invalid request' } }); }
}
