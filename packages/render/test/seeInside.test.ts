import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SEE_INSIDE, SeeInside, sectionOf, type SeeItem } from '../src/seeInside';

/** A closed box from `lo` to `hi`, as its part of the view would hold it. */
function box(lo: number, hi: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(hi - lo, hi - lo, hi - lo).translate((lo + hi) / 2, (lo + hi) / 2, (lo + hi) / 2);
  return g;
}
function item(id: string, geometry: THREE.BufferGeometry, connector = false): SeeItem {
  const group = new THREE.Group(), skin = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial()), cut = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial());
  group.add(skin, cut);
  return { id, group, skin, cut, connector };
}
/** Geometries and materials freed. */
function counting(): { freed: Set<THREE.BufferGeometry | THREE.Material>; stop(): void } {
  const freed = new Set<THREE.BufferGeometry | THREE.Material>();
  const g = THREE.BufferGeometry.prototype.dispose, m = THREE.Material.prototype.dispose;
  THREE.BufferGeometry.prototype.dispose = function (this: THREE.BufferGeometry) { freed.add(this); g.call(this); };
  THREE.Material.prototype.dispose = function (this: THREE.Material) { freed.add(this); m.call(this); };
  return { freed, stop() { THREE.BufferGeometry.prototype.dispose = g; THREE.Material.prototype.dispose = m; } };
}

describe('one joint seen through its parts (CX-57)', () => {
  const plain = (g: THREE.BufferGeometry) => ({ positions: g.getAttribute('position').array as Float32Array, indices: Uint32Array.from(g.getIndex()!.array) }), F = SEE_INSIDE.focus;
  const levelOf = (i: SeeItem): number => i.skin.material.opacity, group = (id: string, at: number): SeeItem => { const i = item(id, box(0, 10)); i.group.position.set(at, 0, 0); return i; };
  it('fades its two parts, the others more, and draws the connector where its part is, a loose one halfway', () => {
    const see = new SeeInside(), a = group('a', 0), b = group('b', 20), c = group('c', 40), solid = plain(box(2, 4));
    see.update([a, b, c]);
    expect(see.target).toBe(1);
    see.setFocus({ near: ['a', 'b'], shapes: [{ kind: 'face', parts: ['a'], ...solid }, { kind: 'plug', parts: ['a', 'b'], ...solid }, { kind: 'hole', parts: ['b'], ...solid }], grab: { at: [0, 0, 0], way: [0, 0, 1] } });
    expect(see.target).toBe(SEE_INSIDE.model);
    see.setLevel(see.target);
    expect([a, b, c].map(levelOf)).toEqual([SEE_INSIDE.model, SEE_INSIDE.model, expect.closeTo(F.others, 6)]);
    expect(a.skin.material.forceSinglePass).toBe(true);
    expect(see.overlay.visible).toBe(true);
    expect(see.plugs).toHaveLength(1);
    expect(see.plugs[0]!.position.x).toBe(10);
    expect(see.counts().meshes.map((m) => m.position.x).sort((x, y) => x - y)).toEqual([0, 10, 10, 10, 20, 20, 20]);
    // All after the model and its other helpers; the parts moved apart take it along.
    for (const m of see.counts().meshes) expect(m.renderOrder).toBeGreaterThan(SEE_INSIDE.order.connectorEdge);
    b.group.position.x = 60;
    see.update([a, b, c]);
    expect(see.plugs[0]!.position.x).toBe(30);
    b.group.visible = false;
    see.update([a, b, c]);
    expect(see.plugs[0]!.visible).toBe(false);
    see.dispose();
  });
  it('left, the model is as it was and everything drawn is freed; a shape that stays is not made again', () => {
    const count = counting();
    try {
      const see = new SeeInside(), a = group('a', 0), face = { kind: 'face', parts: ['a'], ...plain(box(2, 4)) } as const, plug = { ...face, kind: 'plug' } as const;
      see.update([a]);
      see.setFocus({ near: ['a'], shapes: [face, plug] });
      const first = see.counts().meshes[0]!;
      see.setFocus({ near: ['a'], shapes: [face, { ...plug }] });
      expect(see.counts().meshes).toContain(first);
      const all = see.counts().meshes;
      see.setFocus(null);
      see.setLevel(see.target);
      expect(see.target).toBe(1);
      expect(a.skin.material).toMatchObject({ transparent: false, depthWrite: true, opacity: 1 });
      expect(see.overlay.visible).toBe(false);
      expect(see.counts().meshes).toEqual([]);
      for (const m of all) expect(count.freed.has((m as THREE.Mesh).geometry)).toBe(true);
      // With See inside on it stays faded.
      see.setOn(true);
      expect(see.target).toBe(SEE_INSIDE.model);
      see.dispose();
    } finally { count.stop(); }
  });
  it('stands out by 3:1 from whatever lies behind: its colour or its outline', () => {
    const light = (hex: string): number => { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; }, ratio = (a: number, b: number): number => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    for (const { colour, outline } of [F.plug, F.hole]) for (let behind = 0; behind <= 1; behind += 0.01) expect(Math.max(ratio(light(colour), behind), ratio(light(outline), behind))).toBeGreaterThanOrEqual(3);
  });
});

describe('See inside (CX-44)', () => {
  it('draws a planned cut in orange and a peg in cyan, on top, after the model, with edges', () => {
    const see = new SeeInside(), body = item('body', box(0, 20)), peg = item('peg', new THREE.CylinderGeometry(2, 2, 6, 16), true);
    see.update([body, peg]);
    see.setPlanned([{ part: 'body', plane: { normal: [0, 0, 2], offset: 20 } }]); // z = 10, a normal of any length
    expect(see.counts().meshes).toHaveLength(0); // off: nothing drawn
    see.setOn(true);
    const { cuts, connectors, meshes } = see.counts();
    expect([cuts, connectors]).toEqual([1, 1]);
    expect(see.overlay.visible).toBe(true);
    for (const m of meshes) {
      const mat = (m as THREE.Mesh).material as THREE.Material;
      expect(mat.depthTest).toBe(false);
      expect(mat.depthWrite).toBe(false);
      expect(m.renderOrder).toBeGreaterThan(7);
    }
    const fills = meshes.filter((m): m is THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> => m instanceof THREE.Mesh);
    const cutFill = fills.find((m) => m.renderOrder === SEE_INSIDE.order.cut)!, pegFill = fills.find((m) => m.renderOrder === SEE_INSIDE.order.connector)!;
    expect(`#${cutFill.material.color.getHexString()}`).toBe(SEE_INSIDE.cut.colour);
    expect(cutFill.material.opacity).toBe(0.45);
    expect(`#${pegFill.material.color.getHexString()}`).toBe(SEE_INSIDE.connector.colour);
    expect(pegFill.material.opacity).toBe(0.55);
    expect(pegFill.geometry).toBe(peg.skin.geometry);
    // Edge lines: of the peg, and around the cut face.
    const edges = meshes.filter((m): m is THREE.LineSegments => m instanceof THREE.LineSegments);
    expect(edges.map((e) => e.renderOrder).sort((a, b) => a - b)).toEqual([SEE_INSIDE.order.cutEdge, SEE_INSIDE.order.connectorEdge]);
    for (const e of edges) expect(e.geometry.getAttribute('position').count).toBeGreaterThan(4);
    // The cut face lies at z = 10 and covers the box: 20 by 20.
    const p = cutFill.geometry.getAttribute('position'), idx = cutFill.geometry.getIndex()!;
    for (let i = 0; i < p.count; i++) expect(p.getZ(i)).toBeCloseTo(10);
    let area = 0;
    for (let t = 0; t < idx.count; t += 3) {
      const [a, b, c] = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)].map((i) => new THREE.Vector3().fromBufferAttribute(p, i));
      area += b!.clone().sub(a!).cross(c!.clone().sub(a!)).length() / 2;
    }
    expect(area).toBeCloseTo(400);
    // Light and dark: the edges change colour, the fills stay.
    see.setTheme('dark');
    expect(`#${(edges.find((e) => e.renderOrder === SEE_INSIDE.order.cutEdge)!.material as THREE.LineBasicMaterial).color.getHexString()}`).toBe(SEE_INSIDE.cut.edge.dark);
    see.dispose();
  });

  it('fades the model to 0.25 and back, and follows the parts as they move', () => {
    const see = new SeeInside(), body = item('body', box(0, 20)), peg = item('peg', box(8, 12), true);
    see.update([body, peg]);
    see.setOn(true);
    expect(see.target).toBe(0.25);
    see.setLevel(see.target);
    for (const m of [body.skin.material, body.cut.material, peg.skin.material]) {
      expect(m.opacity).toBe(0.25);
      expect(m.transparent).toBe(true);
      expect(m.depthWrite).toBe(false);
    }
    peg.group.position.set(0, 0, 30);
    see.update([body, peg]);
    expect(see.counts().meshes.filter((m) => m.position.z === 30)).toHaveLength(2);
    see.setOn(false);
    expect(see.target).toBe(1);
    see.setLevel(see.target);
    for (const m of [body.skin.material, peg.skin.material]) {
      expect(m.opacity).toBe(1);
      expect(m.transparent).toBe(false);
      expect(m.depthWrite).toBe(true);
    }
    see.dispose();
  });

  it('frees everything it made when turned off, when a part goes, and when the view goes; never the parts\' own shapes', () => {
    const c = counting();
    try {
      const see = new SeeInside(), body = item('body', box(0, 20)), peg = item('peg', box(8, 12), true);
      see.update([body, peg]);
      see.setPlanned([{ part: 'body', plane: { normal: [1, 0, 0], offset: 5 } }, { part: 'body', loop: [[0, 0, 0], [20, 0, 0], [20, 20, 0]] }]);
      see.setOn(true);
      const drawn = (): Set<THREE.BufferGeometry | THREE.Material> => new Set(see.counts().meshes.flatMap((m) => {
        const o = m as THREE.Mesh;
        return o.geometry === peg.skin.geometry ? [o.material as THREE.Material] : [o.geometry, o.material as THREE.Material];
      }));
      let first = drawn();
      expect(see.counts()).toMatchObject({ cuts: 2, connectors: 1 });
      expect(first.size).toBe(9); // cut face: fill and edge; loop: edge; peg: fill (its shape shared) and edge
      see.setOn(false);
      expect([...first].every((x) => c.freed.has(x))).toBe(true);
      expect(see.overlay.children).toHaveLength(0);
      // The peg goes: its overlay goes with it.
      see.setOn(true);
      first = drawn();
      see.update([body]);
      expect(see.counts().connectors).toBe(0);
      expect([...first].filter((x) => c.freed.has(x)).length).toBe(3); // its fill material, edge lines and their material
      // The view goes.
      const rest = drawn();
      see.dispose();
      expect([...rest].every((x) => c.freed.has(x))).toBe(true);
      expect(c.freed.has(peg.skin.geometry)).toBe(false);
      expect(c.freed.has(body.skin.geometry)).toBe(false);
    } finally {
      c.stop();
    }
  });

  it('cuts a ring through as one face with a hole, and joins the skin to the faces of a cut', () => {
    // A square ring, 20 wide with a 10 wide hole, 10 high: its cross-section at z = 5 is 300 mm².
    const ring = sectionOf([box(0, 20), new THREE.BoxGeometry(10, 10, 20).translate(10, 10, 10)], [0, 0, 1], 5);
    let area = 0;
    const v = (i: number): THREE.Vector3 => new THREE.Vector3(ring.positions[3 * i], ring.positions[3 * i + 1], ring.positions[3 * i + 2]);
    for (let t = 0; t < ring.indices.length; t += 3) area += v(ring.indices[t + 1]!).sub(v(ring.indices[t]!)).cross(v(ring.indices[t + 2]!).sub(v(ring.indices[t]!))).length() / 2;
    expect(area).toBeCloseTo(300);
    // A box cut in two, as the view holds a part: the skin open at the top, the cut face closing it.
    const skin = box(0, 20).toNonIndexed(), p = skin.getAttribute('position'), keep: number[] = [];
    for (let t = 0; t < p.count; t += 3) if (![0, 1, 2].every((k) => p.getZ(t + k) === 20)) for (let k = 0; k < 3; k++) keep.push(p.getX(t + k), p.getY(t + k), p.getZ(t + k));
    const top = { positions: [0, 0, 20, 20, 0, 20, 20, 20, 20, 0, 20, 20], indices: [0, 1, 2, 0, 2, 3] };
    const side = sectionOf([{ positions: keep, indices: null }, top], [1, 0, 0], 10);
    expect(side.indices.length).toBeGreaterThan(0);
    expect(side.edge.length / 6).toBeGreaterThanOrEqual(4);
  });

  it('draws a planned flat cut only at the one place the plan cuts: the loop around its point, else the one nearest it', () => {
    // Two boxes apart, as two legs: the plane at z = 10 goes through both.
    const legs = [box(0, 20), box(0, 20).translate(40, 0, 0)], area = (f: ReturnType<typeof sectionOf>): number => {
      let sum = 0;
      const v = (i: number): THREE.Vector3 => new THREE.Vector3(f.positions[3 * i], f.positions[3 * i + 1], f.positions[3 * i + 2]);
      for (let t = 0; t < f.indices.length; t += 3) sum += v(f.indices[t + 1]!).sub(v(f.indices[t]!)).cross(v(f.indices[t + 2]!).sub(v(f.indices[t]!))).length() / 2;
      return sum;
    };
    const both = sectionOf(legs, [0, 0, 1], 10);
    expect(area(both)).toBeCloseTo(800);
    const one = sectionOf(legs, [0, 0, 1], 10, [50, 10, 10]);
    expect(area(one)).toBeCloseTo(400);
    for (let i = 0; i < one.positions.length; i += 3) expect(one.positions[i]).toBeGreaterThanOrEqual(40);
    for (let i = 0; i < one.edge.length; i += 3) expect(one.edge[i]).toBeGreaterThanOrEqual(40);
    // A point off both (as on the rim of a joint): the place nearest it.
    const nearest = sectionOf(legs, [0, 0, 1], 10, [24, 10, 10]);
    expect(area(nearest)).toBeCloseTo(400);
    for (let i = 0; i < nearest.positions.length; i += 3) expect(nearest.positions[i]).toBeLessThanOrEqual(20);
    // Through the view: one face drawn for the plan's one cut.
    const see = new SeeInside(), body = item('body', new THREE.BufferGeometry());
    body.skin.geometry = mergeGeometries(legs);
    see.update([body]);
    see.setPlanned([{ part: 'body', plane: { normal: [0, 0, 1], offset: 10, point: [10, 10, 10] } }]);
    see.setOn(true);
    const fill = see.counts().meshes.find((m): m is THREE.Mesh => m instanceof THREE.Mesh)!;
    expect(area({ positions: fill.geometry.getAttribute('position').array as Float32Array, indices: fill.geometry.getIndex()!.array as Uint32Array, edge: new Float32Array() })).toBeCloseTo(400);
    see.dispose();
  });

  it('keeps worked-out cut faces while it is off and frees only what the graphics card holds; once gone, it builds nothing again', () => {
    const see = new SeeInside(), body = item('body', box(0, 20));
    see.update([body]);
    see.setPlanned([{ part: 'body', plane: { normal: [0, 0, 1], offset: 10 } }]);
    see.setOn(true);
    const fill = see.counts().meshes.find((m): m is THREE.Mesh => m instanceof THREE.Mesh)!, positions = fill.geometry.getAttribute('position').array;
    see.setOn(false);
    expect(see.counts()).toMatchObject({ cuts: 0, faces: 1, meshes: [] });
    see.setOn(true);
    const again = see.counts().meshes.find((m): m is THREE.Mesh => m instanceof THREE.Mesh)!;
    expect(again).not.toBe(fill);
    expect(again.geometry.getAttribute('position').array).toBe(positions); // the same arrays: not worked out again
    // Planned no more: forgotten.
    see.setPlanned([]);
    expect(see.counts().faces).toBe(0);
    // Gone: off and empty, so what the view asks after that (its places and parts emptied) draws nothing.
    see.setPlanned([{ part: 'body', plane: { normal: [0, 0, 1], offset: 10 } }]);
    see.dispose();
    expect(see.isOn).toBe(false);
    see.update([body]);
    see.setPlanned([]);
    see.update([body]);
    expect(see.counts()).toMatchObject({ cuts: 0, connectors: 0, faces: 0, meshes: [] });
    expect(see.overlay.visible).toBe(false);
  });
});
