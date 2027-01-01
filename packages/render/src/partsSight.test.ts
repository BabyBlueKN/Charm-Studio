/** What the hand sees and what the worker is told, by the view's own code without a graphics card: the camera is a real one. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { PartsView } from './partsView';

const own = PartsView.prototype as unknown as Record<'pick' | 'ray' | 'seesPlace' | 'onScreen' | 'offsetOf', (...a: unknown[]) => unknown>;
function view(w: number, h: number, camera = new THREE.PerspectiveCamera(60, w / h, 0.1, 100)) {
  camera.position.set(0, 0, 20);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const thing = { visible: true }, group = { group: thing };
  return { camera, host: { clientWidth: w, clientHeight: h }, shown: new Map<string, unknown>(), places: { children: [] }, scene: { background: null }, rim: group, sheet: thing, ground: thing, choice: thing, seam: thing, lines: thing, plates: thing, see: { overlay: thing }, lit: group, sizes: group, notes: group, faded: new Map(), numbers: [], pickTarget: null, behind: null as THREE.Plane | null, cut: null as THREE.Plane | null, draw: () => undefined, onScreen: own.onScreen, ray: own.ray };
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
