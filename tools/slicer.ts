/**
 * Slices a project with the Bambu Studio that is installed on this PC, and hands the page the G-code of each plate (W-65,
 * docs/design/PRINT_WORKSPACE.md, "Security"). Off unless it is switched on (docs/DEPLOYMENT.md). `Slicer` is the only code that starts a
 * program; `slicerRequests` decides who may ask. Nothing in a request names a file, a program, a printer or an option.
 *
 * Nothing here logs, and no answer holds a path or the program's own text. Nothing is sent to a printer.
 */
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join, sep, win32 } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Worker } from 'node:worker_threads';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { vendorPresets } from '@charm-studio/catalog/vendor-presets';
import { CODE_NAMES, FILAMENT_CODE_NAMES, FILAMENT_SETTINGS, PRINT_SETTINGS } from '@charm-studio/printopt';
import { dataOnly, ownerOnly, ownerSettings, Refused, type Owner, type OwnerOnly } from './ownerOnly';
import type { CheckAnswer, CheckOrder, ProjectLimits, ProjectWord } from './slicerProject';

export const SLICER_PATH = '/__charm_slicer';
const MB = 2 ** 20;
export const LIMITS = {
  /** The project as it is sent, bytes, and what is in it. */
  file: 64 * MB,
  project: { unpacked: 400 * MB, settings: 4 * MB, words: 32 * MB, files: 6000, plates: 36, items: 2000, parts: 6000 } as ProjectLimits,
  /** G-code of one plate, and all that the program writes, bytes. */
  plate: 600 * MB, folder: 3000 * MB,
  /** What the program may have in memory, bytes. It takes about 1 GB for a large figure; very thin layers took all there was. */
  memory: 4096 * MB,
  /** Opening the project, slicing it, and how long the result is kept for the page (ms). */
  checkMs: 60_000, sliceMs: 10 * 60_000, keepMs: 10 * 60_000,
  /** One that is sliced and one that waits. */
  jobs: 2,
  requestsPerMinute: 300,
};
export type Limits = typeof LIMITS;

export type State = 'waiting' | 'slicing' | 'done' | 'stopped' | 'failed';
/** Why a job failed. */
export type Why = ProjectWord | 'too-long' | 'not-sliced' | 'failed';
export interface Progress { state: State; why?: Why; /** Plates in the project, and those that are ready: their numbers and bytes. */ of: number; plates: { plate: number; bytes: number; /** What the program warned of. */ words?: Warned[] }[] }
/**
 * What Bambu Studio warned of while slicing, as a word of ours: its own text names parts and never leaves this computer. It writes that text into
 * `result.json`. The first four were found in some 900 results of version 02.09; anything else is `other`.
 */
export type Warned = 'floating' | 'leans-out' | 'empty-layer' | 'unsupported' | 'other';
const WARNED: readonly [RegExp, Warned][] = [[/ has floating regions/, 'floating'], [/ has floating cantilever/, 'leans-out'], [/empty layer between/, 'empty-layer'], [/^Unsupported overhangs/m, 'unsupported']];
export function warnedOf(result: string): Map<number, Warned[]> {
  const out = new Map<number, Warned[]>();
  let read: unknown;
  try { read = JSON.parse(result); } catch { return out; }
  const plates = (read as { sliced_plates?: unknown } | null)?.sliced_plates;
  for (const p of Array.isArray(plates) ? plates as ({ id?: unknown; warning_message?: unknown } | null)[] : []) {
    if (!Number.isInteger(p?.id) || typeof p?.warning_message !== 'string' || !p.warning_message.trim()) continue;
    const text = p.warning_message.slice(0, 100_000), words = WARNED.flatMap(([like, word]) => (like.test(text) ? [word] : []));
    out.set(p.id as number, words.length ? words : ['other']);
  }
  return out;
}
/** Larger than any it writes. */
const MOST_RESULT = 8 * MB;

interface Job { id: string; state: State; why?: Why; of: number; plates: Progress['plates']; stop: AbortController; ended: boolean }
export class Ended extends Error { constructor(readonly why: Why) { super(why); } }

/** The settings that our own export can write. Any other in a project is refused. */
export function knownSettings(): string[] {
  // What describes a profile and is not a setting; two of them can name other files.
  const about = new Set(['inherits', 'include', 'instantiation', 'type', 'setting_id', 'filament_id', 'description', 'compatible_printers', 'compatible_printers_condition', 'compatible_prints', 'compatible_prints_condition', 'renamed_from']);
  const all = new Set<string>([...Object.keys(PRINT_SETTINGS), ...Object.keys(FILAMENT_SETTINGS), ...Object.keys(CODE_NAMES), ...Object.keys(FILAMENT_CODE_NAMES),
    // Written by packages/bambu3mf beside the settings of the profiles.
    'name', 'from', 'version', 'printer_settings_id', 'print_settings_id', 'filament_settings_id', 'filament_ids', 'filament_colour', 'filament_self_index', 'filament_map', 'curr_bed_type', 'inherits_group', 'different_settings_to_system',
    'wipe_tower_x', 'wipe_tower_y', 'flush_volumes_matrix', 'flush_multiplier', 'extruder_nozzle_count', 'extruder_nozzle_slot', 'extruder_nozzle_volume_type', 'filament_nozzle_map', 'filament_map_mode']);
  for (const kind of ['machine', 'process', 'filament'] as const) for (const preset of Object.values(bambuPresets[kind])) for (const k of Object.keys(preset)) all.add(k);
  for (const values of Object.values(vendorPresets.values)) for (const k of Object.keys(values)) all.add(k);
  return [...all].filter((k) => !about.has(k));
}

/** Runs a small program of Windows itself; its answer, or nothing. */
const ask = (file: string, args: string[], env: NodeJS.ProcessEnv = {}): Promise<string> => new Promise((done) => {
  execFile(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', file), args, { windowsHide: true, timeout: 20_000, env: { SystemRoot: process.env.SystemRoot, ...env } }, (_, out) => done(String(out)));
});
/** Stops a program with all that it started. */
async function stopTree(pid: number): Promise<void> {
  if (process.platform === 'win32') await ask('taskkill.exe', ['/PID', String(pid), '/T', '/F']);
  else try { process.kill(-pid, 'SIGKILL'); } catch { /* it has ended */ }
}

/**
 * Watches the memory of one program, four times a second, for as long as it runs. Windows only, where the slicer is. `over` is called when it
 * has more than `most`, or when it cannot be watched: then it may not run.
 */
function watchMemory(pid: number, most: number, over: (why: Why) => void): void {
  if (process.platform !== 'win32') return;
  execFile(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command',
    'try { $p = [Diagnostics.Process]::GetProcessById([int]$env:CHARM_SLICER_PID) } catch { exit 0 }; while (-not $p.WaitForExit(250)) { $p.Refresh(); if ($p.PrivateMemorySize64 -gt [long]$env:CHARM_SLICER_MOST) { exit 9 } }; exit 0'],
  { windowsHide: true, env: { SystemRoot: process.env.SystemRoot, CHARM_SLICER_PID: String(pid), CHARM_SLICER_MOST: String(most) } }, (e) => { if (e) over(e.code === 9 ? 'too-big' : 'failed'); });
}

/** Opens a project and writes it anew (slicerProject.ts), in a thread of its own: a large project would hold up the server, and a wicked one too. Rejects with `Ended`. */
export function checkInThread(project: Uint8Array, settings: string[], limits: Pick<Limits, 'project' | 'checkMs'>, signal: AbortSignal): Promise<Exclude<CheckAnswer, { refused: unknown }>> {
  const order: CheckOrder = { charmProject: project, settings, limits: limits.project };
  const thread = new Worker(new URL('./slicerProject.ts', import.meta.url), { workerData: order, env: {}, execArgv: [], stdout: true, stderr: true, resourceLimits: { maxOldGenerationSizeMb: 2048 } });
  return new Promise<Exclude<CheckAnswer, { refused: unknown }>>((done, fail) => {
    const timer = setTimeout(() => fail(new Ended('too-long')), limits.checkMs);
    thread.once('message', (a: CheckAnswer) => { clearTimeout(timer); if ('refused' in a) fail(new Ended(a.refused)); else done(a); });
    thread.once('error', () => { clearTimeout(timer); fail(new Ended('not-a-project')); });
    thread.once('exit', () => { clearTimeout(timer); fail(new Ended('failed')); });
    signal.addEventListener('abort', () => { clearTimeout(timer); fail(new Ended('failed')); }, { once: true });
  }).finally(() => thread.terminate());
}

/** What was sent, up to `most` bytes. */
export async function wholeBody(req: IncomingMessage, most: number): Promise<Uint8Array> {
  const pieces: Buffer[] = [];
  let size = 0;
  for await (const piece of req as AsyncIterable<Buffer>) {
    if ((size += piece.length) > most) throw new Refused(413, 'too-big');
    pieces.push(piece);
  }
  return Buffer.concat(pieces);
}
/** Lets a project go by that is not taken now: cut off halfway, the browser of the owner would say only that the connection broke. Nothing of it is kept. */
export const letPast = (req: IncomingMessage, most: number): Promise<void> => new Promise<void>((done) => {
  let size = 0;
  req.on('data', (piece: Buffer) => { if ((size += piece.length) > most) { req.pause(); done(); } }).once('end', done).once('close', done).once('error', () => done());
  if (req.complete || req.destroyed) done();
});

export interface SlicerParts {
  /** The program, found by the host. */
  program: string;
  /** Only for tests: words before the fixed ones. */
  before?: string[];
  /** The folder for the jobs. It belongs to this server alone: what is in it at the start is left over from a crash, and goes. */
  base: string;
  limits?: Limits;
}

export class Slicer {
  private readonly jobs = new Map<string, Job>();
  private readonly limits: Limits;
  private readonly settings = knownSettings();
  /** One after another. The first thing in it is to clean up. */
  private queue: Promise<unknown>;
  private root = '';
  private kept: { job: Job; timer: NodeJS.Timeout } | null = null;

  constructor(private readonly parts: SlicerParts) {
    this.limits = parts.limits ?? LIMITS;
    this.queue = this.clean().catch(() => undefined);
  }

  /** The program is there. */
  async there(): Promise<boolean> {
    return !!(await lstat(this.parts.program).catch(() => null))?.isFile();
  }

  /** What a crash left: the program may still run, and the folders of its jobs are there. */
  private async clean(): Promise<void> {
    const at = this.parts.base;
    await mkdir(at, { mode: 0o700 }).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'EEXIST') throw e; });
    if (!(await lstat(at)).isDirectory()) throw new Error('not a folder');
    const root = await realpath(at), left = await readdir(root);
    if (left.length && process.platform === 'win32') {
      // Only a program that was started on this very folder, never the owner's own window.
      const pids = await ask('WindowsPowerShell\\v1.0\\powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        'Get-CimInstance Win32_Process -Filter "Name=\'bambu-studio.exe\'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($env:CHARM_SLICER_LEFT) } | ForEach-Object { $_.ProcessId }'], { CHARM_SLICER_LEFT: root + sep });
      // Whole lines only: a warning of PowerShell comes the same way, and a number in it is no program.
      for (const pid of pids.match(/^\d+(?=\r?$)/gm) ?? []) await stopTree(Number(pid));
    }
    for (const name of left) await this.remove(join(root, name));
    this.root = root;
  }

  private async remove(folder: string): Promise<void> {
    // A virus scanner may hold a file for a moment. What stays is deleted at the next start.
    await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }).catch(() => undefined);
  }

  /** Takes a place first and then reads the project, so that no more than two are ever in memory. */
  async add(read: () => Promise<Uint8Array>): Promise<string> {
    if (!(await this.there())) throw new Refused(503, 'no-slicer');
    if ([...this.jobs.values()].filter((j) => !j.ended).length >= this.limits.jobs) throw new Refused(429, 'busy');
    const job: Job = { id: randomBytes(16).toString('hex'), state: 'waiting', of: 0, plates: [], stop: new AbortController(), ended: false };
    this.jobs.set(job.id, job);
    let project: Uint8Array;
    try {
      project = await read();
    } catch (e) {
      this.jobs.delete(job.id);
      throw e;
    }
    this.queue = this.queue.then(() => this.run(job, project));
    // Old ones are forgotten.
    for (const [id, j] of this.jobs) if (this.jobs.size > 20 && j.ended && this.kept?.job !== j) this.jobs.delete(id);
    return job.id;
  }

  private job(id: string): Job {
    const job = /^[0-9a-f]{32}$/.test(id) ? this.jobs.get(id) : undefined;
    if (!job) throw new Refused(404, 'not-here');
    return job;
  }

  progress(id: string): Progress {
    const { state, why, of, plates } = this.job(id);
    return { state, ...(why && { why }), of, plates };
  }

  /** The G-code of a plate, as a file of the slicer's own and nothing else. */
  async plate(id: string, plate: string): Promise<{ file: string; bytes: number }> {
    const job = this.job(id), known = /^[1-9]\d?$/.test(plate) && job.state === 'done' && job.plates.find((p) => p.plate === Number(plate));
    if (!known) throw new Refused(404, 'not-here');
    return { file: join(this.root, job.id, 'out', `plate_${known.plate}.gcode`), bytes: known.bytes };
  }

  /** Stops a job, or throws its result away when it is ready. */
  async stop(id: string): Promise<Progress> {
    const job = this.job(id);
    if (this.kept?.job === job) await this.forget();
    else if (!job.ended) {
      job.state = 'stopped';
      job.plates = [];
      job.stop.abort();
    }
    return this.progress(id);
  }

  /** The result that is kept. */
  private async forget(): Promise<void> {
    const was = this.kept;
    if (!was) return;
    this.kept = null;
    clearTimeout(was.timer);
    was.job.state = 'stopped';
    was.job.plates = [];
    await this.remove(join(this.root, was.job.id));
  }

  /** For the end of the server: nothing goes on running, and nothing stays. */
  async close(): Promise<void> {
    for (const job of this.jobs.values()) if (!job.ended) { job.state = 'stopped'; job.stop.abort(); }
    await this.queue;
    await this.forget();
  }

  private async run(job: Job, project: Uint8Array): Promise<void> {
    const folder = join(this.root, job.id);
    try {
      if (!this.root) throw new Ended('failed');
      if (job.stop.signal.aborted) return;
      job.state = 'slicing';
      // Only one result at a time takes room on the disk.
      await this.forget();
      const checked = await checkInThread(project, this.settings, this.limits, job.stop.signal);
      job.of = checked.plates;
      for (const f of [folder, join(folder, 'out'), join(folder, 'data'), join(folder, 'tmp')]) await mkdir(f, { mode: 0o700 });
      await writeFile(join(folder, 'in.3mf'), checked.project, { flag: 'wx' });
      await this.slice(job, folder);
      if (job.stop.signal.aborted) return;
      job.state = 'done';
      const timer = setTimeout(() => void this.forget(), this.limits.keepMs);
      timer.unref();
      this.kept = { job, timer };
    } catch (e) {
      if (job.stop.signal.aborted) return;
      job.state = 'failed';
      job.why = e instanceof Ended ? e.why : 'failed';
      job.plates = [];
    } finally {
      if (job.state !== 'done') { job.plates = []; await this.remove(folder); }
      job.ended = true;
    }
  }

  private async slice(job: Job, folder: string): Promise<void> {
    const out = join(folder, 'out'), tmp = join(folder, 'tmp'), { limits } = this;
    // No shell. Fixed words, and only paths made here. Its settings (`--datadir`) and its temporary files are not those of the owner's own
    // Bambu Studio. Of our surroundings it gets none of the settings of this server; node itself adds a few that Windows needs, such as the
    // name of the user. It finds other programs and libraries only beside itself and in Windows.
    const child = spawn(this.parts.program, [...(this.parts.before ?? []), '--datadir', join(folder, 'data'), '--outputdir', out, '--slice', '0', join(folder, 'in.3mf')], {
      cwd: folder, shell: false, windowsHide: true, stdio: 'ignore', detached: process.platform !== 'win32', env: { SystemRoot: process.env.SystemRoot, PATH: process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32') : '/usr/bin:/bin', TEMP: tmp, TMP: tmp, TMPDIR: tmp },
    });
    let why: Why | null = null;
    const ended = new Promise<number | null>((done) => { child.once('error', () => done(-1)).once('exit', (code) => done(code)); });
    const stop = (because: Why) => { why ??= because; if (child.pid !== undefined && child.exitCode === null) void stopTree(child.pid); };
    const timer = setTimeout(() => stop('too-long'), limits.sliceMs), onStop = () => stop('failed');
    job.stop.signal.addEventListener('abort', onStop, { once: true });
    if (job.stop.signal.aborted) onStop();
    if (child.pid !== undefined) watchMemory(child.pid, limits.memory, stop);
    let watching = false, turn = 0;
    const watch = setInterval(() => {
      // It did not go: once more, every five seconds. No other job starts before it has gone.
      if (why && ++turn % 10 === 0) stop(why);
      if (watching) return;
      watching = true;
      void this.written(folder).then(({ total, plates, largest }) => {
        if (total > limits.folder || largest > limits.plate) stop('too-big');
        if (job.state === 'slicing') job.plates = plates;
      }).catch(() => undefined).finally(() => { watching = false; });
    }, 500);
    let code: number | null;
    try {
      code = await ended;
    } finally {
      clearTimeout(timer);
      clearInterval(watch);
      job.stop.signal.removeEventListener('abort', onStop);
    }
    if (why) throw new Ended(why);
    const { plates, largest } = await this.written(folder);
    if (code !== 0 || !plates.length) throw new Ended('not-sliced');
    if (largest > limits.plate) throw new Ended('too-big');
    const said = join(out, 'result.json'), info = await lstat(said).catch(() => null), warned = info?.isFile() && info.size <= MOST_RESULT ? warnedOf(await readFile(said, 'utf8').catch(() => '')) : new Map<number, Warned[]>();
    job.plates = plates.map((p) => ({ ...p, ...(warned.has(p.plate) && { words: warned.get(p.plate)! }) }));
  }

  /** What the program has written: plain files only, by the names it gives to plates. */
  private async written(folder: string): Promise<{ total: number; largest: number; plates: Progress['plates'] }> {
    let total = 0, largest = 0;
    const plates: Progress['plates'] = [];
    for (const e of await readdir(folder, { recursive: true, withFileTypes: true })) {
      if (!e.isFile()) continue;
      const bytes = (await lstat(join(e.parentPath, e.name)).catch(() => null))?.size ?? 0, plate = e.parentPath === join(folder, 'out') ? /^plate_([1-9]\d?)\.gcode$/.exec(e.name)?.[1] : undefined;
      total += bytes;
      if (e.parentPath === join(folder, 'out')) largest = Math.max(largest, bytes);
      if (plate && bytes) plates.push({ plate: Number(plate), bytes });
    }
    return { total, largest, plates: plates.sort((a, b) => a.plate - b.plate) };
  }
}

export interface SlicerSettings extends Owner { program: string }
export const PROGRAM = 'C:\\Program Files\\Bambu Studio\\bambu-studio.exe';

/** Null when it is off. Throws (without the values) when it is only half set, or set in a way that would not be safe. */
export function slicerSettings(env: Record<string, string | undefined>): SlicerSettings | null {
  const set = ownerSettings(env, 'CHARM_SLICER', 'CHARM_SLICER');
  if (!set) return null;
  const own = set.main !== 'on';
  if (own && (!/^[A-Za-z]:[\\/]/.test(set.main) || win32.basename(set.main).toLowerCase() !== 'bambu-studio.exe')) throw new Error('CHARM_SLICER must be "on" or the full path of bambu-studio.exe');
  return { program: own ? set.main : PROGRAM, login: set.login, site: set.site };
}

export interface SlicerRequests {
  isOwner: OwnerOnly['isOwner'];
  there(): Promise<boolean>;
  answer(req: IncomingMessage, res: ServerResponse, path: string): Promise<void>;
  close(): Promise<void>;
}

export function slicerRequests(owner: Owner, parts: SlicerParts): SlicerRequests {
  const slicer = new Slicer(parts), limits = parts.limits ?? LIMITS, who = ownerOnly(owner, 'x-charm-slicer', limits.requestsPerMinute);

  const work = async (req: IncomingMessage, path: string): Promise<[code: number, said: object] | { file: string; bytes: number }> => {
    who.check(req);
    const [id, what, ...more] = path.split('/').slice(2);
    if (req.method === 'POST' && path === SLICER_PATH) {
      if (req.headers['content-type'] !== 'model/3mf' || req.headers['content-encoding']) throw new Refused(415, 'not-allowed');
      if (Number(req.headers['content-length'] ?? 0) > limits.file) throw new Refused(413, 'too-big');
      return [202, { job: await slicer.add(() => wholeBody(req, limits.file)).catch(async (e: unknown) => { if (e instanceof Refused && e.code !== 413) await letPast(req, limits.file); throw e; }) }];
    }
    if (req.method === 'POST' && what === 'stop' && !more.length) return [200, await slicer.stop(id!)];
    if (req.method !== 'GET' && req.method !== 'POST') throw new Refused(405, 'not-allowed');
    if (req.method === 'GET' && id && !more.length) return what === undefined ? [200, slicer.progress(id)] : slicer.plate(id, what);
    throw new Refused(404, 'not-here');
  };

  return {
    isOwner: who.isOwner,
    there: () => slicer.there(),
    close: () => slicer.close(),
    async answer(req, res, path) {
      let code = 500, said: object = { error: 'failed' };
      try {
        const answer = await work(req, path);
        if ('file' in answer) {
          if (res.destroyed) return;
          const from = createReadStream(answer.file, { end: Math.max(0, answer.bytes - 1) });
          await new Promise((done, fail) => { from.once('open', done).once('error', fail); });
          res.writeHead(200, { ...dataOnly('application/octet-stream', 'plate.bin', req), 'Content-Length': answer.bytes });
          return await pipeline(from, res).catch(() => { res.destroy(); });
        }
        [code, said] = answer;
      } catch (e) {
        if (e instanceof Refused) [code, said] = [e.code, { error: e.word }];
      }
      if (res.destroyed) return;
      res.writeHead(code, dataOnly('application/json; charset=utf-8', 'slicer.json', req));
      // A body that was refused is not read to its end.
      res.end(JSON.stringify(said), () => { if (!req.complete) req.destroy(); });
    },
  };
}
