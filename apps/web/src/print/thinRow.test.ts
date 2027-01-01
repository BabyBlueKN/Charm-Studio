import { describe, expect, it, vi } from 'vitest';
import type { OwnValues, SettingsNow } from '@charm-studio/printopt';
import { startOf, valueOf, withThin, type SettingsHost } from './SettingRows';

vi.mock('../inventory/NeedLine', () => ({}));
vi.mock('../ui/FilamentChoice', () => ({}));
vi.mock('../export/client', () => ({}));

const base = { all: { wall_loops: '3' }, parts: {} } as unknown as SettingsNow;
const host = (all: OwnValues = {}, parts: Record<string, OwnValues> = {}): SettingsHost => ({ base: withThin(base, [{ id: '0', thin: false }, { id: '1', thin: true }, { id: '2' }], (id) => ['body', 'leg', 'new'][Number(id)]), plan: null, process: {}, own: { all, parts }, wanted: { all, parts }, disabled: false, change: () => {}, setAll: () => {} });

describe('the walls of a thin part', () => {
  it('are shown as they are in the file, and the number for all parts stays', () => {
    const h = host();
    expect([null, 'body', 'leg'].map((p) => valueOf(h, 'wall_loops', p))).toEqual(['3', '3', '4']);
  });
  it('can be as few as those of the rest by hand: 3 is a change there, as it starts from 4', () => {
    const h = host({}, { leg: { wall_loops: '3' } });
    expect([startOf(h, 'wall_loops', 'leg'), valueOf(h, 'wall_loops', 'leg')]).toEqual(['4', '3']);
  });
  it('are those chosen for all parts, where a number was chosen', () => expect(valueOf(host({ wall_loops: '2' }), 'wall_loops', 'leg')).toBe('2'));
  it('are not known before the plates are: what is chosen then is kept', () => expect(host().base?.parts['new']).toBeUndefined());
});
it('a part with a layer height of its own has even layers, also where those of all follow the shape', () => {
  const h = host({ follow_layers: '1' }, { leg: { layer_height: '0.12' } });
  expect([null, 'body', 'leg'].map((p) => valueOf(h, 'follow_layers', p))).toEqual(['1', '1', '0']);
});
