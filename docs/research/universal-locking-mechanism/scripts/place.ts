/**
 * Where each finalist fits on real outlines, next to the present DuoLock. Research only: nothing here is used by the program.
 * Writes data/placement.json and, for the CAD check, data/set-<name>.json (outline, offsets and click sites of three whole shapes).
 *   TSX_TSCONFIG_PATH=docs/research/universal-locking-mechanism/scripts/tsconfig.json node --import tsx docs/research/universal-locking-mechanism/scripts/place.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { balancePoint, bounds, centroid, cookieShape, COOKIE_SHAPES, defaultContourOptions, offset, placeLocks, pointInRing, ringArea, simplify, stampBacking, traceRaster, type Region, type Ring, type Vec2 } from '../../../../packages/contours/src/index';
import { decodePng } from '../../../../packages/contours/test/png';

const here = new URL('..', import.meta.url);
const P = JSON.parse(readFileSync(new URL('data/params.json', here), 'utf8'));
/** `solid` as the argument: the bolt without a gap; `thumb`: the thumb bolt; `under`: the hidden one; `slider`: the captive thumb bolt; `snap`: its version 3; `turn`: the turn button; `side`: the sideways slide; `plug`: the same with an end plug; `strong`: its stronger version; `strongpin`: that one with a pin; `wedge`: its wedge version; `cart`: the slide with a snap-in cover; `cart2`: its second version; `cart3`: plate 19's rigid cover; `knob`: the half-turn knob; `knob2`: the knob under a cover; `cart4`, `knob3`: both made compact (plate 22); `swing`: the swing hook. Each into files of its own. */
const PLUG = process.argv[2] === 'plug', PIN = process.argv[2] === 'strongpin', WEDGE = process.argv[2] === 'wedge', CART4 = process.argv[2] === 'cart4', KNOB3 = process.argv[2] === 'knob3', KNOB2 = process.argv[2] === 'knob2', KNOB = process.argv[2] === 'knob', CART3 = process.argv[2] === 'cart3', CART2 = process.argv[2] === 'cart2', CART = CART4 || KNOB3 || KNOB2 || KNOB || CART3 || CART2 || process.argv[2] === 'cart', STRONG = PIN || WEDGE || CART || process.argv[2] === 'strong', SIDE = PLUG || STRONG || process.argv[2] === 'side', SWING = process.argv[2] === 'swing', TURN = SWING || process.argv[2] === 'turn', UNDER = process.argv[2] === 'under', SNAP = process.argv[2] === 'snap', SLIDER = SNAP || process.argv[2] === 'slider', THUMB = SIDE || TURN || UNDER || SLIDER || process.argv[2] === 'thumb', TAG = CART4 ? '-cart4' : KNOB3 ? '-knob3' : KNOB2 ? '-knob2' : KNOB ? '-knob' : CART3 ? '-cart3' : CART2 ? '-cart2' : CART ? '-cart' : WEDGE ? '-wedge' : PIN ? '-strong-pin' : STRONG ? '-strong' : PLUG ? '-plug' : SIDE ? '-side' : SWING ? '-swing' : TURN ? '-turn' : SNAP ? '-snap' : SLIDER ? '-slider' : UNDER ? '-under' : THUMB ? '-thumb' : process.argv[2] === 'solid' ? '-solid' : '';
if (PLUG) P.sideslide.earTo += P.plug.length - 1.76;
if (STRONG) {
  // no way in along the rim: the button is pressed in from above
  const S = CART4 ? P.cartridge4 : KNOB3 ? P.knob3 : KNOB2 ? P.knob2 : KNOB ? P.rotary : CART3 ? P.cartridge3 : CART2 ? P.cartridge2 : CART ? P.cartridge : WEDGE ? P.wedge : P.strong;
  P.sideslide = { ...S, ...(PIN ? S.pin : {}), y0: (PIN ? S.pin : S).earFrom + S.wall, half: 0, endGap: 0, wayIn: 0, slant: 0 };
}
if (SWING) P.turn = { ...P.turn, ...P.swing, tail: P.swing.foot, earBack: 4.6, earFront: 8.4 };
if (THUMB) P.bar = SIDE ? { ...P.thumb, ...P.sideslide } : TURN ? { ...P.thumb, ...P.turn } : UNDER ? { ...P.thumb, ...P.under } : SLIDER ? { ...P.thumb, ...P.slider, ...(SNAP ? P.snap : {}) } : P.thumb;
else if (TAG) Object.assign(P.bar, P.barSolid);
const R = P.placement, C = P.click, cut = P.cutter;
const WALL = cut.clearance + cut.wall, LIP = WALL + cut.lipExtension;
const DEEP = C.innerSlot + C.arm + C.outerSlot + C.rim, BACK = -(C.nubWidth / 2 + C.endGap + C.endWall), FRONT = C.armLength + C.rootLand;

interface Edge { ring: Ring; at: Float64Array; total: number; grid: Map<string, number[]> }
const CELL = 4;
function edgeOf(g: Region): Edge {
  const ring = ringArea(g.outer) < 0 ? [...g.outer].reverse() : g.outer, at = new Float64Array(ring.length + 1), grid = new Map<string, number[]>();
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    at[i + 1] = at[i]! + Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (let x = Math.floor(Math.min(p[0], q[0]) / CELL); x <= Math.floor(Math.max(p[0], q[0]) / CELL); x++)
      for (let y = Math.floor(Math.min(p[1], q[1]) / CELL); y <= Math.floor(Math.max(p[1], q[1]) / CELL); y++) grid.set(`${x},${y}`, [...(grid.get(`${x},${y}`) ?? []), i]);
  });
  return { ring, at, total: at[ring.length]!, grid };
}
function pt(e: Edge, d: number): Vec2 {
  d = ((d % e.total) + e.total) % e.total;
  let lo = 0, hi = e.ring.length;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (e.at[m]! <= d) lo = m; else hi = m; }
  const a = e.ring[lo]!, b = e.ring[(lo + 1) % e.ring.length]!, l = e.at[lo + 1]! - e.at[lo]!, t = l ? (d - e.at[lo]!) / l : 0;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
/** Outward normal angle, averaged over `half` mm each way. */
const out = (e: Edge, d: number, half = 0.75) => { const a = pt(e, d - half), b = pt(e, d + half); return Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.PI / 2; };
/** True distance to the outline, up to about 12 mm. */
function dist(e: Edge, p: Vec2): number {
  let best = Infinity;
  const cx = Math.floor(p[0] / CELL), cy = Math.floor(p[1] / CELL);
  for (let r = 0; r <= 4 && best > (r - 1) * CELL; r++) for (let x = cx - r; x <= cx + r; x++) for (let y = cy - r; y <= cy + r; y += Math.abs(x - cx) === r ? 1 : 2 * r || 1) for (const i of e.grid.get(`${x},${y}`) ?? []) {
    const a = e.ring[i]!, b = e.ring[(i + 1) % e.ring.length]!, dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
    best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
  }
  return best;
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const deg = (a: number) => (a * 180) / Math.PI;

/** `stand`: from the edge to the near side of the module, along the normal at the nub; `beyond`: how far the module sticks out past the lip. */
interface Site { d: number; hand: 1 | -1; p: Vec2; n: number; tilt: number; stand: number; beyond: number; sag: number }
/** The nub's own stretch: how far the edge leaves the straight line of the nub, both ways; null when the stamp is too thin behind it. */
function nub(e: Edge, g: Region, d: number, half = 1.9): { p: Vec2; n: number; sag: number } | null {
  const p = pt(e, d), n = out(e, d, 1.5), c = Math.cos(n), s = Math.sin(n);
  let sag = 0;
  for (let t = -half; t <= half; t += 0.2) { const q = pt(e, d + t); sag = Math.max(sag, Math.abs((q[0] - p[0]) * c + (q[1] - p[1]) * s)); }
  const inside: Vec2 = [p[0] - c * R.solidBehind, p[1] - s * R.solidBehind];
  return sag <= R.nubSagMax && pointInRing(inside, g.outer) && dist(e, inside) > 1.5 ? { p, n, sag } : null;
}
/** Module point: t along it from the nub, o outward from its near side. The module is straight and may lean to suit the edge. */
const mod = (s: Pick<Site, 'p' | 'n' | 'hand' | 'tilt' | 'stand'>, t: number, o: number): Vec2 => {
  const c = Math.cos(s.n), q = Math.sin(s.n), a = (s.tilt * Math.PI) / 180, x = s.stand + o * Math.cos(a) - t * Math.sin(a), y = s.hand * (t * Math.cos(a) + o * Math.sin(a));
  return [s.p[0] + x * c - y * q, s.p[1] + x * q + y * c];
};
/** A module of one fixed shape from t0 to t1, `deep` mm deep. Moving or cut parts reach from m0 to m1 and may not touch the cutter's 2 mm wall. */
const fitter = (t0: number, t1: number, m0: number, m1: number, deep: number, tilts: number[]) => (e: Edge, g: Region, d: number, hand: 1 | -1): Site | null => {
  const k = nub(e, g, d);
  if (!k) return null;
  let best: Site | null = null;
  for (const tilt of tilts) for (let stand = WALL; stand <= R.maxStandoff; stand += 0.2) {
    const s: Site = { d, hand, ...k, tilt, stand, beyond: 0 };
    let ok = true;
    for (let t = m0; ok && t <= m1 + 1e-9; t += (m1 - m0) / 16) for (const o of [0, deep / 2, deep - C.rim]) if (dist(e, mod(s, t, o)) < WALL - 0.02) { ok = false; break; }
    if (!ok) continue;
    s.beyond = Math.max(...[t0, t1].map((t) => dist(e, mod(s, t, deep)))) - LIP;
    if (s.beyond <= R.maxBeyondLip && (!best || s.beyond < best.beyond - 0.05)) best = s;
    break;
  }
  return best;
};
const click = fitter(BACK, FRONT, -C.nubWidth / 2 - C.endGap, C.armLength + 0.6, DEEP, R.tiltsDeg);
/**
 * The thumb bolt's nose reaches deep, so the edge need not be straight for it. It may fall away up to 1.2 mm; it may bulge 0.25, or the open nose
 * would stand in the opening. Behind the notch the stamp must keep 1.2 mm.
 */
function deepNub(e: Edge, g: Region, d: number): { p: Vec2; n: number; sag: number } | null {
  const p = pt(e, d), n = out(e, d, 1.5), c = Math.cos(n), s = Math.sin(n), half = P.bar.nose / 2 + P.bar.windowGap;
  let low = 0, high = 0;
  for (let t = -half; t <= half; t += 0.2) { const q = pt(e, d + t), o = (q[0] - p[0]) * c + (q[1] - p[1]) * s; low = Math.min(low, o); high = Math.max(high, o); }
  if (high > 0.25 || low < -1.2) return null;
  for (const t of [-P.bar.notchWidth / 2, 0, P.bar.notchWidth / 2]) { const q: Vec2 = [p[0] - c * P.bar.notchDepth - s * t, p[1] - s * P.bar.notchDepth + c * t]; if (!pointInRing(q, g.outer) || dist(e, q) < 1.2) return null; }
  return { p, n, sag: Math.max(high, -low / 4) };
}
/** The bolt has a fixed nose, so its channel may only start at one of two distances: the short bolt first, then the long one. */
const boltAt = (e: Edge, g: Region, d: number, stand: number): Site | null => {
  const k = THUMB ? deepNub(e, g, d) : nub(e, g, d, P.bar.nubHalf);
  if (!k) return null;
  const s: Site = { d, hand: 1, ...k, tilt: 0, stand, beyond: 0 }, w = P.bar.half + (THUMB ? P.bar.sideGap : P.bar.endGap * Math.SQRT2 + P.bar.under), deep = UNDER ? P.bar.outer + P.bar.travel + P.bar.recess - stand : SLIDER ? 0.3 + P.bar.depth + P.bar.travel + P.bar.stop + P.bar.outerWall : 0.2 + P.bar.depth + P.bar.travel + P.bar.recess;
  // the hidden bolt's wings begin further out; near the wall there are only its shoulders
  const first = UNDER ? P.bar.outer - P.bar.depth - 0.2 - stand : 0;
  if (UNDER) for (const t of [-P.bar.shoulderHalf - 0.25, 0, P.bar.shoulderHalf + 0.25]) if (dist(e, mod(s, t, 0)) < WALL - 0.02) return null;
  for (let t = -w; t <= w + 1e-9; t += w / 8) for (const o of [first, deep / 2, deep]) if (dist(e, mod(s, t, o)) < WALL - 0.02) return null;
  s.beyond = Math.max(...[P.bar.corner - P.bar.earWidth / 2, 0, P.bar.earWidth / 2 - P.bar.corner].map((t) => dist(e, mod(s, t, deep)))) - BOLT_LIP;
  return s;
};
/** The turn button: straight tab, so its open place must lie clear of the wall, and the stamp must be solid round the notch it sweeps. Both hands. */
const turnAt = (e: Edge, g: Region, d: number, hand: 1 | -1): Site | null => {
  const T = P.turn, p = pt(e, d), n = out(e, d, 1.5), s: Site = { d, hand, p, n, sag: 0, tilt: 0, stand: 0, beyond: 0 }, at = (x: number, y: number) => mod(s, y, x);
  const r = T.pivotAt - P.cutter.clearance + T.reach, w = T.width / 2;
  for (let y = -T.tail; y <= r + 1e-9; y += 0.5) if (dist(e, at(T.pivotAt - w, y)) < WALL + 0.05 || pointInRing(at(T.pivotAt - w, y), g.outer)) return null;
  // shut: the tip and both its corners reach at least 2 into the stamp, and 1.2 stays behind the notch, all along the sweep
  for (const y of [-w, 0, w]) { const q = at(T.pivotAt - Math.sqrt(r * r - y * y), y); if (!pointInRing(q, g.outer) || dist(e, q) < 2) return null; }
  for (let a = 0; a <= 90; a += 6) {
    const c = Math.cos((a * Math.PI) / 180), q = Math.sin((a * Math.PI) / 180), tip = at(T.pivotAt - (r + T.notchGap) * c, (r + T.notchGap) * q), deeper = at(T.pivotAt - (r + T.notchGap + 1.2) * c, (r + T.notchGap + 1.2) * q);
    if (pointInRing(tip, g.outer) && dist(e, tip) > 0.3 && !pointInRing(deeper, g.outer) && a < 40) return null;
  }
  s.beyond = Math.max(...[-T.tail, 0, T.tail, 7].map((y) => dist(e, at(T.edge, y))), dist(e, at(T.pivotAt + w, r)) + 0.4) - BOLT_LIP;
  return s;
};
/** The sideways slide: straight rails along the rim, so the wall must stay clear of them, also on the way in. One hand only, so that all parts are alike. */
const sideAt = (e: Edge, g: Region, d: number, hand: 1 | -1): Site | null => {
  const k = hand > 0 ? deepNub(e, g, d) : null, T = P.sideslide;
  if (!k) return null;
  const s: Site = { d, hand, ...k, tilt: 0, stand: 0, beyond: 0 }, at = (x: number, y: number) => mod(s, y, x);
  const free = (x: number, y: number, min: number) => !pointInRing(at(x, y), g.outer) && dist(e, at(x, y)) >= min;
  for (let y = T.y0 - T.half - T.endGap; y <= T.earTo + (T.wayIn ?? 2 * T.half + 0.3); y += 0.5) if (!free(T.inner + T.slant, y, WALL - (y < T.earTo ? 0.3 : 0.05))) return null;
  // the broad back of the bolt stays out of the stamp
  for (let y = 2.2; y <= 5.6; y += 0.4) if (!free(0.4 + (0.8 * (y - 2.2)) / 3.3, y, 0.15)) return null;
  s.beyond = Math.max(...[T.earFrom + 1.2, -3, 0, 3, 6, T.earTo - 1.2].map((y) => dist(e, at(T.edge, y)))) - BOLT_LIP;
  return s;
};
/** The owner offered a 5 mm rim for the bolt, so that its ear hardly sticks out. */
const BOLT_LIP = WALL + P.bar.lipExtension;
const SLIDE = P.bar.earWidth / 2, CHEEK = P.pod.fit + P.pod.tongue + P.pod.cheek;
const SHORT = P.bar.stands[0], LONG = P.bar.stands[1] ?? SHORT;
const slideShort: typeof click = (e, g, d, h) => SIDE ? sideAt(e, g, d, h) : TURN ? turnAt(e, g, d, h) : (h > 0 ? boltAt(e, g, d, SHORT) : null);
const slide: typeof click = (e, g, d, h) => SIDE ? sideAt(e, g, d, h) : TURN ? turnAt(e, g, d, h) : (h > 0 ? boltAt(e, g, d, SHORT) ?? boltAt(e, g, d, LONG) : null);
const POD0 = BACK - CHEEK, POD1 = C.armLength + P.pod.rootBlock + CHEEK;
const pod = fitter(POD0, POD1, BACK - P.pod.fit - P.pod.tongue, C.armLength + P.pod.rootBlock + P.pod.fit + P.pod.tongue, DEEP + 0.2, R.tiltsDeg);

const angleGap = (ns: number[]) => { const a = ns.map((n) => ((deg(n) % 360) + 360) % 360).sort((x, y) => x - y); return Math.max(...a.map((v, i) => (i + 1 < a.length ? a[i + 1]! - v : a[0]! + 360 - v))); };
/** Three places with pushes from all round, spread as widely as possible; else two that face each other; else none. */
function choose(e: Edge, all: Site[], mid: Vec2, size: number, back: number, front: number, flush = 0): { sites: Site[]; spreadMm: number } { // `flush`: how much the one that sticks out most counts
  const span = (s: Site) => [s.d + (s.hand > 0 ? back : -front), s.d + (s.hand > 0 ? front : -back)] as const;
  const clear = (a: Site, b: Site) => { const [a0, a1] = span(a), [b0] = span(b), [, b1] = span(b); const u = (v: number) => ((v % e.total) + e.total) % e.total; return u(b0 - a0) >= a1 - a0 + R.gapBetween && u(a0 - b0) >= b1 - b0 + R.gapBetween; };
  const best = new Map<number, Site>();
  for (const s of all) { const o = best.get(s.d * 2 + 0); if (!o || s.beyond < o.beyond) best.set(s.d * 2, s); }
  const c = [...best.values()].filter((_, i) => i % Math.ceil(best.size / 90) === 0);
  let top: { sites: Site[]; spreadMm: number; score: number } | null = null;
  for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) {
    if (!clear(c[i]!, c[j]!)) continue;
    for (let k = j + 1; k < c.length; k++) {
      const s = [c[i]!, c[j]!, c[k]!];
      if (!clear(s[1]!, s[2]!) || !clear(s[0]!, s[2]!) || angleGap(s.map((x) => x.n)) > R.maxNormalGapDeg) continue;
      const [a, b, q] = s.map((x) => x.p) as [Vec2, Vec2, Vec2], area = Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]));
      if (!pointInRing(mid, [a, b, q])) continue;
      const long = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(q[0] - b[0], q[1] - b[1]), Math.hypot(a[0] - q[0], a[1] - q[1])), spread = area / long;
      const score = spread - 4 * s.reduce((m, x) => m + x.sag, 0) - s.reduce((m, x) => m + x.beyond, 0) / 2 - flush * Math.max(0, ...s.map((x) => x.beyond));
      if (spread >= R.minSpreadRatio * size && (!top || score > top.score)) top = { sites: s, spreadMm: spread, score };
    }
  }
  if (top) return top;
  for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) {
    const a = c[i]!, b = c[j]!, far = Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]);
    if (!clear(a, b) || Math.abs(deg(wrap(a.n - b.n))) < 150 || far < 0.5 * size) continue;
    const l = Math.abs((b.p[0] - a.p[0]) * (mid[1] - a.p[1]) - (b.p[1] - a.p[1]) * (mid[0] - a.p[0])) / far, score = far - 3 * l;
    if (l < 0.15 * size && (!top || score > top.score)) top = { sites: [a, b], spreadMm: far, score };
  }
  return top ?? { sites: [], spreadMm: 0 };
}

const art = (file: string, longestMm: number) => {
  const a = traceRaster(decodePng(readFileSync(new URL(`../../../../fixtures/artwork/${file}`, import.meta.url))), { ...defaultContourOptions(), size: { mode: 'fit', longestMm } });
  return stampBacking(a.detail, a.silhouette, { mode: 'deboss', backingMm: 4, detailMm: 3, draftDeg: 5, filletMm: 0, backingClearanceMm: 1.5, mirror: true, minFaceWallMm: 0.5, minRemainingMm: 1.5, recess: null });
};
const shapes: [string, (mm: number) => Region[]][] = [
  ...COOKIE_SHAPES.map((s) => [s.id, (mm: number) => { const b = bounds(cookieShape(s.id, 100, 100))!, r = mm / Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]); return cookieShape(s.id, 100 * r, 100 * r); }] as [string, (mm: number) => Region[]]),
  ['goat', (mm) => art('goat.png', mm - 3.5)], ['jumpsuit', (mm) => art('jumpsuit-decoded.png', mm - 3.5)],
];
const rows: Record<string, unknown>[] = [];
const keep: Record<string, string> = { 'circle 75': 'circle75', 'goat 75': 'goat75', 'circle 40': 'circle40', 'heart 50': 'heart50' };
for (const [name, make] of shapes) for (const mm of [40, 50, 65, 75, 90, 110]) {
  const region = make(mm), t0 = performance.now();
  const light = simplify(region, 0.02), g = light.reduce((a, b) => (Math.abs(ringArea(b.outer)) > Math.abs(ringArea(a.outer)) ? b : a)), e = edgeOf(g), box = bounds(region)!;
  const size = Math.min(box.max[0] - box.min[0], box.max[1] - box.min[1]), mid = centroid(region)!, handle = balancePoint(region, region, { mirror: false, mode: 'deboss' })!;
  const find = (f: typeof click) => { const r: Site[] = []; for (let d = 0; d < e.total; d += R.stepMm) for (const h of [1, -1] as const) { const s = f(e, g, d, h); if (s) r.push(s); } return r; };
  const run = (f: typeof click, back: number, front: number, flush = 0) => { const all = find(f); return { share: +(new Set(all.map((s) => s.d)).size / Math.ceil(e.total / R.stepMm)).toFixed(2), ...choose(e, all, mid, size, back, front, flush) }; };
  const a = region.length > 1 ? null : run(click, BACK, FRONT), ms = performance.now() - t0;
  const b0 = SIDE ? P.sideslide.earFrom - 1.5 : TURN ? -P.turn.earBack : -SLIDE, b1 = SIDE ? P.sideslide.earTo + 1.5 : TURN ? P.turn.earFront : SLIDE, b = region.length > 1 ? null : run(slide, b0, b1, 12), bShort = region.length > 1 ? null : run(slideShort, b0, b1, 12), c = region.length > 1 ? null : run(pod, POD0, POD1);
  const now = placeLocks(region, { handle: { center: handle, diameterMm: 15 } });
  rows.push({ shape: name, mm, duolock: now.sites ? 2 : 0, duolockReason: now.code ?? null, click: a?.sites.length ?? 0, clickSpreadMm: +(a?.spreadMm ?? 0).toFixed(1), clickEdgeShare: a?.share ?? 0, clickBeyondLipMm: a?.sites.length ? +Math.max(...a.sites.map((x) => x.beyond)).toFixed(1) : null, slide: b?.sites.length ?? 0, slideShortOnly: bShort?.sites.length ?? 0, slideLongBolts: b?.sites.filter((x) => x.stand !== SHORT).length ?? 0, slideBeyondLipMm: b?.sites.length ? +Math.max(...b.sites.map((x) => x.beyond)).toFixed(1) : null, pod: c?.sites.length ?? 0, ...(THUMB ? { thumbRoomMm: b?.sites.length ? +Math.min(...b.sites.map((x) => Math.hypot(x.p[0] - handle[0], x.p[1] - handle[1]) - 7.5)).toFixed(1) : null } : {}), ms: Math.round(ms) });
  console.error(`${name} ${mm}: now ${now.sites ? 2 : 0}, click ${a?.sites.length}, slide ${b?.sites.length} (short only ${bShort?.sites.length}), insert ${c?.sites.length}, ${Math.round(performance.now() - t0)} ms`);
  const file = keep[`${name} ${mm}`];
  if (file && a) {
    const ring = (o: number) => simplify(offset([{ outer: g.outer, holes: [] }], o, 0.005), 0.005)[0]!.outer;
    const heights = [4, 6, 8, 10, 12, 14, 15.5, 17];
    writeFileSync(new URL(`data/set-${file}${TAG}.json`, here), JSON.stringify({
      name: `${name} ${mm} mm`, outline: simplify([{ outer: g.outer, holes: [] }], 0.005)[0]!.outer, bore: ring(cut.clearance), wall: ring(WALL), lip: ring(LIP), boltLip: ring(BOLT_LIP),
      taper: heights.map((z) => ({ z, ring: ring(cut.clearance + 2 - (1.5 * (z - 4)) / 13) })), balance: handle,
      sites: a.sites.map((x) => ({ p: x.p, angle: deg(x.n), hand: x.hand, tilt: x.tilt, stand: x.stand, beyond: x.beyond })),
      locks: now.sites ?? [],
      bolts: b!.sites.map((x) => ({ p: x.p, angle: deg(x.n), hand: x.hand, stand: x.stand, beyond: x.beyond })),
    }, (_, v) => (typeof v === 'number' ? +v.toFixed(4) : v)) + '\n');
  }
}
// One cutter shared by several stamps (a list of names): the same outline, the handle 3 mm to one side because the next name weighs differently.
const plaque = cookieShape('oval', 80, 56), q = (x: number, y: number) => placeLocks(plaque, { handle: { center: [x, y], diameterMm: 15 } }).sites!;
const base = q(0, 0), shared = [[3, 0], [0, 3], [5, 2], [-4, 1]].map(([x, y]) => ({ handleMovedMm: [x, y], duolockSitesMovedMm: q(x!, y!).map((s) => +Math.min(...base.map((t) => Math.hypot(s.x - t.x, s.y - t.y))).toFixed(2)) }));
const sum = (k: string, n = 1) => rows.filter((r) => (r[k] as number) >= n).length;
const total = { outlines: rows.length, duolockTwo: sum('duolock', 2), clickThree: sum('click', 3), clickTwoOrMore: sum('click', 2), slideThree: sum('slide', 3), slideTwoOrMore: sum('slide', 2), slideShortThree: sum('slideShortOnly', 3), slideShortTwoOrMore: sum('slideShortOnly', 2), podThree: sum('pod', 3), podTwoOrMore: sum('pod', 2) };
writeFileSync(new URL(`data/placement${TAG}.json`, here), JSON.stringify({ note: 'Calculated from outlines. A research search, not the production one.', total, sharedCutterDuolock: shared, rows }, null, 1) + '\n');
console.table(rows); console.log(total, JSON.stringify(shared));
