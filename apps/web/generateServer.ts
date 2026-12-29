import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Connect } from 'vite';
import { generateDefaults } from '@charm-studio/defaults/generate';
import { askRental, Busy, countedRental, dropRental, endRental, forgetJob, giveRental, locked, overRentals, readRentals, wantRental, withdrawAsks, type Rental } from '../../tools/image-to-3d.mjs';
import { readJson } from './mcpBridge.ts';
import { codexCommand } from './redrawServer.ts';
import { rentedFor, secondsLeft, spentUsd } from './src/generate/money.ts';
import { drawWishes, figureSchema, lookFirst, modelCheck, modelSchema, readFigure, readWishes, SIDES, wishesCheck, wishesSchema, type Side } from './src/generate/wishes.ts';

/**
 * What the Generate page asks of this computer (W-74): the graphics computer that was started for it, and the pictures changed by the user's
 * own Codex. The page never sees the address or the token of the graphics computer. Nothing here can start one: that is done over the
 * owner's MCP connection, after the price was approved. What can be done here is use it, keep its limit and have it removed.
 */
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JOB = /^[a-f0-9]{32}$/;
/** Nobody's job: asking for it is answered by our worker alone, and does not count as use. */
const NO_JOB = '0'.repeat(32);
const KINDS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg' };
/** Something to tell the person, with the number of the answer. */
class Say extends Error { constructor(message: string, readonly code = 400) { super(message); } }

/** The last graphics computer that `tools/image-to-3d.mjs` keeps a record of and that is not known to be gone. */
const connected = (): Rental | null => readRentals().rentals[0] ?? null;
/**
 * The one that is meant: by its own name, by when it was started, or as the one of a run. Said by a run it is never one that was rented for another
 * run; one without a number only when that run knows it by name. Nothing said is none.
 */
const meant = ({ id, startedAt, run }: Record<string, unknown>): Rental | null => (id || startedAt || run ? readRentals().rentals.find((c) => (id ? c.id === id : startedAt ? c.startedAt === startedAt : c.run === run) && (!run || c.run === run || (c.run === null && !!(id || startedAt)))) ?? null : null);
const ask = async (c: Rental, path: string, body?: object, ms = 15_000): Promise<Response> => fetch(new URL(path, c.url ?? undefined), {
  redirect: 'error', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(ms), headers: { Authorization: 'Bearer ' + c.token, ...(body && { 'Content-Type': 'application/json' }) },
  ...(body && { method: 'POST', body: JSON.stringify(body) }),
});
type Health = { state: 'ready' | 'loading' | 'away' | 'refused'; model?: string };
async function healthOf(c: Rental): Promise<Health> {
  try {
    const r = await ask(c, '/health');
    if (r.status === 401) return { state: 'refused' };
    if (!r.ok) return { state: 'away' };
    const h = await r.json();
    return { state: h.loaded ? 'ready' : 'loading', ...(typeof h.model === 'string' && { model: h.model }) };
  } catch { return { state: 'away' }; }
}
/** What the page is told. `run`: the one it was rented for. `connected`: false while it is not known whether it was created. `older`: when another one was started that is not known to be gone either. */
const facts = (c: Rental) => ({ id: c.id, run: c.run, connected: !!c.url, gpu: c.gpu, pricePerHour: c.pricePerHour, startedAt: c.startedAt, stopAt: c.stopAt, spentUsd: spentUsd(c, Date.now()), older: readRentals().rentals.find((r) => r.id !== c.id)?.startedAt ?? null });
/** For a run: `over`, the ones that somebody has seen to be gone and that it has not counted yet. */
const past = (run: unknown) => { const { over, unsure } = run ? overRentals(String(run)) : { over: [], unsure: false }; return { ...(over.length && { over }), unsure: unsure || readRentals().unsure }; };
/** How long it may still run for this limit. Never longer than what it was rented for, nor than the time it was rented for. */
const lasts = (c: Rental, limitUsd: unknown): number => Math.min(86400, rentedFor(c, Date.now()), secondsLeft(c, Math.min(Number(limitUsd), c.limitUsd ?? Infinity), Date.now()));
/** Its own limit can only be moved earlier, unless `more`: the owner has named a new amount. */
const tell = (c: Rental, seconds: number, more: unknown): Promise<Response> => ask(c, '/until', { seconds: Math.floor(seconds), ...(more === true && { more }) });

type Pictures = Partial<Record<Side, Buffer>>;
type Given = Partial<Record<Side, { data: Buffer; kind: string }>>;
const whyNot = (err: string): string | null => (/usage limit|rate limit|quota/i.test(err) ? 'The ChatGPT allowance is used up for now.' : /log ?in|auth/i.test(err) ? 'Codex is not signed in on this computer.' : null);
interface Drawing { child: ChildProcess | null; stopped: boolean; began: number; ended: number; done?: object; error?: string }

export function generateBridge(secret: string, local: (req: IncomingMessage) => boolean): Connect.NextHandleFunction {
  const drawings = new Map<string, Drawing>();

  function codex(d: Drawing, dir: string, args: string[], prompt: string): Promise<{ code: number | null; err: string }> {
    const cli = codexCommand();
    if (!cli) throw new Say('Codex is not installed on this computer.', 503);
    if (d.stopped) return Promise.resolve({ code: -1, err: '' });
    return new Promise((done) => {
      const child = spawn(cli.command, [...cli.args, 'exec', '--skip-git-repo-check', '-C', dir, ...args, '-'], { cwd: dir, stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
      let err = '';
      d.child = child;
      child.stderr!.on('data', (x) => { err = (err + x).slice(-2000); });
      const timer = setTimeout(() => child.kill(), generateDefaults.wishStepMinutes * 60_000), end = (code: number | null) => { clearTimeout(timer); d.child = null; done({ code, err }); };
      child.on('close', end);
      child.on('error', () => end(-1));
      child.stdin!.on('error', () => undefined);
      child.stdin!.end(prompt);
    });
  }
  /** Each picture is drawn again with the wishes, then all are looked at beside the ones they came from. One that does not fit is left out, and all of them when the front does not. */
  async function draw(d: Drawing, given: Given, wishes: string[]): Promise<void> {
    const dir = await mkdtemp(join(tmpdir(), 'charm-generate-'));
    try {
      const sides = SIDES.filter((s) => given[s]), names: string[] = [], made: Pictures = {};
      for (const s of sides) { const name = `${s}.${given[s]!.kind}`; names.push(name); await writeFile(join(dir, name), given[s]!.data); }
      for (const [i, s] of sides.entries()) {
        const r = await codex(d, dir, ['-s', 'workspace-write', '-i', names[i]!, ...(i && made.front ? ['-i', 'new-front.png'] : [])], drawWishes(s, wishes, !!i));
        if (d.stopped) return;
        const file = join(dir, `new-${s}.png`), png = existsSync(file) ? await readFile(file) : null;
        if (r.code !== 0 || !png || !PNG.every((b, k) => png[k] === b)) {
          if (s === 'front') throw new Say(whyNot(r.err) ?? 'The pictures could not be changed.');
          continue;
        }
        made[s] = png;
      }
      const now = sides.filter((s) => made[s]);
      await writeFile(join(dir, 'schema.json'), JSON.stringify(wishesSchema));
      await codex(d, dir, ['-s', 'read-only', '--output-schema', 'schema.json', '-o', 'check.json', ...now.flatMap((s) => ['-i', names[sides.indexOf(s)]!, '-i', `new-${s}.png`])], wishesCheck(now, wishes));
      if (d.stopped) return;
      const found = readWishes(await readFile(join(dir, 'check.json'), 'utf8').catch(() => ''), now, wishes.length), fits = found?.fits.includes('front') ? found.fits : [];
      d.done = { pictures: Object.fromEntries(fits.map((s) => [s, made[s]!.toString('base64')])), wishes: wishes.map((_, i) => !!fits.length && !!found?.done[i]), unsure: found?.unsure ?? [] };
    } catch (e) {
      d.error = e instanceof Say ? e.message : 'The pictures could not be changed.';
    } finally {
      d.ended = Date.now();
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  /** The pictures are looked at before anything is rented. Nothing is drawn. */
  async function describe(d: Drawing, given: Given): Promise<void> {
    const dir = await mkdtemp(join(tmpdir(), 'charm-generate-'));
    try {
      const sides = SIDES.filter((s) => given[s]), names = sides.map((s) => `${s}.${given[s]!.kind}`);
      for (const [i, s] of sides.entries()) await writeFile(join(dir, names[i]!), given[s]!.data);
      await writeFile(join(dir, 'schema.json'), JSON.stringify(figureSchema));
      const { err } = await codex(d, dir, ['-s', 'read-only', '--output-schema', 'schema.json', '-o', 'check.json', ...names.flatMap((n) => ['-i', n])], lookFirst(sides));
      if (d.stopped) return;
      const figure = readFigure(await readFile(join(dir, 'check.json'), 'utf8').catch(() => ''), sides);
      if (!figure) throw new Say(whyNot(err) ?? 'ChatGPT could not say anything about them.');
      d.done = { figure };
    } catch (e) {
      d.error = e instanceof Say ? e.message : 'They could not be looked at.';
    } finally {
      d.ended = Date.now();
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  /** The finished model is looked at beside the pictures it was made from. Nothing is drawn. */
  async function lookAt(d: Drawing, given: Given, model: Given, wishes: string[], parts: string[]): Promise<void> {
    const dir = await mkdtemp(join(tmpdir(), 'charm-generate-'));
    try {
      const names: string[] = [];
      for (const [of, all] of [['', given], ['model-', model]] as const) for (const s of SIDES) if (all[s]) { names.push(`${of}${s}.${all[s].kind}`); await writeFile(join(dir, names.at(-1)!), all[s].data); }
      await writeFile(join(dir, 'schema.json'), JSON.stringify(modelSchema));
      const { err } = await codex(d, dir, ['-s', 'read-only', '--output-schema', 'schema.json', '-o', 'check.json', ...names.flatMap((n) => ['-i', n])], modelCheck(SIDES.filter((s) => given[s]), SIDES.filter((s) => model[s]), wishes, parts));
      if (d.stopped) return;
      const found = readWishes(await readFile(join(dir, 'check.json'), 'utf8').catch(() => ''), [], wishes.length, parts.length);
      if (!found) throw new Say(whyNot(err) ?? 'ChatGPT could not say anything about the model.');
      d.done = { wishes: found.done, unsure: found.unsure, ...(found.parts && { parts: found.parts }) };
    } catch (e) {
      d.error = e instanceof Say ? e.message : 'The model could not be looked at.';
    } finally {
      d.ended = Date.now();
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
  /** Checks what is asked of Codex and begins it, one at a time. The page gives its number, so that it can stop it before this was answered; asked again with the same one it is begun once. */
  function begin(given: unknown, work: (d: Drawing) => Promise<void>): { drawing: string } {
    const id = String(given);
    if (!JOB.test(id)) throw new Say('Unknown request.');
    if (drawings.has(id)) return { drawing: id };
    for (const [id, d] of drawings) if (d.ended && Date.now() - d.ended > 600_000) drawings.delete(id);
    if ([...drawings.values()].some((d) => !d.ended)) throw new Say('ChatGPT is busy with other pictures.', 409);
    if (!codexCommand()) throw new Say('Codex is not installed on this computer.', 503);
    const d: Drawing = { child: null, stopped: false, began: Date.now(), ended: 0 };
    drawings.set(id, d);
    void work(d);
    return { drawing: id };
  }

  const lines = (v: unknown, most: number, letters: number, what: string): string[] => {
    if (!Array.isArray(v) || v.length > most || v.some((w) => typeof w !== 'string' || !w.trim() || w.length > letters)) throw new Say(`Check the ${what}.`);
    return v as string[];
  };
  const wishList = (v: unknown): string[] => lines(v, generateDefaults.mostWishes, generateDefaults.wishLetters, 'wishes');
  const picture = (v: unknown): { data: Buffer; kind: string } => {
    const { data, type } = (v ?? {}) as { data?: unknown; type?: unknown }, kind = KINDS[String(type)], bytes = typeof data === 'string' ? Buffer.from(data, 'base64') : null;
    if (!kind || !bytes?.length || bytes.length > generateDefaults.pictureBytes) throw new Say('Check the pictures: PNG or JPEG, at most 15 MB each.');
    return { data: bytes, kind };
  };
  const pictures = (v: unknown): Given => {
    const of = Object.entries((v ?? {}) as object);
    if (!of.some(([s]) => s === 'front') || of.some(([s]) => !SIDES.includes(s as Side))) throw new Say('A picture of the front is needed.');
    return Object.fromEntries(of.map(([s, p]) => [s, picture(p)]));
  };

  const actions: Record<string, (data: Record<string, unknown>) => Promise<object | Uint8Array>> = {
    /** With a run: the computer of that run, and `other`: one that was rented for another one. `unsure`: there may be one, but its record cannot be read. */
    async status({ run }) {
      const told = async (c: Rental | null) => c && { ...facts(c), ...(await healthOf(c)) }, own = run ? meant({ run }) : connected();
      // Its run waits for it: taken up again it is wanted again.
      if (run && own) wantRental(own, true);
      return { wishes: !!codexCommand(), ...past(run), computer: await told(own), other: run && !own ? await told(connected()) : null };
    },
    /**
     * Whether a computer is on, asked again and again while nobody uses one. That does not count as use there, or it would never remove itself.
     * With a run only its own, which is told its limit as soon as it listens; without one whichever is on, and that is told nothing. `unsure`: there may be one, but its record cannot be read.
     */
    async on({ limitUsd, more, run }) {
      const c = run ? meant({ run }) : connected();
      if (!c) return { computer: null, ...past(run) };
      const r = await ask(c, `/jobs/${NO_JOB}`).catch(() => null), ours = r?.status === 404 && (await r.json().catch(() => null))?.error === 'no such job';
      const seconds = ours && run && limitUsd ? lasts(c, limitUsd) : -1;
      const told = seconds >= 0 && await tell(c, seconds, more).then((u) => u.ok, () => false);
      return { computer: { ...facts(c), state: ours ? 'on' : r?.status === 401 ? 'refused' : 'away', told }, ...past(run) };
    },
    /** The number of the request for a computer for this run, for the owner to say yes to. It can be used once (tools/image-to-3d.mjs). Null: there is one already. */
    async request({ run, limitUsd }) {
      return { approval: askRental(String(run), Number(limitUsd)) };
    },
    /** The run is taken off the list: a yes to what it asked for does not count any more. */
    async withdraw({ run }) {
      locked(() => withdrawAsks([String(run)]));
      return {};
    },
    /** The run has it on its receipt: nothing has to be left for it any more. */
    async counted({ id, run }) {
      countedRental(String(id), String(run));
      return {};
    },
    /** The records of the computers that were rented for the runs `from` name the run `to` instead, on the word of the device that has all of them. */
    async give({ from, to }) {
      const of = Array.isArray(from) ? from : [];
      locked(() => {
        withdrawAsks(of.map(String));
        for (const c of readRentals().rentals) if (c.run && of.includes(c.run)) giveRental(c, String(to));
      });
      return {};
    },
    /** Tells the computer when its money is used up, before anything is sent to it. */
    async limit({ limitUsd, more, id, run }) {
      const c = run ? meant({ id, run }) : null;
      if (!c) throw new Say('No graphics computer is connected.', 409);
      if (c.pricePerHour === null) throw new Say('The price of the graphics computer is not known, so your limit could not be kept. It has to be removed.', 409);
      const seconds = lasts(c, limitUsd);
      if (!(seconds >= 0)) throw new Say('The limit is reached.', 409);
      const r = await tell(c, seconds, more);
      if (!r.ok) throw new Say('The graphics computer cannot keep a limit by itself: it runs an older version. Have it started again.', 409);
      return { seconds };
    },
    /** `key`: the same one again gives the same model, when the answer was lost on its way. */
    async start({ pictures: given, heightMm, key, id: of, run }) {
      const c = run ? meant({ id: of, run }) : null, { front, ...views } = pictures(given);
      if (!c) throw new Say('No graphics computer is connected.', 409);
      const r = await ask(c, '/jobs', { image: front!.data.toString('base64'), options: { heightMm: Math.min(500, Math.max(5, Number(heightMm) || 60)) }, ...(Object.keys(views).length && { views: Object.fromEntries(Object.entries(views).map(([s, p]) => [s, p.data.toString('base64')])) }), ...(JOB.test(String(key)) && { key }) }, 120_000);
      const { id, error } = await r.json();
      if (r.status !== 202 || !JOB.test(id)) throw new Say(typeof error === 'string' ? error : 'The graphics computer did not take the pictures.');
      return { job: id };
    },
    async check({ job, id, run }) {
      const c = meant({ id, run });
      if (!c || !JOB.test(String(job))) return { state: 'gone' };
      const r = await ask(c, `/jobs/${job}`).catch(() => null);
      if (r?.status === 404) return { state: (await r.json().catch(() => null))?.error === 'no such job' ? 'gone' : 'away', ...facts(c) };
      if (!r?.ok) return { state: 'away', ...facts(c) };
      const { status, seconds, error, info } = await r.json();
      return { state: status, ...facts(c), ...(seconds !== undefined && { seconds }), ...(error && { error: String(error) }), ...(info && { info }) };
    },
    async model({ job, id, run }) {
      const c = meant({ id, run });
      if (!c || !JOB.test(String(job))) throw new Say('The model is no longer on the graphics computer.', 409);
      const r = await ask(c, `/jobs/${job}/model.glb`, undefined, 15 * 60_000), glb = r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
      if (!glb || new TextDecoder().decode(glb.subarray(0, 4)) !== 'glTF') throw new Say('The model could not be fetched.', 502);
      return glb;
    },
    /** The model is stored in the app: the computer may forget it. */
    async drop({ job, id, run }) {
      const c = meant({ id, run });
      return { dropped: !!c?.url && JOB.test(String(job)) && await forgetJob({ url: c.url, token: c.token }, job as string).catch(() => false) };
    },
    /**
     * Has the computer removed that is meant: by a run its own, by the person the one that is named. `gone` only when RunPod said yes to that: one that is silent may still be running and cost money.
     * Only its own record goes: another one may have been connected while this one was asked.
     */
    async remove(which) {
      // By a run: what it had asked for does not count any more, before it is looked whether there is one.
      let c = meant(which);
      if (which['run']) try {
        c = locked(() => {
          withdrawAsks([String(which['run'])]);
          const now = meant(which);
          // One that is only being started cannot be asked yet: who starts it is told.
          if (now && !now.url) wantRental(now, false);
          return now;
        });
      } catch (e) {
        // That there is none has to be sure; one that is there goes in any case.
        if (!(e instanceof Busy) || !c?.url) throw e;
      }
      if (!c) { const { unsure, ...over } = past(which['run']); return { gone: !unsure, computer: null, ...over }; }
      const gone = await ask(c, '/remove', {}, 90_000).then(async (r) => r.ok && (await r.json()).removed === true).catch(() => false), computer = facts(c);
      // Its own run counts it with this answer; for the run of another device a word is left.
      if (gone) if (which['run']) dropRental(c); else endRental(c);
      return { gone, computer };
    },
    /** The person has looked in RunPod: the computer that was started then is no longer there. One that answers is. `ran` false: it was never created. */
    async forget({ startedAt, ran }) {
      const c = startedAt ? meant({ startedAt }) : null;
      if (!c) return { forgotten: true };
      if ((await healthOf(c)).state !== 'away') throw new Say('This computer still answers, so it is still running.', 409);
      endRental(c, ran !== false);
      return { forgotten: true };
    },
    async figure({ pictures: given, drawing }) {
      const all = pictures(given);
      return begin(drawing, (d) => describe(d, all));
    },
    async wishes({ pictures: given, wishes, drawing }) {
      const all = pictures(given), wanted = wishList(wishes);
      if (!wanted.length) throw new Say('Check the wishes.');
      return begin(drawing, (d) => draw(d, all, wanted));
    },
    /** `model`: pictures of the finished model from its sides. `parts`: what was seen in the pictures before. */
    async look({ pictures: given, model, wishes, parts, drawing }) {
      const { parts: most, letters } = generateDefaults.described, all = pictures(given), made = pictures(model), wanted = wishList(wishes), named = lines(parts ?? [], most, 2 * letters + 1, 'parts');
      return begin(drawing, (d) => lookAt(d, all, made, wanted, named));
    },
    async drawn({ drawing, stop }) {
      const d = drawings.get(String(drawing));
      if (!d) {
        // Stopped before it came here: it will not begin.
        if (stop === true && JOB.test(String(drawing))) drawings.set(String(drawing), { child: null, stopped: true, began: Date.now(), ended: Date.now() });
        return { state: 'gone' };
      }
      if (stop === true && !d.ended) { d.stopped = true; d.child?.kill(); }
      return d.error ? { state: 'failed', error: d.error } : d.done ? { state: 'done', ...d.done } : { state: d.stopped ? 'gone' : 'working' };
    },
  };

  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const end = (code: number, body: object) => { if (res.writableEnded) return; res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); };
    if (req.method !== 'POST' || !local(req) || req.headers.authorization !== 'Bearer ' + secret || req.headers['content-type'] !== 'application/json') return end(403, {});
    try {
      const data = await readJson(req, 2 * SIDES.length * generateDefaults.pictureBytes * 1.4), run = data && Object.hasOwn(actions, String(data['action'])) ? actions[String(data['action'])] : null;
      if (!data) return end(413, { error: 'The pictures are too large.' });
      if (!run) return end(400, { error: 'Unknown request.' });
      const out = await run(data);
      if (!(out instanceof Uint8Array)) return end(200, out);
      res.setHeader('Content-Type', 'application/octet-stream');
      res.end(out);
    } catch (e) {
      end(e instanceof Say ? e.code : 502, { error: e instanceof Say || e instanceof Busy ? e.message : 'The graphics computer did not answer.' });
    }
  };
}
