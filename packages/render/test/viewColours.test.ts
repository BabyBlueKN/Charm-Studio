/** The dark 3D view (W-78 b): what helps while working stands out from the ground, and so do parts of any colour. Contrast as WCAG counts it. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { viewColours } from '@charm-studio/defaults';
import { ChosenRim } from '../src/chosenRim';
import { LightUp, seamLines } from '../src/lightUp';
import { createBuildPlate } from '../src/plate';

const light = (hex: string): number => { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };
const contrast = (a: string, b: string): number => { const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x) as [number, number]; return (hi + 0.05) / (lo + 0.05); };
const { ground, accent, plate, laid, cut, marks, guide, link, overlay, ink, paper, axes, drop, selected, pointed, left, seam, seamRim } = viewColours.dark;

describe('the dark 3D view', () => {
  it.each(Object.entries({ 'the chosen part': accent, 'a seam': seam, 'a cut': cut, 'the grid': plate.major, 'the edge of the plate': plate.outline, 'lines of plates with parts': laid.thin, 'their edge': laid.thick, marks, guide, link, sizes: overlay, selected, pointed, 'a place left alone': left, 'where it lands': drop.place, ...axes }))('shows %s 3 to 1 against the ground', (_, colour) => {
    expect(contrast(colour, ground)).toBeGreaterThanOrEqual(3);
  });
  it('shows the grid, the names and what is chosen on the plate too, and the small lines only faintly', () => {
    for (const c of [plate.major, plate.outline, accent]) expect(contrast(c, plate.surface)).toBeGreaterThanOrEqual(3);
    expect(contrast(laid.thin, laid.bed)).toBeGreaterThanOrEqual(3);
    expect(contrast(plate.label, ground)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(plate.minor, plate.surface)).toBeLessThan(1.3);
    expect(contrast(ink, paper)).toBeGreaterThanOrEqual(7);
  });
  it('is dark, and still lighter than black hair', () => {
    expect(light(ground)).toBeLessThan(0.1);
    for (const c of ['#ffffff', '#e8b796', '#c98f6b']) expect(contrast(c, ground)).toBeGreaterThanOrEqual(3);
    // It was 1.07 on the ground that was almost black.
    for (const on of [ground, plate.surface]) expect(contrast('#161616', on)).toBeGreaterThanOrEqual(2);
    // Where the light falls on it, it is this grey.
    expect(contrast('#2b2b2b', ground)).toBeGreaterThanOrEqual(1.6);
    expect(contrast(viewColours.dark.edge.onDark, '#161616')).toBeGreaterThanOrEqual(3);
  });
  it('has the colours the page draws with over it', () => {
    const css = readFileSync(new URL('../../../apps/web/src/workspace.css', import.meta.url), 'utf8'), at = css.indexOf(":root[data-theme='dark']");
    const has = (part: string, name: string): string | undefined => part.match(new RegExp(`--${name}: (#[0-9a-f]{6})`))?.[1];
    for (const [part, c] of [[css.slice(0, at), viewColours.light], [css.slice(at), viewColours.dark]] as const) {
      expect(has(part, 'cut-line')).toBe(c.cut);
      expect(has(part, 'guide')).toBe(c.guide);
    }
    expect(has(css.slice(at), 'accent')).toBe(accent);
    // The thin edge round a small picture, beside the panel, and beside a part as black or as white as that.
    expect(contrast(has(css.slice(0, at), 'picture-edge')!, '#ffffff')).toBeGreaterThanOrEqual(3);
    expect(contrast(has(css.slice(at), 'picture-edge')!, has(css.slice(at), 'panel')!)).toBeGreaterThanOrEqual(3);
  });
  it('gives a seam a dark rim, that shows on skin and white, and takes both back in the light', () => {
    for (const on of ['#e8b796', '#ffffff']) expect(contrast(seamRim!, on)).toBeGreaterThanOrEqual(7);
    const pairs = [0, 0, 0, 1, 0, 0], tints = (list: readonly THREE.Object3D[]): string[] => list.map((l) => `#${((l as THREE.Mesh).material as THREE.MeshBasicMaterial).color.getHexString()}`);
    const dark = seamLines(pairs, viewColours.dark, 3, 6);
    expect(tints(dark)).toEqual([seamRim, seam]);
    expect(dark.map((l) => l.renderOrder)).toEqual([5.5, 6]);
    expect(tints(seamLines(pairs, viewColours.light, 3, 6))).toEqual([viewColours.light.seam]);
    // What is taken already changes with the theme.
    const lit = new LightUp();
    lit.show({ positions: new Float32Array(9), indices: new Uint32Array([0, 1, 2]), edge: Float32Array.from(pairs) }, true);
    lit.setTheme('dark');
    expect(tints(lit.chosen.children.slice(1))).toEqual([seamRim, seam]);
    lit.setTheme('light');
    expect(tints(lit.chosen.children.slice(1))).toEqual([viewColours.light.seam]);
    lit.dispose();
  });
  it('draws the plate in them', () => {
    const parts = createBuildPlate(100, 100, true).children;
    // The small lines are under the others, which they would cut into dashes.
    expect(parts.slice(1).map((o) => [o.renderOrder, ((o as THREE.LineSegments).material as THREE.LineBasicMaterial).transparent])).toEqual([[-1.5, true], ...Array.from({ length: 4 }, () => [-1, true])]);
    // From below they lie over the model, and are fainter.
    const small = parts[1] as THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>, from = (z: number): number => { const eye = new THREE.PerspectiveCamera(); eye.position.z = z; eye.updateMatrixWorld(); small.onBeforeRender(null!, null!, eye, small.geometry, small.material, null!); return small.material.opacity; };
    expect([from(50), from(-50), from(50)]).toEqual([plate.minorShare, plate.minorBelow, plate.minorShare]);
    const colours = parts.map((o) => `#${((o as THREE.Mesh).material as THREE.MeshBasicMaterial).color.getHexString()}`);
    expect(colours).toEqual([plate.surface, plate.minor, plate.major, plate.outline, axes.x, axes.y]);
  });
});

describe('the line round the chosen part', () => {
  it.each(['light', 'dark'] as const)('can be seen on the %s ground and plate', (theme) => {
    const c = viewColours[theme];
    for (const on of [c.ground, c.plate.surface]) expect(contrast(c.accent, on)).toBeGreaterThanOrEqual(3);
    expect(c.chosenPx).toBeGreaterThan(0);
  });
  const part = (): { group: THREE.Group; skin: THREE.Mesh } => { const group = new THREE.Group(), skin = new THREE.Mesh(new THREE.BoxGeometry()); group.position.set(1, 2, 3); group.quaternion.set(1, 0, 0, 0); return { group, skin }; };
  it('shows only the side that faces away, which the part covers', () => {
    expect(((new ChosenRim().group.children[0] as THREE.Mesh).material as THREE.Material).side).toBe(THREE.BackSide);
  });
  it('uses the shape of the part where the part is, and lets go of it', () => {
    const rim = new ChosenRim(), p = part(), mesh = rim.group.children[0] as THREE.Mesh, before = mesh.geometry;
    let freed = 0;
    p.skin.geometry.addEventListener('dispose', () => freed++);
    rim.round(p, accent, 2.5);
    rim.fit(true, 800, 600);
    expect([rim.group.visible, mesh.geometry, rim.group.position.toArray(), rim.group.quaternion.toArray()]).toEqual([true, p.skin.geometry, [1, 2, 3], [1, 0, 0, 0]]);
    rim.fit(false, 800, 600);
    expect(rim.group.visible).toBe(false);
    rim.round(null, accent, 2.5);
    rim.fit(true, 800, 600);
    expect([rim.group.visible, mesh.geometry]).toEqual([false, before]);
    rim.round(p, accent, 2.5);
    rim.dispose();
    expect(freed).toBe(0);
  });
});
