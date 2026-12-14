import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { preview } from 'vite';

const secret = () => randomBytes(32).toString('base64url');
const pairing = secret();
const configured = process.env.CHARM_MCP_TOKEN;
const token = configured || secret();
Object.assign(process.env, { CHARM_ASSISTANT: '1', CHARM_PAIRING_CODE: pairing, CHARM_MCP_TOKEN: token });
await preview({ root: 'apps/web', preview: { host: '127.0.0.1', port: 4173, strictPort: true, open: true } });
console.log('Browser pairing code (session only)', pairing);
console.log('Private client settings — use only in your local MCP client');
const args = [resolve('tools/charm-mcp.mjs')];
const env = { CHARM_MCP_TOKEN: configured ? '<use your configured token>' : token };
console.log('Codex · config.toml');
console.log('[mcp_servers.charm_studio]\ncommand = "node"\nargs = ' + JSON.stringify([...args, '--initialize-only']));
console.log('[mcp_servers.charm_studio.env]\nCHARM_MCP_TOKEN = ' + JSON.stringify(env.CHARM_MCP_TOKEN));
console.log('Claude · MCP configuration');
console.log(JSON.stringify({ mcpServers: { charm_studio: { command: 'node', args, env } } }, null, 2));
