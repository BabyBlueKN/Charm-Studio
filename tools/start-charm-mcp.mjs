import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { preview } from 'vite';
import { loadSecrets } from './mcp-secrets.mjs';

const token = process.env.CHARM_MCP_TOKEN || loadSecrets({ create: true }).token;
Object.assign(process.env, { CHARM_ASSISTANT: '1', CHARM_CHAT: '1', CHARM_PAIRING_CODE: randomBytes(32).toString('base64url'), CHARM_MCP_TOKEN: token });
await preview({ root: 'apps/web', preview: { host: '127.0.0.1', port: 4173, strictPort: true, open: '/' } });
const args = [resolve('tools/charm-mcp.mjs')];
console.log('Charm Studio is open. Use the AI bubble to chat.');
console.log('Optional setup for external clients:');
console.log('  Claude Code:  claude mcp add charm_studio -- node ' + JSON.stringify(args[0]));
console.log('  Codex config.toml:\n    [mcp_servers.charm_studio]\n    command = "node"\n    args = ' + JSON.stringify(args));
console.log('If you open the app yourself, use http://127.0.0.1:4173/ on this computer.');
