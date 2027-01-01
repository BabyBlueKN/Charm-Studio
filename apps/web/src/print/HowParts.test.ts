import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import type { OwnChanges } from '@charm-studio/printopt';
import type { layerTimes } from './costs';
import { careWords, fitWords, underWords, HowParts, useHow } from './HowParts';
import type { Over } from './laidNow';
import { valueOf, type SettingsHost } from './SettingRows';
import type { PlatesShown } from './plates';

vi.mock('../inventory/NeedLine', () => ({}));
vi.mock('../ui/FilamentChoice', () => ({}));
vi.mock('../export/client', () => ({}));

// Keep the click handlers of the rendered buttons: back to the usual order, and the fastest variable layers.
let reset: (() => void) | undefined, least: (() => void) | undefined;
vi.mock('react/jsx-dev-runtime', async (load) => {
  const runtime = await load<typeof import('react/jsx-dev-runtime')>();
  return { ...runtime, jsxDEV(...args: Parameters<typeof runtime.jsxDEV>) {
    const props = args[1] as Record<string, unknown>;
    if (props['data-testid'] === 'how-order-usual') reset = props.onClick as () => void;
    if (props['data-testid'] === 'how-layer-least') least = props.onClick as () => void;
    return runtime.jsxDEV(...args);
  } };
});

function page(loose = false, over: readonly Over[] = [], shared: string | null = null, layers: ReturnType<typeof layerTimes> = null, together = false) {
  reset = least = undefined;
  const ids = ['a', 'b', 'c', 'd'], parts = ids.map((id) => ({ id, name: id }));
  const own: OwnChanges = { all: { fill_places: 'strong' }, parts: {
    a: { print_turn: '1', sparse_infill_density: '20%', fill_range: '5-10:60%' },
    b: { print_turn: '2' }, c: { print_turn: '1' }, d: { print_turn: '2' },
  } };
  const setAll = vi.fn<(next: OwnChanges) => void>();
  const h = { own, wanted: own, setAll, base: { all: { sparse_infill_density: '15%' }, parts: {} }, plan: { machinePreset: { nozzleMm: 0.4, layerHeightMm: { min: 0.08, max: 0.28 } } } } as unknown as SettingsHost;
  const shown = { room: { underRodMm: 25, underLidMm: 100, aroundMm: 60 },
    plates: ['first', 'second'].map((key, i) => ({
      key, name: key, parts: parts.slice(i * 2, i * 2 + 2), objects: ids.slice(i * 2, i * 2 + 2).map((id, j) => ({
        ids: [id], high: j ? 10 : 120, x0: j * 90, x1: j * 90 + 10, y0: 0, y1: 10, ...(together && { together: true }),
      })),
    })),
  } as unknown as PlatesShown;
  function Page() {
    const how = useHow({ h, shown, keyOf: (id) => loose && ['b', 'd'].includes(id) ? undefined : id, single: null, apart: !!shared });
    return createElement(HowParts, { h, how: { ...how, part: 'a', high: 20 }, parts, over, shared, even: [], whyEven: null, together: null, layers, before: undefined, after: undefined, colorOf: () => null });
  }
  const html = renderToStaticMarkup(createElement(Page));
  return { html, h, setAll };
}

it('describes the same origin as the range preview', () => {
  expect(page().html.includes('bottom of the part')).toBe(true);
});
it('shows even filling for a manual percentage over Strong and the Strong base elsewhere', () => {
  const { h, html } = page();
  expect.soft(html.includes('how-fill-words')).toBe(false);
  expect.soft(valueOf(h, 'sparse_infill_density', 'a')).toBe('20%');
  expect(valueOf(h, 'sparse_infill_density', 'b')).toBe('25%');
});
it('clears both conflicting plates in one write and keeps other settings', () => {
  const { setAll } = page();
  reset!();
  expect(setAll).toHaveBeenCalledTimes(1);
  expect(setAll.mock.calls[0]![0].parts).toEqual({ a: { sparse_infill_density: '20%', fill_range: '5-10:60%' } });
});
it('says that parts of one filament go up together, without an order or a warning about the print head', () => {
  const { html } = page(false, [], null, null, true);
  expect(html).toContain('all together, so that they stay on fewer plates');
  expect(html).not.toContain('data-testid="how-order"');
});
it('keeps warnings but offers no moves on plates with loose objects', () => {
  const { html } = page(true);
  expect(html.includes('how-wrong')).toBe(true);
  expect(html.includes('data-testid="how-grip"')).toBe(false);
});
it('says what variable layers take before they are on, and chooses the fastest ones for the part in one press', () => {
  const { html, setAll, h } = page(false, [], null, { words: 'Variable: ≈ 1 h 50 min more, or ≈ 10 min more at “Faster”.', place: 100 });
  expect(html).toContain('or ≈ 10 min more at “Faster”.');
  least!();
  expect(setAll.mock.calls).toEqual([[{ ...h.wanted, parts: { ...h.wanted.parts, a: { ...h.wanted.parts.a, follow_layers: '1', follow_fine: '100' } } }]]);
  expect(page(false, [], null, { words: 'Variable: hardly any more time.', place: null }).html).not.toContain('how-layer-least');
});
it('says of a part that is too low for its own filling what became of it', () => {
  const out = page(false, [{ key: 'a', highMm: 4, out: true }]), cut = page(false, [{ key: 'a', highMm: 8.2, out: false }]);
  expect(out.html).toContain('a is 4.0 mm high. Its own filling from 5 to 10 mm begins above that, so it is not in the print.');
  expect(cut.html).toContain('a is 8.2 mm high. Its own filling from 5 to 10 mm ends at its top.');
  expect(cut.html).toContain('Set it to 8 mm');
  expect(page().html).not.toContain('how-over');
});
it('says what becomes of a print order of one’s own when the parts are shared', () => {
  expect(page(false, [], 'Your own print order counts in both files.').html).toContain('Your own print order counts in both files.');
});

it('says which hidden edges were set back, and which are to be trimmed by hand', () => {
  expect(fitWords([{ name: 'Head', mm: 20, leftMm: 0 }, { name: 'Lace', mm: 50, leftMm: 50 }, { name: 'Skirt', mm: 0, leftMm: 0 }])).toBe('Set back a little in the first layer: Head. As drawn where too little would stand on the plate: Lace. Trim the edge there by hand if it jams.');
  expect(fitWords([{ name: 'Skirt', mm: 0, leftMm: 0 }])).toBe('No hidden edge on the plate is in the way.');
});

it('says what weak places get and why, with names only where there are several parts', () => {
  const lamp = { name: 'Lamp', thin: 2, walls: 4, slimFromMm: 39.7 }, post = { name: 'Post', thin: 0, walls: 4, slimFromMm: 27 }, block = { name: 'Block', thin: 0, walls: 4, slimFromMm: null };
  expect(careWords([lamp])).toBe('4 walls in thin places, as they break first. Slower from 40 mm up, as it sways there.');
  expect(careWords([lamp, post, block])).toBe('4 walls in thin places of Lamp, as they break first. Slower where a part is slim and sways: Lamp from 40 mm up and Post from 27 mm up.');
  expect(careWords([block])).toBe('It has no weak place.');
  expect(careWords([block, block])).toBe('No part has a weak place.');
});

it('says what smooth undersides did, and where there are none', () => {
  const chin = { name: 'Head', places: 3, longestMm: 1.84, left: 0, grams: 0.1 }, block = { name: 'Block', places: 0, longestMm: 0, left: 0, grams: 0 };
  expect(underWords([chin])).toBe('Small ramps at 3 places, the longest 1.8 mm.');
  expect(underWords([block])).toBe('Nothing needs a ramp.');
  expect(underWords([{ ...chin, places: 1, left: 1 }])).toBe('Small ramps at 1 place, the longest 1.8 mm. 1 place stays as drawn, as nothing is near enough to hold a ramp.');
  expect(underWords([{ ...block, not: 'colors' }])).toBe('No ramps, as it has several colors.');
  expect(underWords([chin, { ...block, not: 'support' }])).toBe('Small ramps at 3 places, the longest 1.8 mm. No ramps on Block (our support, fins or foot stand there; switch that off first).');
});

it('has a row for the even layers of the chosen part, and says that they are its own', () => {
  expect(page().html).toContain('data-testid="part-layer_height"');
});
