/**
 * The printers at home, as the server on the owner's computer hears them (W-85, tools/printers.ts). Asked for only while something on the
 * page shows them and the page is seen. Nothing here can send anything to a printer, and nothing of it is stored.
 */
import { useEffect } from 'react';
import { create } from 'zustand';
import type { Heat, Phase, PrinterNow } from './status';

export const PRINTERS_AT = '/__charm_printers';
/** `off`: does not answer. `code`: its access code is wrong. `other`, `changed`: another printer, or another certificate than the first time. `unsaved`: its certificate cannot be kept on the computer. */
export type LinkState = 'connecting' | 'on' | 'off' | 'code' | 'other' | 'changed' | 'unsaved';
export interface Printer extends Partial<PrinterNow> { id: string; name: string; model: string; link: LinkState; /** Its camera can be shown here. */ camera?: boolean }

/** Of each model of which there are several: the number of the one that was chosen, or '' while none is. */
type Which = Readonly<Record<string, string>>;
const WHICH = 'charm-studio:which-printer', ADDED = 'charm-studio:printers-added';
/** Kept in this browser, so that it is known also while the computer at home does not answer. Numbers only, no names. */
export function readWhich(raw: string | null): Which {
  try {
    const x: unknown = JSON.parse(raw ?? '{}');
    return typeof x === 'object' && x !== null && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).slice(0, 20).filter(([, v]) => typeof v === 'string' && /^(p[0-9a-f]{1,12})?$/.test(v)) as [string, string][]) : {};
  } catch { return {}; }
}
const stored = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };
/** `there`: the server has printers for this person. Null: not asked yet. `lost`: the last question was not answered. `added`: there were printers the last time it was known, so that the tab is there at once. */
export const usePrinters = create<{ there: boolean | null; list: Printer[]; lost: boolean; which: Which; added: boolean }>(() => ({ there: null, list: [], lost: false, which: readWhich(stored(WHICH)), added: stored(ADDED) === 'yes' }));
function keepAdded(added: boolean): void {
  if (added === usePrinters.getState().added) return;
  usePrinters.setState({ added });
  try { if (added) localStorage.setItem(ADDED, 'yes'); else localStorage.removeItem(ADDED); } catch { /* This visit only. */ }
}
function keepWhich(which: Which): void {
  const now = JSON.stringify(which);
  if (now === JSON.stringify(usePrinters.getState().which)) return;
  usePrinters.setState({ which });
  try { if (now === '{}') localStorage.removeItem(WHICH); else localStorage.setItem(WHICH, now); } catch { /* This visit only. */ }
}
/** What is chosen now that the printers are known: a printer that is gone is not, and of a model with one printer nothing is asked. */
function whichOf(list: readonly Printer[], was: Which): Which {
  const all = new Map<string, string[]>();
  for (const p of list) all.set(modelOf(p.model), [...all.get(modelOf(p.model)) ?? [], p.id]);
  return Object.fromEntries([...all].filter(([, ids]) => ids.length > 1).map(([m, ids]) => [m, ids.includes(was[m] ?? '') ? was[m]! : '']));
}
/** How often it is asked while somebody looks, and after no answer (ms). */
const EVERY = 4000, AFTER = 15_000;
type Fetch = typeof fetch;

/** The server said no: nothing stays, not even the names, whoever heard it. */
export function refused(): void {
  stopAsking();
  keepWhich({});
  keepAdded(false);
  usePrinters.setState({ there: false, list: [], lost: false });
}
let asking: AbortController | null = null;
/** An answer that is still on its way is not wanted any more: it would bring back what was cleared, or something older. */
export const stopAsking = (): void => { asking?.abort(); asking = null; };
/** Whether the server has printers for this person. The printers themselves are not asked. */
async function askThere(get: Fetch, signal: AbortSignal): Promise<void> {
  const r = await get('/__charm_status', { redirect: 'error', cache: 'no-store', signal });
  // Where there were printers this is no answer, and it is tried again.
  if (!r.ok && usePrinters.getState().added) throw new Error();
  const there = r.ok && ((await r.json()) as { printers?: unknown } | null)?.printers === true;
  if (signal.aborted) return;
  usePrinters.setState({ there });
  if (r.ok) keepAdded(there);
  if (r.ok && !there) keepWhich({});
}
/** Once when the app is opened, for its tab. Without an answer it stays as it was the last time. */
export async function lookForPrinters(get: Fetch = fetch): Promise<void> {
  if (lookers || usePrinters.getState().there !== null) return;
  const { signal } = asking ??= new AbortController();
  await askThere(get, signal).catch(() => undefined);
}
export async function askPrinters(get: Fetch = fetch): Promise<void> {
  stopAsking();
  const { signal } = asking = new AbortController();
  try {
    if (usePrinters.getState().there === null) {
      await askThere(get, signal);
      if (signal.aborted) return;
    }
    if (!usePrinters.getState().there) return;
    const r = await get(PRINTERS_AT, { redirect: 'error', cache: 'no-store', headers: { 'X-Charm-Printers': '1' }, signal });
    if (signal.aborted) return;
    if (r.status === 401 || r.status === 403) return refused();
    if (!r.ok) throw new Error();
    const list = ((await r.json()) as { printers: Printer[] }).printers;
    if (signal.aborted) return;
    usePrinters.setState({ list, lost: false });
    keepAdded(true);
    keepWhich(whichOf(list, usePrinters.getState().which));
  } catch {
    if (signal.aborted) return;
    // What was said before may be old: it is not shown as if it were so now.
    // Where there were printers it is tried again.
    usePrinters.setState((s) => ({ there: s.there ?? s.added, lost: s.there ?? s.added, list: s.list.map(({ id, name, model }) => ({ id, name, model, link: 'connecting' })) }));
  }
}

let lookers = 0, timer: ReturnType<typeof setTimeout> | undefined;
async function round(): Promise<void> {
  clearTimeout(timer);
  timer = undefined;
  if (!lookers) return;
  if (!document.hidden) await askPrinters();
  const { there, lost } = usePrinters.getState();
  // Without printers it is asked once for each time the page is opened.
  clearTimeout(timer);
  if (lookers && there !== false) timer = setTimeout(() => void round(), lost ? AFTER : EVERY);
}
const seen = (): void => { if (!document.hidden) void round(); };
/** The printers, kept up to date while the component is there. */
export function useLivePrinters(): { list: readonly Printer[]; lost: boolean } {
  const list = usePrinters((s) => s.list), lost = usePrinters((s) => s.lost);
  useEffect(() => {
    if (!lookers++) {
      usePrinters.setState({ there: null });
      document.addEventListener('visibilitychange', seen);
      void round();
    }
    return () => {
      if (--lookers) return;
      clearTimeout(timer);
      stopAsking();
      document.removeEventListener('visibilitychange', seen);
      // Shown as new when the page is opened again.
      usePrinters.setState({ list: [], lost: false });
    };
  }, []);
  return { list, lost };
}

/** "1 h 20 min". */
export const minutesWords = (min: number): string => { const m = Math.max(0, Math.round(min)), h = Math.floor(m / 60); return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`; };
const PHASE: Readonly<Record<Phase, string>> = { idle: 'Ready', preparing: 'Getting ready', printing: 'Printing', paused: 'Paused', finished: 'Finished', failed: 'Stopped' };
type State = Pick<Printer, 'link' | 'status'>;
/** How it is, in one word or two: "Printing". */
export function stateOnly({ link, status }: State): string {
  if (link !== 'on' || !status) return { connecting: 'Connecting…', on: 'Connected', off: 'Not reachable', code: 'Wrong access code', other: 'Another printer', changed: 'Not recognized', unsaved: 'Certificate not saved' }[link];
  return status.phase ? PHASE[status.phase] : 'Connected';
}
/** With how far it is: "Printing 43 %, 1 h 20 min left". */
export function stateWords(p: State): string {
  const { link, status } = p;
  if (link !== 'on' || !status?.phase) return stateOnly(p);
  const busy = status.phase === 'printing' || status.phase === 'paused';
  return [`${PHASE[status.phase]}${busy && status.percent !== null ? ` ${status.percent} %` : ''}`, busy && !!status.minutesLeft && `${minutesWords(status.minutesLeft)} left`].filter(Boolean).join(', ');
}
/** For the short line: "printing, 43 %". A problem comes before everything. */
export function inShort(p: State): string {
  const s = p.link === 'on' ? p.status : undefined, words = s?.fault ? 'Problem' : stateOnly(p);
  return `${words[0]!.toLowerCase()}${words.slice(1)}${s && s.percent !== null ? `, ${s.percent} %` : ''}`;
}
/** For the dot beside it: at work, waiting for somebody, or not to be heard. */
export type Mood = 'wait' | 'bad' | 'look' | 'busy' | 'good';
export const moodOf = ({ link, status }: State): Mood => (link === 'connecting' ? 'wait' : link !== 'on' ? 'bad' : status?.fault || status?.phase === 'paused' || status?.phase === 'failed' ? 'look' : status?.phase === 'printing' || status?.phase === 'preparing' ? 'busy' : 'good');
const TELLS: readonly Mood[] = ['look', 'busy', 'good', 'wait', 'bad'];
/** Of several the one that waits for somebody, then one that prints. One that is switched off has least to tell. */
export const mostToTell = (list: readonly Printer[]): Printer | undefined => TELLS.flatMap((m) => list.filter((p) => moodOf(p) === m))[0];
/** A1 and P1 have no thermometer in their chamber, though some of them name a number. */
export function tempsOf({ temps, model }: Pick<Printer, 'temps' | 'model'>): (Heat & { name: string })[] {
  const n = temps?.nozzles ?? [], two = n.length > 1;
  return [...n.map((h, k) => ({ name: two ? (k ? 'Right nozzle' : 'Left nozzle') : 'Nozzle', ...h })), ...(temps?.bed ? [{ name: 'Plate', ...temps.bed }] : []), ...(temps?.chamber && !/^(A1|P1)/i.test(modelOf(model)) ? [{ name: 'Chamber', ...temps.chamber }] : [])];
}
/** "198 °C, heating to 220 °C". */
export const heatWords = ({ now, to }: Heat): string => `${now} °C${to !== null && to - now > 3 ? `, heating to ${to} °C` : ''}`;
/** What to do about it, where something is wrong. */
export const LINK_HELP: Readonly<Partial<Record<LinkState, string>>> = {
  off: 'Is it switched on, and in the same home network as the computer with Charm Studio?',
  code: 'The access code has changed. It is on the printer’s screen, in the network settings. To enter the new one, run npm run printers:add on the computer with Charm Studio, then start Charm Studio again.',
  other: 'Another printer answers at this address. Check the address and the serial number in the file of the printers on the computer.',
  changed: 'It does not show the same certificate as the first time, so the access code was not sent. After a new mainboard this is normal; otherwise look at your home network first.',
  unsaved: 'The computer with Charm Studio cannot save the certificate that this printer shows, so nothing is read from it. It tries again by itself. If this stays, see whether its disk is full or the folder with the file of the printers is locked.',
};
const modelOf = (s: string): string => s.replace(/^Bambu Lab /i, '').trim().toLowerCase();
/** The printers of a model, by the name on the page ("A1", "X2D"). */
export const printersOf = (list: readonly Printer[], model: string): Printer[] => list.filter((p) => modelOf(p.model) === modelOf(model));
/** The one of a model. Where there are several, only the one that was chosen: never one that takes the place of another because that is switched off. */
export const printerOf = (list: readonly Printer[], model: string, which: Readonly<Record<string, string>>): Printer | undefined => {
  const mine = printersOf(list, model);
  return mine.length > 1 ? mine.find((p) => p.id === which[modelOf(model)]) : mine[0];
};
export const chooseWhich = (model: string, id: string): void => keepWhich({ ...usePrinters.getState().which, [modelOf(model)]: id });
/** Under what a person's word on a printer is kept: its model, and its number where there are several, never its name. Null: it was not said which is meant. While the printers are not known it goes by what was known last. */
export function saidUnder(list: readonly Printer[], model: string, which: Which): string | null {
  const last = which[modelOf(model)], several = list.length ? printersOf(list, model).length > 1 : last !== undefined;
  return !several ? model : last ? `${model}: ${last}` : null;
}
