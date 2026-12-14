// Local MCP stdio adapter. No provider key, file access, or arbitrary URL.
import { createInterface } from 'node:readline';
import { fields, schema } from '../apps/web/src/ai/contract.ts';

const token = process.env.CHARM_MCP_TOKEN;
if (!token || !/^[a-zA-Z0-9_-]{32,128}$/.test(token)) throw new Error('Missing local MCP credential');
const version = '2026-07-28';
const legacy = '2025-11-25';
// Codex CLI 0.175 misreads a discovery response as a tool result. Its
// initialize fallback offers 2025-06-18 and supports our two stdio tools.
const initializeOnly = process.argv.includes('--initialize-only');
const info = { name: 'charm-dimensions', version: '1.0.0' };
const spec = schema('stamp');
spec.properties.changes.items.properties.field.enum = [...fields.stamp, ...fields.cutter, ...fields.region];
spec.properties.ticket = { type: 'string' };
spec.required.push('ticket');
const tools = [
  { name: 'inspect_selection', description: 'Read the currently shared dimensions and one-use ticket.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'set_dimensions', description: 'Submit one dimension proposal for manual review using the inspected ticket. Millimetres and degrees.', inputSchema: spec },
];
let initialized = false;
const input = createInterface({ input: process.stdin });
for await (const line of input) {
  let id = null;
  const send = (response) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, ...response }) + '\n');
  try {
    if (line.length > 32768) throw new Error();
    const message = JSON.parse(line);
    if (message.jsonrpc !== '2.0' || typeof message.method !== 'string') throw new Error();
    if (!Object.hasOwn(message, 'id')) continue;
    id = message.id;
    const { method, params = {} } = message;
    const requested = params._meta?.['io.modelcontextprotocol/protocolVersion'];
    const modern = requested === version;
    const result = (value) => send({ result: modern ? { resultType: 'complete', ...value } : value });
    if (initializeOnly && method === 'server/discover') {
      send({ error: { code: -32601, message: 'Use initialize' } });
    } else if (requested && !modern) {
      send({ error: { code: -32022, message: 'Unsupported protocol version', data: { requested, supported: [version, legacy] } } });
    } else if (method === 'server/discover') {
      result({ supportedVersions: [version, legacy], capabilities: { tools: {} }, _meta: { 'io.modelcontextprotocol/serverInfo': info } });
    } else if (method === 'initialize') {
      initialized = true;
      const protocolVersion = params.protocolVersion === '2025-06-18' ? params.protocolVersion : legacy;
      result({ protocolVersion, capabilities: { tools: {} }, serverInfo: info });
    } else if (method === 'ping') result({});
    else if (!initialized && !modern) send({ error: { code: -32600, message: 'Initialize first' } });
    else if (method === 'tools/list') result({ tools });
    else if (method === 'tools/call' && tools.some((t) => t.name === params.name)) {
      let response;
      try {
        response = await fetch('http://127.0.0.1:4173/__charm_mcp', {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(3000),
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: params.name, ticket: params.arguments?.ticket, changes: params.arguments?.changes }),
        });
      } catch { /* Offline */ }
      result({ isError: !response?.ok, content: [{ type: 'text', text: response?.ok ? await response.text() : 'No authorized selection or invalid proposal.' }] });
    } else send({ error: { code: -32601, message: 'Unknown method or tool' } });
  } catch { send({ error: { code: -32600, message: 'Invalid request' } }); }
}
