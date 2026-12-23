import { bounds, cookieShape, cookieShapeBox, crowdedGaps, difference, draftProfile, intersection, mapRegions, offset, ringsToRegions, silhouetteCutter, simplify, stampBackingFit, strokePolylines, thicken, thinDough, thinDoughWidth, thinLines, totalArea, union, type CookieShape, type Region, type Vec2 } from '@charm-studio/contours';
import { contourDefaults, drawnOutlineAdvice, studioDefaults } from '@charm-studio/defaults';
import { defaultCutterSettings, stampSettingsForMount, type CutterSettings, type HandleMount, type StampSettings } from '@charm-studio/document';
import { measureCutter, stampParams } from './stampNodes';
import type { FinishedSize } from '../sizing';

type Artwork = { detail: Region[]; silhouette: Region[]; detailHeights?: number[] };

/** Use the same planar boundaries as buildStampNode and buildCutterNode, including
 * balance-point growth and the cutter's chord/simplification compensation. */
function boundaries(art: Artwork, settings: StampSettings, cutterSettings = defaultCutterSettings(), reuse = false) {
  const fit = stampBackingFit(art.detail, art.silhouette, stampParams(settings, art));
  const problem = fit.issues.find((i) => i.severity === 'error');
  if (problem) throw new Error(problem.message);
  const cutter = reuse ? measureCutter(fit.backing, cutterSettings) : silhouetteCutter(fit.backing, cutterSettings);
  const b = bounds(cutter.inner)!;
  const size = {
    stamp: Math.max(fit.widthMm, fit.heightMm),
    bore: Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]),
    outer: Math.max(cutter.sizeMm.width, cutter.sizeMm.depth),
  };
  return { size, cutter, backing: fit.backing, grown: fit.issues.some((i) => i.code === 'backing-grown-for-recess') };
}

/**
 * The finished sizes of a set. Pass the settings of the stamp's own cutter (and the artwork's
 * per-piece heights) to measure an existing set as it is built; without them a new set's defaults
 * apply.
 */
export function measureSet(art: Artwork, settings: StampSettings, cutterSettings?: CutterSettings): FinishedSize {
  return boundaries(art, settings, cutterSettings, true).size;
}

/** Estimate the next stamp-size trial without constructing a speculative cutter. */
export function stampSpan(art: Artwork, settings: StampSettings): number {
  const fit = stampBackingFit(art.detail, art.silhouette, stampParams(settings, art));
  return Math.max(fit.widthMm, fit.heightMm);
}

/**
 * One stamp shape that holds every one of these designs, with the handle in its place on each: the
 * size for a list of names that shares one cutter. Each design is fitted on its own first; the widest
 * and the tallest of those are then enlarged together until every design and its handle fit.
 */
export function sharedShapeSize(arts: readonly Artwork[], settings: StampSettings): { widthMm: number; heightMm: number } {
  if (!arts.length) throw new Error('There is nothing to size');
  if (settings.backing.shape === 'auto') throw new Error('A shape that follows the design cannot be shared');
  const fitted = arts.map((a) => stampBackingFit(a.detail, a.silhouette, stampParams({ ...settings, backing: { ...settings.backing, sizing: 'auto' } }, a)));
  const up = (v: number) => Math.ceil(v * 10 - 1e-6) / 10;
  const w = Math.max(...fitted.map((f) => f.widthMm)), h = Math.max(...fitted.map((f) => f.heightMm));
  for (let g = 1; g <= 2; g *= 1.02) {
    const size = { widthMm: up(w * g), heightMm: up(h * g) };
    const tried: StampSettings = { ...settings, backing: { ...settings.backing, sizing: 'manual', ...size } };
    if (arts.every((a) => stampBackingFit(a.detail, a.silhouette, stampParams(tried, a)).issues.every((i) => i.code !== 'backing-too-small' && i.code !== 'backing-recess-size'))) return size;
  }
  throw new Error('No single shape of this kind holds all the names');
}

/** `handle`: true is the V7.1 lock (kept for callers), false no handle and no recess. */
export function shapeTrial(id: CookieShape, mm: number, handle: boolean | HandleMount, profile?: { heightMm: number; cuttingEdgeMm: number }, handleSizeMm?: number) {
  const { artwork, size, lip, wall, bore } = trialOf(cookieShape(id, ...cookieShapeBox(id, mm)), handle, profile, handleSizeMm);
  return { artwork, size, lip, wall, bore };
}

const rimOf = (outline: Region[]): Region[] => {
  const room = offset(outline, -studioDefaults.borderInsetMm, 0.01);
  return difference(room, offset(room, -studioDefaults.borderWidthMm, 0.01));
};

/** The outline is the edge of the stamp, with a rim pressed inside it, and what else is pressed. */
function trialOf(outline: Region[], handle: boolean | HandleMount, profile?: { heightMm: number; cuttingEdgeMm: number }, handleSizeMm?: number, inside: Region[] = []) {
  const settings = stampSettingsForMount('deboss', handle === true ? 'lock' : handle === false ? 'none' : handle, undefined, handleSizeMm);
  settings.backingClearanceMm = studioDefaults.shapeBackingClearanceMm;
  const flare = draftProfile(settings.detailMm, settings.draftDeg, settings.filletMm, 0.02).at(-1)!.s;
  // The heart's points crowd at its notch, a few ten-thousandths of a millimetre apart. Moving an edge
  // like that inwards leaves steps of hundredths beside the notch, seen as a small tangle at the rim's foot.
  const edge = simplify(outline, 0.005);
  const rim = rimOf(edge);
  const detail = inside.length ? union(rim, inside) : rim;
  const artwork = { detail, silhouette: offset(edge, -flare, 0.01) };
  const { size, cutter, backing, grown } = boundaries(artwork, settings, { ...defaultCutterSettings(), ...profile });
  return { artwork, size, lip: cutter.lip, wall: difference(cutter.edge, cutter.inner), bore: cutter.inner, backing, grown, mirror: settings.mirror };
}

/** What to say about a drawn outline. `narrow`: no room for the pressed rim. `bulge`: widened for the handle. `neck`: a very thin part was made wider to stay in one piece. `tip`: a sharp point gets shorter. `thin`: dough so narrow that it may tear.
 * Of what is pressed inside: `edge`: some of it is too near the edge and left out. `thickened`: lines were too thin to print. `fine`: some still are. `crowded`: lines so close that they may join. */
export interface OutlineNote { code: 'narrow' | 'bulge' | 'neck' | 'tip' | 'thin' | 'edge' | 'thickened' | 'fine' | 'crowded'; mm: number }

/** What is drawn inside the edge, in the units of the drawing: closed shapes, and lines. */
export interface DrawnInside { rings: Vec2[][]; lines: Vec2[][] }
/** A line lies in a pressed shape, and so is left standing in it, when this much of it does. */
const LINE_WITHIN = 0.9;

/**
 * What the stamp presses besides the rim, at the size of the cookie: shapes whole (one in another is left
 * standing), lines as wide as the rim. It keeps the distance of the rim to the edge, and the thinnest line
 * and the gaps are those of every picture.
 */
function pressInside(outline: Region[], { rings, lines }: DrawnInside): { inside: Region[]; notes: OutlineNote[] } {
  const shapes = ringsToRegions(rings), notes: OutlineNote[] = [];
  const strokes = lines.map((l) => strokePolylines([l], studioDefaults.borderWidthMm, [false], 'round', 'round'));
  const within = strokes.map((s) => shapes.length > 0 && totalArea(intersection(s, shapes)) >= LINE_WITHIN * totalArea(s));
  const drawn = union(difference(shapes, strokes.filter((_, i) => within[i]).flat()), strokes.filter((_, i) => !within[i]).flat());
  let inside = intersection(drawn, offset(outline, -studioDefaults.borderInsetMm, 0.01));
  if (totalArea(drawn) - totalArea(inside) > 1e-3) notes.push({ code: 'edge', mm: studioDefaults.borderInsetMm });
  const { minFeatureWidthMm, minGapMm, thickenStepMm } = contourDefaults;
  if (thinLines(inside, minFeatureWidthMm).length) {
    const thicker = thicken(inside, { minFeatureWidthMm, minGapMm, stepMm: thickenStepMm }).regions, still = thinLines(thicker, minFeatureWidthMm).length > 0;
    if (totalArea(difference(thicker, inside)) > 1e-3) notes.push({ code: 'thickened', mm: minFeatureWidthMm });
    if (still) notes.push({ code: 'fine', mm: minFeatureWidthMm });
    inside = thicker;
  }
  const rim = rimOf(outline);
  if (crowdedGaps(union(rim, inside), minGapMm).length > crowdedGaps(rim, minGapMm).length) notes.push({ code: 'crowded', mm: minGapMm });
  return { inside, notes };
}

/** How far `a` reaches out of `b`, to the next of these steps (mm); 0 when less than the first. */
function reach(a: Region[], b: Region[], steps: readonly number[]): number {
  let far = 0;
  for (const s of steps) {
    if (totalArea(difference(a, offset(b, s, 0.01))) < 1e-3) break;
    far = s;
  }
  return far;
}

/**
 * The set for a cookie with a drawn outline of one piece, `mm` long, made exactly as a ready shape is.
 * What differs from the drawing is reported and not hidden. The outlines returned read as drawn; the
 * stamp and its cutter are mirrored when they are built, as they are for every picture.
 */
export function outlineTrial(drawn: Region[], mm: number, handle: boolean | HandleMount, profile?: { heightMm: number; cuttingEdgeMm: number }, handleSizeMm?: number, within?: DrawnInside) {
  const b = bounds(drawn);
  const span = b ? Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]) : 0;
  if (!b || !(span > 0)) throw new Error('The drawing is empty');
  const k = mm / span, cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2;
  const at = ([x, y]: Vec2): Vec2 => [(x - cx) * k, (y - cy) * k];
  const outline = mapRegions(drawn, at);
  const pressed = within && within.rings.length + within.lines.length > 0 ? pressInside(outline, { rings: within.rings.map((r) => r.map(at)), lines: within.lines.map((l) => l.map(at)) }) : null;
  const { backing, grown, mirror, ...trial } = trialOf(outline, handle, profile, handleSizeMm, pressed?.inside);
  const asDrawn = (rs: Region[]) => (mirror ? mapRegions(rs, ([x, y]) => [-x, y], true) : rs);
  const bore = asDrawn(trial.bore), edge = asDrawn(backing);
  const notes: OutlineNote[] = [];
  if (!rimOf(outline).length) notes.push({ code: 'narrow', mm: 2 * studioDefaults.borderInsetMm });
  const { bulgeMm, tipMm } = drawnOutlineAdvice;
  const bulge = reach(edge, outline, bulgeMm), tip = reach(outline, edge, tipMm);
  if (bulge) notes.push({ code: grown ? 'bulge' : 'neck', mm: bulge });
  if (tip) notes.push({ code: 'tip', mm: tip });
  if (thinDough(bore).length) notes.push({ code: 'thin', mm: thinDoughWidth(bore) });
  return { ...trial, bore, lip: asDrawn(trial.lip), wall: asDrawn(trial.wall), notes: [...notes, ...(pressed?.notes ?? [])] };
}
