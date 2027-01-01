import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject } from '@charm-studio/bambu3mf';
import { TowerUse } from './TowerUse';

vi.mock('../split/plates', () => ({ chooseTowerUse: vi.fn() }));

it('names the purge block before saving when neither cup nor tower fits', () => {
  const basic = catalog.filaments.find((p) => p.name === 'Bambu PLA Basic')!;
  const filaments = basic.colours.slice(0, 2).map((c) => slotFor(basic, c));
  const parts = [{
    name: 'Wide', filament: 1, support: false as const,
    positions: [0,0,0, 280,0,0, 280,280,0, 0,280,0, 0,0,50, 280,0,50, 280,280,50, 0,280,50],
    indices: [0,3,2, 0,2,1, 4,5,6, 4,6,7, 0,1,5, 0,5,4, 1,2,6, 1,6,5, 2,3,7, 2,7,6, 3,0,4, 3,4,7],
    paint: [0,0,0,0,2,2,0,0,0,0,0,0],
  }];
  const make = (layoutOnly: boolean) => buildFigureProject({ title: 'Wide', printerId: 'N10', catalog, presets, filaments, parts, shape: 'cup', inTurn: true, keepAlone: true, layoutOnly });
  const preview = make(true), saved = make(false);
  if (!preview.ok || !saved.ok) throw new Error('Missing plate');
  const actual = preview.blocks?.[0]?.shape;
  expect(actual).toBe('block');
  const settings = strFromU8(unzipSync(saved.bytes)['Metadata/project_settings.config']!);
  expect(JSON.parse(settings).enable_prime_tower).toBe('0');
  const props = { value: 'cup' as const, costs: { cup: { seconds: 3600, grams: 75, binGrams: 1, changes: 10, plates: 1, about: true, uses: [] } }, actual, contact: false, disabled: false };
  const html = renderToStaticMarkup(createElement(TowerUse, props));
  expect(html).toContain('purge block');
  expect(html).toContain('75 g');
  expect(html).not.toContain('usual tower stays');
});
