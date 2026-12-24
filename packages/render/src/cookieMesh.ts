/** The display-only cookie preview mesh (never exported). */
import * as THREE from 'three';
import type { CookieView, Poly2 } from './viewport';

function toShapes(polys: readonly Poly2[]): THREE.Shape[] {
  return polys.map((p) => {
    const shape = new THREE.Shape(p.outer.map(([x, y]) => new THREE.Vector2(x, y)));
    for (const h of p.holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
    return shape;
  });
}

type Pt = readonly [number, number];
const twiceArea = (r: readonly Pt[]) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]!; return s + p[0] * q[1] - q[0] * p[1]; }, 0);

/** Points of the rim nearer to each other than this say nothing about its direction (mm). */
const NEAR = 0.05;

/** A ring without points on top of each other, turned so that the dough is on its left. */
function tidy(ring: readonly Pt[], hole: boolean): Pt[] {
  const r: Pt[] = [];
  const near = (p: Pt, q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1]) < NEAR;
  for (const p of ring) if (!r.length || !near(p, r[r.length - 1]!)) r.push(p);
  while (r.length > 3 && near(r[0]!, r[r.length - 1]!)) r.pop();
  return twiceArea(r) < 0 === hole ? r : r.reverse();
}

/**
 * How far each point of a ring moves into the dough for the rounded rim, at most `most`. Moving every
 * point the whole way turns a curve tighter than the rounding inside out; the line then crosses
 * itself and the slab's top cannot be filled (a hole in the dough at the goat's ear). There it moves less.
 */
function inward(r: readonly Pt[], most: number): (share: number) => Pt[] {
  const n = r.length, way = r.map((p, i): Pt => {
    const a = r[(i + n - 1) % n]!, b = r[(i + 1) % n]!;
    const la = Math.hypot(p[0] - a[0], p[1] - a[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const u: Pt = [-(p[1] - a[1]) / la, (p[0] - a[0]) / la], v: Pt = [-(b[1] - p[1]) / lb, (b[0] - p[0]) / lb];
    // Along the bisector, at a sharp point not farther than twice the rounding.
    const k = 1 / Math.max(0.5, 1 + u[0] * v[0] + u[1] * v[1]);
    return [(u[0] + v[0]) * k, (u[1] + v[1]) * k];
  });
  const far = new Float64Array(n).fill(most);
  const at = (i: number, share: number): Pt => [r[i]![0] + way[i]![0] * far[i]! * share, r[i]![1] + way[i]![1] * far[i]! * share];
  for (let round = 0, turned = true; turned && round < 60; round++) {
    turned = false;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = at(i, 1), b = at(j, 1);
      if ((b[0] - a[0]) * (r[j]![0] - r[i]![0]) + (b[1] - a[1]) * (r[j]![1] - r[i]![1]) >= 0) continue;
      far[i]! *= 0.85;
      far[j]! *= 0.85;
      turned = true;
    }
  }
  return (share) => r.map((_, i) => at(i, share));
}

/** Pieces the rounding of the rim is drawn with. */
const RIM_STEPS = 3;

/** The slab with rounded edges. Groups: 0 = top and bottom, 1 = sides. */
function slabGeometry(polys: readonly Poly2[], height: number, bevel: number, inset: number): THREE.BufferGeometry {
  const caps: number[] = [], sides: number[] = [];
  // From the bottom's edge out to the whole outline, and in again to the top's.
  const rim = Array.from({ length: RIM_STEPS + 1 }, (_, k) => { const t = ((k / RIM_STEPS) * Math.PI) / 2; return { z: bevel * (1 - Math.cos(t)), share: 1 - Math.sin(t) }; });
  const levels = [...rim, ...rim.map((l) => ({ z: height - l.z, share: l.share })).reverse()];
  for (const poly of polys) {
    const rings = [tidy(poly.outer, false), ...poly.holes.map((h) => tidy(h, true)).filter((r) => r.length > 2)];
    if (rings[0]!.length < 3) continue;
    // Where two sides are nearer than two roundings their edges may still cross: a smaller rounding there, at last none.
    for (const share of [1, 0.5, 0.25, 0]) {
      const move = rings.map((r) => inward(r, inset * share)), top = move.map((m) => m(1)), all = top.flat();
      const [outer, ...holes] = top.map((r) => r.map(([x, y]) => new THREE.Vector2(x, y)));
      const tri = THREE.ShapeUtils.triangulateShape(outer!, holes).map((f) => f.map((i) => all[i]!));
      const want = top.reduce((sum, r) => sum + twiceArea(r), 0), got = tri.reduce((sum, f) => sum + Math.abs(twiceArea(f)), 0);
      if (share && Math.abs(got - want) > 1e-3 * want) continue;
      for (const f of tri) {
        const up = twiceArea(f) < 0 ? [...f].reverse() : f;
        for (const q of up) caps.push(...q, height);
        for (const q of [...up].reverse()) caps.push(...q, 0);
      }
      for (const m of move) {
        const lines = levels.map((l) => m(l.share).map(([x, y]): [number, number, number] => [x, y, l.z]));
        for (let k = 0; k + 1 < lines.length; k++)
          lines[k]!.forEach((a, i, low) => {
            const j = (i + 1) % low.length, c = lines[k + 1]![j]!;
            sides.push(...a, ...low[j]!, ...c, ...a, ...c, ...lines[k + 1]![i]!);
          });
      }
      break;
    }
  }
  const g = new THREE.BufferGeometry(), all = new Float32Array(caps.length + sides.length);
  all.set(caps);
  all.set(sides, caps.length);
  g.setAttribute('position', new THREE.BufferAttribute(all, 3));
  g.addGroup(0, caps.length / 3, 0);
  g.addGroup(caps.length / 3, sides.length / 3, 1);
  g.computeVertexNormals();
  return g;
}

/** Dough: a slab rounded at its upper edge, with the stamp's raised areas on top. */
export function buildCookie(c: CookieView): THREE.Group {
  const g = new THREE.Group();
  g.userData.cookie = c.id;
  const mat = new THREE.MeshStandardMaterial({ color: c.colour, roughness: 0.85, metalness: 0 });
  const dark = new THREE.MeshStandardMaterial({ color: c.imprintColour, roughness: 0.9, metalness: 0 });
  const base = Math.max(0.5, c.thicknessMm - c.imprintDepthMm);
  Object.assign(g.userData, { base, height: base + c.imprintDepthMm });
  const bevel = Math.min(1.2, base / 3);
  // The slab's top is the pressed floor: dark.
  const slabMesh = new THREE.Mesh(slabGeometry(c.outline, base, bevel, bevel * 0.8), [dark, mat]);
  slabMesh.name = 'cookie-dough';
  g.add(slabMesh);
  if (c.top.length) {
    // No bevel here (2026-12-11, owner report): Three.js bevels by moving each outline point inward,
    // and script letters' hairline strokes (down to 0.02 mm) folded over, so the dough covered most
    // of a name. Square edges show the imprint exactly; the slab below keeps its rounded rim.
    const top = new THREE.ExtrudeGeometry(toShapes(c.top), { depth: c.imprintDepthMm, bevelEnabled: false, curveSegments: 4 });
    top.translate(0, 0, base);
    // The raised dough's top is light; its walls (the imprint's edges) are dark.
    const topMesh = new THREE.Mesh(top, [mat, dark]);
    topMesh.name = 'cookie-dough';
    g.add(topMesh);
  }
  if (c.thin?.length) {
    // A coat over the thin part, a hair larger than the dough so it shows from every side.
    const coat = new THREE.ExtrudeGeometry(toShapes(c.thin), { depth: c.thicknessMm + 0.2, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.3, bevelSegments: 1, curveSegments: 4 });
    const red = new THREE.Mesh(coat, new THREE.MeshStandardMaterial({ color: c.thinColour ?? '#d92d20', roughness: 0.7, metalness: 0, transparent: true, opacity: 0.85 }));
    red.name = 'thin-dough';
    g.add(red);
  }
  for (const m of g.children as THREE.Mesh[]) {
    m.castShadow = true;
    m.receiveShadow = true;
    m.raycast = () => {}; // display only: never picked
  }
  return g;
}
