import { spawn, type ChildProcess } from 'node:child_process';
import { lstat, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { chatCommand } from './chatServer.ts';
import type { Program } from './codexCommand.ts';

/**
 * Codex with pictures, for the redraw and for Generate. A picture can hold words that somebody else wrote, so Codex gets what the chat
 * gives it and no more (`chatCommand`): no shell, files, web, connected services or settings of the user, and none of this server's
 * surroundings. It cannot save a picture itself then. Codex keeps each one it draws in a folder of its own, by the number of the run, and
 * from there it is taken here.
 */
/** How much of the allowance a run took, in tokens: `read` with what was read from a cache. */
export interface Used { read: number; written: number }
export function usedBy(usage: unknown): Used | null {
  if (!usage || typeof usage !== 'object') return null;
  const of = (k: string): number => { const v = (usage as Record<string, unknown>)[k]; return typeof v === 'number' && v >= 0 ? v : 0; };
  // Claude tells what came from a cache beside the rest; Codex counts it in.
  return { read: of('input_tokens') + of('cache_creation_input_tokens') + of('cache_read_input_tokens'), written: of('output_tokens') };
}
export interface PictureRun { used: Used | null;  code: number | null; /** Its last words of trouble, never shown. */ err: string; /** What it answered. */ said: string; /** It drew this. */ picture: Buffer | null }
/** What was asked: `images` and `schema` are files in `dir`. */
export interface PictureAsk { dir: string; images: readonly string[]; schema?: string; prompt: string; timeoutMs: number; /** The program while it runs, then null. */ running: (child: ChildProcess | null) => void }

const ANSWER = 'answer.txt';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export const isPng = (b: Buffer): boolean => b.subarray(0, PNG.length).equals(PNG);
const MOST = 40 * 1024 * 1024;

/** The number of the run, from the first line that Codex writes with --json. */
export function runOf(line: string): string | null {
  try {
    const { type, thread_id: id } = JSON.parse(line) as { type?: unknown; thread_id?: unknown };
    return type === 'thread.started' && typeof id === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) ? id : null;
  } catch { return null; }
}

/** The newest picture of a run, which goes from there. */
async function takePicture(run: string | null): Promise<Buffer | null> {
  if (!run) return null;
  const folder = join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'generated_images', run);
  try {
    const files = await Promise.all((await readdir(folder)).filter((n) => n.toLowerCase().endsWith('.png')).map(async (n) => ({ at: join(folder, n), s: await lstat(join(folder, n)) })));
    const newest = files.filter(({ s }) => s.isFile() && s.size <= MOST).sort((a, b) => b.s.mtimeMs - a.s.mtimeMs)[0], png = newest && await readFile(newest.at);
    return png && isPng(png) ? png : null;
  } catch { return null; } finally { await rm(folder, { recursive: true, force: true }).catch(() => undefined); }
}

export async function askCodex(codex: Program, { dir, images, schema, prompt, timeoutMs, running }: PictureAsk): Promise<PictureRun> {
  const { args: all, env } = chatCommand('Codex'), locked = all.slice(all.indexOf('exec'), -1);
  await rm(join(dir, ANSWER), { force: true });
  const ended = await new Promise<{ code: number | null; err: string; run: string | null; used: Used | null }>((done) => {
    const child = spawn(codex.command, [...codex.args, ...locked, '--json', '-C', dir, '-o', ANSWER, ...(schema ? ['--output-schema', schema] : []), ...images.flatMap((f) => ['-i', f]), '-'], { cwd: dir, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let err = '', first = '', over = false, used: Used | null = null;
    running(child);
    child.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    // Trouble with the allowance comes as an event too.
    child.stdout.setEncoding('utf8').on('data', (d: string) => {
      if (!over) { first += d; over = first.includes('\n') || first.length > 4000; }
      for (const line of d.split('\n')) if (/"type":"turn\.completed"/.test(line)) { try { used = usedBy((JSON.parse(line) as { usage?: unknown }).usage); } catch { /* cut in two: not told */ } } else if (/"type":"(error|turn\.failed)"/.test(line)) err = (err + line).slice(-2000);
    });
    const timer = setTimeout(() => child.kill(), timeoutMs), end = (code: number | null) => { clearTimeout(timer); running(null); done({ code, err, run: runOf(first.split('\n')[0]!), used }); };
    child.on('close', end);
    child.on('error', () => end(-1));
    child.stdin.on('error', () => undefined);
    child.stdin.end(prompt);
  });
  const picture = await takePicture(ended.run);
  return { code: ended.code, err: ended.err, used: ended.used, picture, said: await readFile(join(dir, ANSWER), 'utf8').catch(() => '') };
}

/** Folders for the pictures of one job, by the number of this program: what a crash leaves is known by it at the next start. */
export const workFolder = (kind: 'redraw' | 'generate' | 'assist', base = tmpdir()): Promise<string> => mkdtemp(join(base, `charm-${kind}-${process.pid}-`));
export const dropFolder = (dir: string): Promise<void> => rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => undefined);
const LEFT = /^charm-(?:redraw|generate|assist)-(?:(\d+)-)?[A-Za-z0-9]{6}$/;
const DAY = 86_400_000;
const ended = (pid: number): boolean => { try { process.kill(pid, 0); return false; } catch (e) { return (e as NodeJS.ErrnoException).code === 'ESRCH'; } };
/** Deletes what earlier programs left: at once when the program has ended, else after a day. The folders of one that runs stay. */
export async function clearLeft(base = tmpdir(), now = Date.now()): Promise<void> {
  for (const name of await readdir(base).catch(() => [])) {
    const m = LEFT.exec(name), at = join(base, name), s = m && await lstat(at).catch(() => null);
    if (s?.isDirectory() && Number(m![1]) !== process.pid && ((m![1] && ended(Number(m![1]))) || now - s.mtimeMs > DAY)) await dropFolder(at);
  }
}
