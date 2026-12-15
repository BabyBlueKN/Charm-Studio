// The local MCP secrets, made once and kept in the user's profile (never in the repository):
// the client token (Claude Code / Codex -> adapter -> app) and the browser pairing code.
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const secretsFile = join(process.env.CHARM_HOME || join(homedir(), '.charm-studio'), 'mcp.json');
const valid = (s) => typeof s === 'string' && /^[a-zA-Z0-9_-]{32,128}$/.test(s);

export function loadSecrets({ create = false } = {}) {
  if (existsSync(secretsFile)) {
    const s = JSON.parse(readFileSync(secretsFile, 'utf8'));
    if (valid(s.token) && valid(s.pairing)) return s;
    if (!create) throw new Error('The local MCP secrets file is damaged: ' + secretsFile);
  } else if (!create) return null;
  const s = { token: randomBytes(32).toString('base64url'), pairing: randomBytes(32).toString('base64url') };
  mkdirSync(join(secretsFile, '..'), { recursive: true });
  writeFileSync(secretsFile, JSON.stringify(s), { mode: 0o600 });
  try { chmodSync(secretsFile, 0o600); } catch { /* Windows: the profile folder is private */ }
  return s;
}
