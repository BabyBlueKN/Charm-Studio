/** Our own worker on a rented graphics computer (workers/image-to-3d). It is started over the owner's MCP connection, after the price was approved; here it is waited for, used, watched and removed. */
import { generateDefaults } from '@charm-studio/defaults/generate';
import { askHelper, asText, fetchFromHelper, helperThere, NO_HELPER } from './helper';
import { dollars, lasted, secondsLeft } from './money';
import { Fault, LimitReached, StillThere, type Service, type Work } from './types';
import { wholeHeight } from './size';
import { SIDES } from './wishes';

interface Facts { gpu: string | null; pricePerHour: number | null; startedAt: string; spentUsd: number | null }
export type Computer = Facts & { state: 'ready' | 'loading' | 'away' | 'refused' };
type Checked = Partial<Facts> & { state: 'queued' | 'working' | 'done' | 'failed' | 'gone' | 'away'; error?: string; seconds?: number };
const { pollSeconds, usual, staleMinutes, silentMinutes } = generateDefaults;

/** Notes what it has cost, and ends the run before it costs too much. */
async function watch(work: Work, c: Facts): Promise<void> {
  if (c.pricePerHour === null) throw new Fault('The price of the graphics computer is not known, so your limit could not be kept. It is being removed.');
  if (c.spentUsd !== work.run.spentUsd || !work.run.computerOn) await work.know({ computerOn: true, spentUsd: c.spentUsd });
  if (secondsLeft(c, work.limitUsd, work.now()) <= 0) throw new LimitReached(`Stopped to stay below your limit of ${dollars(work.run.ask.limitUsd)}.`);
}
/** One that was started long ago and does not answer is not the one that is waited for. */
export const isOld = (c: Computer, now: number): boolean => c.state === 'away' && now - Date.parse(c.startedAt) > staleMinutes * 60_000;

/** What the owner gives to Claude Code or Codex, which starts the computer over the RunPod connection. */
export const computerRequest = (limitUsd: number): string => `Start the graphics computer for Charm Studio's "Make a 3D model from pictures". Follow "The flow" in docs/research/IMAGE_TO_3D.md, steps 1 to 3, up to "connect"; the app does the rest.
Tell me the graphics card, its price per hour with its disks and the data center first, and start nothing before I say yes.
It may cost at most ${dollars(limitUsd)} in all: set stopAt to when that would be reached.
Connect it with its price, card and start: node tools/image-to-3d.mjs connect <pod id> --price <dollars per hour> --gpu "<card>" --started <when it was created>
When the app says that it is removed, check that with list-pods.`;

export const ownComputer: Service = {
  id: 'own-computer',
  name: 'Rented graphics computer',
  about: 'Free models on a RunPod computer that is rented for this one run.',
  needs: 'pictures',
  takes: SIDES,
  sendsTo: ['RunPod'],
  cost: { usd: usual.usd, minutes: usual.minutes, how: `Measured on ${usual.measured} with an ${usual.gpu} at ${dollars(usual.pricePerHour)} an hour. Most of the time goes into getting the computer ready.` },
  terms: 'The models are TripoSG (MIT) and Hunyuan3D-2 (Tencent community licence). The second is not licensed in the European Union, the United Kingdom and South Korea: do not use it there.',
  steps: ['wishes', 'computer', 'model', 'end', 'form', 'split', 'check'],
  why: async () => ((await helperThere()) ? null : NO_HELPER),

  async computer(work) {
    let told = false;
    for (;;) {
      const { computer: c } = await askHelper<{ computer: Computer | null }>('status', {}, work.signal);
      if (!c || isOld(c, work.now())) {
        if (work.run.needs !== 'computer') await work.know({ needs: 'computer' });
        work.say('Waiting for a graphics computer');
      } else {
        if (work.run.needs) await work.know({ needs: null });
        await watch(work, c);
        if (c.state === 'refused') throw new Fault('The graphics computer does not take the password it was given. It has to be started again.');
        // As soon as it can listen it is told when its money is used up: from then on the limit holds without this page.
        if (c.state !== 'away' && !told) { await askHelper('limit', { limitUsd: work.limitUsd }, work.signal); told = true; }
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
      ({ job } = await askHelper<{ job: string }>('start', { pictures, heightMm: wholeHeight(work.run.ask) ?? work.run.ask.sizeMm }, work.signal));
      await work.know({ held: { job } });
    }
    let silent = work.now();
    for (;;) {
      // A lost answer is not a lost model: only silence for minutes is.
      const c = await askHelper<Checked>('check', { job }, work.signal).catch((e: unknown): Checked => { if (e instanceof Fault) return { state: 'away' }; throw e; });
      if (c.pricePerHour !== undefined) await watch(work, c as Facts);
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
    const { gone, computer: c } = await askHelper<{ gone: boolean; computer: Facts | null }>('remove');
    // One of before that was never used for this run is not on its receipt.
    if (!c || !work.run.computerOn) return null;
    return { what: 'RunPod', seconds: Math.max(0, (work.now() - Date.parse(c.startedAt)) / 1000), usd: c.spentUsd, about: [c.gpu, c.pricePerHour !== null && `${dollars(c.pricePerHour)} an hour`].filter(Boolean).join(', '), ...(!gone && { stillOn: true }) };
  },
};
