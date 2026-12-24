/**
 * Taking pieces of a picture apart where their lines cross or meet, and putting them back (W-68).
 * The lines of one Ungroup share a mark in `source.label`, so files need nothing new: the list shows
 * them as one row, and they are not taken apart a second time.
 *
 * The piece as it was is remembered here, not in the document: Group gives it back point for point
 * when nothing about its lines has changed. After opening a file, Group makes one group of them.
 */
import type { Region } from '@charm-studio/contours';
import { newId } from '@charm-studio/core';
import type { CookieDesign, DesignContour, DesignEntity } from '@charm-studio/document';
import { groupPieces, partNames, ungroupPieces } from './designOps';

const MARK = 'lines_';
/** The Ungroup a piece came out of. */
export const linesMark = (e: DesignEntity): string | null => (e.source?.label?.startsWith(MARK) ? e.source.label : null);
/** Whether to look for lines in it at all: a drawn line is one line, and what came out of an Ungroup is done. */
export const mayBreak = (e: DesignEntity): boolean => e.kind !== 'stroke' && !linesMark(e) && !e.locked;

interface Taken { was: DesignEntity; now: Map<string, string> }
const memory: Taken[] = [];
const MOST = 400;
/** Taken apart before: Ungroup does it again at once, also when they were made a group since. */
export const wasTaken = (id: string): boolean => memory.some((t) => t.was.id === id);

const contour = (r: readonly (readonly [number, number])[]): DesignContour => ({ id: newId('c'), segments: r.map((q) => ({ id: newId('s'), start: [q[0], q[1]] as [number, number] })) });

/**
 * Put lines in the place of the pieces that have some, and mark them and the other chosen pieces as
 * one set. Returns the pieces that are chosen now, in the order of the design.
 */
export function takeApart(d: CookieDesign, ids: readonly string[], lines: ReadonlyMap<string, readonly Region[]>): string[] {
  ungroupPieces(d, ids);
  const label = newId(MARK.slice(0, -1)), made: string[] = [], taken: Taken[] = [];
  const mark = (e: DesignEntity) => ({ source: { ...(e.source ?? { origin: 'manual' as const }), label } });
  for (const e of d.entities.filter((x) => ids.includes(x.id))) {
    const parts = lines.get(e.id);
    if (e.locked || linesMark(e)) { made.push(e.id); continue; }
    const names = parts && partNames(d, e, parts.length);
    const { text: _, glyphId: __, ...plain } = e;
    const now: DesignEntity[] = parts && e.kind !== 'stroke'
      ? parts.map((g, k) => ({ ...structuredClone(plain as typeof e), ...mark(e), id: newId('e'), name: names![k]!, outer: contour(g.outer), holes: g.holes.map(contour) }))
      : [{ ...e, ...mark(e) }];
    d.entities.splice(d.entities.indexOf(e), 1, ...now);
    made.push(...now.map((x) => x.id));
    taken.push({ was: e, now: new Map(now.map((x) => [x.id, JSON.stringify(x)])) });
  }
  memory.push(...taken);
  memory.splice(0, memory.length - MOST);
  return made;
}

/** Put the pieces back that are as Ungroup left them, with all their lines chosen. Returns the pieces that are chosen now. */
export function putBack(d: CookieDesign, ids: readonly string[]): string[] {
  let chosen = [...ids];
  // The newest first: an undone Ungroup leaves its own behind.
  for (const { was, now } of [...memory].reverse()) {
    const own = d.entities.filter((e) => now.has(e.id));
    if (own.length !== now.size || !own.every((e) => chosen.includes(e.id) && now.get(e.id) === JSON.stringify(e))) continue;
    if (d.entities.some((e) => e.id === was.id && !now.has(e.id))) continue;
    d.entities.splice(d.entities.indexOf(own[0]!), 1, structuredClone(was));
    d.entities = d.entities.filter((e) => !own.includes(e));
    chosen = [...chosen.filter((id) => !now.has(id)), was.id];
  }
  return d.entities.filter((e) => chosen.includes(e.id)).map((e) => e.id);
}

/** Make one of the chosen pieces: the piece they came from, or a group. Returns what is chosen now. */
export function putTogether(d: CookieDesign, ids: readonly string[]): string[] {
  const chosen = putBack(d, ids);
  if (chosen.length > 1 || chosen.length === ids.length) groupPieces(d, chosen);
  return chosen;
}

export type ListRow = { e: DesignEntity; i: number } | { mark: string; pieces: { e: DesignEntity; i: number }[] };
/** The pieces for a list: the lines of one Ungroup in one row, at the place of the first. */
export function listRows(entities: readonly DesignEntity[]): ListRow[] {
  const out: ListRow[] = [], sets = new Map<string, { e: DesignEntity; i: number }[]>();
  entities.forEach((e, i) => {
    const mark = linesMark(e), known = mark && sets.get(mark);
    if (known) return void known.push({ e, i });
    if (!mark) return void out.push({ e, i });
    const pieces = [{ e, i }];
    sets.set(mark, pieces);
    out.push({ mark, pieces });
  });
  return out.map((r) => ('mark' in r && r.pieces.length === 1 ? r.pieces[0]! : r));
}
