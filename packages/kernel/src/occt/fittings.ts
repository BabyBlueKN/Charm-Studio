/** Exact solids of screw posts, knobs and hinges (W-86, docs/design/MECHANICAL.md). */
import { draw, drawCircle, drawRectangle, type Drawing, type Shape3D } from 'replicad';
import { fittingDefaults as F } from '@charm-studio/defaults';
import { hingeMeasures, holeProfile, knobArcs, nutShape, RIB_EDGE_MM, ribStart, type Bore, type FittingPart, type HingePart, type KnobPart, type PostPart } from '@charm-studio/document';
import type { Bench, P2 } from './bench';
import { joined } from './joining';

const OUT = 1;
const polygon = (points: readonly P2[]): Drawing => { let pen = draw(points[0]!); for (const p of points.slice(1)) pen = pen.lineTo(p); return pen.close(); };
/** Joined, and flat faces that go on in each other become one. */
const one = (b: Bench, list: readonly Shape3D[]): Shape3D => list.reduce((a, s) => b.keep(joined(a, s, 'fuse', true)));
/** What a screw hole takes away, from a face at this height down. */
function bored(b: Bench, h: Bore, x: number, y: number, z: number, reach: number): Shape3D[] {
  const tools = [b.turned(holeProfile(h, OUT, reach))], nut = nutShape(h, OUT, 0);
  if (nut) tools.push(b.up(polygon(nut.ring), nut.bottom, nut.top));
  return tools.map((t) => b.keep(t.clone().translate([x, y, z]) as Shape3D));
}
const without = (b: Bench, s: Shape3D, tools: readonly Shape3D[]): Shape3D => tools.reduce((a, t) => b.with(a, t, 'cut'), s);
/** An outline seen from the side: across and up; it reaches along Y from one place to the other. */
const sideways = (b: Bench, d: Drawing, from: number, to: number): Shape3D => b.keep(b.up(d, -to, -from).clone().rotate(90, [0, 0, 0], [1, 0, 0]) as Shape3D);

function post(b: Bench, p: PostPart): Shape3D {
  const parts = [b.up(drawCircle(p.wideMm / 2), 0, p.highMm)], start = ribStart(p), far = p.wideMm / 2 + p.ribOutMm, wall = Math.sqrt((p.wideMm / 2) ** 2 - (p.ribMm / 2) ** 2);
  if (p.ribs) {
    const rib = sideways(b, polygon([[start, 0], [far, 0], [far, RIB_EDGE_MM], [wall, p.ribHighMm], [start, p.ribHighMm]]), -p.ribMm / 2, p.ribMm / 2);
    for (let i = 0; i < p.ribs; i++) parts.push(b.keep(rib.clone().rotate((360 * i) / p.ribs, [0, 0, 0], [0, 0, 1]) as Shape3D));
  }
  return without(b, one(b, parts), bored(b, p.hole, 0, 0, p.highMm, p.highMm + OUT));
}
function knob(b: Bench, p: KnobPart): Shape3D {
  const arcs = knobArcs(p), e = F.print.edgeMm, top = p.highMm + p.neckHighMm;
  let pen = draw(arcs[0]!.from);
  for (const a of arcs) pen = pen.threePointsArcTo(a === arcs[arcs.length - 1] ? arcs[0]!.from : a.to, a.mid);
  // It prints on its face, so its neck and its hole look up.
  let s = b.keep(b.up(pen.close(), 0, p.highMm).chamfer(e, (f) => f.either([(q) => q.inPlane('XY', 0), (q) => q.inPlane('XY', p.highMm)])) as Shape3D);
  if (p.neckHighMm > 0) s = one(b, [s, b.up(drawCircle(p.neckMm / 2), p.highMm - e, top)]);
  if (p.hole) return without(b, s, bored(b, p.hole, 0, 0, top, top + OUT));
  const { holeMm, flatMm, deepMm } = p.shaft!, round = drawCircle(holeMm / 2);
  return b.with(s, b.up(flatMm ? round.cut(drawRectangle(2 * holeMm, 2 * holeMm).translate(flatMm + holeMm / 2, 0)) : round, top - deepMm, top + OUT), 'cut');
}
function hinge(b: Bench, p: HingePart): Shape3D {
  const { r, edge, own, screws } = hingeMeasures(p), leaf = b.up(drawRectangle(p.leafMm - edge, p.longMm).translate((p.leafMm + edge) / 2, 0), 0, p.thickMm);
  // From the pin to the leaf as thick as the leaf, so that the knuckle does not hang over the plate.
  const side = drawCircle(r).translate(0, r).fuse(drawRectangle(edge + 1, p.thickMm).translate((edge + 1) / 2, p.thickMm / 2)).cut(drawCircle(p.pinMm / 2).translate(0, r));
  const s = one(b, [leaf, ...own.map(([from, to]) => sideways(b, side, from, to))]);
  return p.hole ? without(b, s, screws.flatMap(([x, y]) => bored(b, p.hole!, x, y, p.thickMm, p.thickMm + OUT))) : s;
}
export const buildFitting = (b: Bench, p: FittingPart): Shape3D => (p.type === 'post' ? post(b, p) : p.type === 'knob' ? knob(b, p) : hinge(b, p));
