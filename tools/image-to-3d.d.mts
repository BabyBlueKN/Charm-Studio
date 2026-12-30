/** The parts of the picture-to-3D client that the app's own server uses (apps/web/generateServer.ts) and the tests. */
export interface Gateway { url: string; token: string }
type Send = (url: string, init: RequestInit) => Promise<Response>;
interface Made { id: string; glb: Uint8Array; info: Record<string, unknown>; seconds: number; totalSeconds: number }
interface Hooks { send?: Send; wait?: number; poll?: number; now?: () => number }
export const settingsFile: () => string;
export const newToken: () => string;
export function podUrl(pod: string): string;
export function checkGateway(gateway: { url?: unknown; token?: unknown }): Gateway;
export function readOptions(args: string[]): Record<string, unknown>;
/** A rented computer as it is kept on this one. `id`: its own name, also at RunPod. `url`: null until it is known which Pod it became. */
export interface Rental { id: string; /** The run of the app that it was rented for: only that one uses and ends it. Null: it is only shown. */ run: string | null; file: string; url: string | null; token: string; pricePerHour: number | null; gpu: string | null; limitUsd: number | null; startedAt: string; stopAt: string | null; /** Its run was stopped before its Pod was there. */ unwanted: boolean }
export function readRentals(): { rentals: Rental[]; unsure: boolean };
export function dropRental(rental: Pick<Rental, 'id' | 'file'>): void;
/** What is left for the run of one that is gone. `ran`: whether it was ever created. */
export interface Over { id: string; run: string; gpu: string | null; pricePerHour: number | null; startedAt: string; stopAt: string | null; goneAt: string; ran: boolean }
/** Somebody has seen that it is gone: its record goes, and its run is left a word of it. */
export function endRental(rental: Rental, ran?: boolean): void;
export function overRentals(run: string | null): { over: Over[]; unsure: boolean };
/** Its run has it on the receipt. */
export function countedRental(id: string, run: string): void;
/** It is for another run from now on. */
export function giveRental(rental: Pick<Rental, 'id' | 'file'>, run: string): void;
export function wantRental(rental: Rental, wanted: boolean): void;
/** Somebody is at the records just now: ask again. */
export class Busy extends Error {}
export function locked<T>(work: () => T, waitMs?: number): T;
/** The number of a request for one computer, which `rent` takes once. Null: there is a computer already, or one that is not counted yet. */
export function askRental(run: string | null, limitUsd: number): string | null;
export function withdrawAsks(runs: readonly string[]): void;
/** So long the weights may take: a longest time, and never so long that no model can be made any more within the amount. */
export const LOAD_MINUTES: number;
export const MODEL_MINUTES: number;
export function fingerprint(key: string): string;
export function readRent(args: string[], now?: number): { approval: string; run: string | null; startedAt: string; stopAt: string; readyBy: string; pricePerHour: number; limitUsd: number; gpu: string };
export function makeModel(gateway: Gateway, picture: Uint8Array, options?: object, hooks?: Hooks & { views?: Record<string, Uint8Array> }): Promise<Made>;
export function fetchModel(gateway: Gateway, id: string, hooks?: Hooks): Promise<Made>;
export function forgetJob(gateway: Gateway, id: string, hooks?: { send?: Send }): Promise<boolean>;
