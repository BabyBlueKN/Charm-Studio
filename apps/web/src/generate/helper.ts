/** Asks the app's own server on this computer (`generateServer.ts`). On a phone, or where the app is only handed out, there is none. */
import { connect, pairingCode, post, useHelper } from '../ai/pairing';
import { Fault, Stopped, Unanswered } from './types';

export const NO_HELPER = 'Works only in the app on your own computer, opened with its helper.';
let pairing: Promise<void> | null = null;
/** Whether the server is there and takes what is asked. */
export async function helperThere(): Promise<boolean> {
  if (!pairingCode()) {
    // Another part of the app may be at it already.
    pairing ??= (async () => {
      for (let i = 0; i < 40 && useHelper.getState().checking; i++) await new Promise((go) => setTimeout(go, 250));
      if (!pairingCode()) await connect();
    })().finally(() => { pairing = null; });
    await pairing;
  }
  return !!pairingCode();
}
async function send(action: string, data: object, signal?: AbortSignal): Promise<Response> {
  if (!(await helperThere())) throw new Fault(NO_HELPER);
  // Without an answer `fetch` throws, for a server that is started anew as for a line that breaks.
  const once = (): Promise<Response> => post('/__charm_generate', { action, ...data }, signal).catch((e: unknown) => { if (signal?.aborted) throw e; throw new Unanswered(SILENT); });
  let r = await once();
  if (r.status === 403) {
    // The helper was started anew since, and knows nothing of this page.
    await connect();
    r = await once();
  }
  if (r.ok) return r;
  const { error } = (await r.json().catch(() => ({}))) as { error?: string };
  // 502: the server is there, but the graphics computer did not answer it.
  throw r.status === 502 || r.status === 403 ? new Unanswered(error ?? SILENT) : new Fault(error ?? NO_HELPER);
}
const SILENT = 'The app’s own server on this computer did not answer.', broken = (): never => { throw new Unanswered(SILENT); };
const unlessStopped = (signal: AbortSignal | undefined) => (e: unknown): never => { throw signal?.aborted ? new Stopped() : e; };
export const askHelper = <T>(action: string, data: object = {}, signal?: AbortSignal): Promise<T> => send(action, data, signal).then((r) => r.json().catch(broken) as Promise<T>).catch(unlessStopped(signal));
export const fetchFromHelper = (action: string, data: object, signal?: AbortSignal): Promise<Uint8Array> => send(action, data, signal).then(async (r) => new Uint8Array(await r.arrayBuffer().catch(broken))).catch(unlessStopped(signal));

/** Bytes as text for a request, in pieces, as a call takes only so many arguments. */
export function asText(data: Uint8Array): string {
  let s = '';
  for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(s);
}
export const asBytes = (text: string): Uint8Array => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
