/**
 * Parametric 2D sketches (spec §4.3 "Sketch-based modeling", "Basic sketch constraints").
 * Units: millimetres in the sketch plane (the node's local XY). Angles in degrees.
 * Points are shared by the entities that meet there, so a drawn polyline is connected by
 * construction; separate points can also be joined with a coincident constraint.
 */
export type SketchId = string;

export interface SketchPoint {
  id: SketchId;
  x: number;
  y: number;
}

interface EntityBase {
  id: SketchId;
  /** Construction geometry guides constraints but is not part of any profile. */
  construction?: boolean;
}

export interface LineEntity extends EntityBase {
  kind: 'line';
  a: SketchId;
  b: SketchId;
}

/** Circular arc from `a` to `b`, counter-clockwise around centre `c`. */
export interface ArcEntity extends EntityBase {
  kind: 'arc';
  c: SketchId;
  a: SketchId;
  b: SketchId;
}

export interface CircleEntity extends EntityBase {
  kind: 'circle';
  c: SketchId;
  r: number;
}

export type SketchEntity = LineEntity | ArcEntity | CircleEntity;

export type Constraint =
  | { id: SketchId; kind: 'coincident'; a: SketchId; b: SketchId }
  | { id: SketchId; kind: 'horizontal' | 'vertical'; line: SketchId }
  /** Point-to-point distance (a line's length when a and b are its ends). */
  | { id: SketchId; kind: 'distance'; a: SketchId; b: SketchId; value: number }
  /** Signed offsets b − a along X or Y. */
  | { id: SketchId; kind: 'distanceX' | 'distanceY'; a: SketchId; b: SketchId; value: number }
  | { id: SketchId; kind: 'radius'; entity: SketchId; value: number }
  /** Equal lengths (lines) or equal radii (arcs and circles). */
  | { id: SketchId; kind: 'equal'; e1: SketchId; e2: SketchId }
  | { id: SketchId; kind: 'parallel' | 'perpendicular'; l1: SketchId; l2: SketchId }
  /** Angle from line 1 to line 2, degrees, counter-clockwise. */
  | { id: SketchId; kind: 'angle'; l1: SketchId; l2: SketchId; value: number }
  | { id: SketchId; kind: 'fixed'; point: SketchId; x: number; y: number }
  | { id: SketchId; kind: 'pointOnLine'; point: SketchId; line: SketchId }
  | { id: SketchId; kind: 'pointOnCircle'; point: SketchId; entity: SketchId }
  | { id: SketchId; kind: 'tangent'; line: SketchId; entity: SketchId };

export type ConstraintKind = Constraint['kind'];

export interface SketchData {
  points: SketchPoint[];
  entities: SketchEntity[];
  constraints: Constraint[];
}

export const emptySketch = (): SketchData => ({ points: [], entities: [], constraints: [] });

/** Constraints that carry a value the user edits (a dimension). */
export const DIMENSION_KINDS: ReadonlySet<ConstraintKind> = new Set(['distance', 'distanceX', 'distanceY', 'radius', 'angle']);

export const CONSTRAINT_LABELS: Record<ConstraintKind, string> = {
  coincident: 'Coincident',
  horizontal: 'Horizontal',
  vertical: 'Vertical',
  distance: 'Distance',
  distanceX: 'Horizontal distance',
  distanceY: 'Vertical distance',
  radius: 'Radius',
  equal: 'Equal',
  parallel: 'Parallel',
  perpendicular: 'Perpendicular',
  angle: 'Angle',
  fixed: 'Fixed',
  pointOnLine: 'Point on line',
  pointOnCircle: 'Point on circle',
  tangent: 'Tangent',
};

/** Limits that keep a hostile or runaway sketch bounded. */
export const SKETCH_LIMITS = { points: 600, entities: 600, constraints: 750, coordinateMm: 100000 } as const;
