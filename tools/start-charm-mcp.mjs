import { resolve } from 'node:path';
import { preview } from 'vite';
import { loadSecrets, secretsFile } from './mcp-secrets.mjs';

// Made once and kept (see mcp-secrets.mjs): clients are configured once, and the browser is paired
// by the address this opens (the code travels after "#", which is never sent to the server).
const { token, pairing } = loadSecrets({ create: true });
Object.assign(process.env, { CHARM_ASSISTANT: '1', CHARM_PAIRING_CODE: pairing, CHARM_MCP_TOKEN: process.env.CHARM_MCP_TOKEN || token });
await preview({ root: 'apps/web', preview: { host: '127.0.0.1', port: 4173, strictPort: true, open: '/#charm-pair=' + pairing } });
const args = [resolve('tools/charm-mcp.mjs')];
console.log('Charm Studio is open and paired. Secrets are kept in ' + secretsFile + ' (private; delete it to make new ones).');
console.log('One-time client setup (no token needed; the adapter reads it from that file):');
console.log('  Claude Code:  claude mcp add charm_studio -- node ' + JSON.stringify(args[0]));
console.log('  Codex config.toml:\n    [mcp_servers.charm_studio]\n    command = "node"\n    args = ' + JSON.stringify(args));
console.log('If you open the app yourself, use http://127.0.0.1:4173/ in the same browser; it stays paired.');
