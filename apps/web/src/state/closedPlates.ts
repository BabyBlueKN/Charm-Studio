/**
 * Openings drawn in a stamp's outline went through its plate, until the plate was made closed as the current standard asks. A set that was
 * saved before that gives another stamp now than the one that may have been printed: this is said once for each design, when it is opened.
 */
import { openPlatesUntil } from '@charm-studio/defaults';
import type { NodeId, Project } from '@charm-studio/document';
import type { NodeResult } from '@charm-studio/kernel/browser';
import { docStore, toast, useApp } from './app';

const KEY = 'charm-studio.closed-plates', MOST = 300;
/** Told in this visit, also where the browser keeps nothing. */
const now = new Set<string>();
const told = (): string[] => { try { const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; } };

/** The stamps of an older design whose plates had openings and are closed now. */
export const closedPlates = (p: Pick<Project, 'createdAt' | 'nodes'>, results: ReadonlyMap<NodeId, Pick<NodeResult, 'info'>>): NodeId[] =>
  p.createdAt < openPlatesUntil ? Object.values(p.nodes).filter((n) => n.kind === 'stamp' && (results.get(n.id)?.info?.openingsClosed ?? 0) > 0).map((n) => n.id) : [];

export const closedPlatesSaid = (stamps: number): string => `${stamps > 1 ? `The plates of ${stamps} stamps in this design are` : 'The plate of the stamp in this design is'} closed now. Openings in the picture no longer go through ${stamps > 1 ? 'them' : 'it'}. A stamp you printed before can look different.`;

/** The design that was looked at last: only what was in it when it was opened counts. */
let seen = -1;
useApp.subscribe((s) => {
  if (docStore.loadEpoch === seen || s.project !== docStore.project || s.resultsProject !== s.project) return;
  seen = docStore.loadEpoch;
  const stamps = closedPlates(s.project, s.results), before = stamps.length ? told() : [];
  if (!stamps.length || now.has(s.project.id) || before.includes(s.project.id)) return;
  now.add(s.project.id);
  try { localStorage.setItem(KEY, JSON.stringify([...before, s.project.id].slice(-MOST))); } catch { /* It is said once more in the next visit. */ }
  toast(closedPlatesSaid(stamps.length), 'info', 15_000);
});
