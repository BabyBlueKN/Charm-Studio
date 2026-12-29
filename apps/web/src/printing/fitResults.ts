/**
 * Which gap fitted on which printer (W-70b): what the person found with the fit test piece, for one printer, nozzle and filament (the product,
 * in any colour). Kept in this browser like My filaments, and the same on phone and computer where that is on (sharedLists.ts).
 *
 * Nothing here changes a design. A kept gap is only offered beside the usual one, for the connectors of split models. Cookie cutters, stamps,
 * handles and locks have the gaps of their own standard (reference/charm-cookie-cutter/CURRENT_STANDARD.md) and never read this.
 */
import { create } from 'zustand';
import { later } from '@charm-studio/persistence';
import { testedGap, fitKey, fitsFile, isEmptyFit, joinFits, readFits, type Fit, type FitGaps, type FitKind, type Fits } from '../state/joinLists';

export type { Fit, FitGaps, FitKind };
export const FITS_KEY = 'charm-studio:fit-tests';
/** What a test is for. */
export type FitOn = Pick<Fit, 'printerId' | 'nozzleMm' | 'productId'>;

function read(): Fits {
  try {
    return readFits(JSON.parse(localStorage.getItem(FITS_KEY) ?? 'null')) ?? new Map();
  } catch {
    return new Map(); // storage is off in this browser, or it is damaged
  }
}
/** With what was removed. */
export const useFits = create<{ all: Fits }>(() => ({ all: read() }));
/** The last change could not be stored: what is in use is newer than what is stored. */
let unsaved = false;
function store(all: Fits): boolean {
  useFits.setState({ all });
  try {
    localStorage.setItem(FITS_KEY, JSON.stringify(fitsFile(all.values())));
    unsaved = false;
  } catch {
    unsaved = true;
  }
  return !unsaved;
}
/** Another window may have changed the stored ones. */
const inUse = (): Fits => (unsaved ? useFits.getState().all : read());

/** The same tests on the phone and the computer (sharedLists.ts), when that is on. */
export const fitsOutside = { changed: (): void => undefined };

/** Keeps what fitted; without any gap the test is removed. False when this browser does not keep it. */
export function keepFit(on: FitOn, gaps: FitGaps): boolean {
  const all = new Map(inUse()), key = fitKey(on);
  all.set(key, { printerId: on.printerId, nozzleMm: on.nozzleMm, productId: on.productId, gaps, at: later(all.get(key)?.at ?? 0) });
  const kept = store(joinFits(all.values()));
  fitsOutside.changed();
  return kept;
}
/** Joins what the other device has. Returns the tests as they are then. */
export function takeFits(there: Fits): Fits {
  const mine = inUse(), all = joinFits(mine.values(), there.values());
  // Tests that are the same stay the same ones, so nothing that shows them starts anew.
  if (JSON.stringify([...all]) !== JSON.stringify([...mine])) store(all);
  return all;
}
/** The tests there are, the newest first. */
export const fitList = (all: Fits): Fit[] => [...all.values()].filter((f) => !isEmptyFit(f)).sort((a, b) => b.at - a.at);
export const fitOf = (all: Fits, on: FitOn): Fit | null => { const f = all.get(fitKey(on)); return f && !isEmptyFit(f) ? f : null; };

/**
 * What to offer for a connector: the test of this printer, nozzle and filament (`fit`), or else one that is for something else (`other`). While
 * the filament is not known there is no `fit`: `other` is then the newest of this printer and nozzle, and the page asks whether it is that
 * filament. A design in several filaments gets the newest test that is for one of them, by name.
 */
export function fitFor(all: Fits, on: { printerId: string | null; nozzleMm: number; productIds: readonly string[] | null }, kind?: FitKind, lying = false): { fit: Fit | null; other: Fit | null } {
  const has = fitList(all).filter((f) => !kind || testedGap(f.gaps, kind, lying) !== undefined), here = has.filter((f) => f.printerId === on.printerId && f.nozzleMm === on.nozzleMm);
  const fit = here.find((f) => on.productIds?.includes(f.productId)) ?? null;
  return { fit, other: fit ? null : here[0] ?? has[0] ?? null };
}

if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === FITS_KEY || e.key === null) { unsaved = false; useFits.setState({ all: read() }); } });
