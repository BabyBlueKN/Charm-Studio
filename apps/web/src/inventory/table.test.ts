import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Fields } from './Fields';
import { describe, expect, it } from 'vitest';
import { csvLine, decodeText, parseCsv, unguard } from './csv';
import { FILAMENTS, capacityWarning, gramsLeft, gramsOf, NEW_FILAMENT, withLeft, withRolls, type Filament } from './filaments';
import { badLines, join, keyed, live, newer, readSent, readTable, seenInFile, toSend, writeTable, type Entries, type Entry, type Table } from './table';

const row = (over: Partial<Filament> = {}): Filament => ({ ...NEW_FILAMENT, more: {}, brand: 'Acme', product: 'PLA Glow', material: 'PLA', colour: 'Plum', hex: ['#7A3E9D'], ...over });
const entry = (over: Partial<Filament> = {}, at = 5): Entry<Filament> => { const item = row(over); return { key: FILAMENTS.keyOf(item), at, item }; };
const list = (...all: Entry<Filament>[]): Entries<Filament> => new Map(all.map((e) => [e.key, e]));
const table = (text: string, known: Entries<Filament> = new Map()): Table<Filament> => { const t = readTable(FILAMENTS, text); if ('fault' in t) throw new Error(t.fault); return keyed(t, known); };
/** The file someone sees, changed by hand, and read again. */
const byHand = (known: Entries<Filament>, change: (text: string) => string, time = 100): Entries<Filament> => seenInFile(FILAMENTS, known, table(change(writeTable(FILAMENTS, known, null)), known), time);

describe('Filaments.csv (W-71)', () => {
  it('writes every column, for Excel: with a mark for UTF-8 and one row on each line; and reads it back the same', () => {
    const all = list(entry({ colour: 'Crème brûlée', notes: 'two, "good" ones', price: '19,99 €', rolls: 2, left: 1400 }), entry({ colour: 'Rot', hex: ['#C12E1F', '#FFFFFF'], more: { Shelf: 'B2' } }));
    const text = writeTable(FILAMENTS, all, null);
    expect(text.startsWith('\uFEFFBrand,Product,Material,Color,Hex,Code,Rolls,Grams per roll,Grams left,Price,Bought on,Shop,Notes,Shelf\r\n')).toBe(true);
    expect(live(seenInFile(FILAMENTS, new Map(), table(text), 5)).map((e) => e.item)).toEqual(live(all).map((e) => e.item));
    // Known already, nothing is new in it, and it is written the same.
    expect(seenInFile(FILAMENTS, all, table(text, all), 999)).toEqual(all);
    expect(writeTable(FILAMENTS, all, table(text, all))).toBe(text);
  });

  it('reads commas, semicolons and tabs, any order of columns, other names for them, and files without the mark', () => {
    for (const sep of [',', ';', '\t']) {
      const t = table([['color', 'Vendor', 'Name', 'Qty', 'Remaining', 'Weight'], ['Plum', 'Acme', 'PLA Glow', '2', '0,75 kg', '1 kg']].map((r) => r.map((c) => (c.includes(sep) ? `"${c}"` : c)).join(sep)).join('\n'));
      expect(t.rows[0]!.item, sep).toMatchObject({ brand: 'Acme', product: 'PLA Glow', colour: 'Plum', rolls: 2, left: 750, grams: 1000, material: '', hex: [] });
    }
    // Saved by an older Excel, in the letters of Windows.
    expect(decodeText(Uint8Array.from([0x42, 0x72, 0xfb, 0x6c, 0xe9, 0x65]))).toBe('Brûlée');
    expect(decodeText(Uint8Array.from([0xef, 0xbb, 0xbf, 0xc3, 0xbb]))).toBe('û');
    expect([gramsOf('1.000 g'), gramsOf('1,000'), gramsOf('1 kg'), gramsOf('0.25kg'), gramsOf('250g'), gramsOf('x')]).toEqual([1000, 1000, 1000, 250, 250, null]);
  });

  it('empty cells are a new roll of 1000 g', () => {
    const { item } = table('Brand,Product,Color\nAcme,PLA Glow,Sky').rows[0]!;
    expect([item!.rolls, item!.grams, gramsLeft(item!)]).toEqual([1, 1000, 1000]);
  });

  it('no cell can run as a formula in Excel, and it comes back as it was', () => {
    for (const bad of ['=1+1', '+49 30 1234', '-5', '@SUM(A1)', '\t=1', "'quoted", '=HYPERLINK("http://x","y")', '＝1+1']) {
      const line = csvLine([bad], ','), cell = (parseCsv(`a,b\n${line},`) as { rows: { cells: string[] }[] }).rows[0]!.cells[0]!;
      expect(/^[=+\-@\t\r＝＋－＠]/.test(cell), bad).toBe(false);
      expect(unguard(cell), bad).toBe(bad);
    }
    const all = list(entry({ notes: '=cmd|x', shop: '@home' })), text = writeTable(FILAMENTS, all, null);
    expect(text).not.toMatch(/,[=@]/);
    expect(live(seenInFile(FILAMENTS, new Map(), table(text), 1))[0]!.item).toMatchObject({ notes: '=cmd|x', shop: '@home' });
    // Typed by hand without the mark: put right the next time the file is written.
    expect(writeTable(FILAMENTS, byHand(all, (t) => t.replace("'=cmd", '=cmd')), table(text.replace("'=cmd", '=cmd'), all))).toContain("'=cmd|x");
  });

  it('a line that cannot be read is named, stays as it is, and changes nothing about its filament', () => {
    const all = list(entry(), entry({ colour: 'Sky' })), text = writeTable(FILAMENTS, all, null).replace('Acme,PLA Glow,PLA,Plum,#7A3E9D,,1,', 'Acme,PLA Glow,PLA,Plum,#7A3E9D,,many,') + 'Acme,,,,,,,,,,,,\r\n';
    const t = table(text, all), seen = seenInFile(FILAMENTS, all, t, 100);
    expect(badLines(t).map((b) => [b.line, b.why])).toEqual([[2, 'Rolls says “many”. Write a whole number from 0 to 99.'], [4, 'It does not say what it is.']]);
    expect(seen).toEqual(all);
    const next = join(FILAMENTS, seen.values(), [entry({ colour: 'Mint' }, 200)]), out = writeTable(FILAMENTS, next, t).split('\r\n');
    expect([out[1], out[3]]).toEqual([text.split('\r\n')[1], text.split('\r\n')[3]]);
    expect(out[4]).toContain('Mint');
  });

  it('keeps columns and lines of one\'s own, their order and the separator', () => {
    const text = 'Shelf;Color;Brand;Product;Rolls\r\nA1;Plum;Acme;PLA Glow;1\r\n;;;;\r\nB2;Sky;Acme;PLA Glow;1\r\n', known = seenInFile(FILAMENTS, new Map(), table(text), 5), plum = live(known)[0]!;
    expect(plum.item.more).toEqual({ Shelf: 'A1' });
    const next = join(FILAMENTS, known.values(), [{ ...plum, at: 9, item: { ...plum.item, rolls: 3 } }]);
    expect(writeTable(FILAMENTS, next, table(text, known))).toBe('\uFEFFShelf;Color;Brand;Product;Rolls\r\nA1;Plum;Acme;PLA Glow;3\r\n;;;;\r\nB2;Sky;Acme;PLA Glow;1\r\n');
    const left = join(FILAMENTS, known.values(), [{ ...plum, at: 9, item: { ...plum.item, left: 310 } }]);
    expect(writeTable(FILAMENTS, left, table(text, known)).split('\r\n').slice(0, 2)).toEqual(['\uFEFFShelf;Color;Brand;Product;Rolls;Grams left', 'A1;Plum;Acme;PLA Glow;1;310']);
    // A heading spelled the other way is one's own as well: it stays as it was written.
    const old = text.replace(';Color;', ';Colo\u0075r;'), had = seenInFile(FILAMENTS, new Map(), table(old), 5);
    expect(live(had)[0]!.item.colour).toBe('Plum');
    expect(writeTable(FILAMENTS, had, table(old, had))).toBe(`\uFEFF${old}`);
  });

  it('says why a file is no list, instead of guessing', () => {
    const fault = (t: string) => { const r = readTable(FILAMENTS, t); return 'fault' in r ? r.fault : null; };
    expect([fault(''), fault('Dear customer, thank you\nPlum 2'), fault('Brand,Product,Color\nAcme,"PLA Glow,Plum\n'), fault(`Brand,Product\n${'a,b\n'.repeat(2001)}`)]).toEqual(['empty', 'head', 'quote', 'long']);
  });

  it('two rows of the same filament stay two', () => {
    const text = 'Brand,Product,Color,Rolls,Notes\r\nAcme,PLA Glow,Plum,1,old\r\nAcme,PLA Glow,Plum,2,new\r\n', known = seenInFile(FILAMENTS, new Map(), table(text), 5);
    expect(live(known).map((e) => [e.key.endsWith('\n2'), e.item.notes])).toEqual([[false, 'old'], [true, 'new']]);
    expect(seenInFile(FILAMENTS, known, table(text, known), 50)).toEqual(known);
    // One taken out by hand: one of them is gone, and nothing else.
    expect(live(seenInFile(FILAMENTS, known, table(text.replace('Acme,PLA Glow,Plum,2,new\r\n', ''), known), 50)).map((e) => e.item.notes)).toEqual(['old']);
  });
});

describe('changes by hand and from devices', () => {
  const all = list(entry(), entry({ colour: 'Sky' }));
  it('what changed in the file counts from when it was saved; the rest keeps its time', () => {
    const seen = byHand(all, (t) => `${t.replace('Plum,#7A3E9D,,1,', 'Plum,#7A3E9D,,4,').replace(/Acme.*Sky.*\r\n/, '')}Other,PETG,PETG,Mint,,,2,,,,,,\r\n`);
    expect([...seen.values()].map((e) => [e.item?.colour ?? null, e.item?.rolls ?? 0, e.at])).toEqual([['Plum', 4, 100], ['Mint', 2, 100], [null, 0, 100]]);
  });
  it('the later change counts, on whichever side; at the same time it stays rather than goes', () => {
    const [plum] = [...all.values()], gone = { key: plum!.key, at: 7, item: null }, more = { ...plum!, at: 8, item: row({ rolls: 3 }) };
    expect(live(join(FILAMENTS, all.values(), [gone])).length).toBe(1);
    expect(live(join(FILAMENTS, [more], all.values(), [gone])).find((e) => e.key === plum!.key)!.item.rolls).toBe(3);
    expect(live(join(FILAMENTS, [{ ...gone, at: 5 }], all.values())).length).toBe(2);
    expect(newer(FILAMENTS, join(FILAMENTS, all.values(), [more]), all)).toEqual([more]);
  });
  it('does not matter in which order or how often changes are joined', () => {
    let a = 7;
    const upTo = (n: number): number => { a = (a * 1103515245 + 12345) % 2147483648; return a % n; };
    for (let k = 0; k < 200; k++) {
      const some = Array.from({ length: 12 }, (): Entry<Filament> => { const e = entry({ colour: ['Plum', 'Sky', 'Mint'][upTo(3)]!, rolls: upTo(3), notes: ['', 'x'][upTo(2)]! }, 1 + upTo(5)); return upTo(4) ? e : { ...e, item: null }; });
      const as = (m: Entries<Filament>): string[] => [...m.values()].map((e) => JSON.stringify(e)).sort();
      const mixed = [...some, ...some].map((e) => [upTo(1000), e] as const).sort((x, y) => x[0] - y[0]).map(([, e]) => e), cut = upTo(24);
      expect(as(join(FILAMENTS, join(FILAMENTS, mixed.slice(cut)).values(), join(FILAMENTS, mixed.slice(0, cut)).values()))).toEqual(as(join(FILAMENTS, some)));
    }
  });
  it('takes from another device only whole lists of the right kind', () => {
    const good = toSend(FILAMENTS, [...all.values(), { key: 'acme | x | y', at: 9, item: null }]), first = good.rows[0]!;
    expect(readSent(FILAMENTS, JSON.parse(JSON.stringify(good)))!.size).toBe(3);
    for (const bad of [null, [], {}, { ...good, kind: 'tools' }, { ...good, version: 2 }, { ...good, removed: undefined }, ...[{ at: 0 }, { at: 1.5 }, { at: 1e18 }, { key: 'other' }, { key: `${first.key}\n1` }, { item: null }, { item: { ...first.item, rolls: 100 } }, { item: { ...first.item, hex: ['red'] } }, { item: { ...first.item, notes: 5 } }, { item: { ...first.item, brand: 'a\u0000' } }, { item: { ...first.item, more: { x: 5 } } }, { item: { ...first.item, left: -1 } }].map((over) => ({ ...good, rows: [{ ...first, ...over }] }))])
      expect(readSent(FILAMENTS, bad), JSON.stringify(bad)?.slice(0, 200)).toBeNull();
    // What a row does not have is left out.
    expect(readSent(FILAMENTS, { ...good, rows: [{ ...first, item: { ...first.item, evil: 1 } }] })!.get(first.key)!.item).toEqual(first.item);
  });
});

describe('rolls and grams left', () => {
  it('whole rolls are full, and the rest is the opened one', () => {
    const two = row({ rolls: 2, left: 1400 });
    expect(withRolls(two, 3)).toMatchObject({ rolls: 3, left: 2400 });
    expect(withRolls(two, 1)).toMatchObject({ rolls: 1, left: null });
    expect(withRolls(row(), 4)).toMatchObject({ rolls: 4, left: null });
    expect(withLeft(two, 2300)).toMatchObject({ rolls: 3, left: 2300 });
    expect(withLeft(two, 310)).toMatchObject({ rolls: 2, left: 310 });
    expect(withLeft(two, 2000)).toMatchObject({ rolls: 2, left: null });
    expect(gramsLeft(withRolls(two, 0))).toBe(0);
  });
});

it('retains excess grams in app CSV and flags the capacity until corrected', () => {
  const original = entry({ rolls: 1, grams: 250, left: 900 });
  const imported = live(byHand(list(original), (text) => text))[0]!.item;
  expect(imported).toEqual(original.item);
  expect(capacityWarning(imported)).toContain('250 g');
  expect(capacityWarning({ ...imported, rolls: 4 })).toBeNull();
});

it('shows the capacity beside entered grams and leaves unreadable draft weights empty', () => {
  const fields = (item: Filament) => renderToStaticMarkup(createElement(Fields, { item, set: () => null }));
  const over = fields(row({ grams: 250, left: 900 }));
  expect(over).toContain('value="900"');
  expect(over).toContain('250 g');
  expect(fields(row({ grams: 0 }))).toMatch(/data-testid="stock-grams"[^>]*value=""/);
});
