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
export function readConnect(args: string[], now?: number): { startedAt: string; pricePerHour?: number; gpu?: string };
export function makeModel(gateway: Gateway, picture: Uint8Array, options?: object, hooks?: Hooks & { views?: Record<string, Uint8Array> }): Promise<Made>;
export function fetchModel(gateway: Gateway, id: string, hooks?: Hooks): Promise<Made>;
export function forgetJob(gateway: Gateway, id: string, hooks?: { send?: Send }): Promise<boolean>;
