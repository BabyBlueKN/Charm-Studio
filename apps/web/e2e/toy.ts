/** A made-up figure for the tests of the splitting tools: a round body with a head, ears, arms, legs, a tail, eyes and claws, about 120 mm tall, each colour on its own triangles. */
import { expect, type Page } from '@playwright/test';
import Module from 'manifold-3d';
import { toSplit } from './places';

type P = [number, number, number];
const SKIN = '0.95 0.62 0.25', DARK = '0.1 0.1 0.12', PALE = '0.97 0.95 0.88';
/** Made of balls, `edge` mm from point to point; what lies in an eye or a claw has its colour. */
export async function toy(edge = 1.6): Promise<string> {
  const wasm = await Module();
  wasm.setup();
  const { Manifold: M } = wasm, ball = (at: P, r: number) => M.sphere(r, 48).translate(at), bar = (a: P, b: P, r: number) => M.hull([ball(a, r), ball(b, r)]);
  const eyes = [-1, 1].map((s) => ({ at: [s * 9, -20.5, 43] as P, r: 5 })), claws = [-1, 1].flatMap((s) => [-6, 0, 6].map((x) => ({ at: [s * 22 + x, -18, -53] as P, r: 3 })));
  const g = M.union([ball([0, 0, 0], 30), ball([0, -2, 38], 23), ball([-15, 0, 58], 7), ball([15, 0, 58], 7), bar([0, 20, -10], [0, 56, 4], 7),
    ...[-1, 1].flatMap((s) => [bar([s * 22, 0, 6], [s * 56, -2, 17], 8), bar([s * 14, -4, -18], [s * 22, -10, -48], 10)]), ...claws.map((c) => ball(c.at, c.r)), ...eyes.map((e) => ball(e.at, 4))]).refineToLength(edge).getMesh();
  const { vertProperties: v, triVerts: t, numProp: n } = g, out: string[] = [], f: string[] = [], near = (q: P, { at, r }: { at: P; r: number }): boolean => Math.hypot(...q.map((x, k) => x - at[k]!)) < r + 0.15;
  for (let i = 0; i < t.length; i += 3) {
    const c = [0, 1, 2].map((k) => [0, 1, 2].map((q) => v[n * t[i + k]! + q]!) as P), mid = [0, 1, 2].map((q) => (c[0]![q]! + c[1]![q]! + c[2]![q]!) / 3) as P, colour = eyes.some((e) => near(mid, { ...e, r: 4 })) ? DARK : claws.some((e) => near(mid, e)) ? PALE : SKIN;
    // The file has its height along y.
    for (const [x, y, z] of c) out.push(`v ${x.toFixed(4)} ${z.toFixed(4)} ${(-y).toFixed(4)} ${colour}`);
    f.push(`f ${i + 1} ${i + 2} ${i + 3}`);
  }
  return [...out, ...f].join('\n');
}
export async function openToy(page: Page, edge?: number): Promise<void> { await openObj(page, await toy(edge)); }
/** Opens a made-up model in the splitter. */
export async function openObj(page: Page, file: string): Promise<void> {
  await page.goto('/');
  await toSplit(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'Toy.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(file) });
  await expect(page.getByTestId('model-height')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  // A model opens at Prepare; the splitting tools are in Split.
  await page.getByTestId('tile-split').click();
  await expect(page.getByTestId('tool-click')).toBeEnabled({ timeout: 60_000 });
}
/** A place in the view, as shares of the largest square in its middle: the same whatever its size, seen from one of the six view buttons. */
export async function spot(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const b = (await page.getByTestId('parts-view').boundingBox())!, side = Math.min(b.width, b.height);
  return { x: b.x + b.width / 2 + (x - 0.5) * side, y: b.y + b.height / 2 + (y - 0.5) * side };
}
export async function look(page: Page, from: string): Promise<void> {
  await page.getByTestId(`view-${from}`).click();
  await page.waitForTimeout(600); // the turn takes 350 ms
}
/** A made-up post, 100 mm tall and 40 wide, with an arm of another colour before it, joined to it at the top. `gapMm`: how far the arm stands off it; below 0 it is grown into it. */
export async function postWithArm(gapMm: number, edge = 1.6): Promise<string> {
  const wasm = await Module();
  wasm.setup();
  const { Manifold: M } = wasm, y = -(20 + 5 + gapMm), ball = (at: P): InstanceType<typeof M> => M.sphere(5, 32).translate(at), bar = (a: P, b: P) => M.hull([ball(a), ball(b)]);
  const post = M.cylinder(100, 20, 20, 96), arm = M.union([bar([0, y, 30], [0, y, 88]), bar([0, y, 88], [0, -14, 88])]), g = M.union([post, arm]).refineToLength(edge).getMesh();
  const { vertProperties: v, triVerts: t, numProp: n } = g, out: string[] = [], f: string[] = [];
  for (let i = 0; i < t.length; i += 3) {
    const c = [0, 1, 2].map((k) => [0, 1, 2].map((q) => v[n * t[i + k]! + q]!) as P), mid = [0, 1, 2].map((q) => (c[0]![q]! + c[1]![q]! + c[2]![q]!) / 3), colour = Math.hypot(mid[0]!, mid[1]!) > 20.05 ? SKIN : '0.35 0.55 0.8';
    for (const [x, yy, z] of c) out.push(`v ${x.toFixed(4)} ${z.toFixed(4)} ${(-yy).toFixed(4)} ${colour}`);
    f.push(`f ${i + 1} ${i + 2} ${i + 3}`);
  }
  return [...out, ...f].join('\n');
}
