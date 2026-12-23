/** What the lessons are practised on: a heart cookie, and a figure made of plain round shapes. */
import { cutterDefaults, handleSizes, setPartDefaults, studioDefaults } from '@charm-studio/defaults';
import type { Vec3 } from '@charm-studio/core';
import { commands } from '@charm-studio/document';
import { solveSize } from '@charm-studio/kernel/browser';
import * as A from '../state/actions';
import { docStore, kernel, staysHere } from '../state/app';
import { mountOf } from '../ui/artworkImport';
import { PRACTICE_COOKIE, PRACTICE_MODEL } from './lessons';

/** Adds the heart to the design on screen, as the "Pick a shape" page does it. False: another design was opened meanwhile. */
export async function addPracticeCookie(): Promise<boolean> {
  const here = staysHere('Lesson'), { hole, handle, lock } = setPartDefaults, mount = mountOf(hole, lock);
  const cutterSettings = { heightMm: cutterDefaults.heightMm, cuttingEdgeMm: cutterDefaults.cuttingEdgeMm };
  const trial = await solveSize('stamp', studioDefaults.stampFootprintMm, (mm) => kernel.shapeTrial('heart', mm, mount, cutterSettings, handleSizes.standard));
  if (!trial || !here()) return false;
  commands.addCookieSet(docStore, {
    name: PRACTICE_COOKIE, artwork: { ...trial.artwork, source: null }, backing: { shape: 'auto' }, stampSettings: { backingClearanceMm: studioDefaults.shapeBackingClearanceMm },
    hole, handle, lock, handleSizeMm: handleSizes.standard, cutterSettings,
  });
  A.setSelection([]);
  await A.fitWhenReady();
  return here();
}

/* ------------------------------------------------------------------ the figure */

/** Its side, from the middle of the bottom to the middle of the top: how far out, how high (mm). A foot, a body, a neck and a round head. */
const SIDE: readonly (readonly [number, number])[] = [[0, 0], [15, 0], [16, 1], [16, 5], [15, 7], [12, 12], [9.5, 18], [8, 24], [7.5, 28], [7.5, 34]];
const HEAD = { r: 12, z: 43.4 }, AROUND = 96, STEP_MM = 1;
/** The cut line of the lesson goes around the middle of the neck. */
export const NECK = { r: 7.5, z: 31, dots: 6 };

function outline(): [number, number][] {
  const out: [number, number][] = [[0, 0]], to = (r: number, z: number): void => {
    const [r0, z0] = out.at(-1)!, n = Math.max(1, Math.round(Math.hypot(r - r0, z - z0) / STEP_MM));
    for (let i = 1; i <= n; i++) out.push([r0 + ((r - r0) * i) / n, z0 + ((z - z0) * i) / n]);
  };
  for (const [r, z] of SIDE.slice(1)) to(r, z);
  const from = Math.asin((SIDE.at(-1)![1] - HEAD.z) / HEAD.r), n = 32;
  for (let i = 0; i < n; i++) {
    const a = from + ((Math.PI / 2 - from) * i) / n;
    to(HEAD.r * Math.cos(a), HEAD.z + HEAD.r * Math.sin(a));
  }
  return [...out, [0, HEAD.z + HEAD.r]];
}

/** The figure as an STL file: its side turned once around, one closed surface. */
export function practiceModel(): File {
  const line = outline(), triangles: Vec3[][] = [];
  const at = ([r, z]: [number, number], i: number): Vec3 => { const a = (2 * Math.PI * (i % AROUND)) / AROUND; return [r * Math.cos(a), r * Math.sin(a), z]; };
  for (let k = 0; k + 1 < line.length; k++) {
    for (let i = 0; i < AROUND; i++) {
      const a = at(line[k]!, i), b = at(line[k]!, i + 1), c = at(line[k + 1]!, i + 1), d = at(line[k + 1]!, i);
      if (line[k]![0] > 0) triangles.push([a, b, c]);
      if (line[k + 1]![0] > 0) triangles.push([a, c, d]);
    }
  }
  const view = new DataView(new ArrayBuffer(84 + 50 * triangles.length));
  view.setUint32(80, triangles.length, true);
  // The normals stay 0: whoever reads it takes them from the corners.
  triangles.forEach((t, n) => t.flat().forEach((v, i) => view.setFloat32(84 + 50 * n + 12 + 4 * i, v, true)));
  return new File([view.buffer], `${PRACTICE_MODEL}.stl`);
}

/** Dots around the neck of the figure as it stands in the app, the first one at the front. */
export function neckDots({ min, max }: { min: Vec3; max: Vec3 }): Vec3[] {
  const k = (max[2] - min[2]) / (HEAD.z + HEAD.r), x = (min[0] + max[0]) / 2, y = (min[1] + max[1]) / 2;
  return Array.from({ length: NECK.dots }, (_, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / NECK.dots;
    return [x + k * NECK.r * Math.cos(a), y + k * NECK.r * Math.sin(a), min[2] + k * NECK.z];
  });
}
