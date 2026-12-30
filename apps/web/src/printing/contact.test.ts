import { expect, it } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { contactCost, contactMissing, contactOf, contactOn, contactRolls, rinseStops } from './contact';

const roll = (name: string) => { const f = cat.filaments.find((x) => x.name === name)!; return { productId: f.id, colour: f.colours[0]!.name }; };
const PLA = { type: 'PLA', product: 'Bambu PLA Basic' }, PETG = { type: 'PETG', product: 'Bambu PETG HF' }, A1 = 'N2S', X2D = 'N6', H3C = 'N10';
it('offers only rolls at home of the other material, each once', () => {
  const home = [roll('Bambu PLA Basic'), roll('Bambu PETG HF'), roll('Bambu PETG HF'), roll('Bambu PETG-CF')];
  expect(contactRolls(home, [PLA, PLA], cat, A1).map((s) => s.product)).toEqual(['Bambu PETG HF']);
  expect(contactRolls(home, [PETG], cat, A1).map((s) => s.product)).toEqual(['Bambu PLA Basic']);
  expect(contactRolls(home, [PLA, PETG], cat, A1)).toEqual([]);
  expect(contactRolls([roll('Bambu PLA Basic')], [PLA], cat, A1)).toEqual([]);
});
it('offers what is made to come off only where each filament has a nozzle of its own, support for PLA first, and no PETG there', () => {
  const home = [roll('Bambu PVA'), roll('Bambu PETG HF'), roll('Bambu Support For PLA'), roll('Bambu Support For PA/PET'), roll('Bambu PLA Basic')], names = (printer: string | null, parts = [PLA]) => contactRolls(home, parts, cat, printer).map((s) => s.product);
  expect(names(H3C)).toEqual(['Bambu Support For PLA', 'Bambu PVA']);
  expect([names(A1), names(X2D), names(null)]).toEqual([['Bambu PETG HF'], ['Bambu PETG HF'], ['Bambu PETG HF']]);
  expect(names(H3C, [PETG])).toEqual([]);
  // Chosen on the H3C, it does not go along to another printer.
  expect([contactOf(roll('Bambu Support For PLA'), home, [PLA], cat, H3C)?.product, contactOf(roll('Bambu Support For PLA'), home, [PLA], cat, X2D)]).toEqual(['Bambu Support For PLA', null]);
  // Nothing at home: said only where such a roll would help.
  expect([contactMissing([], [PLA], cat, H3C), contactMissing([], [PETG], cat, H3C), contactMissing([], [PLA], cat, A1), contactMissing(contactRolls(home, [PLA], cat, H3C), [PLA], cat, H3C)]).toEqual([true, false, false, false]);
});
it('says where nothing is rinsed out inside the parts, and why', () => {
  const type = (n: number) => ['PLA', 'PLA', 'PETG'][n - 1];
  expect(rinseStops([{ uses: [1, 2] }], type)).toBeNull();
  expect(rinseStops([{ uses: [1, 3], outside: 3 }], type)).toBeNull();
  expect(rinseStops([{ uses: [1, 2, 3] }], type)).toEqual({ all: true, why: 'Off: PETG and PLA share a nozzle' });
  expect(rinseStops([{ uses: [1, 2, 3], outside: 1 }, { uses: [1, 2] }], type)).toEqual({ all: false, why: 'Off on 1 of 2 plates: PETG and PLA share a nozzle' });
});
const plate = (flushes: { from: number; to: number; count: number; grams: number }[], order: number[][]) => ({ changing: { order, parts: [], flushes, changeSeconds: 90, binSeconds: 0 }, thrown: { flushed: 9, tower: 3, piece: 0, support: 0, brim: 0 }, filaments: [{ at: 0, type: 'PLA', colour: '#ffffff', grams: 20 }, { at: 1, type: 'PETG', colour: '#000000', grams: 1.5 }] });
it('counts what the contact costs: the tower only where it is there for nothing else', () => {
  const pair = [{ from: 0, to: 1, count: 2, grams: 0.2 }, { from: 1, to: 0, count: 2, grams: 0.1 }];
  expect(contactCost(plate(pair, [[0], [0, 1], [1, 0]]), 2, false)).toEqual({ changes: 4, grams: expect.closeTo(3.6) as number, minutes: 6, used: 1.5 });
  expect(contactCost(plate([...pair, { from: 0, to: 2, count: 9, grams: 1 }], [[0, 2], [0, 1]]), 2, false)).toMatchObject({ changes: 4, grams: expect.closeTo(0.6) as number });
  expect(contactCost(plate(pair, [[0, 1]]), 2, true)!.minutes).toBeNull();
  expect(contactCost(plate([], [[0]]), 2, false)).toBeNull();
});

it('finds the contact filament on the plates of each file by its own numbers', () => {
  // The job has two colours and the contact, 3. The first file has all of them, the second one colour and the contact.
  expect(contactOn({ uses: [1, 2, 3], outside: null }, [1, 2, 3], 3)).toEqual({ n: 3, outside: false });
  expect(contactOn({ uses: [1, 2], outside: 2 }, [2, 3], 3)).toEqual({ n: 2, outside: true });
  expect(contactOn({ uses: [1], outside: null }, [2, 3], 3)).toBeNull();
  expect([contactOn({ uses: [1, 2] }, [1, 2], 3), contactOn(undefined, [1, 3], 3)]).toEqual([null, null]);
});
