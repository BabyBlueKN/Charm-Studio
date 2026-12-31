/** The steps of a run (W-74): one after the other, watched, stopped and taken up again. Without the app around it, so that all of it can be tested. */
import { generateDefaults } from '@charm-studio/defaults/generate';
import { Fault, LimitReached, noComputer, StillThere, Stopped, Unanswered, type Ask, type Cost, type Result, type Run, type Seen, type Service, type Step, type StepId, type StepState, type Work } from './types';
import { dollars, mostOf, mostOfLine } from './money';
import { SIDES, type Figure, type Side } from './wishes';

export interface Changed { pictures: Partial<Record<Side, Uint8Array>>; wishes: boolean[]; unsure: string[] }
export interface Kit {
  service(id: string): Service | undefined;
  files: { read(run: string, what: string): Promise<Uint8Array | null>; write(run: string, what: string, data: Uint8Array): Promise<void>; drop(run: string, what: string): Promise<void> };
  save(run: Run): Promise<void>;
  /** The run as it is now, for the screen. */
  show(run: Run): void;
  /** Has the pictures looked at before anything is rented. */
  describe(work: Work): Promise<Figure>;
  /** Has the pictures changed by the wishes. */
  change(work: Work): Promise<Changed>;
  /** Brings the model to one form and opens it. `seen`: pictures of it from its sides. `know` is told its place in the list as soon as it has one: taken up again (`run.modelId`) that one is opened, not a second. `data` null: its file is gone, and only that one is left. */
  open(run: Run, data: Uint8Array | null, fileName: string, signal: AbortSignal, know: (modelId: string) => Promise<void>): Promise<{ result: Result; modelId: string | null; seen: Partial<Record<Side, Uint8Array>> }>;
  /** Proposes the parts of the model that is open, and gives back how many. */
  split(run: Run, signal: AbortSignal): Promise<number>;
  /** Has the finished model looked at for the wishes, and for the parts that were seen in the pictures. */
  look(work: Work, seen: Partial<Record<Side, Uint8Array>>): Promise<{ wishes: boolean[]; unsure: string[]; parts?: Seen[] }>;
  /** Whether the model may take the screen now, or waits until it is asked for. */
  mayOpen(): boolean;
  now(): number;
  wait(ms: number): Promise<void>;
}

/** The names of the files of a run: `front` as it was given, `new-front` as it was changed. */
export const changedName = (side: Side): string => `new-${side}`;
export const MODEL = 'model';
/** A picture of the finished model from one side. */
export const seenName = (side: Side): string => `seen-${side}`;
/** What is done to a model that is open already. The run can go on without it. */
export const AFTER: readonly StepId[] = ['split', 'check'];
/** What is done before a computer is needed. One may be on all the same. */
const BEFORE: readonly StepId[] = ['figure', 'wishes'];
const wanted = (id: StepId, ask: Ask): boolean => {
  const wishes = ask.changePictures && ask.wishes.length > 0;
  return id === 'figure' ? !!ask.describe : id === 'wishes' ? wishes : id === 'check' ? wishes || !!ask.describe : id !== 'split' || ask.split;
};

export function newRun(id: string, ask: Ask, service: Service, now: number): Run {
  const steps = service.steps.filter((s) => wanted(s, ask)).map((s): Step => ({ id: s, state: 'waiting', seconds: 0 }));
  return { version: 1, id, madeAt: now, ask, state: 'stopped', steps, problem: null, atLimit: false, named: true, computerOn: false, spentUsd: null, since: null, spentAt: null, needs: null, earlier: null, held: {}, wishes: ask.wishes.map(() => null), seen: ask.wishes.map(() => null), unsure: [], costs: [], result: null, modelId: null, parts: null, endedAt: null };
}
export const paid = (run: Run): number => run.costs.reduce((n, c) => n + (c.usd ?? 0), 0);
/** Whether a line cost money, and nobody knows how much at the most. */
export const notKnown = (c: Cost): boolean => !!c.atLeast || (c.usd === null && !!(c.unknown || c.stillOn));
/** What may still be spent. The computer that is on counts itself: a line that it already has does not count beside that. */
export const left = (run: Run): number => run.ask.limitUsd - paid({ ...run, costs: run.costs.filter((c) => !(run.computerOn && c.stillOn && c.of && c.of === run.since)) });
/** Why no computer may be rented for this run, or null: going on gets what is left of the amount that was named, never the whole of it again. */
export function usedUp(run: Run): string | null {
  const unknown = run.costs.some((c) => notKnown(c) && !c.passed), limit = dollars(run.ask.limitUsd);
  if (unknown) return `What an earlier computer cost is not known, so neither is what is left of your ${limit}. Name an amount to go on: it counts beside what is not known.`;
  return left(run) < generateDefaults.limitUsd.step - 1e-9 ? `Your limit of ${limit} is used up.` : null;
}
/** A sum of which a part is not known is at least the rest of it, and with nothing else not known. One with a part that was counted at its most is at most that. */
const sum = (usd: number, unknown: boolean, costs: Run['costs']): string => {
  const more = unknown || costs.some((c) => c.stillOn || c.atLeast), most = costs.some((c) => c.atMost);
  return unknown && !usd ? 'not known' : `${more && most ? 'about ' : more ? 'at least ' : most ? 'at most ' : ''}${dollars(usd)}`;
};
/** A line of the receipt in words. */
export const lineCost = (c: Cost): string => (c.usd === null ? (notKnown(c) ? 'not known' : '') : `${c.stillOn || c.atLeast ? 'at least ' : c.atMost ? 'at most ' : ''}${dollars(c.usd)}`);
export const inAll = (costs: Run['costs']): string => sum(costs.reduce((n, c) => n + (c.usd ?? 0), 0), costs.some(notKnown), costs);
/** What was paid, and what the computer that is on has cost until now. */
export const spentSoFar = (run: Run): string => sum(run.ask.limitUsd - left(run) + (run.computerOn ? run.spentUsd ?? 0 : 0), run.costs.some(notKnown) || (run.computerOn && run.spentUsd === null), run.costs.filter((c) => !(run.computerOn && c.stillOn && c.of === run.since)));
/** The sum of the receipt. One that may still be on has cost something too, also before it has a line of its own: then it is at least that, or not known, and never nothing. */
export const totalOf = (run: Run): string => (run.computerOn || run.mustEnd ? sum(run.ask.limitUsd - left(run) + (run.computerOn ? run.spentUsd ?? 0 : 0), true, run.costs) : inAll(run.costs));
export const isRun = (v: unknown): v is Run => { const r = v as Run | null; return !!r && r.version === 1 && typeof r.id === 'string' && !!r.ask && Array.isArray(r.steps) && Array.isArray(r.costs); };
/** Whether the store has to keep a run, however old it is: a computer may still cost money for it, or its model was paid for and is nowhere else. */
export const mustStay = (run: unknown): boolean => {
  if (!isRun(run)) return false;
  const model = run.steps.some((s) => s.id === 'model' && s.state === 'done') && !run.modelId && run.ask.fileName === null;
  return run.computerOn || !!run.mustEnd || !!run.earlier || run.state === 'running' || run.state === 'ready' || !!run.held?.['job'] || run.costs.some((c) => c.stillOn) || model;
};
/** A run as it was stored while the page was closed: nobody works on it now. */
export function reopened(run: Run): Run {
  if (run.state !== 'running') return run;
  return { ...run, state: 'stopped', needs: null, approval: null, problem: 'The page was closed while this was going on.', steps: run.steps.map((s) => (s.state === 'running' ? { id: s.id, state: 'stopped', seconds: s.seconds } : s)) };
}

export class Runner {
  private stopping = new AbortController();
  private working = false;
  /** Which computer was told the limit: once is enough. */
  private told: string | null = null;
  /** A computer was found that has to go: the limit is reached, or cannot be kept. */
  private over = false;
  constructor(private run: Run, private readonly kit: Kit) {}
  get now(): Run { return this.run; }

  private set(change: Partial<Run>): void {
    this.run = { ...this.run, ...change };
    this.kit.show(this.run);
  }
  private step(id: StepId, change: Partial<Step>): void {
    this.set({ steps: this.run.steps.map((s) => (s.id === id ? { ...s, ...change } : s)) });
  }
  private keep(): Promise<void> { return this.kit.save(this.run); }

  private work(id: StepId, signal: AbortSignal): Work {
    const { kit } = this, now = (): Run => this.run;
    return {
      get run() { return now(); },
      signal,
      get limitUsd() { return left(now()); },
      now: kit.now,
      picture: async (side) => {
        const given = this.run.ask.pictures.find((p) => p.side === side);
        if (!given) return null;
        const changed = await kit.files.read(this.run.id, changedName(side));
        // One changed picture beside one that was not would show two figures: once the front is a new one, only new ones count.
        if (!changed && side !== 'front' && (await kit.files.read(this.run.id, changedName('front')))) return null;
        const data = changed ?? (await kit.files.read(this.run.id, side));
        return data && { data, type: changed ? 'image/png' : given.type };
      },
      know: async (change) => { this.set(change); await this.keep(); },
      say: (note) => { if (this.run.steps.find((s) => s.id === id)?.note !== note) this.step(id, { note }); },
      async pause(seconds) {
        if (signal.aborted) throw new Stopped();
        let stop!: () => void;
        const stopped = new Promise<void>((_, no) => { stop = () => no(new Stopped()); });
        signal.addEventListener('abort', stop, { once: true });
        try { await Promise.race([kit.wait(1000 * seconds), stopped]); } finally { signal.removeEventListener('abort', stop); }
      },
    };
  }

  /** Goes on with the first step that is not done. It ends when all are, or when one cannot be: it never throws. */
  async go(): Promise<Run> {
    if (this.working) return this.run;
    const service = this.kit.service(this.run.ask.service);
    if (!service) { this.set({ state: 'failed', problem: 'This way of making a model is not in this version of the app.' }); return this.run; }
    this.working = true;
    this.over = false;
    await this.modelIsHere();
    const { signal } = (this.stopping = new AbortController());
    // Without a model, a computer that was ended has to be there again.
    if (this.open('model') && this.run.steps.some((s) => s.id === 'end' && s.state !== 'waiting')) for (const id of ['computer', 'end'] as const) this.step(id, { state: 'waiting' });
    this.set({ state: 'running', problem: null, atLimit: false, endedAt: null, unwanted: false });
    let opened = false; // by this very call: then it is on the screen, and the page is closed
    try {
      if (service.cost && this.open('model')) {
        const problem = usedUp(this.run);
        if (problem) { this.set({ state: 'failed', atLimit: true, endedAt: this.kit.now(), problem }); return this.run; }
        // Only now it really goes on, with the computer that may still be there: refused, that one still has to go.
        this.set({ mustEnd: false });
      }
      for (const { id } of this.run.steps) {
        if (!this.open(id)) continue;
        if ((id === 'form' || (id === 'split' && !opened)) && !this.kit.mayOpen()) { this.set({ state: 'ready' }); return this.run; }
        this.step(id, { state: 'running', beganAt: this.kit.now() });
        await this.keep();
        // Ending what costs money is never broken off.
        let how: StepState | void;
        try {
          if (signal.aborted && id !== 'end') throw new Stopped();
          how = BEFORE.includes(id) && service.look ? await this.watched(id, service, signal) : await this.does[id](service, this.work(id, id === 'end' ? new AbortController().signal : signal));
        } catch (e) {
          await this.broke(id, e, service, signal);
          return this.run;
        }
        // Going on is right although the computer may still be there, but the step was not done.
        this.finish(id, how ?? (id === 'end' && this.run.computerOn ? 'failed' : 'done'));
        opened ||= id === 'form';
        await this.keep();
        // Now it is noted that the model is in Your 3D models, and once is enough. Not before: a page that is closed in between would find neither.
        if (this.run.modelId && !this.open('form')) await this.kit.files.drop(this.run.id, MODEL).catch(() => undefined);
      }
      this.set({ state: 'done', endedAt: this.kit.now() });
      return this.run;
    } finally {
      this.working = false;
      await this.keep().catch(() => undefined);
    }
  }
  /** The page can be closed right after the model was stored, before that step was noted as done: the model that is paid for is used, and no other one is asked for. */
  private async modelIsHere(): Promise<void> {
    if (!this.open('model') || !(await this.kit.files.read(this.run.id, MODEL).catch(() => null))) return;
    const { steps } = this.run, at = steps.findIndex((s) => s.id === 'model');
    this.set({ needs: null, steps: steps.map((s, i) => (i === at ? { ...s, state: 'done' as const } : i < at && s.state !== 'done' ? { ...s, state: 'skipped' as const } : s)) });
  }
  private open(id: StepId): boolean { return this.run.steps.some((s) => s.id === id && s.state !== 'done' && s.state !== 'skipped'); }
  private finish(id: StepId, state: StepState): void {
    const s = this.run.steps.find((x) => x.id === id)!;
    this.set({ needs: null, approval: null, steps: this.run.steps.map((x) => (x.id === id ? { id, state, seconds: s.seconds + (s.beganAt === undefined ? 0 : (this.kit.now() - s.beganAt) / 1000) } : x)) });
  }
  private async look(service: Service, work: Work): Promise<boolean> {
    const { on, told } = await service.look!(work, this.told);
    this.told = told;
    return on;
  }
  /**
   * Does what comes before a computer is needed, and looks meanwhile whether one is on: started before the button was pressed, or for a run before.
   * It is told the limit as soon as it listens, and when that is reached the step ends and the computer is removed.
   */
  private async watched(id: StepId, service: Service, signal: AbortSignal): Promise<StepState | void> {
    const over = new AbortController(), done = new AbortController(), looking = this.work(id, AbortSignal.any([signal, done.signal]));
    let fault: unknown = null;
    const watch = (async () => {
      for (;;) {
        // Without an answer, or without a computer, the step goes on: it does not need one.
        try { await this.look(service, looking); } catch (e) { if (e instanceof Stopped || (this.run.computerOn && !(e instanceof Unanswered))) throw e; }
        await looking.pause(generateDefaults.pollSeconds.computer);
      }
    })().catch((e: unknown) => { if (!(e instanceof Stopped)) { fault = e; over.abort(); } });
    let how: StepState | void = undefined, wrong: unknown = null;
    try { how = await this.does[id](service, this.work(id, AbortSignal.any([signal, over.signal]))); } catch (e) { wrong = e; }
    done.abort();
    await watch;
    if (fault) { this.over = true; throw fault; }
    if (wrong) throw wrong;
    return how;
  }
  /** Asks whether a computer is on, before anything is said of one. Null: nobody knows. */
  private async sure(service: Service): Promise<boolean | null> {
    const work = this.work('end', new AbortController().signal);
    for (let tries = 0; ; tries++) {
      try { return await this.look(service, work); } catch (e) {
        if (!(e instanceof Unanswered)) { this.over = this.run.computerOn; return this.run.computerOn || null; }
        if (tries === 2) return null;
        await work.pause(generateDefaults.pollSeconds.wishes);
      }
    }
  }
  /** One that was said to be on still is the same one again: it is paid once. */
  private spent(cost: Cost | null): void { if (cost) this.set({ costs: [...this.run.costs.filter((c) => !(c.stillOn && c.what === cost.what && (!c.of || c.of === cost.of))), cost] }); }

  private async broke(id: StepId, e: unknown, service: Service, signal: AbortSignal): Promise<void> {
    const stopped = e instanceof Stopped || signal.aborted, limit = !stopped && e instanceof LimitReached;
    // What nobody foresaw, such as a full browser, does not throw away a model that is paid for: the limit still holds on its computer.
    const paidFor = !(e instanceof Fault) && !!this.run.held['job'], there = !stopped && (e instanceof StillThere || paidFor);
    if (!(e instanceof Fault) && !stopped) console.warn('A step of making a model failed:', e);
    const { needs } = this.run, uses = id === 'computer' || id === 'model';
    this.finish(id, stopped ? 'stopped' : 'failed');
    // Also a run that never had a computer asks: one may have been started before it, or connected this very moment.
    let on = this.run.computerOn || !service.look ? this.run.computerOn : uses || BEFORE.includes(id) ? await this.sure(service) : false;
    // What costs money ends first, before anything is said.
    if (!there && (uses || (on && (stopped || this.over)))) { await this.end(service); on = this.run.computerOn; }
    // One may be on its way all the same, asked for a moment ago: when it comes it is removed (store.ts).
    if (!there && id === 'computer' && service.look) this.set({ unwanted: true });
    // It should be gone, but nobody could be asked, or it could not be removed: the app goes on trying (store.ts), also after it was opened anew.
    if (service.look && !there && on !== false && (uses || stopped || this.over)) this.set({ mustEnd: true });
    this.set({
      state: stopped ? 'stopped' : 'failed', atLimit: limit, endedAt: this.kit.now(),
      // Nothing is said of a computer here: it would not stay true. The page shows what is so now.
      problem: stopped ? (needs === 'computer' && !on ? 'If you have asked for a graphics computer, say that it is not needed any more.' : null) : e instanceof Fault ? e.message : id === 'form' ? 'The model could not be opened. It is still here.' : there ? 'Something went wrong here, perhaps because the browser has no room left. The model may still be on the graphics computer: take the run up again.' : AFTER.includes(id) ? 'This did not work. The model is not changed by it.' : 'Something went wrong here. Nothing you gave is lost.',
    });
  }
  /** Ends the computer. Whether it is gone is in the receipt, and until that is known the run says that one may be running. */
  private async end(service: Service): Promise<void> {
    if (!service.end || !this.open('end')) return;
    this.step('end', { state: 'running', beganAt: this.kit.now() });
    let cost: Cost | null = null, gone = false;
    const had = this.run.computerOn;
    try {
      cost = await service.end(this.work('end', new AbortController().signal));
      gone = !cost?.stillOn;
    } catch {
      // Not known to be gone. What it has cost until it was last heard of is spent all the same.
      const { computerOn, since, spentAt, spentUsd: usd, stopAt, pricePerHour } = this.run;
      if (computerOn && since) cost = { what: 'RunPod', of: since, seconds: spentAt ? Math.max(0, (spentAt - Date.parse(since)) / 1000) : 0, usd, ...(usd === null && { unknown: true }), ...(pricePerHour && { about: `${dollars(pricePerHour)} an hour` }), stillOn: true, ...(stopAt && { stopAt }) };
    }
    this.spent(cost);
    this.set({ computerOn: !gone, mustEnd: !gone, ...(gone && { ...noComputer, held: {} }) });
    // Where there never was one, none was removed.
    this.finish('end', !gone ? 'failed' : had || cost ? 'done' : 'skipped');
    await this.keep();
  }

  /** What a step gives back is what became of it, when that is not that it is done. */
  private readonly does: Record<StepId, (service: Service, work: Work) => Promise<StepState | void>> = {
    figure: async (_, work) => {
      const began = this.kit.now();
      let figure: Figure;
      try { figure = await this.kit.describe(work); } catch (e) {
        // Without a look the model can be made all the same. Only when the app's own server is silent nothing can.
        if (!(e instanceof Fault) || e instanceof StillThere) throw e;
        this.set({ unsure: [`The pictures were not looked at first. ${e.message}`] });
        return 'skipped';
      }
      this.set({ figure: { ...figure, seen: figure.parts.map(() => null) }, unsure: figure.hidden });
      this.spent({ what: 'ChatGPT', seconds: (this.kit.now() - began) / 1000, usd: null, about: 'looked at the pictures' });
      if (figure.trouble) throw new Fault(`${figure.trouble} Press “New” to give other pictures, or go on with these.`);
    },
    wishes: async (_, work) => {
      const began = this.kit.now();
      const made = await this.kit.change(work);
      for (const [side, data] of Object.entries(made.pictures)) await this.kit.files.write(this.run.id, changedName(side as Side), data);
      this.set({ wishes: made.wishes, unsure: [...new Set([...this.run.unsure, ...made.unsure])] });
      this.spent({ what: 'ChatGPT', seconds: (this.kit.now() - began) / 1000, usd: null, about: 'changed the pictures' });
    },
    computer: async (service, work) => { await service.computer?.(work); },
    model: async (service, work) => {
      if (work.limitUsd <= 0 && service.cost) throw new LimitReached(`Your limit of ${dollars(this.run.ask.limitUsd)} is used up.`);
      const { fileName, data } = await service.make!(work);
      await this.kit.files.write(this.run.id, MODEL, data);
      this.set({ held: { ...this.run.held, fileName } });
      await this.keep();
      await service.stored?.(work);
    },
    end: async (service) => {
      const { fileName } = this.run.held;
      await this.end(service);
      this.set({ held: fileName ? { fileName } : {} });
      // The model is here all the same: the run goes on, and the receipt says that the computer has to be looked after.
    },
    form: async (_, work) => {
      const data = await this.kit.files.read(this.run.id, MODEL), began = this.kit.now();
      if (!data && !this.run.modelId) throw new Fault('The model is no longer on this computer. Start again with the same pictures.');
      const { result, modelId, seen } = await this.kit.open(this.run, data, this.run.held['fileName'] ?? this.run.ask.fileName ?? 'model.glb', work.signal, async (id) => { this.set({ modelId: id }); await this.keep(); });
      this.spent({ what: 'This computer', seconds: (this.kit.now() - began) / 1000, usd: null });
      this.set({ result, modelId });
      for (const [side, picture] of Object.entries(seen)) await this.kit.files.write(this.run.id, seenName(side as Side), picture);
    },
    split: async (_, work) => { this.set({ parts: await this.kit.split(this.run, work.signal) }); },
    check: async (_, work) => {
      const { ask, figure } = this.run, byWish = ask.changePictures && ask.wishes.length > 0;
      // Nobody could look at the pictures, so nobody can at the model: the model is good all the same.
      if (ask.describe && !figure && this.run.steps.find((s) => s.id === 'wishes')?.state !== 'done') return 'skipped';
      const began = this.kit.now(), seen: Partial<Record<Side, Uint8Array>> = {};
      for (const side of SIDES) { const p = await this.kit.files.read(this.run.id, seenName(side)); if (p) seen[side] = p; }
      if (!seen.front) throw new Fault('There are no pictures of the finished model to look at.');
      let found: Awaited<ReturnType<Kit['look']>>;
      try { found = await this.kit.look(work, seen); } catch (e) {
        if (byWish || !(e instanceof Fault) || e instanceof StillThere) throw e;
        this.set({ unsure: [...this.run.unsure, `The finished model was not looked at. ${e.message}`] });
        return 'skipped';
      }
      const { wishes, unsure, parts } = found;
      this.set({ seen: wishes, unsure: [...new Set([...this.run.unsure, ...unsure])], ...(figure && parts && { figure: { ...figure, seen: figure.parts.map((_, i) => parts[i] ?? null) } }) });
      this.spent({ what: 'ChatGPT', seconds: (this.kit.now() - began) / 1000, usd: null, about: 'looked at the model' });
    },
  };

  /** Ends the step it is at, and with it what costs money. */
  stop(): void { this.stopping.abort(); }
  /** Goes on without a step that is not needed. */
  skip(id: StepId): Promise<Run> {
    if (!this.working) {
      const { figure, unsure } = this.run;
      // What was wrong with the pictures is still true of the model that is made from them.
      if (id === 'figure' && figure?.trouble) this.set({ unsure: [...new Set([figure.trouble, ...unsure])] });
      this.step(id, { state: 'skipped' });
    }
    return this.go();
  }
  /** Only has the computer removed, for a run that is not taken up again. */
  async endComputer(): Promise<void> {
    const service = this.kit.service(this.run.ask.service);
    if (this.working || !service) return;
    this.working = true;
    try {
      // Nobody could be asked when it should have gone: now it is noted first, so that its cost is on the receipt.
      if (this.run.mustEnd && !this.run.computerOn && (await this.sure(service)) === null) return;
      if (!this.open('end')) this.step('end', { state: 'waiting' });
      await this.end(service);
    } finally {
      this.working = false;
      await this.keep().catch(() => undefined);
    }
  }
  /** The person has looked: the computer that may have been running is not there any more. Nobody knows since when, so it counts with the most it can have cost. `ran` false: it never was there. */
  async sawGone(ran = true): Promise<void> {
    const startedAt = this.run.earlier ?? this.run.since;
    if (startedAt) await this.kit.service(this.run.ask.service)?.forget?.(startedAt, ran);
    const { run } = this, now = this.kit.now(), its = run.computerOn && startedAt === run.since, most = its && ran ? mostOf(run, now) : null;
    this.set({
      earlier: null,
      costs: [...run.costs.flatMap((c) => (!c.stillOn || (c.of && c.of !== startedAt) ? [c] : its || !ran ? [] : [mostOfLine(c, now)])), ...(most ? [most] : [])],
      ...(its && {
        ...noComputer, mustEnd: false, held: run.held['fileName'] ? { fileName: run.held['fileName'] } : {},
        // While the run goes on it will have another one, which has to be ended too.
        ...(!this.working && { steps: run.steps.map((s) => (s.id === 'end' ? { ...s, state: 'done' as const } : s)) }),
      }),
    });
    await this.keep();
  }
  /** Whether another run may have the computer that was rented for this one. One that may have a model of this run stays with it. */
  get mayGive(): boolean { return !this.working && !this.run.held['job'] && !this.run.costs.some((c) => c.stillOn); }
  /** What is known of a computer that is on, for another run that will use it: its record names that one already. One that has to go still has to until that run really goes on. */
  async handOver(): Promise<Partial<Run> | null> {
    const { computerOn, since, spentUsd, spentAt, computerId, heardAt, connected = null, pricePerHour = null, stopAt = null, earlier, mustEnd, steps } = this.run;
    if (!this.mayGive || (!computerOn && !earlier && !mustEnd)) return null;
    this.set({ ...noComputer, mustEnd: false, unwanted: false, earlier: null, steps: steps.map((s) => (s.id === 'end' && s.state === 'failed' ? { ...s, state: 'waiting' as const } : s)) });
    await this.keep();
    return { ...(computerOn && { computerOn, since, spentUsd, spentAt, computerId, heardAt, connected, pricePerHour, stopAt }), ...(earlier && { earlier }), ...(mustEnd && { mustEnd }) };
  }
  takeOver(computer: Partial<Run>): void { if (!this.working && !this.run.computerOn) this.set(computer); }
  /** A computer that was connected after the run had stopped, and removed again: it was asked for by this run. */
  async paidLate(cost: Cost): Promise<void> { this.spent(cost); await this.keep(); }
  allow(limitUsd: number): void {
    if (this.working) return;
    this.told = null;
    this.set({ named: true, ask: { ...this.run.ask, limitUsd }, costs: this.run.costs.map((c) => (notKnown(c) ? { ...c, passed: true } : c)) });
  }
}
