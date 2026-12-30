/** A split kept today opens in every later version. Its steps are written out here and never follow the settings, as in the file of someone who kept one. */
import { expect, it } from 'vitest';
import { readRecipe } from './recipe';

/** "Get everything ready", then a cut, as kept on 2026-12-23. When a setting is added, a step that lacks it still has to be read. */
const KEPT = {
  version: 1, tallMm: 100, turns: 0, names: {},
  cuts: [
    { part: '0', made: [51234.5], ready: {
      jobs: ['repair', 'loose', 'smooth', 'colours', 'simplify'], all: true, from: 90000,
      sizes: {
        mend: { gapMm: 0.02 }, loose: { crumbMm: 3, crumbShare: 0.001, hollowShare: 0.01 }, facets: { fromDeg: 9, mostTriangles: 60000 },
        enhance: { creaseDeg: 40, smoothDeg: 8, maxLevels: 3, fits: 5, maxTriangles: 1500000 },
        colourLines: { stepMm: 0.2, evenMm: 1.4, mostMm: 0.6, foldMm: 0.2, foldDeg: 45, cornerDeg: 50, cornerMm: 1, speckMm2: 0, leastEvenMm: 0.3, shadeDeg: 18, shadeLight: 35, shadeMost: 25, dotMm2: 0.5, thinMm: 0.25, blendMm: 1, offLine: 40, clean: 0.12, blurMm: 1.2, toothDeg: 14, toothMm: 0.05, leastMm: 2, lostShare: 0.15, splinterMm: 0.03 },
        mostColours: 12, simplify: { moveMm: 0.02, colour: 10, mostLeft: 0.95 }, simplifyFrom: 60000,
      },
      done: { loose: { crumbs: 2, hollows: 0 }, smooth: { places: 3, levels: 0 }, colours: { lines: 12, specks: 5, mm2: 3.4 }, simplify: { before: 90000, after: 41000, movedMm: 0.0113, toleranceMm: 0.02, print: '0123456789abcdef', frozen: '' } },
    } },
    { part: '0', plane: { normal: [0, 0, 1], point: [0, 0, 5] }, at: null, made: [30000.25, 21234.25] },
  ],
};

it('a model made ready and cut opens with all of its steps', () => {
  expect(readRecipe(structuredClone(KEPT))?.cuts).toEqual(KEPT.cuts);
});
it('a model made round within the limit opens with its limit and what it said', () => {
  const step = structuredClone(KEPT), { ready } = step.cuts[0] as { ready: { sizes: { facets: object }; done: { smooth: object; coarse?: object } } };
  ready.sizes.facets = { fromDeg: 9, mostTriangles: 60000, limit: { share: 0.006, mostMm: 0.6, corners: 5 } };
  ready.done.smooth = { places: 0, levels: 1, round: { movedMm: 0.377, fromMm3: 516970, toMm3: 521900 } };
  expect(readRecipe(structuredClone(step))?.cuts).toEqual(step.cuts);
  ready.done.coarse = { movedMm: 2.1 };
  expect(readRecipe(structuredClone(step))?.cuts).toEqual(step.cuts);
  ready.done.coarse = { movedMm: 'far' };
  expect(readRecipe(structuredClone(step))).toBeNull();
});
