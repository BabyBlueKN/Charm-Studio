import { expect, it } from 'vitest';
import { colourGap } from '@charm-studio/render';
import { blend, pieceLook } from './pieceLook';

const LIGHT = { chosen: '#3157e0', rest: '#e4e6ea', pale: '#cdd8ff' }, DARK = { chosen: '#45e685', rest: '#4d5153', pale: '#d9fbe6' };
const STAMPS = ['#4f8cff', '#ffffff', '#1c1c1e', '#d23b3b', '#6a4fc9', '#f3c623', '#1f2f6b', '#2fa36b', '#8a8f98', '#7c9aff', '#45e685', '#d9fbe6', '#3157e0', '#f2a7c3', null];

for (const [name, theme] of [['light', LIGHT], ['dark', DARK]] as const) for (const stamp of STAMPS) {
  it(`${name}: chosen, pointed at and the stamp are told apart on ${stamp ?? 'several colours'}`, () => {
    const among = pieceLook(theme, stamp, true), ground = among.quiet ? theme.rest : stamp!;
    expect(among.chosen).toBe(theme.chosen);
    expect(colourGap(among.chosen, ground)).toBeGreaterThan(40);
    expect(colourGap(among.hover, ground)).toBeGreaterThan(20);
    expect(colourGap(among.hover, among.chosen)).toBeGreaterThan(20);
    const alone = pieceLook(theme, stamp, false);
    if (stamp) expect(colourGap(alone.hover, stamp)).toBeGreaterThan(20);
  });
}

it('in the dark theme the piece pointed at is darker than the chosen one beside it', () => {
  expect(pieceLook(DARK, '#4f8cff', true).hover).toBe('#4ab9c2');
});

it('blends in between', () => {
  expect(blend('#000000', '#ffffff', 0.5)).toBe('#808080');
  expect(blend('#102030', '#102030', 0.3)).toBe('#102030');
});
