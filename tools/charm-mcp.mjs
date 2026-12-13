// Local MCP stdio adapter. No provider key, file access, or arbitrary URL.
import { createInterface } from 'node:readline';
import { fields, schema } from '../apps/web/src/ai/contract.ts';
import { labelInstructions, labelSchema } from '../apps/web/src/ai/labelContract.ts';

const token = process.env.CHARM_MCP_TOKEN;
if (!token || !/^[a-zA-Z0-9_-]{32,128}$/.test(token)) throw new Error('Missing local MCP credential');
const version = '2026-07-28';
const legacy = '2025-11-25';
const info = { name: 'charm-dimensions', version: '1.0.0' };
const spec = schema('stamp');
spec.properties.changes.items.properties.field.enum = [...fields.stamp, ...fields.cutter, ...fields.region, ...fields.artwork];
spec.properties.ticket = { type: 'string' };
spec.required.push('ticket');
const labelInput = labelSchema();
labelInput.properties.ticket = { type: 'string' };
labelInput.required.push('ticket');
const tools = [
  { name: 'inspect_selection', description: 'Read the currently shared dimensions and one-use ticket.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'set_dimensions', description: 'Submit one dimension proposal for manual review using the inspected ticket. Millimetres and degrees. For shared artwork use boreMm for inside cutter size or stampMm for footprint, never both.', inputSchema: spec },
  { name: 'inspect_relief', description: 'Read the relief draft shared from Charm Studio for labelling: numbered features with traced colour, size, position, nesting and treatment, a one-use ticket, and the numbered map picture if the person included it. ' + labelInstructions, inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'label_features', description: 'Submit one labelling proposal for the inspected relief draft, for the person to review. Use the ticket from inspect_relief. Label every feature once.', inputSchema: labelInput },
];
const labelTools = new Set(['inspect_relief', 'label_features']);
let initialized = false;
const input = createInterface({ input: process.stdin });
for await (const line of input) {
  let id = null;
  const send = (response) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, ...response }) + '\n');
  try {
    if (line.length > 131072) throw new Error();
    const message = JSON.parse(line);
    if (message.jsonrpc !== '2.0' || typeof message.method !== 'string') throw new Error();
    if (!Object.hasOwn(message, 'id')) continue;
    id = message.id;
    const { method, params = {} } = message;
    const requested = params._meta?.['io.modelcontextprotocol/protocolVersion'];
    const modern = requested === version;
    const result = (value) => send({ result: modern ? { resultType: 'complete', ...value } : value });
    if (requested && !modern) {
      send({ error: { code: -32022, message: 'Unsupported protocol version', data: { requested, supported: [version, legacy] } } });
    } else if (method === 'server/discover') {
      result({ supportedVersions: [version, legacy], capabilities: { tools: {} }, _meta: { 'io.modelcontextprotocol/serverInfo': info } });
    } else if (method === 'initialize') {
      initialized = true;
      result({ protocolVersion: legacy, capabilities: { tools: {} }, serverInfo: info });
    } else if (method === 'ping') result({});
    else if (!initialized && !modern) send({ error: { code: -32600, message: 'Initialize first' } });
    else if (method === 'tools/list') result({ tools });
    else if (method === 'tools/call' && tools.some((t) => t.name === params.name)) {
      let response;
      try {
        const label = labelTools.has(params.name);
        response = await fetch('http://127.0.0.1:4173/' + (label ? '__charm_mcp_label' : '__charm_mcp'), {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(3000),
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify(label
            ? { name: params.name, ticket: params.arguments?.ticket, features: params.arguments?.features, notes: params.arguments?.notes }
            : { name: params.name, ticket: params.arguments?.ticket, changes: params.arguments?.changes }),
        });
      } catch { /* Offline */ }
      if (!response?.ok) result({ isError: true, content: [{ type: 'text', text: 'No authorized selection or invalid proposal.' }] });
      else if (params.name === 'inspect_relief') {
        // The numbered map goes back as an image block, the rest as text.
        const { picture, ...shared } = await response.json();
        result({ isError: false, content: [{ type: 'text', text: JSON.stringify(shared) },
          ...(picture ? [{ type: 'image', mimeType: picture.slice(5, picture.indexOf(';')), data: picture.slice(picture.indexOf(',') + 1) }] : [])] });
      } else result({ isError: false, content: [{ type: 'text', text: await response.text() }] });
    } else send({ error: { code: -32601, message: 'Unknown method or tool' } });
  } catch { send({ error: { code: -32600, message: 'Invalid request' } }); }
}
