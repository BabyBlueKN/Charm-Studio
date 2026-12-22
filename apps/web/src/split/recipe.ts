/** What is kept of a model beside its file: its size, the cuts as a list of steps, and names. Plain functions, without the app around them. */
import type { Vec3 } from '@charm-studio/core';
import { splitterDefaults } from '@charm-studio/defaults';
import { PEG_SHAPES, type PegOverride, type PegShape, type Spot } from '@charm-studio/mesh';
import type { Opened } from './worker';

export interface Plane { normal: Vec3; point: Vec3 }
/** One straight cut. `at`: the places that were cut, null for all of them. */
export interface StraightStep { part: string; plane: Plane; at: Spot[] | null }
/** An object split off along its own edge: which triangles of the file were chosen, as text (`packChoice`), or a list for a colour split, one mask per colour after the largest. `deeper`: it takes more of the inside along, with room around that. */
export interface ObjectStep {
  part: string;
  object: string | string[];
  deeper?: { depthMm: number; gapMm: number };
  /** What was hidden is filled after the split (`cleanSplit`). Never together with `deeper`. Missing in recipes from before: not filled. */
  fill?: boolean;
  /** The connector each object gets, with the room around it. Missing: none. */
  connector?: { kind: ConnectorChoice; gapMm: number };
}
export const CONNECTORS = ['auto', 'plug', 'bars', 'peg', 'seat', 'none'] as const;
export type ConnectorChoice = (typeof CONNECTORS)[number];
/** A part given a flat, solid base: flat at `at`, and filled under what is open to the side up to `upTo`, mm in the model. */
export interface BaseStep { part: string; base: { at: number; upTo: number } }
/** A part made whole where something was cut off it. `places`: which of the places that `findScars` gives. `fit`: the other parts make room for what it gained. */
export interface RepairStep { part: string; repair: { places: number[]; aroundMm: number; fit: boolean } }
/** A loop drawn around a place of a part: the eye and the ways from it through the loop, in the part's own place. */
export interface DrawnArea { eye: [number, number, number]; ways: [number, number, number][] }
/**
 * Spots of a part made smooth, each around the middle of one of its triangles, or the place a loop was drawn around (`area`, then no
 * spots). `keepColours`: what was painted there stays.
 */
export interface SmoothStep { part: string; smooth: { spots: { triangle: number; radiusMm: number }[]; area?: DrawnArea; /** Found rough by the check: these triangles of the part. */ triangles?: number[]; keepColours: boolean } }
/**
 * Pegs that join the parts again. They are not a step: they follow from the parts. `shape`: of every peg not chosen by hand (missing:
 * square). `joints`: what was chosen by hand for the joint of two parts, by `jointKey` (owner, 2026-12-21: as in KitCut).
 */
export interface PegChoice { on: boolean; gapMm: number; shape?: PegShape; joints?: Record<string, PegOverride> }
/** The same for both ways round. */
export const jointKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);
/** What was chosen by hand for a joint, if it can be understood. */
export function readOverride(o: unknown): PegOverride | null {
  const r = o as PegOverride | null, size = (v: unknown): boolean => v === undefined || (typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 100);
  if (!r || typeof r !== 'object' || !(r.mode === undefined || r.mode === 'on' || r.mode === 'off') || !(r.shape === undefined || PEG_SHAPES.includes(r.shape)) || !size(r.widthMm) || !size(r.depthMm)) return null;
  return { ...(r.mode && { mode: r.mode }), ...(r.shape && { shape: r.shape }), ...(r.widthMm !== undefined && { widthMm: r.widthMm }), ...(r.depthMm !== undefined && { depthMm: r.depthMm }) };
}
/** Parts made hollow inside, by part. Not a step either: cuts always go through solid parts, and the rooms are made at the end. */
export interface HollowChoice { on: boolean; wallMm: number; solidMm: number }
/** Each part turned the way it needs least support when it is saved. Which way follows from its shape. `stay`: parts that are left as they stand. */
export interface LayChoice { on: boolean; stay: string[] }
/** A part cut along a loop drawn on it dot by dot (Draw dots) that is not flat: the dots, in the part's own place, and whether the line followed grooves. */
export interface SeamStep { part: string; seam: { dots: [number, number, number][]; groove: boolean } }
/**
 * A part cut along a closed line on its skin that was worked out, not drawn (Split it for me: a limb where it goes into another colour, a
 * shell along its rim): the line, in the part's own place, and the way the piece comes off. Its flat floor lies across that way.
 * `rim`: the line is the rim of a shell, in a groove, and the cut goes on outward through that groove.
 */
export interface LoopStep { part: string; loop: { points: [number, number, number][]; way: [number, number, number]; rim?: boolean } }
export type CutStep = StraightStep | ObjectStep | BaseStep | RepairStep | SmoothStep | SeamStep | LoopStep;
export interface Recipe { version: 1; tallMm: number; turns: number; cuts: CutStep[]; names: Record<string, string>; pegs?: PegChoice; hollow?: Record<string, HollowChoice>; lay?: LayChoice }

export const defaultRecipe = (o: Opened): Recipe => {
  const turns = o.up === 'y' ? 1 : 0, high = o.size[turns ? 1 : 2]!, { shortestMm, tallestMm, usualMm } = splitterDefaults.height;
  // Some programs write millimetres where the file kind says metres.
  const likely = [high * o.unitMm, high].find((v) => v >= shortestMm && v <= tallestMm);
  return { version: 1, tallMm: likely ?? usualMm, turns, cuts: [], names: {} };
};
/** Whether the size comes from the file, or is only the usual one. */
export const sizeFromFile = (o: Opened, tallMm: number): boolean => Math.abs(tallMm - defaultRecipe(o).tallMm) < 1e-6 && defaultRecipe(o).tallMm !== splitterDefaults.height.usualMm;

/** A recipe as it was kept, or null when any of it cannot be understood: a newer version may have written it. Never a part of it without saying so. */
export function readRecipe(raw: unknown): Recipe | null {
  const r = raw as Recipe | null, vec = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(n));
  if (!r || r.version !== 1 || !(r.tallMm > 0) || !Number.isInteger(r.turns) || !Array.isArray(r.cuts)) return null;
  const spot = (s: Spot | null): boolean => vec(s?.centre) && s!.areaMm2 > 0 && s!.reachMm > 0;
  const straight = (c: StraightStep): boolean => vec(c.plane?.normal) && vec(c.plane?.point) && (c.at === null || (Array.isArray(c.at) && c.at.length > 0 && c.at.every(spot)));
  const mask = (v: unknown): boolean => typeof v === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(v);
  const [gapLeast, gapMost] = splitterDefaults.pegs.gapRangeMm;
  const clean = (c: ObjectStep): boolean => (c.fill === undefined || typeof c.fill === 'boolean')
    && (c.connector === undefined || ((CONNECTORS as readonly unknown[]).includes(c.connector?.kind) && Number.isFinite(c.connector.gapMm) && c.connector.gapMm >= gapLeast && c.connector.gapMm <= gapMost))
    && (c.deeper === undefined || (c.fill === undefined && c.connector === undefined)); // a deeper cut is its own way: never with these
  const object = (c: ObjectStep): boolean => {
    // A split made on a lighter copy (a trial that was taken out) cannot be made again the same: the steps after it would land elsewhere.
    if (!clean(c) || 'lighter' in c) return false;
    if (Array.isArray(c.object)) return c.object.length > 0 && c.object.length < splitterDefaults.autoSplit.mostRange[1] && c.object.every(mask) && c.deeper === undefined;
    return mask(c.object) && (c.deeper === undefined || (c.deeper?.depthMm > 0 && c.deeper.gapMm >= 0 && Number.isFinite(c.deeper.depthMm + c.deeper.gapMm)));
  };
  const base = (c: BaseStep): boolean => Number.isFinite(c.base?.at) && Number.isFinite(c.base.upTo);
  const repair = (c: RepairStep): boolean => c.repair?.aroundMm > 0 && Number.isFinite(c.repair.aroundMm) && typeof c.repair.fit === 'boolean' && Array.isArray(c.repair.places) && c.repair.places.length > 0 && c.repair.places.every((i) => Number.isInteger(i) && i >= 0);
  const three = (v: unknown): boolean => Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(x));
  // A way is a direction: one of no length points nowhere.
  const way = (v: unknown): boolean => three(v) && Math.hypot(...(v as number[])) > 1e-6;
  // All ways of a loop look the same way from the eye: one turned back could not be seen on the screen, so the loop is damaged.
  // The same rule as the geometry's (DrawnLoop in packages/mesh/src/loop.ts), so a loop that was made smooth is read back.
  const facing = (ways: number[][]): boolean => {
    const unit = ways.map((w) => w.map((v) => v / Math.hypot(...w))), mid = [0, 1, 2].map((k) => unit.reduce((n, w) => n + w[k]!, 0)), l = Math.hypot(...mid);
    return l > 1e-6 && unit.every((w) => w.reduce((n, v, k) => n + v * mid[k]!, 0) / l > 1e-9);
  };
  const area = (a: DrawnArea | undefined): boolean => a === undefined || (three(a?.eye) && Array.isArray(a.ways) && a.ways.length >= 3 && a.ways.every(way) && facing(a.ways));
  const listed = (t: number[] | undefined): boolean => t === undefined || (Array.isArray(t) && t.length > 0 && t.every((i) => Number.isSafeInteger(i) && i >= 0));
  const smooth = (c: SmoothStep): boolean => typeof c.smooth?.keepColours === 'boolean' && Array.isArray(c.smooth.spots) && area(c.smooth.area) && listed(c.smooth.triangles) && [c.smooth.spots.length > 0, !!c.smooth.area, !!c.smooth.triangles].filter(Boolean).length === 1 && c.smooth.spots.every((s) => Number.isInteger(s?.triangle) && s.triangle >= 0 && s.radiusMm > 0 && Number.isFinite(s.radiusMm));
  const loop = (c: LoopStep): boolean => Array.isArray(c.loop?.points) && c.loop.points.length >= 6 && c.loop.points.every(vec) && way(c.loop.way) && (c.loop.rim === undefined || typeof c.loop.rim === 'boolean');
  if (!r.cuts.every((c) => typeof c?.part === 'string' && ('loop' in c ? loop(c) : 'seam' in c ? Array.isArray(c.seam?.dots) && c.seam.dots.length >= 3 && c.seam.dots.every(vec) && typeof c.seam.groove === 'boolean' : 'object' in c ? object(c) : 'base' in c ? base(c) : 'repair' in c ? repair(c) : 'smooth' in c ? smooth(c) : straight(c)))) return null;
  if (r.pegs !== undefined && !(typeof r.pegs?.on === 'boolean' && r.pegs.gapMm >= 0 && (r.pegs.shape === undefined || PEG_SHAPES.includes(r.pegs.shape)) && (r.pegs.joints === undefined || (!!r.pegs.joints && typeof r.pegs.joints === 'object' && Object.values(r.pegs.joints).every((o) => readOverride(o)))))) return null;
  if (r.hollow !== undefined && !(r.hollow && typeof r.hollow === 'object' && Object.values(r.hollow).every((h) => typeof h?.on === 'boolean' && h.wallMm > 0 && h.solidMm >= 0))) return null;
  if (r.lay !== undefined && !(typeof r.lay?.on === 'boolean' && Array.isArray(r.lay.stay) && r.lay.stay.every((k) => typeof k === 'string'))) return null;
  return { version: 1, tallMm: r.tallMm, turns: r.turns, cuts: r.cuts, ...(r.lay && { lay: { on: r.lay.on, stay: r.lay.stay } }), ...(r.pegs && { pegs: { on: r.pegs.on, gapMm: r.pegs.gapMm, ...(r.pegs.shape && { shape: r.pegs.shape }), ...(r.pegs.joints && { joints: Object.fromEntries(Object.entries(r.pegs.joints).map(([k, o]) => [k, readOverride(o)!])) }) } }), ...(r.hollow && { hollow: r.hollow }), names: Object.fromEntries(Object.entries(r.names ?? {}).filter(([, v]) => typeof v === 'string')) };
}

/** What was chosen for a part, or else for the part it was cut from. */
export function hollowOf(all: Record<string, HollowChoice>, key: string): HollowChoice {
  for (let k = key; k; k = k.slice(0, Math.max(0, k.lastIndexOf('.')))) {
    const h = all[k];
    if (h) return h;
  }
  const { wallMm, solidMm } = splitterDefaults.hollow;
  return { on: false, wallMm, solidMm };
}

export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** How far the plane can go along its normal, for the box of a part. */
export function reach(p: { min: Vec3; max: Vec3 }, n: Vec3): [number, number] {
  const mid = p.min.map((v, k) => (v + p.max[k]!) / 2) as Vec3, half = p.min.reduce((s, v, k) => s + (Math.abs(n[k]!) * (p.max[k]! - v)) / 2, 0);
  return [dot(mid, n) - half, dot(mid, n) + half];
}
