import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Connect } from 'vite';
import { checkSpec, parseAngle, redrawAngleFile, redrawLimits, redrawOutput, redrawPrompt, styleRules } from './src/ai/redrawPrompt.ts';

const STYLE = fileURLToPath(new URL('../../docs/ARTWORK_STYLE.md', import.meta.url));

/**
 * "Redraw with ChatGPT": runs the user's own Codex CLI (signed in with their ChatGPT account, so no
 * API key) to redraw a cookie photo as line art. One redraw at a time, browser only, paired.
 * Each result is also kept in ~/.charm-studio/redraws as the design's source file.
 */
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
export const redrawTimeoutMs = 6 * 60_000;

/** How to start Codex: CHARM_CODEX (a codex.js or executable), npm's global install, or `codex` on PATH. */
export function codexCommand(env = process.env): { command: string; args: string[] } | null {
  const given = env.CHARM_CODEX;
  if (given) return given.endsWith('.js') ? { command: process.execPath, args: [given] } : { command: given, args: [] };
  if (process.platform === 'win32') {
    const js = join(env.APPDATA ?? '', 'npm', 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
    return existsSync(js) ? { command: process.execPath, args: [js] } : null;
  }
  return { command: 'codex', args: [] };
}

export function redrawBridge(pairing: string, host: string, keep = join(process.env.CHARM_HOME || join(homedir(), '.charm-studio'), 'redraws')): Connect.NextHandleFunction {
  let busy = false;
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    const fail = (code: number, reason = '') => { if (!res.writableEnded) { res.statusCode = code; res.end(JSON.stringify({ reason })); } };
    if (req.method !== 'POST' || req.socket.remoteAddress !== '127.0.0.1' || req.headers.host !== host ||
        req.headers.origin !== 'http://' + host || req.headers.authorization !== 'Bearer ' + pairing ||
        req.headers['content-type'] !== 'application/json') return fail(403);
    if (busy) return fail(409, 'A redraw is already running.');
    const codex = codexCommand();
    if (!codex) return fail(503, 'Codex is not installed.');
    busy = true;
    let dir = '';
    try {
      let raw = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > redrawLimits.imageBytes * 1.4 + 4000) return fail(413, 'The photo is too large.');
      }
      const data = JSON.parse(raw);
      const ext = TYPES[data.type];
      const spec = checkSpec(data);
      if (!ext || typeof data.image !== 'string' || !spec) return fail(400, 'Check the photo, the request and the size.');
      // Read on every redraw, so an edit to the house style applies next time.
      const rules = styleRules((await readFile(STYLE, 'utf8')).slice(0, redrawLimits.rules));
      if (!rules.length) return fail(500, 'The house style has no rules (docs/ARTWORK_STYLE.md).');
      const photo = Buffer.from(data.image, 'base64');
      if (!photo.length || photo.length > redrawLimits.imageBytes) return fail(400, 'Check the photo.');
      dir = await mkdtemp(join(tmpdir(), 'charm-redraw-'));
      await writeFile(join(dir, 'photo.' + ext), photo);
      const child = spawn(codex.command, [...codex.args, 'exec', '--skip-git-repo-check', '-s', 'workspace-write', '-C', dir, '-i', 'photo.' + ext, '-'],
        { cwd: dir, stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
      let err = '';
      child.stderr!.on('data', (d) => { err = (err + d).slice(-2000); });
      const stop = () => { if (child.exitCode === null) child.kill(); };
      res.on('close', stop);
      const timer = setTimeout(stop, redrawTimeoutMs);
      child.stdin!.end(redrawPrompt(spec, rules));
      const code = await new Promise<number | null>((done) => { child.on('close', done); child.on('error', () => done(-1)); });
      clearTimeout(timer);
      if (res.writableEnded || res.destroyed) return;
      const out = join(dir, redrawOutput);
      if (code !== 0 || !existsSync(out)) {
        const limit = /usage limit|rate limit|quota/i.test(err);
        return fail(502, limit ? 'Codex usage limit reached. Try again later.' : /log ?in|auth/i.test(err) ? 'Sign in to Codex first (codex login).' : 'The redraw failed. Try again or reword the request.');
      }
      const png = await readFile(out);
      if (png.length > 40 * 1024 * 1024 || !PNG.every((b, i) => png[i] === b)) return fail(502, 'The redraw did not return a PNG.');
      await mkdir(keep, { recursive: true });
      const name = new Date().toISOString().replace(/[:.]/g, '-') + '.png';
      await writeFile(join(keep, name), png);
      const angle = parseAngle(await readFile(join(dir, redrawAngleFile), 'utf8').catch(() => ''));
      res.end(JSON.stringify({ image: png.toString('base64'), angle, saved: join(keep, name) }));
    } catch {
      fail(400, 'Check the photo and the request.');
    } finally {
      busy = false;
      if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  };
}
