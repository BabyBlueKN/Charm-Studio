/** Our own worker on a rented graphics computer (workers/image-to-3d). It is started over the owner's MCP connection, after the price was approved; here it is waited for, used, watched and removed. */
import { generateDefaults } from '@charm-studio/defaults/generate';
import { askHelper, asText, fetchFromHelper, helperThere, NO_HELPER } from './helper';
import { dollars, lasted, secondsLeft, spentUsd } from './money';
import { Fault, LimitReached, StillThere, Unanswered, type Run, type Service, type Work } from './types';
import { wholeHeight } from './size';
import { SIDES } from './wishes';

interface Facts { gpu: string | null; pricePerHour: number | null; startedAt: string; spentUsd: number | null }
export type Computer = Facts & { state: 'ready' | 'loading' | 'away' | 'refused' };
/** One that is on while nobody uses it. `told`: it took the limit just now. */
export type Found = Facts & { state: 'on' | 'away' | 'refused'; told: boolean };
/** Asks for it without counting as use. A limit is passed on to it. */
export async function askOn(limitUsd: number | null, signal?: AbortSignal): Promise<Found | null> {
  const { computer, unsure } = await askHelper<{ computer: Found | null; unsure?: boolean }>('on', { limitUsd }, signal);
  if (unsure) throw new Unanswered('The settings of the graphics computer cannot be read.');
  return computer;
}
type Checked = Partial<Facts> & { state: 'queued' | 'working' | 'done' | 'failed' | 'gone' | 'away'; error?: string; seconds?: number };
const { pollSeconds, usual, staleMinutes, silentMinutes } = generateDefaults;

/** Notes what it has cost, and ends the run before it costs too much. */
async function watch(work: Work, c: Facts): Promise<void> {
  // First it is noted that it is on: whatever comes next, the page can say so.
  if (c.spentUsd !== work.run.spentUsd || !work.run.computerOn) {
    // Another one than before: what became of that one is not known. One that did not answer and does now is no earlier one.
    const { computerOn, since } = work.run, earlier = computerOn && since && since !== c.startedAt ? { earlier: since } : {};
    await work.know({ computerOn: true, spentUsd: c.spentUsd, since: c.startedAt, spentAt: work.now(), ...earlier });
  }
  if (c.pricePerHour === null) throw new Fault('The price of the graphics computer is not known, so your limit could not be kept. It is being removed.');
  if (secondsLeft(c, work.limitUsd, work.now()) <= 0) throw new LimitReached(`Stopped to stay below your limit of ${dollars(work.run.ask.limitUsd)}.`);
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
/** One that was started long ago and does not answer is not the one that is waited for. */
export const isOld = (c: Pick<Computer, 'startedAt'> & { state: string }, now: number): boolean => c.state === 'away' && now - Date.parse(c.startedAt) > staleMinutes * 60_000;

/** What the owner gives to Claude Code or Codex, which starts the computer over the RunPod connection. */
export const computerRequest = (limitUsd: number): string => `Start the graphics computer for Charm Studio's "Make a 3D model from pictures". Follow "The flow" in docs/research/IMAGE_TO_3D.md, steps 1 to 3, up to "connect"; the app does the rest.
Tell me the graphics card, its price per hour with its disks and the data center first, and start nothing before I say yes.
It may cost at most ${dollars(limitUsd)} in all: set stopAt to when that would be reached.
Connect it with its price, card and start: node tools/image-to-3d.mjs connect <pod id> --price <dollars per hour> --gpu "<card>" --started <when it was created>
When the app says that it is removed, check that with list-pods.`;

/** For one of before that does not answer. */
export const earlierRequest = (startedAt: string): string => `Look with list-pods whether the graphics computer that was started for Charm Studio on ${startedAt} is still there. Its address is in the settings file of tools/image-to-3d.mjs.
Tell me what you find and what it costs. If it is still there, ask me before you delete it, and check afterwards that it is gone.`;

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
    const c = await askOn(told ? null : work.limitUsd, work.signal);
    if (!c) return { on: false, told: null };
    const { run } = work, same = run.computerOn && run.since === c.startedAt;
    // One that says nothing may be gone: what it had cost when it was last heard of stays.
    if (isOld(c, work.now())) { if (!same && run.earlier !== c.startedAt) await work.know({ earlier: c.startedAt }); }
    else if (c.state !== 'away' || !same) {
      if (c.state !== 'away' && run.earlier === c.startedAt) await work.know({ earlier: null });
      await watch(work, c);
    }
    return { on: true, told: c.told || told === c.startedAt ? c.startedAt : null };
  },
  async computer(work) {
    let told = false, last: Facts | null = null;
    for (;;) {
      const { computer: c }: { computer: Computer | null } = await answered(work, () => askHelper<{ computer: Computer | null }>('status', {}, work.signal), countOn(work, last));
      const earlier = c && isOld(c, work.now()) ? c.startedAt : null;
      // An earlier one is named first: it may cost money, and a second one would hide it.
      if (earlier && work.run.earlier !== earlier) await work.know({ earlier });
      if (!c || earlier) {
        const needs = work.run.earlier ? 'earlier' : 'computer';
        if (work.run.needs !== needs) await work.know({ needs });
        work.say(needs === 'earlier' ? 'Waiting until it is known what became of an earlier computer' : 'Waiting for a graphics computer');
      } else {
        if (work.run.needs) await work.know({ needs: null });
        last = c;
        await watch(work, c);
        if (c.state === 'refused') throw new Fault('The graphics computer does not take the password it was given. It has to be started again.');
        // As soon as it can listen it is told when its money is used up: from then on the limit holds without this page.
        if (c.state !== 'away' && !told) { await answered(work, () => askHelper('limit', { limitUsd: work.limitUsd }, work.signal), countOn(work, c)); told = true; }
        if (c.state === 'ready') return;
        work.say(`Getting the computer ready, for ${lasted((work.now() - Date.parse(c.startedAt)) / 1000)} so far`);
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
      ({ job } = await answered(work, () => askHelper<{ job: string }>('start', { pictures, key, heightMm: wholeHeight(work.run.ask) ?? work.run.ask.sizeMm }, work.signal)));
      await work.know({ held: { key, job } });
    }
    let silent = work.now(), last = known(work.run);
    for (;;) {
      // A lost answer is not a lost model: only silence for minutes is.
      const c = await askHelper<Checked>('check', { job }, work.signal).catch((e: unknown): Checked => { if (e instanceof Fault) return { state: 'away' }; throw e; });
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
          return { fileName: 'model.glb', data: await fetchFromHelper('model', { job }, work.signal) };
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
  async stored(work) { await askHelper('drop', { job: work.run.held['job'] }).catch(() => undefined); },
  async end(work) {
    work.say('Removing the computer');
    let tries = 0;
    for (;;) {
      try {
        const { gone, computer: c } = await askHelper<{ gone: boolean; computer: Facts | null }>('remove');
        if (!gone && !c) throw new Fault('The settings of the graphics computer cannot be read.');
        if (gone && c && work.run.earlier === c.startedAt) await work.know({ earlier: null });
        // One of before that was never used for this run is not on its receipt, but it is named as long as it may be running.
        if (!work.run.computerOn) { if (!gone) await work.know({ earlier: c!.startedAt }); return null; }
        return c && { what: 'RunPod', seconds: Math.max(0, (work.now() - Date.parse(c.startedAt)) / 1000), usd: c.spentUsd, about: [c.gpu, c.pricePerHour !== null && `${dollars(c.pricePerHour)} an hour`].filter(Boolean).join(', '), ...(!gone && { stillOn: true }) };
      } catch (e) {
        // The app's server may only be starting anew: giving up at once would leave the computer on.
        if (!(e instanceof Unanswered) || ++tries >= 6) throw e;
        await work.pause(pollSeconds.computer);
      }
    }
  },
  async forget(startedAt) { await askHelper('forget', { startedAt }); },
};
