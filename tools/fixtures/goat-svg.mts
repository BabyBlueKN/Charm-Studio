/**
 * Draws `fixtures/artwork/goat.svg`, the vector twin of the owner's goat picture, for the tests that
 * need an SVG of the same artwork: the cream body (the footprint) under the dark line art, both as
 * the app's own tracer reads `goat.png`. Run it only to replace the fixture on purpose; the tests
 * compare a fresh PNG trace with the committed file.
 *
 * Usage: node --import tsx tools/fixtures/goat-svg.mts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { defaultContourOptions, traceRaster, type Region } from '@charm-studio/contours';
import { decodePng } from '../../packages/contours/src/pngNode.ts';

const dir = new URL('../../fixtures/artwork/', import.meta.url);
const art = traceRaster(decodePng(readFileSync(new URL('goat.png', dir))), defaultContourOptions());
// 20 units per millimetre at the default 65 mm, one decimal: 0.005 mm.
const k = 20, margin = 20;
const w = Math.ceil(art.widthMm * k) + 2 * margin, h = Math.ceil(art.heightMm * k) + 2 * margin;
const f = (v: number) => String(Math.round(v * 10) / 10);
const path = (regions: Region[]) => regions.flatMap((g) => [g.outer, ...g.holes])
  .map((r) => 'M' + r.map(([x, y]) => `${f(w / 2 + x * k)} ${f(h / 2 - y * k)}`).join('L') + 'Z').join('\n');
writeFileSync(new URL('goat.svg', dir), `<?xml version="1.0" encoding="UTF-8"?>
<!-- The owner's goat (goat.png) as vectors, made by tools/fixtures/goat-svg.mts. Not edited by hand. -->
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <style>
    .fur { fill: #fde9cc; }
    .ink { fill: #4a2410; fill-rule: evenodd; }
  </style>
  <path class="fur" d="${path(art.silhouette)}"/>
  <path class="ink" d="${path(art.detail)}"/>
</svg>
`);
