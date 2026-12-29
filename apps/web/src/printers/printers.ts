/**
 * The printers at home, as the server on the owner's computer hears them (W-85, tools/printers.ts). Asked for only while something on the
 * page shows them and the page is seen. Nothing here can send anything to a printer, and nothing of it is stored.
 */
import { useEffect } from 'react';
import { create } from 'zustand';
import type { Phase, PrinterNow } from './status';

export const PRINTERS_AT = '/__charm_printers';
/** `off`: does not answer. `code`: its access code is wrong. `other`, `changed`: another printer, or another certificate than the first time. `unsaved`: its certificate cannot be kept on the computer. */
export type LinkState = 'connecting' | 'on' | 'off' | 'code' | 'other' | 'changed' | 'unsaved';
export interface Printer extends Partial<PrinterNow> { id: string; name: string; model: string; link: LinkState; /** Its camera can be shown here. */ camera?: boolean }

/** `there`: the server has printers for this person. Null: not asked yet. `lost`: the last question was not answered. `which`: the one that was chosen where there are several of a model. */
export const usePrinters = create<{ there: boolean | null; list: Printer[]; lost: boolean; which: Readonly<Record<string, string>> }>(() => ({ there: null, list: [], lost: false, which: {} }));
/** How often it is asked while somebody looks, and after no answer (ms). */
const EVERY = 4000, AFTER = 15_000;
type Fetch = typeof fetch;

/** The server said no: nothing stays, not even the names, whoever heard it. */
export function refused(): void {
  stopAsking();
  usePrinters.setState({ there: false, list: [], lost: false, which: {} });
}
let asking: AbortController | null = null;
/** An answer that is still on its way is not wanted any more: it would bring back what was cleared, or something older. */
export const stopAsking = (): void => { asking?.abort(); asking = null; };
export async function askPrinters(get: Fetch = fetch): Promise<void> {
  stopAsking();
  const { signal } = asking = new AbortController();
  try {
    if (usePrinters.getState().there === null) {
      const r = await get('/__charm_status', { redirect: 'error', cache: 'no-store', signal });
      const there = r.ok && ((await r.json()) as { printers?: unknown } | null)?.printers === true;
      if (signal.aborted) return;
      usePrinters.setState({ there });
    }
    if (!usePrinters.getState().there) return;
    const r = await get(PRINTERS_AT, { redirect: 'error', cache: 'no-store', headers: { 'X-Charm-Printers': '1' }, signal });
    if (signal.aborted) return;
    if (r.status === 401 || r.status === 403) return refused();
    if (!r.ok) throw new Error();
    const list = ((await r.json()) as { printers: Printer[] }).printers;
    if (!signal.aborted) usePrinters.setState({ list, lost: false });
  } catch {
    if (signal.aborted) return;
    // What was said before may be old: it is not shown as if it were so now.
    usePrinters.setState((s) => ({ there: s.there ?? false, lost: s.there === true, list: s.list.map(({ id, name, model }) => ({ id, name, model, link: 'connecting' })) }));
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
/** How it is, in a few words: "Printing 43 %, 1 h 20 min left". */
export function stateWords({ link, status }: Pick<Printer, 'link' | 'status'>): string {
  if (link !== 'on' || !status) return { connecting: 'Connecting…', on: 'Connected', off: 'Not reachable', code: 'Wrong access code', other: 'Another printer', changed: 'Not recognized', unsaved: 'Certificate not saved' }[link];
  if (!status.phase) return 'Connected';
  const busy = status.phase === 'printing' || status.phase === 'paused';
  return [`${PHASE[status.phase]}${busy && status.percent !== null ? ` ${status.percent} %` : ''}`, busy && !!status.minutesLeft && `${minutesWords(status.minutesLeft)} left`].filter(Boolean).join(', ');
}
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
export const chooseWhich = (model: string, id: string): void => usePrinters.setState((s) => ({ which: { ...s.which, [modelOf(model)]: id } }));
