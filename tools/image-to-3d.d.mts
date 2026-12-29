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
export interface Rental { id: string; file: string; url: string | null; token: string; pricePerHour: number | null; gpu: string | null; limitUsd: number | null; startedAt: string; stopAt: string | null }
export function readRentals(): { rentals: Rental[]; unsure: boolean };
export function dropRental(rental: Pick<Rental, 'id' | 'file'>): void;
export function fingerprint(key: string): string;
export function readRent(args: string[], now?: number): { startedAt: string; stopAt: string; pricePerHour: number; limitUsd: number; gpu: string };
export function makeModel(gateway: Gateway, picture: Uint8Array, options?: object, hooks?: Hooks & { views?: Record<string, Uint8Array> }): Promise<Made>;
export function fetchModel(gateway: Gateway, id: string, hooks?: Hooks): Promise<Made>;
export function forgetJob(gateway: Gateway, id: string, hooks?: { send?: Send }): Promise<boolean>;
