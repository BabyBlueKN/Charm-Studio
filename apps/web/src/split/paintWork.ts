/**
 * The filament of every triangle of a part: that of its colour in the file, and over it what was put on by hand. One way for the project, the
 * picture "As printed" and the list of colours, so that they cannot say different things. Runs in the worker of the model.
 */
import { alongOrder, carryCoats, coatsOn, detailOn, likeOf, metAtCorners, neighboursOf, packCoats, sameColourArea, triangleArea, detailWidth, withoutSpecks, type Palette, type TriMesh } from '@charm-studio/mesh';
import { splitterDefaults } from '@charm-studio/defaults';
import { MOST_COATS, spoolId, type FilamentCoat, type HandInk, type HandNow, type HandPaint } from './handPaint';

type Mesh = TriMesh & { source: Int32Array };
/** `of`: the coat of each triangle, from 1. `lost`: something that was put on could not be found again. */
export interface Coated { of: Uint8Array; coats: FilamentCoat[]; lost: boolean }

const known = new WeakMap<Mesh, { by: string; got: Coated | null }>(), carried = new WeakMap<Mesh, { from: Coated; of: Uint8Array }>();
/** What was put on a part by hand: on itself, else on what it was made from. `meshOf`: a part that is still there. */
export function coatsOfPart(mesh: Mesh, from: HandNow[string] | undefined, meshOf: (key: string) => Mesh | undefined): Coated | null {
  if (!from?.length) return null;
  const by = JSON.stringify(from), had = known.get(mesh);
  if (had?.by === by) return had.got;
  let got: Coated | null = null, lost = false;
  // However far a seam was smoothed: what is no face of a cut comes from there.
  for (const { key, paint } of from) {
    const src = meshOf(key), of = src && coatsOn(paint, src.source.length);
    if (!src || !of) { lost = true; continue; }
    got = { of: src === mesh ? of : carryCoats([{ mesh: src, of }], mesh, Infinity), coats: paint.coats, lost };
    break;
  }
  got ??= { of: new Uint8Array(mesh.source.length), coats: [], lost };
  known.set(mesh, { by, got });
  return got;
}
/**
 * What was put on parts, on the ones that were made of the same skin since, one for each: every bit has what was on the part it lies on. Never by way of
 * a part they were joined to in between: a triangle that a cut had divided is one again there, and has room for one filament only.
 */
export function coatsOnto(to: readonly Mesh[], from: readonly { mesh: Mesh; coated: Coated | null }[]): HandPaint[] {
  const coats: FilamentCoat[] = [], places = new Map<string, number>();
  const old = from.map(({ mesh: m, coated }) => {
    const at = coated?.coats.map((c) => { const id = spoolId(c); if (!places.has(id)) places.set(id, coats.push(c)); return places.get(id)!; }) ?? [];
    if (coats.length > MOST_COATS) throw new Error('There are too many filaments on these parts.');
    // Without the faces of cuts: they have no paint, and beside a seam one of them may be the nearest.
    const n = m.source.reduce((sum, s) => sum + Number(s !== -1), 0), indices = new Uint32Array(3 * n), source = new Int32Array(n), of = new Uint8Array(n);
    let i = 0;
    m.source.forEach((s, t) => {
      if (s === -1) return;
      for (let k = 0; k < 3; k++) indices[3 * i + k] = m.indices[3 * t + k]!;
      const c = coated?.of[t];
      source[i] = s;
      of[i++] = c ? at[c - 1]! : 0;
    });
    return { mesh: { positions: m.positions, indices, source }, of };
  });
  // All of them at once, so that what was there is searched through only once.
  const positions = new Float32Array(to.reduce((n, m) => n + m.positions.length, 0)), indices = new Uint32Array(to.reduce((n, m) => n + m.indices.length, 0)), source = new Int32Array(indices.length / 3);
  let v = 0, i = 0;
  const starts = to.map((m) => { const start = i / 3; positions.set(m.positions, v); m.indices.forEach((k, n) => { indices[i + n] = k + v / 3; }); source.set(m.source, start); v += m.positions.length; i += m.indices.length; return start; });
  // However far the seam was smoothed: all of this skin comes from there.
  const same = new Uint8Array(source.length), of = carryCoats(old, { positions, indices, source }, Infinity, same);
  return to.map((m, k) => {
    // 255: a face of a cut, for `withoutSpecks`.
    const kinds = of.slice(starts[k]!, starts[k]! + m.source.length).map((c, t) => (m.source[t] === -1 ? 255 : c));
    // Only bits that the cut itself made: a triangle that was there just so keeps what was put on it, however small.
    withoutSpecks(m, kinds, splitterDefaults.filaments.paint.sliverMm2, 0, ({ list }) => list.some((t) => same[starts[k]! + t]));
    return packCoats<FilamentCoat>(kinds.map((c) => (c === 255 ? 0 : c)), coats);
  });
}
/** The same on the part with its holes for pegs and its room inside. `ball`: an eye that became a ball. Its front lies elsewhere than the eye was, so it has the coat of what it looks like. */
export function coatsOnFinished(mesh: Mesh, coated: Coated | null, finished: Mesh, ball = false): Uint8Array | null {
  if (!coated || !coated.coats.length) return null;
  if (mesh === finished) return coated.of;
  const had = carried.get(finished);
  if (had?.from === coated) return had.of;
  const looks = (s: number): number => Math.max(s, likeOf(s)), like = new Map(ball ? Array.from(mesh.source, (s, t) => [looks(s), coated.of[t]!] as const).filter(([s]) => s >= 0) : []);
  const of = ball ? Uint8Array.from(finished.source, (s) => like.get(looks(s)) ?? 0) : carryCoats([{ mesh, of: coated.of }], finished, splitterDefaults.filaments.paint.carryMm);
  carried.set(finished, { from: coated, of });
  return of;
}
/** And as it is saved: turned, perhaps with support beside it. */
export const coatsAsSaved = (from: Mesh, of: Uint8Array | null, saved: Mesh): Uint8Array | null => (!of || saved === from || saved.source === from.source ? of : alongOrder(from.source, of, saved.source));
/** And with room behind its seams, `base` being the same shape without: its triangles have another order then, and those at the seam are new ones. */
export const coatsOnRoomy = (base: Mesh, of: Uint8Array | null, roomy: Mesh): Uint8Array | null => of && carryCoats([{ mesh: base, of }], roomy, splitterDefaults.filaments.paint.carryMm);

/** The triangle of the file whose colour this one shows, or less than 0. */
const like = (s: number): number => Math.max(s, likeOf(s));
/** Whether a small patch of `paint` is meant, by the colours its values stand for and by those the file has there. */
const meantOn = (mesh: Mesh, paint: Uint8Array, colours: Parameters<typeof detailOn>[0], { rgb }: Palette): ReturnType<typeof detailOn> =>
  detailOn(colours, splitterDefaults.colourLines.details, 1, metAtCorners(mesh, paint), rgb && { of: paint, near: neighboursOf(mesh.indices, mesh.positions.length / 3), at: (t) => { const s = 3 * like(mesh.source[t]!); return s < 0 ? null : rgb.subarray(s, s + 3); } });
/** The filaments of the few colours of the model (`filamentOf`, 0: none) and of the coats. */
export interface Filaments { palette: Palette; filamentOf: readonly number[]; coat?: { of: Uint8Array; to: readonly number[] } | null }
/** Skin whose color has no filament takes the one round it, and never just the one that covers most: a leftover on a sleeve is no spot of the dress. */
function roundNone(mesh: Mesh, own: Uint8Array): void {
  const none = (t: number): boolean => !own[t] && like(mesh.source[t]!) >= 0;
  if (!own.some((_, t) => none(t))) return;
  const as = own.map((f, t) => (f || (none(t) ? 0 : 255)));
  withoutSpecks(mesh, as, Infinity, 0, ({ is }) => is !== 0);
  as.forEach((f, t) => { if (none(t)) own[t] = f; });
}
/** What each triangle was given, the smallest patch too. `own`: by its color in the file, or by what lies round it where that has none; 0 for none; `by`: by hand, 0 for none; `filament`: the one that covers most, on `mm2`. */
function given(mesh: Mesh, { palette, filamentOf, coat }: Filaments): { own: Uint8Array; by: (t: number) => number; filament: number; mm2: number; hand: boolean } {
  const n = mesh.source.length, own = new Uint8Array(n), area = new Map<number, number>(), hand = coat && coat.to.some(Boolean) ? coat : null, by = (t: number): number => (hand && hand.of[t] ? hand.to[hand.of[t]! - 1] ?? 0 : 0);
  for (let t = 0; t < n; t++) {
    const s = like(mesh.source[t]!);
    if (s < 0) continue;
    own[t] = filamentOf[palette.of[s]!]!;
    const f = by(t) || own[t]!;
    if (f) area.set(f, (area.get(f) ?? 0) + triangleArea(mesh.positions, mesh.indices, t));
  }
  const [filament, mm2] = [...area].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0] ?? [1, 0];
  roundNone(mesh, own);
  return { own, by, filament, mm2, hand: !!hand };
}
/** The filament of each triangle, from 1, before patches too small to print are cleaned away. */
export function inkOn(mesh: Mesh, from: Filaments): Uint8Array {
  const { own, by, filament } = given(mesh, from);
  return own.map((f, t) => by(t) || f || filament);
}
/**
 * The filament of each triangle, from 1, and the one that covers most of the part (`filament`, on `mm2` of it). `painted` false: only the latter.
 * Patches smaller than `leastMm2` take the colour round them, but never one that was put on by hand, nor a small detail that is meant (`detailOn`), however
 * fine: those stay in the file. `fine`: how wide each of these is, mm, as a nozzle may be too wide for it, and that has to be said.
 */
export function filamentsOn(mesh: Mesh, from: Filaments, painted: boolean, leastMm2: number): { filament: number; mm2: number; paint: Uint8Array | null; fine: number[] } {
  const { own: paint, by, filament, mm2, hand } = given(mesh, from);
  if (!painted) return { filament, mm2, paint: null, fine: [] };
  paint.forEach((f, t) => { if (!f) paint[t] = filament; });
  // Each filament by the largest colour of the model that it was given to.
  const known: ([number, number, number] | null)[] = Array.from({ length: Math.max(filament, ...from.filamentOf) + 1 }, (_, f) => from.palette.colours[from.filamentOf.indexOf(f)]?.rgb ?? null), meant = meantOn(mesh, paint, known, from.palette), of = new Map<number, number>();
  // It may be looked at in several rounds: once by one of its triangles.
  withoutSpecks(mesh, paint, leastMm2, 0, (patch) => { const stays = meant(patch); if (stays) of.set(patch.list[0]!, detailWidth(patch.mm2, patch.long)); return stays; });
  if (hand) paint.forEach((_, t) => { const f = mesh.source[t] === -1 ? 0 : by(t); if (f) paint[t] = f; });
  return { filament, mm2, paint, fine: [...of.values()] };
}

/** How much of the surface of each part each colour has, with those put on by hand: as `coloursOfPart`, and the area it is measured by. */
export function sharesOf(mesh: Mesh, palette: Palette, coat: { of: Uint8Array; to: readonly number[] } | null, hands: number): { shares: number[]; mm2: number[]; all: number } {
  const colours = palette.colours.length, mm2 = new Array<number>(colours + hands).fill(0);
  let all = 0;
  mesh.source.forEach((q, t) => {
    const s = like(q);
    if (s < 0) return;
    const c = coat && coat.of[t] ? coat.to[coat.of[t]! - 1] ?? -1 : -1, area = triangleArea(mesh.positions, mesh.indices, t);
    mm2[c >= 0 ? colours + c : palette.of[s]!]! += area;
    all += area;
  });
  return { shares: mm2.map((v) => (all ? v / all : 0)), mm2, all };
}
const worn = new WeakMap<Mesh, { palette: Palette; of: Uint8Array | null; got: Set<number> }>();
/**
 * Which colours of the model a part has, by their places in the palette: by their share (`leastShare`), and one with less by a small detail that `filamentsOn`
 * would keep. What is left of a colour that was touched up everywhere is none. The same rule for both, or a kept button has no filament to print in.
 */
export function coloursWorn(mesh: Mesh, palette: Palette, shares: readonly number[], coat: Uint8Array | null, leastShare: number): Set<number> {
  const out = new Set<number>(), asked = new Set<number>();
  palette.colours.forEach((_, i) => { if (shares[i]! > leastShare) out.add(i); else if (shares[i]! > 0) asked.add(i); });
  if (!asked.size) return out;
  let had = worn.get(mesh);
  if (had?.palette !== palette || had.of !== coat) {
    const kinds = Uint8Array.from(mesh.source, (q, t) => { const s = like(q); return s < 0 || coat?.[t] ? 255 : palette.of[s]!; }), got = new Set<number>(), meant = meantOn(mesh, kinds, palette.colours.map((c) => c.rgb), palette);
    withoutSpecks(mesh, kinds, Infinity, 0, (patch) => { if (!got.has(patch.is) && meant(patch)) got.add(patch.is); return true; });
    worn.set(mesh, (had = { palette, of: coat, got }));
  }
  for (const i of asked) if (had.got.has(i)) out.add(i);
  return out;
}
/** For each coat its place among the filaments that are on the parts by hand, or -1. */
export const placesOf = (coats: readonly FilamentCoat[], inks: readonly HandInk[]): number[] => coats.map((c) => inks.findIndex((i) => spoolId(i.spool) === spoolId(c)));

/** The skin round a triangle that has one colour: that of the file, or one filament put on by hand. */
export function areaAt(mesh: Mesh, palette: Palette, coat: Uint8Array | null, at: number): Uint8Array {
  // As the eye sees it: specks are not in the way, but a small button is one: a click on it is meant for it, and one beside it leaves it.
  const kinds = Uint8Array.from(mesh.source, (q) => { const s = like(q); return s < 0 ? 255 : palette.of[s]!; });
  withoutSpecks(mesh, kinds, splitterDefaults.project.leastPatchMm2, 0, meantOn(mesh, kinds, palette.colours.map((c) => c.rgb), palette));
  if (coat) coat.forEach((c, t) => { if (c && mesh.source[t] !== -1) kinds[t] = Math.min(254, palette.colours.length + c); });
  return sameColourArea(neighboursOf(mesh.indices, mesh.positions.length / 3), mesh.source, kinds, at);
}

/** Puts a filament on some skin of a part, or takes off what was put there (null). Null when nothing changes by it. */
export function putOn(mesh: Mesh, before: Coated | null, on: Uint8Array, spool: Omit<FilamentCoat, 'on'> | null): HandPaint | null {
  const of = before ? before.of.slice() : new Uint8Array(mesh.source.length), coats = before ? [...before.coats] : [];
  let i = spool ? coats.findIndex((c) => spoolId(c) === spoolId(spool)) : -1, changed = false;
  if (spool && i < 0) i = coats.push(spool as FilamentCoat) - 1;
  on.forEach((v, t) => { if (v && of[t] !== i + 1) { of[t] = i + 1; changed = true; } });
  return changed ? packCoats<FilamentCoat>(of, coats) : null;
}
