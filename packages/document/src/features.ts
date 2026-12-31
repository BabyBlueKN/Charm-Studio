/**
 * Advanced modelling (spec §4.3, Phase 8): sketch-based solids (extrude with draft, revolve),
 * lofts, sweeps, and a feature history on every object (fillet, chamfer, shell, patterns).
 *
 * Features are applied in order to the object's own geometry, before its transform. Edges are
 * chosen by rule (all, vertical, top, bottom…) rather than by picking individual edges, so a
 * feature keeps working when earlier parameters change (no topological naming problem).
 */
import { validateHole, type HardwareHole } from './mechanical';
import { checkSketch, SKETCH_LIMITS, type SketchData } from '@charm-studio/sketch';

/**
 * `overhang` (schema 25, chamfers only): the edges of every face that points down more steeply than
 * `modelingDefaults.overhang.maxDeg` from vertical, the way the part lies on the plate (its own turn
 * and mirroring and those of the groups it is in), except the edges on the plate. A 45° chamfer there
 * adds a sloped gusset in an inside corner and slants an outside edge, so neither needs support. An
 * outside edge that meets one of those inside corners at a corner is left as it is (the kernel's
 * `overhangEdges` says why).
 */
export type EdgeSelector = 'all' | 'vertical' | 'top' | 'bottom' | 'topAndBottom' | 'overhang';
export const EDGE_SELECTORS: readonly EdgeSelector[] = ['all', 'vertical', 'top', 'bottom', 'topAndBottom', 'overhang'];
export const EDGE_SELECTOR_LABELS: Record<EdgeSelector, string> = {
  all: 'All edges',
  vertical: 'Vertical edges',
  top: 'Top edges',
  bottom: 'Bottom edges',
  topAndBottom: 'Top and bottom edges',
  overhang: 'Overhang edges',
};
/** Plain-words explanation, shown as a tooltip. */
export const EDGE_SELECTOR_HINTS: Partial<Record<EdgeSelector, string>> = {
  overhang: 'Edges under parts that stick out, the way the part lies on the plate. Slanted at 45°, they print without support. A wide flat underside between them still needs support. If nothing sticks out, nothing changes.',
};
/** A fillet keeps a flat, level bottom where it meets the face it rounds into, so it cannot fix an overhang. */
export const FILLET_OVERHANG = 'Rounded edges still end in a flat underside that needs support. Use Bevel (chamfer) with Overhang edges instead.';
/** The edge choices each kind offers. */
export const edgeSelectorsFor = (kind: 'fillet' | 'chamfer'): readonly EdgeSelector[] => (kind === 'fillet' ? EDGE_SELECTORS.filter((s) => s !== 'overhang') : EDGE_SELECTORS);
/** Overhang chamfers are not for cookie parts: their shape and print position follow the standard. */
export const OVERHANG_COOKIE = 'Cookie parts keep the shape and print position the standard sets, so they get no overhang chamfer.';
export const hasOverhangChamfer = (features: readonly Feature[] | undefined): boolean => !!features?.some((f) => !f.suppressed && f.kind === 'chamfer' && f.edges === 'overhang');

export type ShellOpening = 'top' | 'bottom' | 'none';
export type PatternAxis = 'x' | 'y' | 'z';

interface FeatureBase {
  id: string;
  /** Suppressed features stay in the history but are not applied. */
  suppressed: boolean;
}

export type Feature =
  | (FeatureBase & { kind: 'fillet'; radiusMm: number; edges: EdgeSelector })
  | (FeatureBase & { kind: 'chamfer'; distanceMm: number; edges: EdgeSelector })
  /** Hollow the solid leaving walls `thicknessMm` thick, open at the top or bottom or closed. */
  | (FeatureBase & { kind: 'shell'; thicknessMm: number; open: ShellOpening })
  /** `count` copies (including the original) `spacingMm` apart along a local axis. */
  | (FeatureBase & { kind: 'linearPattern'; count: number; spacingMm: number; axis: PatternAxis })
  /** `count` copies spread over `angleDeg` around the local Z axis through (centreX, centreY). */
  | (FeatureBase & { kind: 'circularPattern'; count: number; angleDeg: number; centreX: number; centreY: number })
  /** A hole for a screw, an insert or a nut, square to the face it was put on (schema 32). */
  | (FeatureBase & { kind: 'hardware' } & HardwareHole);

export type FeatureKind = Feature['kind'];

export const FEATURE_LABELS: Record<FeatureKind, string> = {
  fillet: 'Fillet',
  chamfer: 'Chamfer',
  shell: 'Shell',
  linearPattern: 'Linear pattern',
  circularPattern: 'Circular pattern',
  hardware: 'Hole for hardware',
};

/** Extrude along local +Z (or both ways), with optional draft; or revolve. */
export type SketchOperation =
  /**
   * The sketch lies in the local XY plane, which is the draft's neutral plane: positive draft
   * narrows the solid above it (and, for a symmetric extrusion, widens it below).
   */
  | { kind: 'extrude'; depthMm: number; draftDeg: number; symmetric: boolean }
  /** The sketch is drawn as radius (x) against height (y): it lies in the local XZ plane and turns about local Z. */
  | { kind: 'revolve'; angleDeg: number };

export interface LoftSection {
  sketch: SketchData;
  /** Height of the section's plane (local Z). */
  zMm: number;
}

export const MAX_PATTERN_COUNT = 200;
export const MAX_LOFT_SECTIONS = 20;

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Structural and range check of a sketch from any source. */
export function validateSketchData(raw: unknown): string | null {
  if (!isObj(raw) || !Array.isArray(raw.points) || !Array.isArray(raw.entities) || !Array.isArray(raw.constraints)) return 'Sketch data is incomplete.';
  if (raw.points.length > SKETCH_LIMITS.points || raw.entities.length > SKETCH_LIMITS.entities || raw.constraints.length > SKETCH_LIMITS.constraints) return 'The sketch is too large.';
  for (const p of raw.points) {
    if (!isObj(p) || typeof p.id !== 'string' || p.id.length > 40 || !num(p.x) || !num(p.y)) return 'A sketch point is invalid.';
    if (Math.abs(p.x) > SKETCH_LIMITS.coordinateMm || Math.abs(p.y) > SKETCH_LIMITS.coordinateMm) return 'A sketch point is too far from the origin.';
  }
  for (const e of raw.entities) {
    if (!isObj(e) || typeof e.id !== 'string' || e.id.length > 40 || !['line', 'arc', 'circle'].includes(e.kind as string)) return 'A sketch line, arc or circle is invalid.';
    if (e.construction !== undefined && typeof e.construction !== 'boolean') return 'A sketch line, arc or circle is invalid.';
  }
  for (const c of raw.constraints) if (!isObj(c) || typeof c.id !== 'string' || c.id.length > 40 || typeof c.kind !== 'string') return 'A sketch constraint is invalid.';
  return checkSketch(raw as unknown as SketchData);
}

export function validateSketchOperation(op: unknown): string | null {
  if (!isObj(op)) return 'The sketch operation is missing.';
  if (op.kind === 'extrude') {
    if (!num(op.depthMm) || op.depthMm <= 0 || op.depthMm > 10000) return 'Extrusion depth must be between 0 and 10000 mm.';
    if (!num(op.draftDeg) || Math.abs(op.draftDeg) >= 45) return 'Draft angle must be between −45° and 45°.';
    if (typeof op.symmetric !== 'boolean') return 'Symmetric must be on or off.';
    return null;
  }
  if (op.kind === 'revolve') {
    if (!num(op.angleDeg) || op.angleDeg <= 0 || op.angleDeg > 360) return 'Revolve angle must be between 0° and 360°.';
    return null;
  }
  return 'Unknown sketch operation.';
}

export function validateFeature(f: unknown): string | null {
  if (!isObj(f) || typeof f.id !== 'string' || f.id.length > 64 || typeof f.suppressed !== 'boolean') return 'A feature is invalid.';
  switch (f.kind) {
    case 'fillet':
      if (!num(f.radiusMm) || f.radiusMm <= 0 || f.radiusMm > 1000) return 'Fillet radius must be between 0 and 1000 mm.';
      if (f.edges === 'overhang') return FILLET_OVERHANG;
      if (!EDGE_SELECTORS.includes(f.edges as EdgeSelector)) return 'Unknown edge choice.';
      return null;
    case 'chamfer':
      if (!num(f.distanceMm) || f.distanceMm <= 0 || f.distanceMm > 1000) return 'Chamfer distance must be between 0 and 1000 mm.';
      if (!EDGE_SELECTORS.includes(f.edges as EdgeSelector)) return 'Unknown edge choice.';
      return null;
    case 'shell':
      if (!num(f.thicknessMm) || f.thicknessMm <= 0 || f.thicknessMm > 1000) return 'Shell thickness must be between 0 and 1000 mm.';
      if (!['top', 'bottom', 'none'].includes(f.open as string)) return 'Unknown shell opening.';
      return null;
    case 'linearPattern':
      if (!Number.isInteger(f.count) || (f.count as number) < 2 || (f.count as number) > MAX_PATTERN_COUNT) return `Pattern count must be a whole number from 2 to ${MAX_PATTERN_COUNT}.`;
      if (!num(f.spacingMm) || f.spacingMm === 0 || Math.abs(f.spacingMm) > 10000) return 'Pattern spacing must be non-zero and at most 10000 mm.';
      if (!['x', 'y', 'z'].includes(f.axis as string)) return 'Unknown pattern axis.';
      return null;
    case 'circularPattern':
      if (!Number.isInteger(f.count) || (f.count as number) < 2 || (f.count as number) > MAX_PATTERN_COUNT) return `Pattern count must be a whole number from 2 to ${MAX_PATTERN_COUNT}.`;
      if (!num(f.angleDeg) || f.angleDeg <= 0 || f.angleDeg > 360) return 'Pattern angle must be between 0° and 360°.';
      if (!num(f.centreX) || !num(f.centreY) || Math.abs(f.centreX) > 100000 || Math.abs(f.centreY) > 100000) return 'Pattern center is invalid.';
      return null;
    case 'hardware':
      return validateHole(f);
    default:
      return 'Unknown feature.';
  }
}

export function validateFeatures(list: unknown): string | null {
  if (list === undefined) return null;
  if (!Array.isArray(list) || list.length > 100) return 'The feature list is invalid.';
  const ids = new Set<string>();
  for (const f of list) {
    const e = validateFeature(f);
    if (e) return e;
    const id = (f as { id: string }).id;
    if (ids.has(id)) return 'A feature appears twice.';
    ids.add(id);
  }
  return null;
}

export function validateLoftSections(raw: unknown, ruled: unknown): string | null {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > MAX_LOFT_SECTIONS) return `A loft needs 2 to ${MAX_LOFT_SECTIONS} sections.`;
  if (typeof ruled !== 'boolean') return 'Ruled must be on or off.';
  let last = -Infinity;
  for (const s of raw) {
    if (!isObj(s) || !num(s.zMm) || Math.abs(s.zMm) > 10000) return 'A loft section height is invalid.';
    if (s.zMm <= last) return 'Loft sections must go upwards (each higher than the one before).';
    last = s.zMm;
    const e = validateSketchData(s.sketch);
    if (e) return e;
  }
  return null;
}
