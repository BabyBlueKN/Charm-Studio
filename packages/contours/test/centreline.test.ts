import { expect, it } from 'vitest';
import { contourDefaults } from '@charm-studio/defaults';
import { difference, offset, removeSpan, nearestOnPath, regionToStrokes, importSvg, mapRegions, normalize, strokePolylines, type Region, type Vec2 } from '../src/index';

function measure(name: string, regions: Region[], maxWidthMm = 2.5) {
  const start = performance.now();
  const results = regions.map(r => regionToStrokes(r, { maxWidthMm }));
  const elapsed = performance.now() - start;
  console.log(name, elapsed.toFixed(1), 'ms', Math.max(...results.map(r => r.fidelity.maxDeviationMm)), 'mm');
  for (const [i, r] of results.entries()) {
    expect(r.paths.length).toBeGreaterThan(0);
    expect(r.fidelity.maxDeviationMm).toBeLessThanOrEqual(0.05);
    expect(r.residual).toHaveLength(0);
    const rebuilt = normalize(r.paths.flatMap(p => strokePolylines([p.points], p.widthMm, [p.closed], 'round', 'round')));
    const source = regions[i]!;
    expect(rebuilt).toHaveLength(1);
    expect(rebuilt[0]!.holes).toHaveLength(source.holes.length);
    // Separate polygon containment check in both directions.
    expect(difference([source], offset(rebuilt, 0.05))).toEqual([]);
    expect(difference(rebuilt, offset([source], 0.05))).toEqual([]);
  }
  return results.flatMap(r => r.paths);
}

it.each([0.6, 1.2, 2])('L %f', width => {
  const paths = measure('L ' + width, strokePolylines([[[0, 0], [10, 0], [10, 8]]], width, [false], 'round', 'round'));
  expect(paths).toHaveLength(1);
  const path = paths[0]!;
  expect(path.closed).toBe(false);
  expect(path.widthMm).toBeCloseTo(width, 2);
  const parts = removeSpan(path, nearestOnPath(path, [3, 0]).pos, nearestOnPath(path, [7, 0]).pos);
  expect(parts).toHaveLength(2);
  expect(parts.every(part => nearestOnPath(part, [5, 0]).distance > 1.9)).toBe(true);
});

it('ring', () => {
  const circle = Array.from({ length: 128 }, (_, i): Vec2 => [5 * Math.cos(i * Math.PI / 64), 5 * Math.sin(i * Math.PI / 64)]);
  const paths = measure('ring', strokePolylines([circle], 1.2, [true], 'round', 'round'));
  expect(paths).toHaveLength(1);
  expect(paths[0]!.closed).toBe(true);
});

it('T', () => {
  const paths = measure('T', normalize(strokePolylines([[[-6, 0], [6, 0]], [[0, 0], [0, 8]]], 1.2, [false, false], 'round', 'round')));
  expect(paths).toHaveLength(3);
  const ends = paths.map(p => [p.points[0], p.points.at(-1)]);
  expect(ends[0]!.some(v => ends.every(e => e.includes(v)))).toBe(true);
});

it('lines drawn as SVG strokes: curves, a three-way join and short dashes', () => {
  // Face and hoof lines like the goat's, drawn as strokes at a 200 unit canvas = 65 mm.
  const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">
    <style>.line { fill: none; stroke: #2b1a0e; stroke-width: 1.2; stroke-linecap: round; }</style>
    <path class="line" d="M64 58 Q74 50 84 57"/><path class="line" d="M116 57 Q126 50 136 58"/>
    <path class="line" d="M100 100 V108 M100 108 Q92 116 84 110 M100 108 Q108 116 116 110"/>
    <path class="line" d="M60 170 L61 180 M68 169 L70 179"/><path class="line" d="M132 169 L130 179 M140 170 L139 180"/>
  </svg>`;
  const { detail, mmPerUnit } = importSvg(doc, { flatteningMm: 0.005, targetLongestMm: 65, threshold: null, invert: false, removeBackground: true, limits: contourDefaults.limits });
  const s = (65 / 200) / mmPerUnit;
  expect(detail).toHaveLength(7); // two brows, one joined mouth, four dashes
  const paths = measure('strokes', mapRegions(detail, ([x, y]) => [x * s, y * s]));
  expect(paths).toHaveLength(9); // the mouth is three paths meeting at its join
});

it('keeps a wide pad while extracting its attached line', () => {
  const pad = strokePolylines([[[0, 0], [4, 0]]], 4, [false], 'round', 'round');
  const line = strokePolylines([[[4, 0], [14, 0]]], 0.8, [false], 'round', 'round');
  const result = regionToStrokes(normalize([...pad, ...line])[0]!, { maxWidthMm: 1.2, pixelSizeMm: 0.025 });
  expect(result.paths).toHaveLength(1);
  expect(result.paths[0]!.widthMm).toBeCloseTo(0.8, 1);
  expect(result.residual).toHaveLength(1);
  expect(Math.max(...result.residual[0]!.outer.map(([x]) => x))).toBeLessThan(7);
  expect(result.fidelity.maxDeviationMm).toBeLessThanOrEqual(0.05);
  expect(regionToStrokes(pad[0]!, { maxWidthMm: 1.2 }).residual).toEqual(pad);
});

it('preserves square ends when a round stroke would exceed tolerance', () => {
  const [box] = strokePolylines([[[0, 0], [8, 0]]], 1, [false], 'square', 'round');
  const result = regionToStrokes(box!, { maxWidthMm: 2 });
  expect(result.paths).toEqual([]);
  expect(result.residual).toEqual([box]);
  expect(result.fidelity.maxDeviationMm).toBeGreaterThan(0.05);
});
