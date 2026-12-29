/** Our own worker on a rented graphics computer (workers/image-to-3d). It is started over the owner's MCP connection, after the price was approved; here it is waited for, used, watched and removed. */
import { generateDefaults } from '@charm-studio/defaults/generate';
import { askHelper, asText, fetchFromHelper, helperThere, NO_HELPER } from './helper';
import { dollars, lasted, rentedFor, secondsLeft, spentUsd } from './money';
import { Fault, LimitReached, StillThere, Unanswered, type Cost, type Run, type Service, type Work } from './types';
import { wholeHeight } from './size';
import { SIDES } from './wishes';

/** `connected`: false while it is not known whether it was created. `older`: when another one was started that is not known to be gone either. */
interface Facts { id?: string; connected?: boolean; gpu: string | null; pricePerHour: number | null; startedAt: string; stopAt?: string | null; spentUsd: number | null; older?: string | null }
export type Computer = Facts & { state: 'ready' | 'loading' | 'away' | 'refused' };
/** One that is on while nobody uses it. `told`: it took the limit just now. */
export type Found = Facts & { state: 'on' | 'away' | 'refused'; told: boolean };
/** Asks for it without counting as use. A limit is passed on to it, which moves it earlier only, unless `more`: the person has named a new amount. */
export async function askOn(limitUsd: number | null, signal?: AbortSignal, more = false): Promise<Found | null> {
  const { computer, unsure } = await askHelper<{ computer: Found | null; unsure?: boolean }>('on', { limitUsd, more }, signal);
  if (unsure) throw new Unanswered('The record of the graphics computer cannot be read.');
  return computer;
}
type Checked = Partial<Facts> & { state: 'queued' | 'working' | 'done' | 'failed' | 'gone' | 'away'; error?: string; seconds?: number };
const { pollSeconds, usual, staleMinutes, silentMinutes } = generateDefaults;

/** What the run knows of its computer, as a line of the receipt. */
const lineOf = ({ since, spentAt, spentUsd: usd }: Run): Cost => ({ what: 'RunPod', seconds: since && spentAt ? Math.max(0, (spentAt - Date.parse(since)) / 1000) : 0, usd, ...(usd === null && { unknown: true }), ...(since && { of: since }) });
const none = { computerOn: false, spentUsd: null, since: null, spentAt: null, computerId: null, heardAt: null };
/** Notes what it has cost, and ends the run before it costs too much. `heard`: it answered just now. */
async function watch(work: Work, c: Facts, heard = false): Promise<void> {
  const { run } = work, same = run.computerOn && run.since === c.startedAt, now = work.now();
  // First it is noted that it is on: whatever comes next, the page can say so.
  if (!same || c.spentUsd !== run.spentUsd) {
    // Another one than before: what became of that one is not known, so it stays named, and what it had cost counts.
    const before = run.computerOn && run.since && !same ? { earlier: run.since, costs: [...run.costs.filter((x) => !(x.stillOn && x.of === run.since)), { ...lineOf(run), stillOn: true }] } : {};
    await work.know({ computerOn: true, spentUsd: c.spentUsd, since: c.startedAt, spentAt: now, computerId: c.id ?? null, heardAt: heard ? now : same ? run.heardAt ?? null : null, ...before });
  }
  if (c.older && work.run.earlier !== c.older) await work.know({ earlier: c.older });
  if (c.pricePerHour === null) throw new Fault('The price of the graphics computer is not known, so your limit could not be kept. It is being removed.');
  if (secondsLeft(c, work.limitUsd, now) <= 0) throw new LimitReached(`Stopped to stay below your limit of ${dollars(work.run.ask.limitUsd)}.`);
  if (rentedFor(c, now) <= 0) throw new Fault('The time that the graphics computer was rented for is over, so it is being removed. Take the run up again with another one.');
}
/** There is no record of it any more: somebody has seen that it is gone. What it had cost by then stays. */
async function gone(work: Work): Promise<void> {
  const { run } = work;
  if (run.computerOn) await work.know({ ...none, ...(run.since && run.heardAt && { costs: [...run.costs.filter((x) => !(x.stillOn && x.of === run.since)), { ...lineOf(run), atLeast: true }] }) });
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
const countOn = (work: Work, c: Facts | null) => async (): Promise<void> => { if (c) await watch(work, { ...c, spentUsd: spentUsd(c, work.now()) }); };

/** The computer of the run as it was last heard of; its price follows from what it had cost by then. */
function known({ since, spentAt, spentUsd: usd }: Run): Facts | null {
  const ms = since && spentAt ? spentAt - Date.parse(since) : 0;
  return since && usd && ms > 0 ? { gpu: null, startedAt: since, spentUsd: usd, pricePerHour: (usd * 3_600_000) / ms } : null;
}
/** One that does not answer and was started long ago, or has answered before and is silent for minutes now, is not the one that is waited for: it may have removed itself. */
export const isOld = (c: Pick<Computer, 'startedAt'> & { state: string }, now: number, heardAt?: number | null): boolean => c.state === 'away' && (heardAt ? now - heardAt > silentMinutes * 60_000 : now - Date.parse(c.startedAt) > staleMinutes * 60_000);
/** When the run last heard of this one. */
const heardOf = (run: Run, c: Facts): number | null => (run.since === c.startedAt ? run.heardAt ?? null : null);

/** What the owner gives to Claude Code or Codex, which starts the computer over the RunPod connection. `leftUsd`: what is left of the amount, never more. */
export const computerRequest = (leftUsd: number): string => `Start the graphics computer for Charm Studio's "Make a 3D model from pictures". Follow "The flow" in docs/research/IMAGE_TO_3D.md, steps 1 to 3, up to "connect"; the app does the rest.
It may cost at most ${floorCents(leftUsd)} in all. At the ${dollars(usual.pricePerHour)} an hour of ${usual.measured} that is at most ${lasted(Math.floor((60 * leftUsd) / usual.pricePerHour) * 60)}.
1. Read the price of now, with its disk. Tell me the graphics card, the price per hour, the most hours that ${floorCents(leftUsd)} last at that price, that amount, and the data center. Start nothing before I say yes to these here.
2. After my yes read the price again, right before the start. If it is higher, or the card or the data center is another one, ask me again.
3. Then: node tools/image-to-3d.mjs rent --price <dollars per hour> --limit ${floorCents(leftUsd).slice(1)} --gpu "<card>". Create it with the name, the end and the settings that this prints, and right after that: node tools/image-to-3d.mjs connect <pod id>
4. If the answer to the creation is lost, look for that name with list-pods before you try again.
When the app says that it is removed, check that with list-pods.`;
/** Never more than it is. */
const floorCents = (usd: number): string => `$${(Math.floor(usd * 100 + 1e-6) / 100).toFixed(2)}`;

/** For one that does not answer. */
export const earlierRequest = (startedAt: string): string => `Look with list-pods whether the graphics computer that was started for Charm Studio on ${startedAt} is still there. "node tools/image-to-3d.mjs rentals" gives its name.
Tell me what you find and what it costs, also when it is only stopped: a stopped one with a volume goes on costing money for that. If it is still there, ask me before you delete it, and check afterwards that it is gone.`;

export const ownComputer: Service = {
  id: 'own-computer',
  name: 'Rented graphics computer',
  about: 'Free models on a RunPod computer that is rented for this one run.',
  needs: 'pictures',
  takes: SIDES,
  sendsTo: ['RunPod'],
  cost: { usd: usual.usd, minutes: usual.minutes, how: `Measured on ${usual.measured} with an ${usual.gpu} at ${dollars(usual.pricePerHour)} an hour. Most of the time goes into getting the computer ready.` },
  terms: 'The models are TripoSG (MIT) and Hunyuan3D-2 (Tencent community licence). The second is not licensed in the European Union, the United Kingdom and South Korea: do not use it there.',
  steps: ['figure', 'wishes', 'computer', 'model', 'end', 'form', 'split', 'check'],
  why: async () => ((await helperThere()) ? null : NO_HELPER),

  async look(work, told) {
    const c = await askOn(told ? null : work.limitUsd, work.signal, work.run.named);
    if (!c) { await gone(work); return { on: false, told: null }; }
    const { run } = work, same = run.computerOn && run.since === c.startedAt;
    // One that says nothing may be gone: what it had cost when it was last heard of stays.
    if (isOld(c, work.now(), heardOf(run, c))) { if (!same && run.earlier !== c.startedAt) await work.know({ earlier: c.startedAt }); }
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
      const { computer: c }: { computer: Computer | null } = await answered(work, () => askHelper<{ computer: Computer | null }>('status', {}, work.signal), countOn(work, last));
      const earlier = c && isOld(c, work.now(), heardOf(work.run, c)) ? c.startedAt : null;
      if (!c) await gone(work);
      // An earlier one is named first: it may cost money, and a second one would hide it.
      if (earlier && work.run.earlier !== earlier) await work.know({ earlier });
      if (!c || earlier) {
        const needs = work.run.earlier ? 'earlier' : 'computer';
        if (work.run.needs !== needs) await work.know({ needs });
        work.say(needs === 'earlier' ? 'Waiting until it is known what became of an earlier computer' : 'Waiting for a graphics computer');
      } else {
        if (work.run.needs) await work.know({ needs: null });
        last = c;
        await watch(work, c, c.state !== 'away');
        if (c.state === 'refused') throw new Fault('The graphics computer does not take the password it was given. It has to be started again.');
        // As soon as it can listen it is told when its money is used up: from then on the limit holds without this page.
        if (c.state !== 'away' && !told) { await answered(work, () => askHelper('limit', { limitUsd: work.limitUsd, more: work.run.named, id: c.id }, work.signal), countOn(work, c)); told = true; if (work.run.named) await work.know({ named: false }); }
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
      ({ job } = await answered(work, () => askHelper<{ job: string }>('start', { id: work.run.computerId, pictures, key, heightMm: wholeHeight(work.run.ask) ?? work.run.ask.sizeMm }, work.signal)));
      await work.know({ held: { key, job } });
    }
    let silent = work.now(), last = known(work.run);
    for (;;) {
      // A lost answer is not a lost model: only silence for minutes is.
      const c = await askHelper<Checked>('check', { job, id: work.run.computerId }, work.signal).catch((e: unknown): Checked => { if (e instanceof Fault) return { state: 'away' }; throw e; });
      if (c.pricePerHour !== undefined) last = c as Facts;
      // One that is finished is fetched, whatever it has cost: it is paid already.
      if (c.state !== 'done') await countOn(work, last)();
      if (c.state === 'failed' || c.state === 'gone') {
        await work.know({ held: {} });
        throw new Fault(c.error ?? 'The graphics computer no longer has this model, perhaps because it was started anew.');
      }
      if (c.state === 'done') {
        work.say('Fetching the model');
        try {
          return { fileName: 'model.glb', data: await fetchFromHelper('model', { job, id: work.run.computerId }, work.signal) };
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
  async stored(work) { await askHelper('drop', { job: work.run.held['job'], id: work.run.computerId }).catch(() => undefined); },
  async end(work) {
    work.say('Removing the computer');
    let tries = 0;
    for (;;) {
      try {
        // Only the one that this run knows; before it knows one, the one that is there.
        const { run } = work, { gone, computer: c } = await askHelper<{ gone: boolean; computer: Facts | null }>('remove', run.computerOn ? { id: run.computerId, startedAt: run.since } : {});
        if (!gone && !c) throw new Fault('The record of the graphics computer cannot be read.');
        if (gone && c && work.run.earlier === c.startedAt) await work.know({ earlier: null });
        // One of before that was never used for this run is not on its receipt, but it is named as long as it may be running.
        if (!work.run.computerOn) { if (!gone) await work.know({ earlier: c!.startedAt }); return null; }
        // Somebody has seen before that it is gone.
        if (!c) return run.since && run.heardAt ? { ...lineOf(run), atLeast: true } : null;
        return { what: 'RunPod', of: c.startedAt, seconds: Math.max(0, (work.now() - Date.parse(c.startedAt)) / 1000), usd: c.spentUsd, ...(c.spentUsd === null && { unknown: true }), about: [c.gpu, c.pricePerHour !== null && `${dollars(c.pricePerHour)} an hour`].filter(Boolean).join(', '), ...(!gone && { stillOn: true }) };
      } catch (e) {
        // The app's server may only be starting anew: giving up at once would leave the computer on.
        if (!(e instanceof Unanswered) || ++tries >= 6) throw e;
        await work.pause(pollSeconds.computer);
      }
    }
  },
  async forget(startedAt) { await askHelper('forget', { startedAt }); },
};
