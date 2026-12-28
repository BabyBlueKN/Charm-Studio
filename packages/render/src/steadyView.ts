import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

/**
 * Zooming and moving go in steps of the distance to the point the view turns round. Zooming in past a place beside that point left it a hair in
 * front of the eye: each step was then a hair as well, and the closer one came, the slower it went. So before a zoom or a move that point is
 * laid as deep as what is under the pointer. It stays on the line straight ahead, so nothing jumps on screen.
 * `deep`: how far ahead of the eye that is, measured straight ahead, mm.
 */
export function turnRoundDepth(camera: THREE.PerspectiveCamera, controls: Pick<OrbitControls, 'target'>, deep: number): void {
  if (!Number.isFinite(deep)) return;
  const ahead = camera.getWorldDirection(new THREE.Vector3());
  controls.target.copy(camera.position).addScaledVector(ahead, Math.max(deep, 2 * camera.near));
}

/** How deep a point lies, measured straight ahead from the eye, mm. */
export const depthOf = (camera: THREE.PerspectiveCamera, at: THREE.Vector3): number => at.clone().sub(camera.position).dot(camera.getWorldDirection(new THREE.Vector3()));

/**
 * How deep to turn round. `under`: how deep the skin under the pointer lies, Infinity where there is none. From far off the middle of what is
 * shown, so that it turns on the spot; close by the skin under the pointer; and beside the model how far that is away, but a twentieth of its
 * size at least, so that a step there still moves the view.
 */
export function depthToTurn(camera: THREE.PerspectiveCamera, box: THREE.Box3, under: () => number): number {
  if (box.isEmpty()) return under();
  const size = box.getSize(new THREE.Vector3()).length(), middle = box.getCenter(new THREE.Vector3());
  const far = camera.position.distanceTo(middle);
  // Looking past it, the middle lies hardly ahead of the eye, or behind it: half the way to it at least, so that a step there still moves the view.
  if (far > 1.5 * size) return Math.max(depthOf(camera, middle), far / 2);
  const skin = under();
  return Number.isFinite(skin) ? skin : Math.max(box.distanceToPoint(camera.position), size / 20);
}

/**
 * Calls `lay` before the controls hear of a wheel step, of a press of one of `buttons` (as `PointerEvent.button`), or of a second finger.
 * `at`: the pointer, in pixels from the top left of the view.
 */
export function beforeMoving(host: HTMLElement, canvas: HTMLElement, buttons: readonly number[], lay: (at: readonly [number, number]) => void): () => void {
  const fingers = new Map<number, readonly [number, number]>();
  let read = -Infinity;
  const place = (e: MouseEvent): readonly [number, number] => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const wheel = (e: WheelEvent): void => {
    // Reading the depth costs a moment: often enough that the steps stay even, not for every tick of a touch pad.
    if (e.target !== canvas || e.timeStamp - read < 40) return;
    read = e.timeStamp;
    lay(place(e));
  };
  const down = (e: PointerEvent): void => {
    if (e.target !== canvas) return;
    if (e.pointerType !== 'touch') { if (buttons.includes(e.button) || e.ctrlKey || e.metaKey || e.shiftKey) lay(place(e)); return; }
    fingers.set(e.pointerId, place(e));
    if (fingers.size !== 2) return;
    const [a, b] = [...fingers.values()] as [readonly [number, number], readonly [number, number]];
    lay([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  };
  const up = (e: PointerEvent): void => { fingers.delete(e.pointerId); };
  host.addEventListener('wheel', wheel, { capture: true, passive: true });
  host.addEventListener('pointerdown', down, { capture: true });
  for (const what of ['pointerup', 'pointercancel'] as const) window.addEventListener(what, up, { capture: true });
  return () => {
    host.removeEventListener('wheel', wheel, { capture: true });
    host.removeEventListener('pointerdown', down, { capture: true });
    for (const what of ['pointerup', 'pointercancel'] as const) window.removeEventListener(what, up, { capture: true });
  };
}
