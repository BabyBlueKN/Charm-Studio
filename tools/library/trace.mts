/**
 * Built-in shape library: turns each drawing (PNG line art from the image model) into the vector
 * SVG the app ships, using the same steps as the picture import (trace, then thicken lines below
 * the standard's minimum), so picking a library shape needs no tracing in the browser.
 *
 * Usage: node --import tsx tools/library/trace.mts <png> <out.svg> [longestMm]
 * Prints JSON: size, region and hole counts, timings and any issues.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { contourDefaults } from '@charm-studio/defaults';
import { defaultContourOptions, thicken, traceRaster, type Region } from '@charm-studio/contours';
import { decodePng } from '../../packages/contours/src/pngNode.ts';

const [png, out, longestArg] = process.argv.slice(2);
if (!png || !out) throw new Error('usage: trace.mts <png> <out.svg> [longestMm]');
const longestMm = Number(longestArg ?? 75);
const t0 = performance.now();
const art = traceRaster(decodePng(readFileSync(png)), { ...defaultContourOptions(), size: { mode: 'fit', longestMm } });
const t1 = performance.now();
const th = thicken(art.detail, {
  minFeatureWidthMm: contourDefaults.minFeatureWidthMm, minGapMm: contourDefaults.minGapMm, stepMm: contourDefaults.thickenStepMm,
  extraOutlineMm: 0, longestMm,
});
const t2 = performance.now();
const detail: Region[] = th.regions;

// SVG in millimetres, y down (the artwork is y up), even-odd fill: ink black on nothing.
const xs = detail.flatMap((g) => g.outer.map((q) => q[0])), ys = detail.flatMap((g) => g.outer.map((q) => q[1]));
const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
const f = (v: number) => String(Math.round(v * 100) / 100);
const ring = (r: readonly (readonly [number, number])[]) => 'M' + r.map((q) => `${f(q[0] - x0)} ${f(y1 - q[1])}`).join('L') + 'Z';
const d = detail.map((g) => [g.outer, ...g.holes].map(ring).join('')).join('');
const w = x1 - x0, h = y1 - y0;
writeFileSync(out, `<svg xmlns="http://www.w3.org/2000/svg" width="${f(w)}mm" height="${f(h)}mm" viewBox="0 0 ${f(w)} ${f(h)}"><path fill="#000" fill-rule="evenodd" d="${d}"/></svg>\n`);
process.stdout.write(JSON.stringify({
  widthMm: Math.round(w * 100) / 100, heightMm: Math.round(h * 100) / 100, regions: detail.length, holes: detail.reduce((n, g) => n + g.holes.length, 0),
  silhouette: art.silhouette.length, addedMm2: Math.round(th.added.reduce((n, g) => n + Math.abs(areaOf(g.outer)), 0) * 100) / 100,
  traceMs: Math.round(t1 - t0), thickenMs: Math.round(t2 - t1), bytes: d.length, issues: [...art.issues, ...th.issues].map((i) => `${i.severity}: ${i.message}`),
}) + '\n');

function areaOf(r: readonly (readonly [number, number])[]): number {
  let s = 0;
  for (let i = 0; i < r.length; i++) { const a = r[i]!, b = r[(i + 1) % r.length]!; s += a[0] * b[1] - b[0] * a[1]; }
  return s / 2;
}
