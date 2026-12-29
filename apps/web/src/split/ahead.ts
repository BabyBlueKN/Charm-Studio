/**
 * The next try of a cut, worked out ahead in a second worker while the model's own worker still makes the one before it (2026-12-29). It changes
 * nothing in a cut: both workers run the same code on the same numbers, and what was made ahead is taken only where this worker would have
 * made it next. What is not needed any more is stopped at once, by ending that worker; and whatever goes wrong there, the work is done here.
 */
import * as Comlink from 'comlink';
import { splitterDefaults } from '@charm-studio/defaults';

/** Whether there is room for a second worker. A page is not told how much memory is free: what the computer has, how large the model is and what the cutting library holds already stand for it. Where the browser does not say, there is none. */
export function roomAhead(triangles: number, heldBytes: number, { deviceMemory: gb = 0, hardwareConcurrency: cores = 1, userAgentData: phone }: { deviceMemory?: number; hardwareConcurrency?: number; userAgentData?: { mobile?: boolean } } = globalThis.navigator ?? {}, most = splitterDefaults.ahead): boolean {
  return gb >= most.leastGb && cores >= most.leastCores && !phone?.mobile && triangles <= most.mostTriangles && heldBytes <= most.mostHeldBytes;
}

/** The page starts and ends the worker: it is never busy, so that both happen at once. */
export interface Starter { start(): Promise<MessagePort | null>; end(): void }
/** `A`: what the second worker can be asked. */
export class Ahead<A> {
  private api: Comlink.Remote<A> | null = null;
  private gone: Promise<undefined> | null = null;
  private leave: () => void = () => undefined;
  private pending = 0;
  private soon: ReturnType<typeof setTimeout> | undefined;
  constructor(private readonly starter: Starter) {}

  /** The worker, once it answers; null when it cannot be had soon: then the cut goes on without it. */
  async begin(): Promise<Comlink.Remote<A> | null> {
    clearTimeout(this.soon);
    if (this.api) return this.api;
    let late: ReturnType<typeof setTimeout> | undefined;
    const port = await Promise.race([this.starter.start().catch(() => null), new Promise<null>((done) => { late = setTimeout(() => done(null), splitterDefaults.ahead.startMs); })]);
    clearTimeout(late);
    if (!port) { this.stop(); return null; }
    this.gone = new Promise((done) => { this.leave = () => done(undefined); });
    return (this.api = Comlink.wrap<A>(port));
  }

  /** Asks for something ahead. Undefined when it could not be made there, for whatever reason. */
  ask<T>(work: (api: Comlink.Remote<A>) => Promise<T>): Promise<T | undefined> {
    const { api, gone } = this;
    if (!api || !gone) return Promise.resolve(undefined);
    this.pending++;
    // Whatever failed there, that worker is not asked again: its library may be broken.
    const made = work(api).then((v) => { if (this.api === api) this.pending--; return v; }, () => { if (this.api === api) this.stop(); return undefined; });
    return Promise.race([made, gone]);
  }

  /** The cut is done: what is still being made is not needed. An idle worker stays a while for the next cut. */
  rest(): void {
    if (this.pending) return this.stop();
    clearTimeout(this.soon);
    if (this.api) this.soon = setTimeout(() => this.stop(), splitterDefaults.ahead.idleMs);
  }

  /** Ends the worker, also in the middle of its work. */
  stop(): void {
    clearTimeout(this.soon);
    this.starter.end();
    this.lost();
  }

  /** The worker is no longer there. */
  lost(): void {
    this.api = null;
    this.pending = 0;
    this.leave();
  }
}
