import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chatCommand, claudeCommand } from './chatServer.ts';
import { codexCommand, installed, type Program } from './codexCommand.ts';
import type { Connect } from 'vite';
import {
  claudeRedrawPrompt, checkPrompt, checkSpec, parseAngle, parseCheck, redrawAngleFile, redrawCheckSchema, redrawLimits, redrawOutput, redrawPrompt,
  itemsPrompt, measuredProblems, parseItems, redrawItemsSchema, styleRules, type LineArtMeasure, type RedrawCheck, type RedrawSpec,
} from './src/ai/redrawPrompt.ts';

export { codexCommand };

/**
 * "Redraw with ChatGPT": runs the user's own Codex CLI (signed in with their ChatGPT account, so no
 * API key) to redraw a cookie photo as line art, then checks the drawing with a second, read-only
 * Codex call and redraws with the checker's fixes while hard problems remain (up to `redrawRounds`).
 * One job at a time, browser only, paired. The browser starts a job and asks for its state; each
 * result is also kept in ~/.charm-studio/redraws as the design's source file. Claude answers with SVG
 * text, which only the page can turn into a picture safely: the page sends that picture back (`finish`),
 * and it is kept and measured here like one from ChatGPT.
 */
const STYLE = fileURLToPath(new URL('../../docs/ARTWORK_STYLE.md', import.meta.url));
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const MEASURE = fileURLToPath(new URL('./redrawMeasure.mts', import.meta.url));
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
export const redrawStepTimeoutMs = redrawLimits.stepMs;
export const redrawRounds = redrawLimits.rounds;

function claudeProgram() {
  return installed(claudeCommand());
}

export function redrawProviders() {
  return [...(codexCommand() ? ['ChatGPT'] : []), ...(claudeProgram() ? ['Claude'] : [])];
}

/** `checked`: compared with the photo by the helper. `measured`: lines measured for being too close, where nothing compared it. */
export interface RedrawReport { rounds: number; checked: boolean; measured?: boolean; pass: boolean; hard: string[]; soft: string[] }
type Codex = Program;
export interface RedrawItem { name: string; image: string; angle: number; saved: string; report: RedrawReport }
type Job = {
  id: string; spec: RedrawSpec; finish?: Promise<RedrawItem>; item: number; items: number; round: number; stage: 'planning' | 'drawing' | 'checking'; child: ChildProcess | null; cancelled: boolean; finished: number;
  failed: string[]; done?: { items: RedrawItem[]; failed: string[] } | { svg: string }; error?: string;
};

class Stop extends Error {}

export function redrawBridge(pairing: string, host: string, keep = join(process.env.CHARM_HOME || join(homedir(), '.charm-studio'), 'redraws')): Connect.NextHandleFunction {
  const jobs = new Map<string, Job>();
  let active: Job | null = null;

  const run = (job: Job, codex: Codex, dir: string, args: string[], prompt: string) => new Promise<{ code: number | null; err: string }>((done, fail) => {
    if (job.cancelled) return fail(new Stop());
    const child = spawn(codex.command, [...codex.args, 'exec', '--skip-git-repo-check', '-C', dir, ...args, '-'],
      { cwd: dir, stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
    job.child = child;
    let err = '';
    child.stderr!.on('data', (d) => { err = (err + d).slice(-2000); });
    const timer = setTimeout(() => child.kill(), redrawStepTimeoutMs);
    child.on('close', (code) => { clearTimeout(timer); job.child = null; done({ code, err }); });
    child.on('error', () => { clearTimeout(timer); job.child = null; done({ code: -1, err: 'spawn' }); });
    child.stdin!.end(prompt);
  });

  const measure = (png: string, angle: number, spec: RedrawSpec) => new Promise<LineArtMeasure | null>((done) => {
    const child = spawn(process.execPath, ['--import', 'tsx', MEASURE, png, String(angle), String(spec.longestMm), String(spec.minLineMm), String(spec.minGapMm)],
      { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    let out = '';
    child.stdout!.on('data', (d) => { out += d; });
    const timer = setTimeout(() => child.kill(), 60_000);
    child.on('close', (code) => {
      clearTimeout(timer);
      try { done(code === 0 ? JSON.parse(out) : null); } catch { done(null); }
    });
    child.on('error', () => { clearTimeout(timer); done(null); });
  });

  const reason = (err: string) => /usage limit|rate limit|quota/i.test(err) ? 'Codex usage limit reached. Try again later.'
    : /log ?in|auth/i.test(err) ? 'Sign in to Codex first (codex login).' : 'The redraw failed. Try again or reword the request.';

  const keepPng = async (png: Buffer) => {
    await mkdir(keep, { recursive: true });
    const saved = join(keep, new Date().toISOString().replace(/[:.]/g, '-') + '.png');
    await writeFile(saved, png);
    return saved;
  };

  /** The page's picture of Claude's drawing: kept, and measured with the same words as one by ChatGPT. */
  async function finishDrawing(png: Buffer, spec: RedrawSpec): Promise<RedrawItem> {
    const saved = await keepPng(png);
    const measured = await measure(saved, 0, spec);
    const { hard, soft } = measured ? measuredProblems(measured, spec) : { hard: [], soft: [] };
    return { name: '', image: '', angle: 0, saved, report: { rounds: 1, checked: false, measured: !!measured, pass: !!measured && !hard.length, hard, soft } };
  }

  /** One item: draw, check, measure, and redraw with the fixes while hard problems remain. */
  async function drawItem(job: Job, codex: Codex, spec: RedrawSpec, dir: string, images: string[], rules: string[]): Promise<RedrawItem> {
    const reference = images.length > 1;
    let fixes: string[] = [];
    // The best attempt so far (fewest hard problems, then fewest measured gaps): a round that does
    // not improve on it ends the loop, and the best attempt is returned, not the last.
    let best = '', angle = 0, rounds = 0, score = Infinity, kept: RedrawCheck | null = null;
    for (let round = 1; round <= redrawRounds; round++) {
      job.round = round;
      job.stage = 'drawing';
      const out = join(dir, redrawOutput);
      await rm(out, { force: true });
      await rm(join(dir, redrawAngleFile), { force: true });
      const draw = await run(job, codex, dir, ['-s', 'workspace-write', ...[...images, ...(fixes.length ? ['previous.png'] : [])].flatMap((f) => ['-i', f])],
        redrawPrompt(spec, rules, { reference, fixes }));
      if (job.cancelled) throw new Stop();
      const png = existsSync(out) ? await readFile(out) : null;
      if (draw.code !== 0 || !png || !PNG.every((b, i) => png[i] === b) || png.length > 40 * 1024 * 1024) {
        if (best) break; // keep the last good attempt
        throw new Error(reason(draw.err));
      }
      rounds = round;
      const attempt = `attempt-${job.item}-${round}.png`;
      await copyFile(out, join(dir, attempt));
      const turn = parseAngle(await readFile(join(dir, redrawAngleFile), 'utf8').catch(() => ''));
      if (!best) { best = attempt; angle = turn; }

      job.stage = 'checking';
      await rm(join(dir, 'check.json'), { force: true });
      await run(job, codex, dir, ['-s', 'read-only', '--output-schema', 'check-schema.json', '-o', 'check.json', ...[...images, attempt].flatMap((f) => ['-i', f])],
        checkPrompt(spec, { reference }));
      if (job.cancelled) throw new Stop();
      let check = parseCheck(await readFile(join(dir, 'check.json'), 'utf8').catch(() => ''));
      // The import's own measurement at the final size: gaps under the minimum are hard problems
      // (the checker misses near-touching lines; owner's pram 2026-12-15), thin lines a note.
      const measured = await measure(join(dir, attempt), turn, spec);
      if (measured && check) {
        const gaps = measuredProblems(measured, spec);
        check = { ...check, hard: [...check.hard, ...gaps.hard], soft: [...check.soft, ...gaps.soft], fixes: [...check.fixes, ...gaps.fixes] };
      }
      const now = check ? check.hard.length * 1000 + (measured?.gaps.length ?? 0) : Infinity;
      const improved = now < score;
      if (improved || !kept) { score = now; best = attempt; angle = turn; kept = check; }
      if (!check || !check.hard.length || round === redrawRounds || (round > 1 && !improved)) break;
      fixes = check.fixes.length ? check.fixes : check.hard;
      await copyFile(join(dir, attempt), join(dir, 'previous.png'));
    }
    const png = await readFile(join(dir, best));
    const saved = await keepPng(png);
    return { name: '', image: png.toString('base64'), angle, saved,
      report: { rounds, checked: !!kept, pass: !!kept && !kept.hard.length, hard: kept?.hard ?? [], soft: kept?.soft ?? [] } };
  }

  // Inline image input lets us disable even Read. No photo or prompt on the command line or disk.
  async function drawSvg(job: Job, program: Program, dir: string, spec: RedrawSpec, type: string, photo: Buffer) {
    try {
      const rules = styleRules((await readFile(STYLE, 'utf8')).slice(0, redrawLimits.rules));
      if (job.cancelled) throw new Stop();
      const { args, env } = chatCommand('Claude', false, { ...process.env, CHARM_CLAUDE: program.args[0] ?? program.command });
      const input = { type: 'user', parent_tool_use_id: null, message: { role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: type, data: photo.toString('base64') } },
        { type: 'text', text: claudeRedrawPrompt(spec, rules) },
      ] } };
      const output = await new Promise<string>((done, fail) => {
        const child = spawn(program.command, [...args, '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'],
          { cwd: dir, env, windowsHide: true, timeout: redrawStepTimeoutMs, stdio: ['pipe', 'pipe', 'ignore'] });
        job.child = child;
        let text = '';
        child.stdout.setEncoding('utf8').on('data', chunk => {
          if (text.length < redrawLimits.replyChars) text += chunk;
          if (text.length >= redrawLimits.replyChars) child.kill();
        });
        child.once('error', fail);
        child.once('close', code => code === 0 && text.length < redrawLimits.replyChars ? done(text) : fail(new Stop()));
        child.stdin.on('error', () => {});
        child.stdin.end(JSON.stringify(input) + '\n');
      });
      const result = JSON.parse(output.trim().split('\n').at(-1)!);
      if (job.cancelled || result.type !== 'result' || result.is_error || typeof result.result !== 'string' ||
          result.result.length > redrawLimits.svgChars) throw new Stop();
      // Untrusted text only. The page filters it before any image is created.
      job.done = { svg: result.result };
    } catch {
      job.error = job.cancelled ? 'Cancelled.' : 'Claude could not draw this. Check your sign-in or try a smaller photo.';
    } finally {
      job.child = null;
      job.finished = Date.now();
      if (active === job) active = null;
      await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }

  async function work(job: Job, codex: Codex, spec: RedrawSpec, dir: string, images: string[]) {
    try {
      // Read on every redraw, so an edit to the house style applies next time.
      const rules = styleRules((await readFile(STYLE, 'utf8')).slice(0, redrawLimits.rules));
      if (!rules.length) throw new Error('The house style has no rules (docs/ARTWORK_STYLE.md).');
      await writeFile(join(dir, 'check-schema.json'), JSON.stringify(redrawCheckSchema));
      await writeFile(join(dir, 'items-schema.json'), JSON.stringify(redrawItemsSchema));
      // Which separate cookies the request asks for (owner: "create 2 separate cookie cutters from
      // this image"); one item when unclear.
      job.stage = 'planning';
      await run(job, codex, dir, ['-s', 'read-only', '--output-schema', 'items-schema.json', '-o', 'items.json', '-i', images[0]!], itemsPrompt(spec));
      if (job.cancelled) throw new Stop();
      const items = parseItems(await readFile(join(dir, 'items.json'), 'utf8').catch(() => ''), spec.request);
      job.items = items.length;
      const done: RedrawItem[] = [];
      for (const [k, it] of items.entries()) {
        job.item = k + 1;
        try {
          done.push({ ...(await drawItem(job, codex, { ...spec, request: it.request }, dir, images, rules)), name: it.name });
        } catch (e) {
          if (e instanceof Stop || job.cancelled || !done.length && k === items.length - 1) throw e;
          job.failed.push(`${it.name || 'Item ' + (k + 1)}: ${e instanceof Error ? e.message : 'failed'}`);
        }
      }
      if (!done.length) throw new Error(job.failed[0] ?? 'The redraw failed.');
      job.done = { items: done, failed: job.failed };
    } catch (e) {
      job.error = e instanceof Stop || job.cancelled ? 'Cancelled.' : e instanceof Error ? e.message : 'The redraw failed.';
    } finally {
      job.finished = Date.now();
      if (active === job) active = null;
      await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }


  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    const fail = (code: number, why = '') => { if (!res.writableEnded) { res.statusCode = code; res.end(JSON.stringify({ reason: why })); } };
    if (req.method !== 'POST' || req.socket.remoteAddress !== '127.0.0.1' || req.headers.host !== host ||
        req.headers.origin !== 'http://' + host || req.headers.authorization !== 'Bearer ' + pairing ||
        req.headers['content-type'] !== 'application/json') return fail(403);
    for (const [id, j] of jobs) if (j.finished && Date.now() - j.finished > 10 * 60_000) jobs.delete(id);
    try {
      let raw = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > redrawLimits.imageBytes * 2 * 1.4 + 4000) return fail(413, 'The photos are too large.');
      }
      const data = JSON.parse(raw);
      if (data.action === 'status' || data.action === 'cancel') {
        const job = typeof data.job === 'string' ? jobs.get(data.job) : undefined;
        if (!job) return fail(404, 'No such redraw.');
        if (data.action === 'cancel' && !job.finished) { job.cancelled = true; job.child?.kill(); }
        if (job.error) return res.end(JSON.stringify({ state: 'error', reason: job.error }));
        if (job.done) return res.end(JSON.stringify({ state: 'done', ...job.done }));
        return res.end(JSON.stringify({ state: 'running', item: job.item, items: job.items, round: job.round, rounds: redrawRounds, stage: job.stage }));
      }
      if (data.action === 'finish') {
        const job = typeof data.job === 'string' ? jobs.get(data.job) : undefined;
        if (!job?.done || !('svg' in job.done)) return fail(404, 'No such drawing.');
        const png = typeof data.image === 'string' ? Buffer.from(data.image, 'base64') : Buffer.alloc(0);
        const side = (at: number) => png.readUInt32BE(at);
        if (png.length < 33 || !PNG.every((b, i) => png[i] === b) || Math.max(side(16), side(20)) > redrawLimits.pixels) return fail(400, 'Check the drawing.');
        // Asked twice, it is still kept once.
        job.finish ??= finishDrawing(png, job.spec);
        try { return res.end(JSON.stringify(await job.finish)); } catch { return fail(500, 'The drawing could not be kept.'); }
      }
      if (data.action !== 'start') return fail(400, 'Unknown action.');
      if (active) return fail(409, 'A redraw is already running.');
      // Older pages disclose ChatGPT. Never silently send a photo to another service.
      const provider = data.provider ?? 'ChatGPT';
      if (provider !== 'ChatGPT' && provider !== 'Claude') return fail(400, 'Choose a helper.');
      const claude = provider === 'Claude';
      if (claude && data.reference != null) return fail(400, 'Claude takes one photo.');
      const program = claude ? claudeProgram() : codexCommand();
      if (!program) return fail(503, 'The selected helper is not installed.');
      const spec = checkSpec(data);
      const ext = typeof data.type === 'string' && TYPES[data.type];
      const refExt = data.reference == null ? null : typeof data.referenceType === 'string' && TYPES[data.referenceType];
      if (typeof ext !== 'string' || typeof data.image !== 'string' || !spec || (data.reference != null && (typeof refExt !== 'string' || typeof data.reference !== 'string'))) {
        return fail(400, 'Check the photo, the request and the size.');
      }
      const photo = Buffer.from(data.image, 'base64'), ref = refExt ? Buffer.from(data.reference, 'base64') : null;
      if (!photo.length || photo.length > redrawLimits.imageBytes || (ref && (!ref.length || ref.length > redrawLimits.imageBytes))) return fail(400, 'Check the photos.');
      const job: Job = { id: randomUUID(), spec, item: 0, items: 0, round: 0, stage: 'planning', child: null, cancelled: false, finished: 0, failed: [] };
      active = job;
      jobs.set(job.id, job);
      const dir = await mkdtemp(join(tmpdir(), 'charm-redraw-'));
      if (claude) {
        job.stage = 'drawing';
        job.round = job.item = job.items = 1;
        void drawSvg(job, program, dir, spec, data.type, photo);
        return res.end(JSON.stringify({ job: job.id }));
      }
      const images = ['photo.' + ext];
      await writeFile(join(dir, images[0]!), photo);
      if (ref) { images.push('reference.' + refExt); await writeFile(join(dir, images[1]!), ref); }
      void work(job, program, spec, dir, images);
      res.end(JSON.stringify({ job: job.id }));
    } catch {
      if (active && !active.round && !active.finished) { active.finished = Date.now(); active.error = 'Could not start.'; active = null; }
      fail(400, 'Check the photos, the request and the size.');
    }
  };
}
