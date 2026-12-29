/** The steps of a run (W-74): one after the other, watched, stopped and taken up again. Without the app around it, so that all of it can be tested. */
import { Fault, LimitReached, StillThere, Stopped, type Ask, type Cost, type Result, type Run, type Service, type Step, type StepId, type StepState, type Work } from './types';
import { dollars } from './money';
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
  /** Brings the model to one form and opens it. `seen`: pictures of it from its sides. `know` is told its place in the list as soon as it has one: taken up again (`run.modelId`) that one is opened, not a second. */
  open(run: Run, data: Uint8Array, fileName: string, signal: AbortSignal, know: (modelId: string) => Promise<void>): Promise<{ result: Result; modelId: string | null; seen: Partial<Record<Side, Uint8Array>> }>;
  /** Proposes the parts of the model that is open, and gives back how many. */
  split(run: Run, signal: AbortSignal): Promise<number>;
  /** Has the finished model looked at for the wishes, and for the parts that were seen in the pictures. */
  look(work: Work, seen: Partial<Record<Side, Uint8Array>>): Promise<{ wishes: boolean[]; unsure: string[]; parts?: boolean[] }>;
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
const wanted = (id: StepId, ask: Ask): boolean => {
  const wishes = ask.changePictures && ask.wishes.length > 0;
  return id === 'figure' ? !!ask.describe : id === 'wishes' ? wishes : id === 'check' ? wishes || !!ask.describe : id !== 'split' || ask.split;
};

export function newRun(id: string, ask: Ask, service: Service, now: number): Run {
  const steps = service.steps.filter((s) => wanted(s, ask)).map((s): Step => ({ id: s, state: 'waiting', seconds: 0 }));
  return { version: 1, id, madeAt: now, ask, state: 'stopped', steps, problem: null, atLimit: false, computerOn: false, spentUsd: null, since: null, spentAt: null, needs: null, earlier: null, held: {}, wishes: ask.wishes.map(() => null), seen: ask.wishes.map(() => null), unsure: [], costs: [], result: null, modelId: null, parts: null, endedAt: null };
}
export const paid = (run: Run): number => run.costs.reduce((n, c) => n + (c.usd ?? 0), 0);
export const isRun = (v: unknown): v is Run => { const r = v as Run | null; return !!r && r.version === 1 && typeof r.id === 'string' && !!r.ask && Array.isArray(r.steps) && Array.isArray(r.costs); };
/** A run as it was stored while the page was closed: nobody works on it now. */
export function reopened(run: Run): Run {
  if (run.state !== 'running') return run;
  return { ...run, state: 'stopped', needs: null, problem: 'The page was closed while this was going on.', steps: run.steps.map((s) => (s.state === 'running' ? { id: s.id, state: 'stopped', seconds: s.seconds } : s)) };
}

export class Runner {
  private stopping = new AbortController();
  private working = false;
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
      get limitUsd() { return now().ask.limitUsd - paid(now()); },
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
    const { signal } = (this.stopping = new AbortController());
    // Without a model, a computer that was ended has to be there again.
    if (this.open('model') && this.run.steps.some((s) => s.id === 'end' && s.state !== 'waiting')) for (const id of ['computer', 'end'] as const) this.step(id, { state: 'waiting' });
    this.set({ state: 'running', problem: null, atLimit: false, endedAt: null });
    let opened = false; // by this very call: then it is on the screen, and the page is closed
    try {
      for (const { id } of this.run.steps) {
        if (!this.open(id)) continue;
        if ((id === 'form' || (id === 'split' && !opened)) && !this.kit.mayOpen()) { this.set({ state: 'ready' }); return this.run; }
        this.step(id, { state: 'running', beganAt: this.kit.now() });
        await this.keep();
        // Ending what costs money is never broken off.
        let how: StepState | void;
        try {
          if (signal.aborted && id !== 'end') throw new Stopped();
          how = await this.does[id](service, this.work(id, id === 'end' ? new AbortController().signal : signal));
        } catch (e) {
          await this.broke(id, e, service, signal);
          return this.run;
        }
        // Going on is right although the computer may still be there, but the step was not done.
        this.finish(id, how ?? (id === 'end' && this.run.computerOn ? 'failed' : 'done'));
        opened ||= id === 'form';
        await this.keep();
      }
      this.set({ state: 'done', endedAt: this.kit.now() });
      return this.run;
    } finally {
      this.working = false;
      await this.keep().catch(() => undefined);
    }
  }
  private open(id: StepId): boolean { return this.run.steps.some((s) => s.id === id && s.state !== 'done' && s.state !== 'skipped'); }
  private finish(id: StepId, state: StepState): void {
    const s = this.run.steps.find((x) => x.id === id)!;
    this.set({ needs: null, steps: this.run.steps.map((x) => (x.id === id ? { id, state, seconds: s.seconds + (s.beganAt === undefined ? 0 : (this.kit.now() - s.beganAt) / 1000) } : x)) });
  }
  /** One that was said to be on still is the same one again: it is paid once. */
  private spent(cost: Cost | null): void { if (cost) this.set({ costs: [...this.run.costs.filter((c) => !(c.stillOn && c.what === cost.what)), cost] }); }

  private async broke(id: StepId, e: unknown, service: Service, signal: AbortSignal): Promise<void> {
    const stopped = e instanceof Stopped || signal.aborted, limit = !stopped && e instanceof LimitReached;
    // What nobody foresaw, such as a full browser, does not throw away a model that is paid for: the limit still holds on its computer.
    const paidFor = !(e instanceof Fault) && !!this.run.held['job'], there = !stopped && (e instanceof StillThere || paidFor);
    if (!(e instanceof Fault) && !stopped) console.warn('A step of making a model failed:', e);
    this.finish(id, stopped ? 'stopped' : 'failed');
    // What costs money ends first, before anything is said.
    if (!there && (id === 'computer' || id === 'model')) await this.end(service);
    this.set({
      state: stopped ? 'stopped' : 'failed', atLimit: limit, endedAt: this.kit.now(),
      problem: stopped ? null : e instanceof Fault ? e.message : id === 'form' ? 'The model could not be opened. It is still here.' : there ? 'Something went wrong here, perhaps because the browser has no room left. The model may still be on the graphics computer: take the run up again.' : AFTER.includes(id) ? 'This did not work. The model is not changed by it.' : 'Something went wrong here. Nothing you gave is lost.',
    });
  }
  /** Ends the computer. Whether it is gone is in the receipt, and until that is known the run says that one may be running. */
  private async end(service: Service): Promise<void> {
    if (!service.end || !this.open('end')) return;
    this.step('end', { state: 'running', beganAt: this.kit.now() });
    let cost: Cost | null = null, gone = false;
    try {
      cost = await service.end(this.work('end', new AbortController().signal));
      gone = !cost?.stillOn;
    } catch { /* Not known to be gone. */ }
    this.spent(cost);
    this.set({ computerOn: !gone, ...(gone && { spentUsd: null, since: null, spentAt: null, held: {} }) });
    this.finish('end', gone ? 'done' : 'failed');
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
      if (figure.trouble) throw new Fault(`${figure.trouble} Nothing was rented. Press “New” to give other pictures, or go on with these.`);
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
      if (!data) throw new Fault('The model is no longer on this computer. Start again with the same pictures.');
      const { result, modelId, seen } = await this.kit.open(this.run, data, this.run.held['fileName'] ?? this.run.ask.fileName ?? 'model.glb', work.signal, async (id) => { this.set({ modelId: id }); await this.keep(); });
      this.spent({ what: 'This computer', seconds: (this.kit.now() - began) / 1000, usd: null });
      this.set({ result, modelId });
      for (const [side, picture] of Object.entries(seen)) await this.kit.files.write(this.run.id, seenName(side as Side), picture);
      // From here on the model is in Your 3D models, once is enough.
      if (modelId) await this.kit.files.drop(this.run.id, MODEL);
    },
    split: async (_, work) => { this.set({ parts: await this.kit.split(this.run, work.signal) }); },
    check: async (_, work) => {
      const began = this.kit.now(), seen: Partial<Record<Side, Uint8Array>> = {};
      for (const side of SIDES) { const p = await this.kit.files.read(this.run.id, seenName(side)); if (p) seen[side] = p; }
      if (!seen.front) throw new Fault('There are no pictures of the finished model to look at.');
      const { wishes, unsure, parts } = await this.kit.look(work, seen), { figure } = this.run;
      this.set({ seen: wishes, unsure: [...new Set([...this.run.unsure, ...unsure])], ...(figure && parts && { figure: { ...figure, seen: figure.parts.map((_, i) => parts[i] ?? null) } }) });
      this.spent({ what: 'ChatGPT', seconds: (this.kit.now() - began) / 1000, usd: null, about: 'looked at the model' });
    },
  };

  /** Ends the step it is at, and with it what costs money. */
  stop(): void { this.stopping.abort(); }
  /** Goes on without a step that is not needed. */
  skip(id: StepId): Promise<Run> {
    if (!this.working) this.step(id, { state: 'skipped' });
    return this.go();
  }
  /** Only has the computer removed, for a run that is not taken up again. */
  async endComputer(): Promise<void> {
    const service = this.kit.service(this.run.ask.service);
    if (this.working || !service) return;
    this.working = true;
    try {
      if (!this.open('end')) this.step('end', { state: 'waiting' });
      await this.end(service);
    } finally {
      this.working = false;
      await this.keep().catch(() => undefined);
    }
  }
  /** The person has looked: the computer that may have been running is not there any more. */
  async sawGone(): Promise<void> {
    const service = this.kit.service(this.run.ask.service), { earlier, computerOn, since, spentAt, spentUsd } = this.run, startedAt = earlier ?? since;
    // What it had cost when it was last heard of belongs on the receipt.
    if (computerOn && !this.working && since && spentAt && !this.run.costs.some((c) => c.stillOn)) this.spent({ what: 'RunPod', seconds: Math.max(0, (spentAt - Date.parse(since)) / 1000), usd: spentUsd, stillOn: true });
    if (startedAt) await service?.forget?.(startedAt);
    this.set({
      earlier: null,
      ...(computerOn && !this.working && {
        computerOn: false, spentUsd: null, since: null, spentAt: null, held: this.run.held['fileName'] ? { fileName: this.run.held['fileName'] } : {},
        steps: this.run.steps.map((s) => (s.id === 'end' ? { ...s, state: 'done' as const } : s)),
        costs: this.run.costs.map(({ stillOn, ...c }) => (stillOn ? { ...c, atLeast: true } : c)),
      }),
    });
    await this.keep();
  }
  allow(limitUsd: number): void { if (!this.working) this.set({ ask: { ...this.run.ask, limitUsd } }); }
}
