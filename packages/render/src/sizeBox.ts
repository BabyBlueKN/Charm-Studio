/** The box round one part with its width, depth and height written along it, over the model. */
import * as THREE from 'three';
import { viewColours } from '@charm-studio/defaults';
import { dimensionLines } from './dimensions';

type V3 = [number, number, number];
/** `labels`: what is written along the width, the depth and the height. */
export interface SizeShown { min: V3; max: V3; labels: readonly [string, string, string] }
/** How high the writing is on the screen, px, and how sharp it is drawn. */
const HIGH_PX = 22, SHARP = 3;
/** Behind white writing, in both themes. */
const BAD = '#b42318';

/** Writing at a place of a part. `bad`: what is wrong with it stands out. */
export interface Note { at: V3; text: string; bad?: boolean }

export class SizeBox {
  readonly group = new THREE.Group();
  private look = viewColours.light;
  private shown: SizeShown | null = null;
  setTheme(theme: 'light' | 'dark'): void {
    this.look = viewColours[theme];
    if (this.notes) this.write(this.notes);
    else this.set(this.shown);
  }
  set(shown: SizeShown | null): void {
    this.drop();
    this.shown = shown;
    if (!shown) return;
    const { min, max } = shown, { segments, labels } = dimensionLines({ min, max }), at: number[] = [...segments];
    // The box itself: from each corner along each side to the next.
    for (let c = 0; c < 8; c++) for (let k = 0; k < 3; k++) if (!(c & (1 << k))) for (const e of [c, c | (1 << k)]) for (let i = 0; i < 3; i++) at.push(e & (1 << i) ? max[i]! : min[i]!);
    const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: this.look.ink, transparent: true, opacity: 0.75, depthTest: false, depthWrite: false }));
    lines.renderOrder = 9;
    this.group.add(lines);
    for (const { axis, at } of labels) {
      const sprite = this.label(shown.labels[axis]);
      sprite.position.set(...at);
      this.group.add(sprite);
    }
  }
  /** Only writing, each at its own place, without a box. */
  write(list: readonly Note[]): void {
    this.drop();
    this.notes = list;
    for (const { at, text, bad } of list) {
      const sprite = this.label(text, bad);
      sprite.position.set(...at);
      this.group.add(sprite);
    }
  }
  private notes: readonly Note[] | null = null;
  /** The writing stays as large on the screen, however near the model is. */
  fit(camera: THREE.PerspectiveCamera, highPx: number): void {
    const one = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * HIGH_PX) / Math.max(1, highPx);
    for (const s of this.group.children) if (s instanceof THREE.Sprite) s.scale.set(one * (s.userData['wide'] as number), one, 1);
  }
  private label(text: string, bad = false): THREE.Sprite {
    const c = document.createElement('canvas'), font = `600 ${13 * SHARP}px system-ui, sans-serif`, g = c.getContext('2d')!;
    g.font = font;
    c.width = Math.ceil(g.measureText(text).width + 12 * SHARP);
    c.height = HIGH_PX * SHARP;
    g.font = font; // a canvas forgets it with its size
    g.fillStyle = bad ? BAD : this.look.paper;
    g.beginPath();
    g.roundRect(0, 0, c.width, c.height, 5 * SHARP);
    g.fill();
    g.fillStyle = bad ? '#ffffff' : this.look.ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, c.width / 2, c.height / 2 + SHARP);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, sizeAttenuation: false, depthTest: false, depthWrite: false }));
    sprite.userData['wide'] = c.width / c.height;
    sprite.renderOrder = 10;
    return sprite;
  }
  drop(): void {
    for (const c of [...this.group.children] as (THREE.LineSegments | THREE.Sprite)[]) {
      // All sprites share one shape of the library.
      if (!(c instanceof THREE.Sprite)) c.geometry.dispose();
      const m = c.material as THREE.Material & { map?: THREE.Texture | null };
      m.map?.dispose();
      m.dispose();
      c.removeFromParent();
    }
  }
}
