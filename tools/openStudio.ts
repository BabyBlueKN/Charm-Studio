/**
 * "Open on the computer" on the Print page (W-85, docs/design/PRINTER_LINK.md): puts a project into one folder of this PC and opens it in the
 * Bambu Studio that is installed here, also when the page is on a phone. Printing starts there, by a person. Off unless it is switched on
 * (docs/DEPLOYMENT.md), and then only for the owner.
 *
 * A request names no folder, program or option; the name of the file is cleaned. The program gets what was read and written anew
 * (slicerProject.ts), never the file that was sent. Nothing is overwritten or deleted, nothing is logged, and no answer holds a path.
 */
import { spawn } from 'node:child_process';
import { lstat, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dataOnly, ownerOnly, ownerSettings, Refused, type Owner, type OwnerOnly } from './ownerOnly';
import { checkInThread, Ended, knownSettings, letPast, LIMITS as SLICER, wholeBody, type Limits as SlicerLimits } from './slicer';

export const STUDIO_PATH = '/__charm_studio';
/** Each opens a window on the computer, so not many. */
export const LIMITS = { file: SLICER.file, project: SLICER.project, checkMs: SLICER.checkMs, requestsPerMinute: 12 };
type Limits = Pick<SlicerLimits, 'file' | 'project' | 'checkMs' | 'requestsPerMinute'>;

export interface StudioSettings extends Owner { folder: string }
/** Null when it is off. Throws (without the values) when it is only half set, or set in a way that would not be safe. */
export function studioSettings(env: Record<string, string | undefined>, repository = resolve(fileURLToPath(import.meta.url), '../..')): StudioSettings | null {
  const set = ownerSettings(env, 'CHARM_OPEN', 'CHARM_OPEN');
  if (!set) return null;
  if (!isAbsolute(set.main)) throw new Error('CHARM_OPEN must be the full path of the folder for the files');
  const inside = relative(repository, set.main);
  if (!inside.startsWith('..') && !isAbsolute(inside)) throw new Error('the folder for the files may not be in the folder of the app');
  return { folder: resolve(set.main), login: set.login, site: set.site };
}

/** A plain name for a file: letters, digits and a few signs, never a path, an option or a name that Windows keeps for itself. */
export function fileName(sent: unknown): string {
  let said = '';
  try { said = decodeURIComponent(typeof sent === 'string' ? sent.slice(0, 1000) : ''); } catch { /* no name */ }
  const name = said.normalize('NFC').replace(/\.3mf$/i, '').replace(/[^\p{L}\p{M}\p{N} _().,+-]/gu, ' ').replace(/\s+/g, ' ').replace(/^[ .-]+/, '').slice(0, 80).replace(/[ .]+$/, '');
  return !name || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name) ? 'Charm Studio print' : name;
}

/** Puts it into the folder by a name that is not there yet. */
async function put(folder: string, name: string, bytes: Uint8Array): Promise<string> {
  for (let k = 1; k < 1000; k++) {
    const file = join(folder, `${name}${k > 1 ? ` (${k})` : ''}.3mf`);
    try {
      await writeFile(file, bytes, { flag: 'wx' });
      return file;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    }
  }
  throw new Error('no name left');
}

export interface StudioParts { program: string; /** Only for tests: words before the file. */ before?: string[]; limits?: Limits }
export interface StudioRequests { isOwner: OwnerOnly['isOwner']; there(): Promise<boolean>; answer(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> }

export function studioRequests(settings: StudioSettings, parts: StudioParts): StudioRequests {
  const limits = parts.limits ?? LIMITS, who = ownerOnly(settings, 'x-charm-studio', limits.requestsPerMinute), known = knownSettings();
  let working = false;
  const there = async (): Promise<boolean> => {
    const [program, folder] = await Promise.all([parts.program, settings.folder].map((p) => lstat(p).catch(() => null)));
    return !!program?.isFile() && !!folder?.isDirectory();
  };
  /** The owner's own window, with the owner's own settings: it goes on when this server ends. It gets none of the settings of this server. */
  const open = (file: string): Promise<void> => new Promise((done, fail) => {
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^charm_/i.test(k)));
    const child = spawn(parts.program, [...(parts.before ?? []), file], { cwd: settings.folder, shell: false, stdio: 'ignore', detached: true, env });
    child.once('spawn', () => done()).once('error', fail);
    child.unref();
  });
  const work = async (req: IncomingMessage, path: string): Promise<void> => {
    who.check(req);
    if (path !== STUDIO_PATH) throw new Refused(404, 'not-here');
    if (req.method !== 'POST') throw new Refused(405, 'not-allowed');
    if (req.headers['content-type'] !== 'model/3mf' || req.headers['content-encoding']) throw new Refused(415, 'not-allowed');
    if (Number(req.headers['content-length'] ?? 0) > limits.file) throw new Refused(413, 'too-big');
    if (working) { await letPast(req, limits.file); throw new Refused(429, 'busy'); }
    working = true;
    try {
      if (!(await there())) { await letPast(req, limits.file); throw new Refused(503, 'no-studio'); }
      const { project } = await checkInThread(await wholeBody(req, limits.file), known, limits, new AbortController().signal);
      await open(await put(settings.folder, fileName(req.headers['x-charm-name']), project));
    } catch (e) {
      throw e instanceof Ended ? new Refused(422, e.why) : e;
    } finally {
      working = false;
    }
  };
  return {
    isOwner: who.isOwner,
    there,
    async answer(req, res, path) {
      let code = 200, said: object = { opened: true };
      try {
        await work(req, path);
      } catch (e) {
        [code, said] = e instanceof Refused ? [e.code, { error: e.word }] : [500, { error: 'failed' }];
      }
      if (res.destroyed) return;
      res.writeHead(code, dataOnly('application/json; charset=utf-8', 'studio.json', req));
      res.end(JSON.stringify(said), () => { if (!req.complete) req.destroy(); });
    },
  };
}
