/**
 * Measures one redraw the way the picture import will build it (run by the redraw companion with
 * `node --import tsx`, since the contours package needs a TypeScript loader in Node).
 * Usage: redrawMeasure.mts <png> <angleDeg> <longestMm> <minLineMm> <minGapMm> → JSON on stdout.
 */
import { readFileSync } from 'node:fs';
import { measureLineArt } from '@charm-studio/contours';
import { decodePng } from '../../packages/contours/src/pngNode.ts';

const [file, angle, longest, minLine, minGap] = process.argv.slice(2);
const n = (v: string | undefined) => {
  const x = Number(v);
  if (!Number.isFinite(x)) throw new Error('bad number ' + v);
  return x;
};
const m = measureLineArt(decodePng(readFileSync(file!)), { angleDeg: n(angle), longestMm: n(longest), minFeatureWidthMm: n(minLine), minGapMm: n(minGap) });
process.stdout.write(JSON.stringify(m));
