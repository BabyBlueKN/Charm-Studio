/** A run that makes a 3D model (W-74), and the shape of a service that can do it. Another service is one file with a `Service` and a line in `services.ts`. */
import type { Figure, Side } from './wishes';

export type StepId = 'figure' | 'wishes' | 'computer' | 'model' | 'end' | 'form' | 'split' | 'check';
/** Which size of the model was given. The others follow from its shape. */
export type Measure = 'height' | 'width' | 'depth';
/** Whether a part can be seen on the finished model. `wish`: a wish took it away. Null: nobody looked. */
export type Seen = boolean | 'wish' | null;
export type StepState = 'waiting' | 'running' | 'done' | 'skipped' | 'failed' | 'stopped';
export interface Step { id: StepId; state: StepState; /** All tries together. */ seconds: number; beganAt?: number; /** What it does just now, in words. */ note?: string }
export interface Ask {
  name: string;
  service: string;
  pictures: { side: Side; type: 'image/png' | 'image/jpeg' }[];
  /** Where the model comes from when somebody has it already. */
  fileName: string | null;
  measure: Measure;
  sizeMm: number;
  /** A height goes up to this share of the figure, counted from its feet: 1 is its very top. */
  upTo: number;
  wishes: string[];
  /** ChatGPT changes the pictures by the wishes first, and looks for them on the finished model. */
  changePictures: boolean;
  /** ChatGPT looks at the pictures before anything is rented, and beside them at the finished model. Missing in runs of before. */
  describe?: boolean;
  /** At the end the parts for printing are proposed. Nothing is cut. */
  split: boolean;
  limitUsd: number;
}
/** A line of the receipt: measured, never estimated. `usd` null: no money, or a price that nobody told. */
export interface Cost { what: string; seconds: number; usd: number | null; about?: string; /** A rented computer that is not known to be gone. */ stillOn?: boolean; /** It was gone some time after this, nobody knows when. Only in runs of before: now the most is counted. */ atLeast?: boolean; /** It is gone, nobody knows since when: this is the most it can have cost. */ atMost?: boolean; /** It cost money, and nobody knows how much. */ unknown?: boolean; /** The person has named a new amount since, on top of what is not known. */ passed?: boolean; /** When the computer was started that this is for, and when RunPod stops it at the latest. */ of?: string; stopAt?: string }
export interface Result { tallMm: number; size: [number, number, number]; triangles: number; closed: boolean; done: string[]; left: string | null; /** The width or depth that was asked for would have made it taller than the app takes. */ capped?: boolean }
export interface Run {
  version: 1;
  id: string;
  madeAt: number;
  ask: Ask;
  /** `ready`: the model is here and waits to be opened. */
  state: 'running' | 'stopped' | 'failed' | 'ready' | 'done';
  steps: Step[];
  problem: string | null;
  /** Stopped because more would have gone over the limit. */
  atLimit: boolean;
  /** A rented computer may be running for this run. */
  computerOn: boolean;
  spentUsd: number | null;
  /** When that computer was started, and when `spentUsd` was true. */
  since: string | null;
  spentAt: number | null;
  /** Its own name, and when it last answered. Missing in runs of before. */
  computerId?: string | null;
  heardAt?: number | null;
  /** False while it is not known whether it was created at all. Its price, and when RunPod stops it at the latest. */
  connected?: boolean | null;
  pricePerHour?: number | null;
  stopAt?: string | null;
  /** A computer has to go that is not known to be gone: the app goes on trying. */
  mustEnd?: boolean;
  /** It was stopped while it waited for a computer: one that is connected for it later is removed at once. */
  unwanted?: boolean;
  /** The number of the request that the owner may say yes to, while `needs` is a computer. It counts once. */
  approval?: string | null;
  /** The person has named an amount that no computer was told yet. Only that may move its limit later. */
  named?: boolean;
  /** The service has to have a computer started first; what to ask for. `other`: one is on for another run, and only one is rented at a time. */
  needs: 'computer' | 'earlier' | 'other' | null;
  /** When a computer was started that does not answer and is not known to be gone: it may still be running and cost money. */
  earlier: string | null;
  /** What the service wants to find again when the run is taken up. */
  held: Record<string, string>;
  /** Whether each wish was carried out in the pictures; null: nobody looked. */
  wishes: (boolean | null)[];
  /** Whether each can be seen on the finished model; null: nobody looked. */
  seen: (boolean | null)[];
  unsure: string[];
  /** What ChatGPT saw in the pictures, and which of its parts can be seen on the finished model; null: nobody looked. Missing in runs of before. */
  figure?: (Figure & { seen: Seen[] }) | null;
  costs: Cost[];
  result: Result | null;
  /** The model in Your 3D models. */
  modelId: string | null;
  /** How many parts were proposed; null: not asked for, or not yet. */
  parts: number | null;
  endedAt: number | null;
}

/** What a run knows of a computer when it has none. */
export const noComputer = { computerOn: false, spentUsd: null, since: null, spentAt: null, computerId: null, heardAt: null, connected: null, pricePerHour: null, stopAt: null } as const;

/** What a service gets to work with. */
export interface Work {
  readonly run: Run;
  readonly signal: AbortSignal;
  /** What may still be spent. */
  readonly limitUsd: number;
  picture(side: Side): Promise<{ data: Uint8Array; type: string } | null>;
  /** Changes what is known of the run, and stores it. */
  know(change: Partial<Pick<Run, 'held' | 'computerOn' | 'spentUsd' | 'since' | 'spentAt' | 'computerId' | 'heardAt' | 'connected' | 'pricePerHour' | 'stopAt' | 'named' | 'needs' | 'approval' | 'earlier' | 'costs'>>): Promise<void>;
  say(note: string): void;
  /** Ends at once when the run is stopped. */
  pause(seconds: number): Promise<void>;
  now(): number;
}
export interface Service {
  id: string;
  name: string;
  about: string;
  /** What has to be given: pictures with one of the front, or a file with a model. */
  needs: 'pictures' | 'file';
  /** The sides it can use. */
  takes: readonly Side[];
  /** Who gets the pictures. Empty: nothing leaves this computer. */
  sendsTo: readonly string[];
  /** Null: it costs nothing. */
  cost: { usd: number; minutes: number; how: string } | null;
  /** The licence of what makes the model, in plain words. */
  terms: string | null;
  steps: readonly StepId[];
  /** Null when it can be used here now, or why not. */
  why(): Promise<string | null>;
  /**
   * Whether a computer of it is on, whoever had it started and when. One that is on is noted in the run with what it has cost, and told the limit
   * unless it is the one that was `told` already. Unanswered when nobody knows; a fault when it has to go.
   */
  look?(work: Work, told: string | null): Promise<{ on: boolean; told: string | null }>;
  /** Waits until its computer can work. */
  computer?(work: Work): Promise<void>;
  /** Gives back the model. Called again after a stop: what it held (`run.held`) it finds again. */
  make?(work: Work): Promise<{ fileName: string; data: Uint8Array }>;
  /** The model is stored here: the service may forget it. */
  stored?(work: Work): Promise<void>;
  /** Ends all that costs money. Called after the model, and after a stop, a fault or the limit. Null when there was nothing to end. */
  end?(work: Work): Promise<Cost | null>;
  /** The person has seen that the computer that was started then is gone. A fault when it still answers. */
  forget?(startedAt: string, ran: boolean): Promise<void>;
}

/** A fault that is told as it is written. */
export class Fault extends Error {}
/** The work goes on without us, and can be taken up again: nothing is ended. */
export class StillThere extends Fault {}
/** Going on would cost more than was allowed. */
export class LimitReached extends Fault {}
/** No answer to one request: nothing is known by it, and it can be asked again. */
export class Unanswered extends Fault {}
export class Stopped extends Error {}
