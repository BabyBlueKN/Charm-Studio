/** What the hand sees and what the worker is told, by the view's own code without a graphics card: the camera is a real one. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { PartsView } from './partsView';

const own = PartsView.prototype as unknown as Record<'pick' | 'numbered' | 'pointIn' | 'pointsIn' | 'ray' | 'rayTo' | 'seesPlace' | 'onScreen' | 'offsetOf', (...a: unknown[]) => unknown>;
function view(w: number, h: number, camera = new THREE.PerspectiveCamera(60, w / h, 0.1, 100)) {
  camera.position.set(0, 0, 20);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const thing = { visible: true }, group = { group: thing };
  return { camera, host: { clientWidth: w, clientHeight: h }, shown: new Map<string, unknown>(), places: { children: [] }, scene: { background: null }, rim: group, sheet: thing, ground: thing, choice: thing, seam: thing, lines: thing, plates: thing, see: { overlay: thing }, lit: group, sizes: group, notes: group, faded: new Map(), numbers: [], pickTarget: null, behind: null as THREE.Plane | null, cut: null as THREE.Plane | null, draw: () => undefined, onScreen: own.onScreen, ray: own.ray, rayTo: own.rayTo, pick: own.pick, numbered: own.numbered, offsetOf: () => [0, 0, 0], span: () => ({ near: 0, far: Infinity, open: false }), seen: (_: unknown, __: unknown, job: () => unknown) => job() };
}

it('reads the very place the ray for the worker goes through, not half a pixel beside it (Codex, curves 7)', () => {
  for (const [w, h] of [[100, 100], [1301, 777]] as const) for (const [x, y] of [[50, 50], [12, 80], [99, 3]] as const) {
    const fake = view(w, h);
    let seen: THREE.Vector3 | null = null;
    const renderer = { setRenderTarget: () => undefined, setClearColor: () => undefined, clear: () => undefined, readRenderTargetPixels: () => undefined, /** The middle of the one pixel that is drawn. */ render: () => { seen = new THREE.Vector3(0, 0, 0.5).unproject(fake.camera).sub(fake.camera.position).normalize(); } };
    own.pick.call({ ...fake, renderer }, x, y);
    const ray = own.ray.call(fake, [x, y]) as THREE.Vector3;
    expect(seen!.distanceTo(ray), `${x}, ${y} of ${w} x ${h}`).toBeLessThan(1e-7);
  }
});

it('finds the part in every cell of a picture with one drawing, the same as point by point', () => {
  // A wide window, a square of it that is off the middle, and a part that fills what lies right of x = 1 and above y = 2.
  const n = 5, sight = { way: [0, 0, 1], apart: 0, box: [0.2, 0.1, 0.9, 0.8] }, fake = view(1301, 777), right = { x: 1, y: 2 };
  fake.shown.set('a', { group: { visible: true }, skin: { material: null }, cut: { material: null }, item: {} });
  let drawings = 0, drawn: boolean[] = [], size = 1;
  const renderer = {
    setRenderTarget: (t: { width: number } | null) => { if (t) size = t.width; }, setClearColor: () => undefined, clear: () => undefined,
    // As a graphics card does: the lowest row first.
    render: () => { drawings++; drawn = Array.from({ length: size * size }, (_, k) => { const way = new THREE.Vector3((2 * ((k % size) + 0.5)) / size - 1, (2 * (Math.floor(k / size) + 0.5)) / size - 1, 0.5).unproject(fake.camera).sub(fake.camera.position), far = -fake.camera.position.z / way.z; return far * way.x > right.x && far * way.y > right.y; }); },
    readRenderTargetPixels: (_t: unknown, _x: number, _y: number, _w: number, _h: number, to: Uint8Array) => drawn.forEach((on, k) => { to[4 * k] = on ? 1 : 0; }),
  }, all = { ...fake, renderer, pickTarget: { width: 1 }, cutFor: () => undefined };
  const cells = own.pointsIn.call(all, sight, n) as ({ id: string; way: number[] } | null)[];
  expect(drawings).toBe(1);
  expect(cells.filter((c) => c).length).toBeGreaterThan(3);
  expect(cells.filter((c) => !c).length).toBeGreaterThan(3);
  cells.forEach((c, k) => {
    const one = own.pointIn.call(all, sight, ((k % n) + 0.5) / n, (Math.floor(k / n) + 0.5) / n) as typeof c;
    expect(c?.id, `cell ${k}`).toBe(one?.id);
    c?.way.forEach((v, i) => expect(v).toBeCloseTo(one!.way[i]!, 6));
  });
});

it('sees no place that is cut away, behind something, or before the plane that is looked behind (Codex, curves 6)', () => {
  const plane = (z: number) => new THREE.Plane(new THREE.Vector3(0, 0, -1), z), at = (over: object = {}) => ({ ...view(100, 100), shown: new Map([['0', { group: { visible: true } }]]), offsetOf: () => [0, 0, 0], depthAt: () => 15, ...over }), sees = (v: object, id = '0', q = [0, 0, 5]) => own.seesPlace.call(v, id, q);
  // The skin met there is 15 mm away, and so is the place.
  expect(sees(at())).toBe(true);
  expect(sees(at({ depthAt: () => 10 }))).toBe(false);
  expect(sees(at({ depthAt: () => Infinity }))).toBe(true);
  // Looked into: what lies before z = 4 is cut away.
  expect(sees(at({ cut: plane(4) }))).toBe(false);
  expect(sees(at({ cut: plane(6) }))).toBe(true);
  expect(sees(at({ behind: plane(4) }))).toBe(false);
  expect(sees(at({ behind: plane(6) }))).toBe(true);
  expect(sees(at(), '1')).toBe(false);
  expect(sees(at({ shown: new Map([['0', { group: { visible: false } }]]) }))).toBe(false);
});
