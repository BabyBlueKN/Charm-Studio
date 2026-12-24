/**
 * What a cookie remembers of how it was made (schema 29), besides what it is: the drawing its edge
 * came from (W-63), and the outline of a piece that Ungroup took apart (W-68). Neither changes a
 * part, so a memory that is broken or no longer true is left out and the design stays.
 *
 * A piece taken apart is not kept twice. Its points are nearly all on the pieces that came out of it
 * (all of them for a picture on the grid of the outlines), so an outline is written as runs of those
 * points, `index+count`, with the few others between them as `x,y`. It can be put together only from
 * the pieces exactly as they were left, which `same` tells.
 */
import { hashString, newId } from '@charm-studio/core';
import type { SketchData } from '@charm-studio/sketch';
import { isStroke, validateDesign, type CookieDesign, type DesignContour, type DesignEntity } from './design';
import { validateSketchData } from './features';
import type { ProfileRegion } from './profile';
import type { StampArtwork } from './stamp';
import type { Project } from './types';

/** The drawing of a drawn cookie, with its typed sizes and rules, in the millimetres of the drawing. */
export interface CookieDrawing {
  sketch: SketchData;
  /** The outlines that were made from it (`outlinesMark`): others mean that the cookie was changed since. */
  made: string;
}

/** One piece that Ungroup took apart, or only marked because it had no lines. */
export interface TakenApart {
  /** What came out of it, by id. */
  pieces: string[];
  /** Those pieces exactly as they were left. */
  same: string;
  /** All about the piece except its outline. */
  was: Pick<DesignEntity, 'id' | 'treatmentId' | 'name' | 'groupId' | 'glyphId' | 'excluded' | 'source' | 'text'>;
  /** Its outline and its holes. Left out for a piece that was only marked: it still has them. */
  rings?: string[];
}

/** The most a design may remember. The points are those a design may have. */
const MOST = { records: 1000, rings: 20_000, points: 100_000, characters: 5_000_000, sketch: 1_000_000 };

// ---------------------------------------------------------------- the drawing

/** Two pictures with the same outlines have the same mark, whatever point a ring starts at and in whatever order they are. */
export function outlinesMark(a: Pick<StampArtwork, 'detail' | 'silhouette' | 'design'>): string {
  const ring = (r: readonly (readonly [number, number])[]): string => {
    const q = r.map(([x, y]) => [Math.round(x * 1e4), Math.round(y * 1e4)] as const);
    let first = 0;
    q.forEach((p, i) => { const f = q[first]!; if (p[0] < f[0] || (p[0] === f[0] && p[1] < f[1])) first = i; });
    return [...q.slice(first), ...q.slice(0, first)].map((p) => `${p[0]},${p[1]}`).join(' ');
  };
  const edge = a.design?.outline?.map((c) => c.segments.map((s) => s.start)) ?? a.silhouette.map((g) => g.outer);
  return hashString([...a.detail.flatMap((g: ProfileRegion) => [g.outer, ...g.holes]).map(ring).sort(), 'edge', ...edge.map(ring).sort()].join('|'));
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Whether a drawing from a file can be shown and used. */
function isDrawing(v: unknown): v is CookieDrawing {
  return isObj(v) && typeof v.made === 'string' && v.made.length <= 32 && !validateSketchData(v.sketch)
    && (v.sketch as SketchData).entities.length > 0 && JSON.stringify(v).length <= MOST.sketch;
}

// ---------------------------------------------------------------- pieces taken apart

type XY = [number, number];
interface Contour { from: number; points: XY[] }

const contoursOf = (pieces: readonly DesignEntity[]): Contour[] => {
  let from = 0;
  return pieces.flatMap((e) => (isStroke(e) ? [] : [e.outer, ...e.holes])).map((c) => {
    const out = { from, points: c.segments.map((s) => s.start) };
    from += out.points.length;
    return out;
  });
};
const markOf = (pieces: readonly DesignEntity[]): string => hashString(pieces.map((e) => JSON.stringify(e)).join('\n'));

/** Write rings as runs of the points of the pieces. */
function writeRings(rings: readonly DesignContour[], pieces: readonly DesignEntity[]): string[] {
  const places = new Map<string, [Contour, number][]>(), key = (q: XY) => `${q[0]},${q[1]}`;
  for (const c of contoursOf(pieces)) c.points.forEach((q, i) => { const k = key(q), l = places.get(k); if (l) l.push([c, i]); else places.set(k, [[c, i]]); });
  return rings.map((r) => {
    const ring = r.segments.map((s) => s.start), out: string[] = [];
    for (let i = 0; i < ring.length;) {
      let best = 0, at = 0;
      for (const [c, k] of places.get(key(ring[i]!)) ?? []) {
        const n = c.points.length;
        let run = 1;
        while (run < n && i + run < ring.length && key(c.points[(k + run) % n]!) === key(ring[i + run]!)) run++;
        if (run > best) [best, at] = [run, c.from + k];
      }
      out.push(best ? `${at}+${best}` : key(ring[i]!));
      i += best || 1;
    }
    return out.join(' ');
  });
}

/** The points of a ring again; null when it cannot be read or has more than `most`. */
function readRing(text: string, contours: readonly Contour[], most: number): XY[] | null {
  const out: XY[] = [];
  for (const word of text.split(' ')) {
    const run = /^(\d{1,7})\+(\d{1,6})$/.exec(word);
    if (run) {
      const at = Number(run[1]), n = Number(run[2]), c = contours.find((x) => at >= x.from && at < x.from + x.points.length);
      if (!c || !n || n > c.points.length || out.length + n > most) return null;
      for (let k = 0; k < n; k++) out.push([...c.points[(at - c.from + k) % c.points.length]!]);
      continue;
    }
    const q = word.length <= 64 ? word.split(',') : [];
    if (q.length !== 2 || !q[0] || !q[1] || out.length >= most) return null;
    out.push([Number(q[0]), Number(q[1])]);
  }
  return out;
}

/** What to keep of a piece, so that it can be made again from `now`. Null for one with heights along its edge: its pieces do not have them. */
export function rememberPiece(was: DesignEntity, now: readonly DesignEntity[]): TakenApart | null {
  const about: TakenApart['was'] = { id: was.id, treatmentId: was.treatmentId };
  for (const k of ['name', 'groupId', 'glyphId', 'excluded', 'source', 'text'] as const) if (was[k] !== undefined) Object.assign(about, { [k]: structuredClone(was[k]) });
  const record: TakenApart = { pieces: now.map((e) => e.id), same: markOf(now), was: about };
  if (now.length === 1 && now[0]!.id === was.id) return record;
  if (isStroke(was) || [was.outer, ...was.holes].some((c) => c.segments.some((s) => s.treatmentId !== undefined))) return null;
  return { ...record, rings: writeRings([was.outer, ...was.holes], now) };
}

const isRecord = (v: unknown): v is TakenApart => isObj(v) && typeof v.same === 'string' && isObj(v.was) && typeof v.was.id === 'string'
  && Array.isArray(v.pieces) && v.pieces.length > 0 && v.pieces.length <= MOST.records && v.pieces.every((id) => typeof id === 'string') && new Set(v.pieces).size === v.pieces.length
  && (v.rings === undefined ? v.pieces.length === 1 : Array.isArray(v.rings) && v.rings.length > 0 && v.rings.length <= MOST.rings && v.rings.every((r) => typeof r === 'string'));

/**
 * The pieces that can be put back now, each with what it was: those whose own pieces are all there
 * and exactly as Ungroup left them. Takes nothing on trust, so it is also what a file is checked with.
 */
export function takenApart(d: CookieDesign): { record: TakenApart; was: DesignEntity }[] {
  const list: unknown = d.ungrouped;
  if (!Array.isArray(list) || list.length > MOST.records) return [];
  const byId = new Map(d.entities.map((e) => [e.id, e])), used = new Set<string>(), out: { record: TakenApart; was: DesignEntity }[] = [];
  let points = MOST.points, characters = MOST.characters;
  for (const r of list as unknown[]) {
    if (!isRecord(r) || r.pieces.some((id) => used.has(id) || !byId.has(id)) || (byId.has(r.was.id) && !r.pieces.includes(r.was.id))) continue;
    const pieces = r.pieces.map((id) => byId.get(id)!);
    if (r.same !== markOf(pieces)) continue;
    const { id, treatmentId, name, groupId, glyphId, excluded, source, text } = r.was;
    const about = JSON.parse(JSON.stringify({ id, name, treatmentId, groupId, glyphId, excluded, source, text })) as TakenApart['was'];
    let was: DesignEntity;
    if (r.rings) {
      characters -= r.rings.reduce((n, x) => n + x.length, 0);
      if (characters < 0) break;
      const contours = contoursOf(pieces), rings: DesignContour[] = [];
      for (const line of r.rings) {
        const ring = readRing(line, contours, points);
        if (!ring) break;
        points -= ring.length;
        rings.push({ id: newId('c'), segments: ring.map((start) => ({ id: newId('s'), start })) });
      }
      if (rings.length < r.rings.length) continue;
      was = { ...about, outer: rings[0]!, holes: rings.slice(1) };
    } else {
      const e = pieces[0]!;
      if (e.id !== id) continue;
      was = isStroke(e) ? { ...about, kind: 'stroke', path: e.path, widthMm: e.widthMm, cap: e.cap } : { ...about, ...(e.kind ? { kind: e.kind } : {}), outer: e.outer, holes: e.holes };
    }
    if (validateDesign({ version: 1, treatments: d.treatments, entities: [was] }).length) continue;
    r.pieces.forEach((x) => used.add(x));
    out.push({ record: r, was });
  }
  return out;
}

/** Only these; none leaves no trace of it. */
export function setTaken(d: CookieDesign, records: TakenApart[]): void {
  if (records.length) d.ungrouped = records;
  else delete d.ungrouped;
}

/** After an edit: what can never come back, because one of its pieces is gone, is forgotten. One that was moved can be moved back. */
export function forgetLost(d: CookieDesign): void {
  if (!d.ungrouped) return;
  const ids = new Set(d.entities.map((e) => e.id));
  setTaken(d, d.ungrouped.filter((r) => r.pieces.every((id) => ids.has(id))));
}

// ---------------------------------------------------------------- files

/** Leave out of a project from a file every memory that is broken or no longer true. The rest of it has been checked. */
export function keepSoundMemories(p: Project): void {
  for (const n of Object.values(p.nodes)) {
    if (n.kind !== 'stamp') continue;
    if (n.artwork.drawing !== undefined && !isDrawing(n.artwork.drawing)) delete n.artwork.drawing;
    const d = n.artwork.design;
    if (d && d.ungrouped !== undefined) setTaken(d, takenApart(d).map((t) => t.record));
  }
}

/** The project as it goes into a file, and whether anything in it needs schema 29. Without what is no longer true. */
export function withMemories(p: Project): { project: Project; any: boolean } {
  let project = p, any = false;
  for (const [id, n] of Object.entries(p.nodes)) {
    if (n.kind !== 'stamp') continue;
    if (n.artwork.drawing) any = true;
    const d = n.artwork.design;
    if (!d?.ungrouped) continue;
    const now = { ...d };
    setTaken(now, takenApart(d).map((t) => t.record));
    if (now.ungrouped) any = true;
    if (now.ungrouped?.length !== d.ungrouped.length) project = { ...project, nodes: { ...project.nodes, [id]: { ...n, artwork: { ...n.artwork, design: now } } } };
  }
  return { project, any };
}
