/**
 * Taking pieces of a picture apart where their lines cross or meet, and putting them back (W-68).
 * The lines of one Ungroup share a mark in `source.label`: the list shows them as one row, and they
 * are not taken apart a second time.
 *
 * The piece as it was is remembered in the design (`design.ungrouped`), so also in its file: Group
 * gives it back point for point when nothing about its lines has changed.
 */
import type { Region } from '@charm-studio/contours';
import { newId } from '@charm-studio/core';
import { rememberPiece, setTaken, takenApart, type CookieDesign, type DesignContour, type DesignEntity, type TakenApart } from '@charm-studio/document';
import { groupPieces, partNames, ungroupPieces } from './designOps';

const MARK = 'lines_';
/** The Ungroup a piece came out of. */
export const linesMark = (e: DesignEntity): string | null => (e.source?.label?.startsWith(MARK) ? e.source.label : null);
/** Whether to look for lines in it at all: a drawn line is one line, and what came out of an Ungroup is done. */
export const mayBreak = (e: DesignEntity): boolean => e.kind !== 'stroke' && !linesMark(e) && !e.locked;

/** The pieces taken apart since the app was opened, by the mark of what they became: with the ids of their points too, which a design does not keep. */
const here = new Map<string, DesignEntity>();
const MOST = 400;
/** Taken apart before: Ungroup does it again at once, also when they were made a group since. */
export const wasTaken = (id: string): boolean => [...here.values()].some((e) => e.id === id);

const contour = (r: readonly (readonly [number, number])[]): DesignContour => ({ id: newId('c'), segments: r.map((q) => ({ id: newId('s'), start: [q[0], q[1]] as [number, number] })) });

/**
 * Put lines in the place of the pieces that have some, and mark them and the other chosen pieces as
 * one set. Returns the pieces that are chosen now, in the order of the design.
 */
export function takeApart(d: CookieDesign, ids: readonly string[], lines: ReadonlyMap<string, readonly Region[]>): string[] {
  ungroupPieces(d, ids);
  const label = newId(MARK.slice(0, -1)), made: string[] = [], taken: TakenApart[] = [];
  const mark = (e: DesignEntity) => ({ source: { ...(e.source ?? { origin: 'manual' as const }), label } });
  for (const e of d.entities.filter((x) => ids.includes(x.id))) {
    const parts = lines.get(e.id);
    if (e.locked || linesMark(e)) { made.push(e.id); continue; }
    const names = parts && partNames(d, e, parts.length);
    const now: DesignEntity[] = parts
      ? parts.map((g, k) => ({ id: newId('e'), name: names![k]!, treatmentId: e.treatmentId, ...(e.excluded ? { excluded: true } : {}), ...mark(e), outer: contour(g.outer), holes: g.holes.map(contour) }))
      : [{ ...e, ...mark(e) }];
    d.entities.splice(d.entities.indexOf(e), 1, ...now);
    made.push(...now.map((x) => x.id));
    const record = rememberPiece(e, now);
    if (!record) continue;
    taken.push(record);
    here.set(record.same, e);
    if (here.size > MOST) here.delete(here.keys().next().value!);
  }
  setTaken(d, [...(d.ungrouped ?? []), ...taken]);
  return made;
}

/** Put the pieces back that are as Ungroup left them, with all their lines chosen. Returns the pieces that are chosen now. */
export function putBack(d: CookieDesign, ids: readonly string[]): string[] {
  let chosen = [...ids];
  const back = new Set<TakenApart>();
  for (const { record, was } of takenApart(d)) {
    const own = d.entities.filter((e) => record.pieces.includes(e.id));
    if (!own.every((e) => chosen.includes(e.id))) continue;
    d.entities.splice(d.entities.indexOf(own[0]!), 1, structuredClone(here.get(record.same) ?? was));
    d.entities = d.entities.filter((e) => !own.includes(e));
    chosen = [...chosen.filter((id) => !record.pieces.includes(id)), was.id];
    back.add(record);
  }
  if (back.size) setTaken(d, d.ungrouped!.filter((r) => !back.has(r)));
  return d.entities.filter((e) => chosen.includes(e.id)).map((e) => e.id);
}

/** Whether Group only keeps some of these lines together, instead of giving back the piece they came from. */
export function onlyKeepsTogether(d: CookieDesign, ids: readonly string[]): boolean {
  const lines = d.entities.filter((e) => ids.includes(e.id) && linesMark(e));
  if (lines.length < 2) return false;
  const whole = new Set(takenApart(d).flatMap(({ record: { pieces } }) => (pieces.every((id) => ids.includes(id)) ? pieces : [])));
  return lines.some((e) => !whole.has(e.id));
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
