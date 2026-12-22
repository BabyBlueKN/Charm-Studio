import type { Vec3 } from '@charm-studio/core';
import { primitiveDefaults } from '@charm-studio/defaults';
import type { PrimitiveKind, PrimitiveParams } from './types';

/**
 * Parameter schema for each primitive. All primitives have their local origin at the
 * centre of the bottom of their bounding box: XY centred, Z from 0 up.
 */
export interface ParamDef {
  key: string;
  label: string;
  unit: 'mm' | 'deg' | 'count';
  min: number;
  max: number;
  step: number;
  integer?: boolean;
}

export interface PrimitiveDef {
  kind: PrimitiveKind;
  label: string;
  description: string;
  params: readonly ParamDef[];
  defaults: PrimitiveParams;
  /** Local bounding-box size for given params (exact). */
  size(p: PrimitiveParams): Vec3;
  /** Apply a per-axis resize factor. Primitives that cannot scale non-uniformly use a documented rule. */
  resize(p: PrimitiveParams, f: Vec3): PrimitiveParams;
  /** True when X and Y always scale together (circular sections). */
  uniformXY?: boolean;
  /** Return an error string if the parameter combination is invalid. */
  validate(p: PrimitiveParams): string | null;
  /** Exact analytic volume (mm^3) used by tests and the inspector. */
  volume(p: PrimitiveParams): number;
}

const MAX = 10000;
const mm = (key: string, label: string, min = 0.01, max = MAX, step = 1): ParamDef => ({
  key, label, unit: 'mm', min, max, step,
});

const g = (p: PrimitiveParams, k: string): number => {
  const v = p[k];
  if (v === undefined || !Number.isFinite(v)) throw new Error(`Missing parameter ${k}`);
  return v;
};

/**
 * For primitives whose XY section must stay circular: use the factor of the axis the user
 * actually changed (largest deviation from 1), so shrinking only X shrinks the part instead of
 * being overridden by the untouched Y factor of 1.
 */
const xyUniform = (f: Vec3): number => (Math.abs(f[0] - 1) >= Math.abs(f[1] - 1) ? Math.abs(f[0]) : Math.abs(f[1]));
/** The same for a section across X (teardrops): Y and Z change together. */
const yzUniform = (f: Vec3): number => (Math.abs(f[1] - 1) >= Math.abs(f[2] - 1) ? Math.abs(f[1]) : Math.abs(f[2]));

/**
 * A teardrop's section: a circle of radius r with its centre r above the bottom, and two straight
 * sides that touch the circle and meet in a point above it, each `tipAngle` from vertical. The point
 * is r / sin(tipAngle) above the centre.
 */
export function teardropSection(p: PrimitiveParams): { r: number; tipZ: number; touchY: number; touchZ: number } {
  const r = g(p, 'diameter') / 2;
  const t = (g(p, 'tipAngle') * Math.PI) / 180;
  return { r, tipZ: r + r / Math.sin(t), touchY: r * Math.cos(t), touchZ: r + r * Math.sin(t) };
}

export const primitiveDefs: Record<PrimitiveKind, PrimitiveDef> = {
  box: {
    kind: 'box',
    label: 'Box',
    description: 'Rectangular prism / cube',
    params: [mm('width', 'Width (X)'), mm('depth', 'Depth (Y)'), mm('height', 'Height (Z)')],
    defaults: { ...primitiveDefaults.box },
    size: (p) => [g(p, 'width'), g(p, 'depth'), g(p, 'height')],
    resize: (p, f) => ({ ...p, width: g(p, 'width') * f[0], depth: g(p, 'depth') * f[1], height: g(p, 'height') * f[2] }),
    validate: () => null,
    volume: (p) => g(p, 'width') * g(p, 'depth') * g(p, 'height'),
  },
  roundedBox: {
    kind: 'roundedBox',
    label: 'Rounded box',
    description: 'Box with rounded vertical edges',
    params: [mm('width', 'Width (X)'), mm('depth', 'Depth (Y)'), mm('height', 'Height (Z)'), mm('radius', 'Corner radius', 0, MAX, 0.5)],
    defaults: { ...primitiveDefaults.roundedBox },
    size: (p) => [g(p, 'width'), g(p, 'depth'), g(p, 'height')],
    // The corner radius is never changed silently; a resize it no longer fits is rejected by validate().
    resize: (p, f) => ({ ...p, width: g(p, 'width') * f[0], depth: g(p, 'depth') * f[1], height: g(p, 'height') * f[2] }),
    validate: (p) =>
      g(p, 'radius') * 2 > Math.min(g(p, 'width'), g(p, 'depth')) + 1e-9
        ? 'Corner radius must be at most half of the smaller of width and depth'
        : null,
    volume: (p) => {
      const r = g(p, 'radius');
      return (g(p, 'width') * g(p, 'depth') - (4 - Math.PI) * r * r) * g(p, 'height');
    },
  },
  cylinder: {
    kind: 'cylinder',
    label: 'Cylinder',
    description: 'Circular or elliptical cylinder',
    params: [mm('width', 'Diameter X'), mm('depth', 'Diameter Y'), mm('height', 'Height (Z)')],
    defaults: { ...primitiveDefaults.cylinder },
    size: (p) => [g(p, 'width'), g(p, 'depth'), g(p, 'height')],
    resize: (p, f) => ({ ...p, width: g(p, 'width') * f[0], depth: g(p, 'depth') * f[1], height: g(p, 'height') * f[2] }),
    validate: () => null,
    volume: (p) => (Math.PI * g(p, 'width') * g(p, 'depth') * g(p, 'height')) / 4,
  },
  tube: {
    kind: 'tube',
    label: 'Tube',
    description: 'Hollow circular cylinder with constant wall',
    params: [mm('diameter', 'Outer diameter'), mm('wall', 'Wall thickness', 0.01, MAX, 0.5), mm('height', 'Height (Z)')],
    defaults: { ...primitiveDefaults.tube },
    uniformXY: true,
    size: (p) => [g(p, 'diameter'), g(p, 'diameter'), g(p, 'height')],
    // Constant-thickness walls require a circular section, so XY resizing is uniform (largest factor).
    resize: (p, f) => ({ ...p, diameter: g(p, 'diameter') * xyUniform(f), height: g(p, 'height') * f[2] }),
    validate: (p) => (g(p, 'wall') * 2 >= g(p, 'diameter') ? 'Wall thickness must be less than the outer radius' : null),
    volume: (p) => {
      const ro = g(p, 'diameter') / 2;
      const ri = ro - g(p, 'wall');
      return Math.PI * (ro * ro - ri * ri) * g(p, 'height');
    },
  },
  sphere: {
    kind: 'sphere',
    label: 'Sphere',
    description: 'Sphere or ellipsoid',
    params: [mm('width', 'Diameter X'), mm('depth', 'Diameter Y'), mm('height', 'Diameter Z')],
    defaults: { ...primitiveDefaults.sphere },
    size: (p) => [g(p, 'width'), g(p, 'depth'), g(p, 'height')],
    resize: (p, f) => ({ ...p, width: g(p, 'width') * f[0], depth: g(p, 'depth') * f[1], height: g(p, 'height') * f[2] }),
    validate: () => null,
    volume: (p) => (Math.PI / 6) * g(p, 'width') * g(p, 'depth') * g(p, 'height'),
  },
  cone: {
    kind: 'cone',
    label: 'Cone',
    description: 'Circular cone or frustum',
    params: [mm('bottomDiameter', 'Bottom diameter', 0), mm('topDiameter', 'Top diameter', 0), mm('height', 'Height (Z)')],
    defaults: { ...primitiveDefaults.cone },
    uniformXY: true,
    size: (p) => {
      const d = Math.max(g(p, 'bottomDiameter'), g(p, 'topDiameter'));
      return [d, d, g(p, 'height')];
    },
    resize: (p, f) => {
      const s = xyUniform(f);
      return { ...p, bottomDiameter: g(p, 'bottomDiameter') * s, topDiameter: g(p, 'topDiameter') * s, height: g(p, 'height') * f[2] };
    },
    validate: (p) =>
      g(p, 'bottomDiameter') <= 0 && g(p, 'topDiameter') <= 0 ? 'At least one diameter must be greater than zero' : null,
    volume: (p) => {
      const r1 = g(p, 'bottomDiameter') / 2;
      const r2 = g(p, 'topDiameter') / 2;
      return (Math.PI * g(p, 'height') * (r1 * r1 + r1 * r2 + r2 * r2)) / 3;
    },
  },
  pyramid: {
    kind: 'pyramid',
    label: 'Pyramid',
    description: 'Rectangular-base pyramid',
    params: [mm('width', 'Base width (X)'), mm('depth', 'Base depth (Y)'), mm('height', 'Height (Z)')],
    defaults: { ...primitiveDefaults.pyramid },
    size: (p) => [g(p, 'width'), g(p, 'depth'), g(p, 'height')],
    resize: (p, f) => ({ ...p, width: g(p, 'width') * f[0], depth: g(p, 'depth') * f[1], height: g(p, 'height') * f[2] }),
    validate: () => null,
    volume: (p) => (g(p, 'width') * g(p, 'depth') * g(p, 'height')) / 3,
  },
  torus: {
    kind: 'torus',
    label: 'Torus',
    description: 'Ring with circular cross-section',
    params: [mm('majorRadius', 'Ring radius'), mm('minorRadius', 'Tube radius', 0.01, MAX, 0.5)],
    defaults: { ...primitiveDefaults.torus },
    uniformXY: true,
    size: (p) => {
      const d = 2 * (g(p, 'majorRadius') + g(p, 'minorRadius'));
      return [d, d, 2 * g(p, 'minorRadius')];
    },
    // XY factor scales the ring radius, Z factor scales the tube radius (section stays circular).
    resize: (p, f) => {
      // No clamping: if the requested size cannot be a valid torus, validate() rejects it.
      const minorRadius = g(p, 'minorRadius') * Math.abs(f[2]);
      const outer = (g(p, 'majorRadius') + g(p, 'minorRadius')) * xyUniform(f);
      return { ...p, minorRadius, majorRadius: outer - minorRadius };
    },
    validate: (p) => (g(p, 'minorRadius') >= g(p, 'majorRadius') ? 'Tube radius must be smaller than ring radius' : null),
    volume: (p) => 2 * Math.PI * Math.PI * g(p, 'majorRadius') * g(p, 'minorRadius') ** 2,
  },
  wedge: {
    kind: 'wedge',
    label: 'Wedge',
    description: 'Right-angle ramp (slope descends toward +X)',
    params: [mm('width', 'Width (X)'), mm('depth', 'Depth (Y)'), mm('height', 'Height (Z)')],
    defaults: { ...primitiveDefaults.wedge },
    size: (p) => [g(p, 'width'), g(p, 'depth'), g(p, 'height')],
    resize: (p, f) => ({ ...p, width: g(p, 'width') * f[0], depth: g(p, 'depth') * f[1], height: g(p, 'height') * f[2] }),
    validate: () => null,
    volume: (p) => (g(p, 'width') * g(p, 'depth') * g(p, 'height')) / 2,
  },
  polygon: {
    kind: 'polygon',
    label: 'Polygon prism',
    description: 'Regular polygon extrusion',
    params: [
      { key: 'sides', label: 'Sides', unit: 'count', min: 3, max: 128, step: 1, integer: true },
      mm('diameter', 'Circumscribed diameter'),
      mm('height', 'Height (Z)'),
    ],
    defaults: { ...primitiveDefaults.polygon },
    uniformXY: true,
    size: (p) => {
      const n = g(p, 'sides');
      const r = g(p, 'diameter') / 2;
      // Vertex 0 points along +X.
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let i = 0; i < n; i++) {
        const a = (2 * Math.PI * i) / n;
        minX = Math.min(minX, r * Math.cos(a)); maxX = Math.max(maxX, r * Math.cos(a));
        minY = Math.min(minY, r * Math.sin(a)); maxY = Math.max(maxY, r * Math.sin(a));
      }
      return [maxX - minX, maxY - minY, g(p, 'height')];
    },
    resize: (p, f) => ({ ...p, diameter: g(p, 'diameter') * xyUniform(f), height: g(p, 'height') * f[2] }),
    validate: (p) => (!Number.isInteger(g(p, 'sides')) ? 'Sides must be a whole number' : null),
    volume: (p) => {
      const n = g(p, 'sides');
      const r = g(p, 'diameter') / 2;
      return 0.5 * n * r * r * Math.sin((2 * Math.PI) / n) * g(p, 'height');
    },
  },
  teardrop: {
    kind: 'teardrop',
    label: 'Teardrop',
    description: 'Round with a pointed top; as a hole lying on its side, it prints without support',
    params: [
      mm('diameter', 'Diameter'),
      mm('length', 'Length (X)'),
      { key: 'tipAngle', label: 'Point angle', unit: 'deg', min: 30, max: 60, step: 1 },
    ],
    defaults: { ...primitiveDefaults.teardrop },
    size: (p) => [g(p, 'length'), g(p, 'diameter'), teardropSection(p).tipZ],
    // The section keeps its shape: width and height change together, the length on its own.
    resize: (p, f) => ({ ...p, length: g(p, 'length') * Math.abs(f[0]), diameter: g(p, 'diameter') * yzUniform(f) }),
    validate: () => null,
    volume: (p) => {
      // Circle, less the arc between the two touching points, plus the kite they make with the point.
      const r = g(p, 'diameter') / 2;
      const t = (g(p, 'tipAngle') * Math.PI) / 180;
      return r * r * (Math.PI / 2 + t + 1 / Math.tan(t)) * g(p, 'length');
    },
  },
};

export const primitiveKinds = Object.keys(primitiveDefs) as PrimitiveKind[];

/**
 * Polygon prisms are not symmetric in X for odd side counts, so their local bounding box
 * is not centred on the origin. Returns the local bbox min/max for any primitive.
 */
export function primitiveLocalBounds(kind: PrimitiveKind, p: PrimitiveParams): { min: Vec3; max: Vec3 } {
  if (kind === 'polygon') {
    const n = g(p, 'sides');
    const r = g(p, 'diameter') / 2;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * i) / n;
      minX = Math.min(minX, r * Math.cos(a)); maxX = Math.max(maxX, r * Math.cos(a));
      minY = Math.min(minY, r * Math.sin(a)); maxY = Math.max(maxY, r * Math.sin(a));
    }
    return { min: [minX, minY, 0], max: [maxX, maxY, g(p, 'height')] };
  }
  const s = primitiveDefs[kind].size(p);
  return { min: [-s[0] / 2, -s[1] / 2, 0], max: [s[0] / 2, s[1] / 2, s[2]] };
}

/** Validate ranges and cross-parameter rules. Returns null when valid. */
export function validatePrimitiveParams(kind: PrimitiveKind, p: PrimitiveParams): string | null {
  const def = primitiveDefs[kind];
  for (const d of def.params) {
    const v = p[d.key];
    if (v === undefined || !Number.isFinite(v)) return `${d.label} is missing`;
    if (v < d.min) return `${d.label} must be at least ${d.min}`;
    if (v > d.max) return `${d.label} must be at most ${d.max}`;
    if (d.integer && !Number.isInteger(v)) return `${d.label} must be a whole number`;
  }
  return def.validate(p);
}
