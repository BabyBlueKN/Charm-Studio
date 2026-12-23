import { describe, expect, it } from 'vitest';
import { commands, createProject, DocumentStore, readSavedCookie, savedCookie, type StampNode } from '@charm-studio/document';
import { SHAPES_MAX } from '@charm-studio/persistence';
import { cleanName, cookieShapeOf, piecesShapeOf, readShapesFile, SHAPES_FILE_FORMAT, shapesFileText, stampOf, shapesFileName } from './shapesFile';

const now = new Date('2026-12-22T10:00:00Z');
const square = (r: number) => ({ outer: [[-r, -r], [r, -r], [r, r], [-r, r]] as [number, number][], holes: [] as [number, number][][] });
function cookie(name = 'Goat', heart = false) {
  const s = new DocumentStore(createProject());
  const { stampId } = commands.addCookieSet(s, { name, handle: true, artwork: { detail: [square(5.123456789012345)], silhouette: [square(20)], source: null }, ...(heart ? { backing: { shape: 'heart', sizing: 'manual', widthMm: 90, heightMm: 90 } } : {}) });
  return { stamp: s.project.nodes[stampId] as StampNode, shape: cookieShapeOf(savedCookie(s.project, stampId, name), name, now) };
}
const file = (shapes: unknown, more: object = {}) => JSON.stringify({ format: SHAPES_FILE_FORMAT, version: 1, shapes, ...more });
const read = (text: string) => readShapesFile(text, now);

describe('a file of my shapes', () => {
  it('brings every shape back exactly', () => {
    const { shape, stamp } = cookie(), pieces = piecesShapeOf([{ ...square(4), holes: [[...square(2).outer].reverse()] }], 'Button "1"', now);
    const { shapes, skipped } = read(`\uFEFF${shapesFileText([shape, pieces], now)}`);
    expect(skipped).toBe(0);
    expect(shapes[1]).toEqual(pieces);
    expect(shapes[0]).toMatchObject({ name: 'Goat', kind: 'cookie', picture: shape.picture });
    const back = stampOf(readSavedCookie(shapes[0]!.text));
    expect(back.artwork).toEqual(stamp.artwork);
    expect(back.settings).toEqual(stamp.settings);
  });

  it('shows the edge the cookie really has', () => {
    expect(cookie('Heart', true).shape.picture.size).toBeGreaterThan(90);
    expect(cookie().shape.picture.size).toBeLessThan(45);
  });

  it('refuses what is no such file, in plain words', () => {
    for (const text of ['', 'not json', 'null', '[]', '{}', '"x"', file('x'), file([], { format: 'charm-studio-project' }), file([{}], { version: 'x' }), file([{}], { version: 0 })]) expect(() => read(text), text).toThrow('not a file of cookie shapes');
    expect(() => read(file([]))).toThrow('no shapes');
    expect(() => read(file([{}], { version: 2 }))).toThrow('newer version');
    expect(() => read(file(Array.from({ length: SHAPES_MAX + 1 }, () => ({}))))).toThrow('too many');
    expect(() => read(file([null, 3, {}, []]))).toThrow('damaged');
  });

  it('leaves out each damaged or hostile shape and keeps the good ones', () => {
    const good = { name: 'Good', kind: 'pieces', drawing: [square(3)] }, drawing = JSON.parse(cookie().shape.text) as { project: { nodes: Record<string, { kind: string; artwork: { detail: unknown } }> } };
    const broken = structuredClone(drawing);
    Object.values(broken.project.nodes).find((n) => n.kind === 'stamp')!.artwork.detail = '<svg onload=alert(1)>';
    const bad = [
      { ...good, name: '' }, { ...good, name: 7 }, { ...good, name: ' \n ' }, { ...good, name: 'x'.repeat(2000) }, { ...good, kind: 'script' }, { ...good, kind: undefined },
      { ...good, drawing: [] }, { ...good, drawing: null }, { ...good, drawing: 'M0 0' }, { ...good, drawing: [{ outer: [[0, 0], [1, 'a'], [1, 1]], holes: [] }] }, { ...good, drawing: [{ outer: [[0, 0], [1e12, 0], [1, 1]], holes: [] }] },
      { ...good, drawing: [{ outer: square(3).outer }] }, { ...good, drawing: [{ ...square(3), outer: [[0, 0], [1, 1]] }] },
      { ...good, kind: 'cookie' }, { ...good, kind: 'cookie', drawing: broken }, { ...good, kind: 'cookie', drawing: { ...drawing, schemaVersion: 9999 } },
    ];
    const r = read(file([...bad, good]));
    expect(r.shapes.map((s) => s.name)).toEqual(['Good']);
    expect(r.skipped).toBe(bad.length);
  });

  it('takes nothing but the drawing: a picture, an id or a date in the file is not used', () => {
    const { shapes } = read(file([{ name: 'A\u0000\n  B', kind: 'pieces', drawing: [{ ...square(3), extra: 'x' }], id: 'old-1', savedAt: 'never', picture: { outline: '"/><script>' } }]));
    expect(shapes[0]).toEqual(piecesShapeOf([square(3)], 'A B', now));
  });

  it('cleans a name', () => {
    expect(cleanName('  My\tgoat \n')).toBe('My goat');
    expect(cleanName(`${'x'.repeat(59)}😀`)).toBe('x'.repeat(59));
  });
});

it('names the file with the day it is here, late in the evening too', () => {
  expect(shapesFileName(new Date(2026, 11, 22, 23, 30))).toBe('my-cookie-shapes-2026-12-22.json');
  expect(shapesFileName(new Date(2026, 0, 5, 0, 10))).toBe('my-cookie-shapes-2026-01-05.json');
});
