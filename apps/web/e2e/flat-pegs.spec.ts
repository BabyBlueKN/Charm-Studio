/** Hair that comes straight off is flat behind its seam, with nothing on it; holes for one to three loose pegs can be added (owner, 2026-12-28). */
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import { sphere } from '../../../packages/mesh/test/shapes';
import { toSplit } from './places';
import { side } from './side';

/** A ball with a brown cap whose edge goes up and down. OBJ has y up. */
function cappedObj(): string {
  const { positions: p, indices: x } = sphere(50, 96), v: string[] = [], f: string[] = [];
  for (let i = 0; i < p.length; i += 3) v.push(`v ${p[i]} ${p[i + 2]} ${-p[i + 1]!} ${p[i + 2]! > 10 + 6 * Math.sin(3 * Math.atan2(p[i + 1]!, p[i]!)) ? '0.5 0.2 0.1' : '0.95 0.8 0.7'}`);
  for (let t = 0; t < x.length; t += 3) f.push(`f ${x[t]! + 1} ${x[t + 1]! + 1} ${x[t + 2]! + 1}`);
  return [...v, ...f].join('\n');
}

for (const asked of ['peg', 'none'] as const) test(`a cap comes off flat${asked === 'none' ? ' with nothing on it' : ''}, and gets one, two or three holes for loose pegs`, async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await toSplit(page);
  await page.getByTestId('model-input').setInputFiles({ name: 'cap.obj', mimeType: 'application/octet-stream', buffer: Buffer.from(cappedObj()) });
  await side(page, 'ready', 'model-size');
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  await side(page, 'cut', 'model-object');
  await page.getByTestId('model-choose').click();
  const box = (await page.getByTestId('parts-view').boundingBox())!;
  // The cap is the upper part of the ball in the middle of the view.
  await page.mouse.click(box.x + box.width / 2, box.y + 0.36 * box.height);
  await expect(page.getByTestId('choice')).toHaveCount(1);
  // Picked by the app, a cap on a smooth ball counts as an inlay and gets a flat seat; hair does not.
  await page.getByTestId(`clean-connector-${asked}`).click();
  await page.getByTestId('split-off').click();
  await expect(page.getByTestId('model-part')).toHaveCount(2, { timeout: 120_000 });
  await expect(page.getByTestId('model-busy')).toHaveCount(0);
  if (asked === 'peg') await expect(page.getByText(/its cut face is flat/)).toBeVisible();

  await side(page, 'join', 'model-pegs');
  const joint = page.getByTestId('peg-joint');
  if (asked === 'none') {
    // Nothing was asked for: no joint is worked out until it is.
    await expect(joint).toHaveCount(0);
    await page.getByTestId('joints-holes').click();
    await expect(joint).toContainText('flat, held by glue', { timeout: 30_000 });
  } else await expect(joint).toContainText('One loose square peg', { timeout: 30_000 });
  await joint.click();
  for (const [n, words] of [[1, 'One loose square peg'], [2, '2 loose square pegs'], [3, '3 loose square pegs'], [1, 'One loose square peg'], [0, 'None'], [3, '3 loose square pegs']] as const) {
    await page.getByTestId(`peg-holes-${n}`).click();
    await expect(page.getByTestId(`peg-holes-${n}`)).toHaveAttribute('aria-pressed', 'true');
    await expect(joint).toContainText(words, { timeout: 30_000 });
  }
  // The three pegs and a spare in a file of their own.
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('save-parts').click()]);
  expect(Object.keys(unzipSync(readFileSync(await file.path()))).filter((k) => /pegs \(3 and 1 spare\)/i.test(k))).toHaveLength(1);
});
