/** Our own worker on a rented graphics computer (workers/image-to-3d). It is started over the owner's MCP connection, after the price was approved; here it is waited for, used, watched and removed. */
import { generateDefaults } from '@charm-studio/defaults/generate';
import { askHelper, asText, fetchFromHelper, helperThere, NO_HELPER } from './helper';
import { dollars, lasted, mostOf, rentedFor, secondsLeft, spentUsd } from './money';
import { usedUp } from './run';
import { Fault, LimitReached, noComputer, StillThere, Unanswered, type Run, type Service, type Work } from './types';
import { wholeHeight } from './size';
import { SIDES } from './wishes';

/** `run`: the one it was rented for, which alone uses it, tells it a limit and has it removed. `connected`: false while it is not known whether it was created. `older`: when another one was started that is not known to be gone either. */
interface Facts { id?: string; run?: string | null; connected?: boolean; gpu: string | null; pricePerHour: number | null; startedAt: string; stopAt?: string | null; spentUsd: number | null; older?: string | null }
export type Computer = Facts & { state: 'ready' | 'loading' | 'away' | 'refused' };
/** One of this run that somebody has seen to be gone. `ran`: whether it was ever created. It is told again until the run has counted it. */
export interface Over { id: string; startedAt: string; pricePerHour: number | null; stopAt: string | null; goneAt: string; ran: boolean }
interface Status { computer: Computer | null; other?: Computer | null; unsure?: boolean; over?: Over[] }
/** One that is on while nobody uses it. `told`: it took the limit just now. */
export type Found = Facts & { state: 'on' | 'away' | 'refused'; told: boolean };
const UNSURE = 'The record of the graphics computer cannot be read.';
/**
 * Asks for the one of this run, or without a run for whichever is on; that does not count as use. Only that of a run is told a limit, which moves it
 * earlier only, unless `more`: the person has named a new amount.
 */
export async function askOn(run: string | null, limitUsd: number | null, signal?: AbortSignal, more = false, over: (o: Over[]) => Promise<void> = async () => undefined): Promise<Found | null> {
  const { computer, unsure, over: past = [] } = await askHelper<{ computer: Found | null; unsure?: boolean; over?: Over[] }>('on', { ...(run && { run }), limitUsd, more }, signal);
  await over(past);
  if (unsure && !computer) throw new Unanswered(UNSURE);
  return computer;
}
type Checked = Partial<Facts> & { state: 'queued' | 'working' | 'done' | 'failed' | 'gone' | 'away'; error?: string; seconds?: number };
const { pollSeconds, usual, staleMinutes, silentMinutes, reserveSeconds, finishedReserveSeconds } = generateDefaults;

/** Notes that it is on and what it has cost. `heard`: it answered just now. */
async function note(work: Work, c: Facts, heard = false): Promise<void> {
  const { run } = work, same = run.computerOn && run.since === c.startedAt, now = work.now(), connected = c.connected !== false;
  if (same && c.spentUsd === run.spentUsd && connected === run.connected && !heard) return;
  // Another one than before: what became of that one is not known, so it stays named, and all that it can have cost counts.
  const was = run.computerOn && run.since && !same ? { line: mostOf(run, now), since: run.since } : null;
  const { atMost: _, ...line } = was?.line ?? { what: 'RunPod', seconds: 0, usd: null };
  await work.know({
    computerOn: true, spentUsd: c.spentUsd, since: c.startedAt, spentAt: now, computerId: c.id ?? null, heardAt: heard ? now : same ? run.heardAt ?? null : null, connected, pricePerHour: c.pricePerHour, stopAt: c.stopAt ?? null,
    ...(was && { earlier: was.since, costs: [...run.costs.filter((x) => !(x.stillOn && x.of === was.since)), { ...line, of: was.since, stillOn: true, ...(run.stopAt && { stopAt: run.stopAt }) }] }),
  });
}
/**
 * Notes what it has cost, and ends the run before it costs too much. `maybeDone`: nobody knows whether the model is finished meanwhile. That one, and one
 * that is known to be, is paid already, and the line may come back: so it is ended a little later, and still before the limit.
 */
async function watch(work: Work, c: Facts, heard = false, maybeDone = false): Promise<void> {
  // First it is noted that it is on: whatever comes next, the page can say so.
  await note(work, c, heard);
  const now = work.now(), reserve = maybeDone || work.run.held['finished'] ? finishedReserveSeconds : reserveSeconds;
  if (c.older && work.run.earlier !== c.older) await work.know({ earlier: c.older });
  if (c.pricePerHour === null) throw new Fault('The price of the graphics computer is not known, so your limit could not be kept. It is being removed.');
  if (secondsLeft(c, work.limitUsd, now, reserve) <= 0) throw new LimitReached(`Stopped to stay below your limit of ${dollars(work.run.ask.limitUsd)}.`);
  if (rentedFor(c, now, reserve) <= 0) throw new Fault('The time that the graphics computer was rented for is over, so it is being removed. Take the run up again with another one.');
}
/** There is no record of it any more: somebody has seen that it is gone, and nobody knows since when. So it counts with the most it can have cost. */
async function gone(work: Work): Promise<void> {
  const { run } = work, most = mostOf(run, work.now());
  if (run.computerOn) await work.know({ ...noComputer, costs: [...run.costs.filter((x) => !(x.stillOn && x.of === run.since)), ...(most ? [most] : [])] });
}
/**
 * Puts those on the receipt that somebody has seen to be gone, with the most they can have cost until then: also one that this run never heard of,
 * because its page was closed all the while. What the run had only guessed of them gives way to that. Told only once it is stored.
 */
async function settle(work: Work, over: readonly Over[]): Promise<void> {
  for (const { id, startedAt: of, pricePerHour, stopAt, goneAt, ran } of over) {
    const { run } = work, costs = run.costs.filter((c) => c.of !== of || c.passed || !(c.stillOn || c.atMost || c.usd === null));
    const most = ran && !costs.some((c) => c.of === of) ? mostOf({ since: of, spentAt: null, spentUsd: null, pricePerHour, stopAt }, Date.parse(goneAt)) : null;
    await work.know({ ...(run.computerOn && run.since === of && noComputer), ...(run.earlier === of && { earlier: null }), costs: [...costs, ...(most ? [most] : [])] });
    await askHelper('counted', { id, run: run.id }).catch(() => undefined);
  }
}
/** Asks again until there is an answer, for minutes: one lost answer is not a lost model. `meanwhile` runs before each new try. */
export async function answered<T>(work: Work, ask: () => Promise<T>, meanwhile: () => Promise<void> = async () => undefined): Promise<T> {
  for (const silent = work.now(); ;) {
    try { return await ask(); } catch (e) {
      if (!(e instanceof Unanswered)) throw e;
      if (work.now() - silent > silentMinutes * 60_000) throw new StillThere(`${e.message} Take the run up again when it is back.${work.run.computerOn ? ' The graphics computer may still be running.' : ''}`);
      await meanwhile();
      await work.pause(pollSeconds.computer);
    }
  }
}
/** Without an answer the money is counted on from what was known last. */
const countOn = (work: Work, c: Facts | null, maybeDone = false) => async (): Promise<void> => { if (c) await watch(work, { ...c, spentUsd: spentUsd(c, work.now()) }, false, maybeDone); };

/** The computer of the run as it was last heard of; in runs of before its price follows from what it had cost by then. */
function known({ since, spentAt, spentUsd: usd, pricePerHour, stopAt }: Run): Facts | null {
  const ms = since && spentAt ? spentAt - Date.parse(since) : 0, price = pricePerHour ?? (usd && ms > 0 ? (usd * 3_600_000) / ms : null);
  return since && price ? { gpu: null, startedAt: since, spentUsd: usd, pricePerHour: price, stopAt: stopAt ?? null } : null;
}
/** One that does not answer and was started long ago, or has answered before and is silent for minutes now, is not the one that is waited for: it may have removed itself. */
export const isOld = (c: Pick<Computer, 'startedAt'> & { state: string }, now: number, heardAt?: number | null): boolean => c.state === 'away' && (heardAt ? now - heardAt > silentMinutes * 60_000 : now - Date.parse(c.startedAt) > staleMinutes * 60_000);
/** When the run last heard of this one. */
const heardOf = (run: Run, c: Facts): number | null => (run.since === c.startedAt ? run.heardAt ?? null : null);

/** What the owner gives to Claude Code or Codex, which starts the computer over the RunPod connection. `leftUsd`: what is left of the amount, never more. `run`: the one it is for, which alone may use it. `approval`: the number of this request, which counts for one computer. */
export const computerRequest = (leftUsd: number, run: string, approval: string): string => `Start the graphics computer for Charm Studio's "Make a 3D model from pictures". Follow "The flow" in docs/research/IMAGE_TO_3D.md, steps 1 to 3, up to "connect"; the app does the rest.
It may cost at most ${floorCents(leftUsd)} in all. At the ${dollars(usual.pricePerHour)} an hour of ${usual.measured} that is at most ${lasted(Math.floor((60 * leftUsd) / usual.pricePerHour) * 60)}.
1. Read the price of now, with its disk. Tell me the graphics card, the price per hour, the most hours that ${floorCents(leftUsd)} last at that price, that amount, and the data center. Start nothing before I say yes to these here.
2. After my yes read the price again, right before the start. If it is higher, or the card or the data center is another one, ask me again.
3. Then: node tools/image-to-3d.mjs rent --price <dollars per hour> --limit ${floorCents(leftUsd).slice(1)} --gpu "<card>" --for ${run} --approval ${approval}. This number counts once: when it is refused, take the new request of the app and ask me again. Create it with the name, the end and the settings that this prints, and right after that: node tools/image-to-3d.mjs connect <pod id>
4. If the answer to the creation is lost, look for that name with list-pods before you try again. If it is there, connect it first, then have the app remove it: only so its cost is counted. If it is not there: node tools/image-to-3d.mjs forget <name> --ran yes, or --ran no when it surely never was. For another one take the new request of the app, which names what is left, and ask me again: my yes was for one.
When the app says that it is removed, check that with list-pods.`;
/** Never more than it is. */
const cents = (usd: number): number => Math.floor(usd * 100 + 1e-6) / 100, floorCents = (usd: number): string => `$${cents(usd).toFixed(2)}`;

/** For one that does not answer. */
export const earlierRequest = (startedAt: string): string => `Look with list-pods whether the graphics computer that was started for Charm Studio on ${startedAt} is still there. "node tools/image-to-3d.mjs rentals" gives its name.
Tell me what you find and what it costs, also when it is only stopped: a stopped one with a volume goes on costing money for that. If it is still there, ask me before you delete it, and check afterwards that it is gone. If "rentals" does not know whether its Pod was created and it is there, connect it first. If it is not there, tell me whether it ever ran.`;

export const ownComputer: Service = {
  id: 'own-computer',
  name: 'Rented graphics computer',
  about: 'Free models on a RunPod computer that is rented for this one run.',
  needs: 'pictures',
  takes: SIDES,
  sendsTo: ['RunPod'],
  cost: { usd: usual.usd, minutes: usual.minutes, how: `Measured on ${usual.measured} with an ${usual.gpu} at ${dollars(usual.pricePerHour)} an hour. Most of the time goes into getting the computer ready.` },
  terms: 'The models are TripoSG (MIT) and Hunyuan3D-2 (Tencent community license). The second is not licensed in the European Union, the United Kingdom and South Korea: do not use it there.',
  steps: ['figure', 'wishes', 'computer', 'model', 'end', 'form', 'split', 'check'],
  why: async () => ((await helperThere()) ? null : NO_HELPER),

  async look(work, told) {
    const c = await askOn(work.run.id, told ? null : work.limitUsd, work.signal, work.run.named, (o) => settle(work, o));
    if (!c) { await gone(work); return { on: false, told: null }; }
    const { run } = work, same = run.computerOn && run.since === c.startedAt;
    // One that says nothing may be gone. It is on the receipt all the same.
    if (isOld(c, work.now(), heardOf(run, c))) { await note(work, c); if (!same && run.earlier !== c.startedAt) await work.know({ earlier: c.startedAt }); }
    else if (c.state !== 'away' || !same) {
      if (c.state !== 'away' && run.earlier === c.startedAt) await work.know({ earlier: null });
      await watch(work, c, c.state !== 'away');
    }
    if (c.told && work.run.named) await work.know({ named: false });
    return { on: true, told: c.told || told === c.startedAt ? c.startedAt : null };
  },
  async computer(work) {
    let told = false, last: Facts | null = null;
    for (;;) {
      // `other`: one that was rented for another run. This one neither uses nor ends it.
      const { computer: c, other, over = [] }: Status = await answered(work, async () => {
        const s = await askHelper<Status>('status', { run: work.run.id }, work.signal);
        // A record that cannot be read is not "none": a second computer could be asked for beside the first.
        if (s.unsure && !s.computer) throw new Unanswered(UNSURE);
        return s;
      }, countOn(work, last));
      await settle(work, over);
      const silent = c ? isOld(c, work.now(), heardOf(work.run, c)) : !!other && isOld(other, work.now()), earlier = silent ? (c ?? other)!.startedAt : null;
      if (!c) { await gone(work); last = null; }
      else if (silent) await note(work, c);
      // An earlier one is named first: it may cost money, and a second one would hide it.
      if (earlier && work.run.earlier !== earlier) await work.know({ earlier });
      if (other && other.state !== 'away' && work.run.earlier === other.startedAt) await work.know({ earlier: null });
      if (!c || earlier) {
        const needs = work.run.earlier ? 'earlier' : other ? 'other' : 'computer';
        // One that is gone has cost something: what is left may be too little for another one, or not known.
        const no = needs === 'computer' ? usedUp(work.run) : null;
        if (no) throw new LimitReached(no);
        // The request has a number of its own, and only a yes to that one counts. None: a computer has just been rented, and is seen the next time.
        const approval = needs === 'computer' ? (await answered(work, () => askHelper<{ approval: string | null }>('request', { run: work.run.id, limitUsd: cents(work.limitUsd) }, work.signal))).approval : null;
        if (needs === 'computer' && !approval) { await work.pause(pollSeconds.computer); continue; }
        if (work.run.needs !== needs || (work.run.approval ?? null) !== approval) await work.know({ needs, approval });
        work.say(needs === 'earlier' ? 'Waiting until it is known what became of an earlier computer' : needs === 'other' ? 'Waiting until the computer of another model is gone' : 'Waiting for a graphics computer');
      } else {
        if (work.run.needs) await work.know({ needs: null, approval: null });
        last = c;
        await watch(work, c, c.state !== 'away');
        if (c.state === 'refused') throw new Fault('The graphics computer does not take the password it was given. It has to be started again.');
        // As soon as it can listen it is told when its money is used up: from then on the limit holds without this page.
        if (c.state !== 'away' && !told) { await answered(work, () => askHelper('limit', { limitUsd: work.limitUsd, more: work.run.named, id: c.id, run: work.run.id }, work.signal), countOn(work, c)); told = true; if (work.run.named) await work.know({ named: false }); }
        if (c.state === 'ready') return;
        work.say(c.connected === false ? 'Waiting until it is known which computer was started' : `Getting the computer ready, for ${lasted((work.now() - Date.parse(c.startedAt)) / 1000)} so far`);
      }
      await work.pause(pollSeconds.computer);
    }
  },
  async make(work) {
    let job = work.run.held['job'];
    if (!job) {
      const pictures: Record<string, { data: string; type: string }> = {};
      for (const s of SIDES) { const p = await work.picture(s); if (p) pictures[s] = { data: asText(p.data), type: p.type }; }
      work.say('Sending the pictures');
      // Kept before it is sent: when the answer is lost, the same key finds the same model.
      const key = work.run.held['key'] ?? crypto.randomUUID().replaceAll('-', '');
      await work.know({ held: { key } });
      ({ job } = await answered(work, () => askHelper<{ job: string }>('start', { id: work.run.computerId, run: work.run.id, pictures, key, heightMm: wholeHeight(work.run.ask) ?? work.run.ask.sizeMm }, work.signal)));
      await work.know({ held: { key, job } });
    }
    let silent = work.now(), last = known(work.run);
    for (;;) {
      // A lost answer is not a lost model: only silence for minutes is.
      const c = await askHelper<Checked>('check', { job, id: work.run.computerId, run: work.run.id }, work.signal).catch((e: unknown): Checked => { if (e instanceof Fault) return { state: 'away' }; throw e; });
      if (c.pricePerHour !== undefined) last = c as Facts;
      // One that is finished is fetched, whatever it has cost: it is paid already.
      if (c.state !== 'done') await countOn(work, last, c.state === 'away')();
      // Kept, so that a page that is opened again knows it too.
      else if (!work.run.held['finished']) await work.know({ held: { ...work.run.held, finished: 'yes' } });
      if (c.state === 'failed' || c.state === 'gone') {
        await work.know({ held: {} });
        throw new Fault(c.error ?? 'The graphics computer no longer has this model, perhaps because it was started anew.');
      }
      if (c.state === 'done') {
        work.say('Fetching the model');
        try {
          return { fileName: 'model.glb', data: await fetchFromHelper('model', { job, id: work.run.computerId, run: work.run.id }, work.signal) };
        } catch (e) {
          if (!(e instanceof Fault)) throw e;
          c.state = 'away';
          await countOn(work, last)();
        }
      }
      if (c.state !== 'away') { silent = work.now(); work.say(c.state === 'queued' ? 'Waiting for its turn' : 'Making the shape and its colors'); }
      else if (work.now() - silent > silentMinutes * 60_000) throw new StillThere('The graphics computer does not answer. The model may still be there: take the run up again, or have the computer removed.');
      await work.pause(pollSeconds.model);
    }
  },
  async stored(work) { await askHelper('drop', { job: work.run.held['job'], id: work.run.computerId, run: work.run.id }).catch(() => undefined); },
  async end(work) {
    work.say('Removing the computer');
    let tries = 0;
    for (;;) {
      try {
        // Only the one that was rented for this run.
        const { gone, computer: c, over = [] } = await askHelper<{ gone: boolean; computer: Facts | null; over?: Over[] }>('remove', { run: work.run.id, ...(work.run.computerOn && { id: work.run.computerId, startedAt: work.run.since }) });
        await settle(work, over);
        const { run } = work;
        if (!gone && !c) throw new Fault(UNSURE);
        if (gone && c && work.run.earlier === c.startedAt) await work.know({ earlier: null });
        // Somebody has seen before that it is gone, or the answer to an earlier try was lost.
        if (!c) return run.computerOn ? mostOf(run, work.now()) : null;
        if (!gone) await note(work, c);
        return { what: 'RunPod', of: c.startedAt, seconds: Math.max(0, (work.now() - Date.parse(c.startedAt)) / 1000), usd: c.spentUsd, ...(c.spentUsd === null && { unknown: true }), about: [c.gpu, c.pricePerHour !== null && `${dollars(c.pricePerHour)} an hour`].filter(Boolean).join(', '), ...(!gone && { stillOn: true, ...(c.stopAt && { stopAt: c.stopAt }) }) };
      } catch (e) {
        // The app's server may only be starting anew: giving up at once would leave the computer on.
        if (!(e instanceof Unanswered) || ++tries >= 6) throw e;
        await work.pause(pollSeconds.computer);
      }
    }
  },
  async forget(startedAt, ran) { await askHelper('forget', { startedAt, ran }); },
};
