/** A painted figure for the tests of the Print page. */
import { expect, type Locator, type Page } from '@playwright/test';
import { side } from './side';
import { toSplit } from './places';

const id = (page: Page, name: string): Locator => page.getByTestId(name);
/** Blue, red and green. */
const PLAIN = ['0.2 0.3 0.8', '0.9 0.1 0.1', '0.1 0.7 0.2'] as const;
/** A round body with two balls in it, 40 mm tall, each in its colour. */
function balls([body, top, side]: readonly [string, string, string]): string {
  const v: { at: string; colour: string }[] = [], out: string[] = [], f: string[] = [], n = 60, bumps = [{ at: [0, 0, 1], colour: top }, { at: [1, 0, 0], colour: side }];
  const far = (d: number[]) => bumps.reduce((r, b) => {
    const to = d.reduce((s, x, k) => s + x * b.at[k]!, 0), inside = 45 * 45 * (to * to - 1) + 400, l = inside > 0 && to > 0 ? 45 * to + Math.sqrt(inside) : 0;
    return l > r.l ? { l, colour: b.colour } : r;
  }, { l: 50, colour: body });
  for (let i = 0; i <= n; i++) for (let j = 0; j < 2 * n; j++) {
    const a = (Math.PI * i) / n, b = (Math.PI * j) / n, d = [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)], r = far(d);
    v.push({ at: `v ${d[0]! * r.l} ${d[2]! * r.l} ${-d[1]! * r.l}`, colour: r.colour });
  }
  // Every triangle has one colour, so that there are no mixed ones between them.
  const face = (a: number, b: number, c: number) => { const o = out.length; for (const k of [a, b, c]) out.push(`${v[k - 1]!.at} ${v[a - 1]!.colour}`); f.push(`f ${o + 1} ${o + 2} ${o + 3}`); };
  for (let i = 0; i < n; i++) for (let j = 0; j < 2 * n; j++) {
    const at = (a: number, b: number) => (a === 0 ? 1 : a === n ? n * 2 * n + 1 : a * 2 * n + (b % (2 * n)) + 1);
    if (i > 0) face(at(i, j), at(i + 1, j), at(i, j + 1));
    if (i < n - 1) face(at(i, j + 1), at(i + 1, j), at(i + 1, j + 1));
  }
  return [...out, ...f].join('\n');
}
/** Opens it in the 3D Splitter, 40 mm tall. */
export async function openBalls(page: Page, colours: readonly [string, string, string] = PLAIN) {
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'balls.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(balls(colours)) });
  await side(page, 'ready', 'model-size');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 60_000 });
  await id(page, 'model-height').fill('40');
  await id(page, 'model-height').press('Enter');
  await expect(id(page, 'model-busy')).toHaveCount(0);
}
/** Opens it and cuts it across, into two parts. */
export async function split(page: Page, colours: readonly [string, string, string] = PLAIN) {
  await openBalls(page, colours);
  await side(page, 'cut', 'model-cut');
  await id(page, 'model-cut-flat').click();
  await id(page, 'model-cut-go').click();
  await expect(id(page, 'model-part')).toHaveCount(2);
}
