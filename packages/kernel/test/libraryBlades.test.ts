/** Every ready-made shape and test picture gives a cutter without a wall or a slot that is too thin, at the size a new cookie has. */
import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { cookieShape, cookieShapeBox, COOKIE_SHAPES, defaultContourOptions, importSvgArtwork, measureBlade, silhouetteCutter, sizeRaster, stampBacking, tracePixels, type Region } from '@charm-studio/contours';
import { decodePng } from '../../contours/src/pngNode';
import { defaultCutterSettings, stampSettingsForMount } from '@charm-studio/document';
import { studioDefaults } from '@charm-studio/defaults';
import { stampParams } from '../src/occt/stampNodes';

const from = (path: string) => new URL(`../../../${path}`, import.meta.url), LIBRARY = 'apps/web/public/library', ART = 'fixtures/artwork';
const o = { ...defaultContourOptions(), stickerBorder: 'leave-out' as const, redraw: true, size: { mode: 'fit' as const, longestMm: studioDefaults.stampFootprintMm } };
const names = (dir: string, end: string) => readdirSync(from(dir)).filter((f) => f.endsWith(end)).map((f) => `${dir}/${f}`);

it('no ready-made shape or test picture has a cutter with a wall that is too thin', () => {
  const settings = stampSettingsForMount('deboss', 'lock'), cutter = defaultCutterSettings(), told: string[] = [];
  const look = (name: string, silhouette: Region[]) => {
    const { blade, slots } = measureBlade(silhouetteCutter(stampBacking(silhouette, silhouette, stampParams(settings)), cutter).solids, cutter);
    if (blade.length || slots.length) told.push(`${name}: ${[...blade, ...slots].map((p) => p.halfMm.toFixed(2)).join()} mm`);
  };
  for (const { id } of COOKIE_SHAPES) look(id, cookieShape(id, ...cookieShapeBox(id, studioDefaults.stampFootprintMm)));
  for (const f of [...names(LIBRARY, '.svg'), ...names(ART, '.svg')]) look(f, importSvgArtwork(readFileSync(from(f), 'utf8'), o).silhouette);
  for (const f of names(ART, '.png')) look(f, sizeRaster(tracePixels(decodePng(readFileSync(from(f))), o), o).silhouette);
  expect(told).toEqual([]);
}, 240_000);
