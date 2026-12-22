/**
 * The print check of "Get ready to print" (W-62b): what `printCheck` (packages/mesh, W-62a) finds on a part, in plain words and as a
 * colour map on it. Pure, so it is tested without a browser; the check itself runs in `printCheck.worker.ts`. Display only: nothing
 * here changes the part, its export or a setting. An estimate on the mesh that is exported, not compared with a slicer.
 */
import type { Vec3 } from '@charm-studio/core';
import { TRI_CLASS, type PrintCheck as MeshCheck, type PrintIssue } from '@charm-studio/mesh';
import { plural } from '../state/wording';

export interface Box { min: Vec3; max: Vec3 }
/** A rectangle on the screen, px. */
export interface Rect { left: number; top: number; right: number; bottom: number }

/** How a triangle is drawn on the map: as it prints well, hanging over, as a bridge that holds, or needing support. */
export const PAINT = { fine: 0, overhang: 1, bridge: 2, problem: 3 } as const;
export type Paint = (typeof PAINT)[keyof typeof PAINT];
/** The theme colour of each, in `PAINT` order: CSS custom properties of workspace.css, so the legend and the map agree in both themes. */
export const PAINT_TOKENS = ['--check-fine', '--warn', '--accent', '--error'] as const;
/** For a page without the style sheet (light theme values). */
export const PAINT_FALLBACK = ['#b9c0cb', '#b7791f', '#3157e0', '#d64545'] as const;
/** The place that "Show me" points at, drawn over everything. */
export const SHOWN_TOKEN = '--guide';
export const SHOWN_FALLBACK = '#e0457b';
export const LEGEND = ['Prints well', 'Hangs over', 'Bridge that holds', 'Sags or starts in mid-air'] as const;
export const CHAMFER_HINT = 'Try: chamfer the edges under it with Bevel (in Edges and walls), so it slopes instead of hanging out flat.';

/** An issue as the dialog shows it: with the box around its triangles and the way they face. */
export interface ShownIssue extends PrintIssue {
  box: Box;
  /** Which way its surface faces on average, outwards (unit). Straight down when it has no area. */
  facing: Vec3;
}

export interface PartCheck {
  /** One `Paint` per triangle of the mesh that was checked. */
  paint: Uint8Array;
  /** Failures first, then the largest (as `printCheck` sorts them). */
  issues: ShownIssue[];
  /** Nothing fails. Warnings may remain. */
  ok: boolean;
  /** Around the whole part. */
  box: Box;
  triangles: number;
  /** How long the check took, ms. */
  ms: number;
}

/**
 * One `Paint` per triangle. Overhangs are amber, failures and warnings alike; a bridge that holds is calm; a bridge listed as an issue
 * (it may sag, or it sags) and where an island starts need support. The rest, and what lies on the plate, prints well.
 */
export function paintOf(classes: Uint8Array, issues: readonly Pick<PrintIssue, 'kind' | 'triangles'>[]): Uint8Array {
  const out = new Uint8Array(classes.length);
  for (let t = 0; t < classes.length; t++) {
    const c = classes[t];
    out[t] = c === TRI_CLASS.overhang ? PAINT.overhang : c === TRI_CLASS.bridge ? PAINT.bridge : c === TRI_CLASS.island ? PAINT.problem : PAINT.fine;
  }
  for (const issue of issues) if (issue.kind !== 'overhang') for (const t of issue.triangles) if (t < out.length) out[t] = PAINT.problem;
  return out;
}

/** The box around triangles `list` of a mesh, and the way they face on average. */
function around(positions: Float32Array, indices: Uint32Array, list: ArrayLike<number>): { box: Box; facing: Vec3 } {
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity], n: Vec3 = [0, 0, 0];
  for (let k = 0; k < list.length; k++) {
    const t = list[k]!, a = 3 * indices[3 * t]!, b = 3 * indices[3 * t + 1]!, c = 3 * indices[3 * t + 2]!;
    for (const i of [a, b, c]) {
      for (let j = 0; j < 3; j++) {
        const q = positions[i + j]!;
        if (q < min[j]!) min[j] = q;
        if (q > max[j]!) max[j] = q;
      }
    }
    const ux = positions[b]! - positions[a]!, uy = positions[b + 1]! - positions[a + 1]!, uz = positions[b + 2]! - positions[a + 2]!;
    const vx = positions[c]! - positions[a]!, vy = positions[c + 1]! - positions[a + 1]!, vz = positions[c + 2]! - positions[a + 2]!;
    n[0] += uy * vz - uz * vy;
    n[1] += uz * vx - ux * vz;
    n[2] += ux * vy - uy * vx;
  }
  const l = Math.hypot(...n);
  return { box: { min, max }, facing: l > 0 ? [n[0] / l, n[1] / l, n[2] / l] : [0, 0, -1] };
}

/** What the dialog needs from a check of a mesh: its map, and its issues with where they are. */
export function shownCheck(check: MeshCheck, positions: Float32Array, indices: Uint32Array, ms = 0): PartCheck {
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < indices.length; i++) {
    const p = 3 * indices[i]!;
    for (let j = 0; j < 3; j++) {
      const q = positions[p + j]!;
      if (q < min[j]!) min[j] = q;
      if (q > max[j]!) max[j] = q;
    }
  }
  return {
    paint: paintOf(check.classes, check.issues),
    issues: check.issues.map((issue) => ({ ...issue, ...around(positions, indices, issue.triangles) })),
    ok: check.ok,
    box: { min, max },
    triangles: indices.length / 3,
    ms,
  };
}

export type Tone = 'ok' | 'warn' | 'fail';

/** The one line on top: whether it prints without support, and if not, in how many places it needs it. */
export function verdictOf(issues: readonly Pick<PrintIssue, 'kind' | 'severity'>[]): { text: string; tone: Tone } {
  const fails = issues.filter((i) => i.severity === 'fail').length;
  if (fails) return { text: `Needs support in ${plural(fails, 'place')}`, tone: 'fail' };
  const warns = issues.filter((i) => i.severity === 'warn');
  if (!warns.length) return { text: 'Prints without support', tone: 'ok' };
  const sags = warns.some((i) => i.kind === 'bridge'), droops = warns.some((i) => i.kind !== 'bridge');
  return { text: `Prints without support, but ${plural(warns.length, 'place')} may ${sags && droops ? 'sag or droop' : sags ? 'sag' : 'droop'}`, tone: 'warn' };
}

export interface IssueLine {
  title: string;
  /** Needs support, or what may happen. */
  badge: string;
  /** Its size (a bridge: its span) and its height above the plate. */
  facts: string;
}

const areaText = (mm2: number): string => (mm2 < 10 ? mm2.toFixed(1) : String(Math.round(mm2)));

/** The words for one issue in the list; `len` writes a length in the units the user chose. */
export function issueLine(issue: Pick<PrintIssue, 'kind' | 'severity' | 'areaMm2' | 'spanMm' | 'zMm'>, len: (mm: number) => string): IssueLine {
  const title = issue.kind === 'overhang' ? 'Hangs over' : issue.kind === 'bridge' ? 'Bridge' : 'Starts in mid-air';
  const badge = issue.severity === 'fail' ? 'Needs support' : issue.kind === 'bridge' ? 'May sag' : 'May droop';
  const size = issue.kind === 'bridge' && issue.spanMm !== undefined ? `Span ${len(issue.spanMm)}` : `${areaText(issue.areaMm2)} mm²`;
  return { title, badge, facts: `${size} · ${len(issue.zMm)} above the plate` };
}

/**
 * What the dialog offers to try: another way up, for any part with an issue; for a part made in Charm with an overhang, a chamfer,
 * in words only (the chamfer that does it for you is W-62c).
 */
export function fixesOf(issues: readonly Pick<PrintIssue, 'kind'>[], madeInCharm: boolean): { turn: boolean; chamfer: boolean } {
  return { turn: issues.length > 0, chamfer: madeInCharm && issues.some((i) => i.kind === 'overhang') };
}

/** The colours that the map of a part uses, for its legend: always what prints well. */
export function legendOf(paint: Uint8Array): Paint[] {
  const has = [true, false, false, false];
  for (let t = 0; t < paint.length; t++) has[paint[t]!] = true;
  return ([PAINT.fine, PAINT.overhang, PAINT.bridge, PAINT.problem] as Paint[]).filter((p) => has[p]);
}

/** The smallest stretch "Show me" frames, mm: a speck still shows with some of the part around it. */
const FOCUS_LEAST_MM = 8;

/** What "Show me" frames: the place, with room around it to see where on the part it is. */
export function focusBox(place: Box, part: Box): Box {
  const radius = (b: Box): number => Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) / 2;
  const centre = place.min.map((q, k) => (q + place.max[k]!) / 2) as Vec3;
  const half = Math.max(1.4 * radius(place), 0.5 * radius(part), FOCUS_LEAST_MM) / Math.sqrt(3);
  return { min: centre.map((q) => q - half) as Vec3, max: centre.map((q) => q + half) as Vec3 };
}

/** How far below the plate "Show me" looks up at a place that faces down, degrees. */
const BELOW_DEG = 35;

/**
 * Where "Show me" looks at a place from (from the place towards the camera, unit): from below and to the side for a place that faces
 * down, so that its underside is in view, keeping the side the view looks from now; else from where it looks now.
 */
export function lookFrom(facing: Vec3, now: Vec3): Vec3 {
  if (facing[2] > -0.3) return now;
  let x = now[0], y = now[1];
  const l = Math.hypot(x, y), e = (BELOW_DEG * Math.PI) / 180;
  if (l < 1e-6) [x, y] = [0.6, -0.8];
  else [x, y] = [x / l, y / l];
  return [x * Math.cos(e), y * Math.cos(e), -Math.sin(e)];
}

/** A free strip narrower than this is not worth framing in, px. */
const LEAST_FREE_PX = 160;

/**
 * Where on the view to put what "Show me" frames, px from its top left: the middle of the wider side that `cover` (the dialog) leaves
 * free, or the middle of the view when it covers none of it or leaves too little.
 */
export function freeMiddle(view: Rect, cover: Rect | null): [number, number] {
  const w = view.right - view.left, h = view.bottom - view.top, middle: [number, number] = [w / 2, h / 2];
  if (!cover || cover.right <= view.left || cover.left >= view.right || cover.bottom <= view.top || cover.top >= view.bottom) return middle;
  const left = Math.max(0, cover.left - view.left), right = Math.max(0, view.right - cover.right);
  if (Math.max(left, right) < LEAST_FREE_PX) return middle;
  return left >= right ? [left / 2, h / 2] : [w - right / 2, h / 2];
}
