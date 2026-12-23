import { describe, expect, it, vi } from 'vitest';
import { readModel } from '@charm-studio/io';
import { checkMesh, loadEngine, volume } from '@charm-studio/mesh';
import { LESSONS, lessonAfter, lessonOf, stepBack, stepNow, type World } from './lessons';

// Only the shape of the practice figure is tested here, not the app around it.
vi.mock('../state/actions', () => ({}));
vi.mock('../state/app', () => ({}));
vi.mock('../ui/artworkImport', () => ({}));
vi.mock('@charm-studio/kernel/browser', () => ({}));
const { NECK, neckDots, practiceModel } = await import('./practice');

const NOTHING: World = { page: null, shapePicked: false, typed: null, hasCutter: false, stampWords: null, chosen: null, size: null, saved: false, parts: 0, cutReady: false, apart: 0, dots: null };
const world = (w: Partial<World> = {}): World => ({ ...NOTHING, ...w });

describe('the lessons', () => {
  it('teach one action each, in at most three steps, with a name of their own', () => {
    expect(LESSONS).toHaveLength(6);
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(6);
    for (const l of LESSONS) {
      expect(l.steps.length).toBeLessThanOrEqual(3);
      const words = [l.title, l.about, l.end, ...l.steps.flatMap((s) => [s.text, s.hint ?? ''])].join(' ');
      // Plain words (FRIENDLY_UI), no shouting and no promise about a print.
      expect(words).not.toMatch(/!|export|3mf|geometry|kernel|deboss|emboss|entit|artwork|will print|guarantee/i);
    }
  });

  it('no step is done before it starts', () => {
    const at = { empty: world(), cookie: world({ hasCutter: true, size: 60 }), model: world({ parts: 1 }), line: world({ parts: 1, dots: [1, 2, 3] }) };
    for (const l of LESSONS) for (const s of l.steps) expect(s.done(at[l.start], at[l.start]), `${l.id}: ${s.text}`).toBe(false);
  });
});

describe('stepNow', () => {
  const shape = lessonOf('shape')!, size = lessonOf('size')!, dots = lessonOf('dots')!;
  it('goes on one step at a time, and past all that are done at once', () => {
    expect(stepNow(shape, 0, world(), world(), true)).toBe(0);
    expect(stepNow(shape, 0, world({ page: 'studio' }), world(), true)).toBe(1);
    expect(stepNow(shape, 1, world({ page: 'studio', shapePicked: true }), world(), true)).toBe(2);
    // A ready-made cookie on the start screen is another way to the same end.
    expect(stepNow(shape, 0, world({ hasCutter: true }), world(), true)).toBe(3);
  });
  it('waits until something dragged or typed is left alone', () => {
    const was = world({ size: 60, chosen: 'stamp' }), now = world({ size: 70, chosen: 'stamp' });
    expect(stepNow(size, 1, now, was, false)).toBe(1);
    expect(stepNow(size, 1, now, was, true)).toBe(2);
    expect(stepNow(size, 1, was, was, true)).toBe(1);
  });
  it('does not count a cut along the line when no dot was moved', () => {
    const was = world({ parts: 1, dots: [1] });
    expect(stepNow(dots, 0, world({ parts: 2 }), was, true)).toBe(0);
    expect(stepNow(dots, 0, world({ parts: 1, dots: [2] }), was, true)).toBe(1);
    // A line that bends is cut at once; one that lies flat still asks for "Cut here".
    expect(stepNow(dots, 1, world({ parts: 2 }), was, true)).toBe(3);
    expect(stepNow(dots, 1, world({ parts: 1, cutReady: true }), was, true)).toBe(2);
  });
});

describe('stepBack', () => {
  const shape = lessonOf('shape')!;
  it('goes to the last step before whose control is there and which is not done', () => {
    const start = (t: string) => t.includes('welcome-shape');
    expect(stepBack(shape, 2, world(), world(), start)).toBe(0);
    expect(stepBack(shape, 2, world({ page: 'studio' }), world(), start)).toBe(null);
    expect(stepBack(shape, 2, world(), world(), () => false)).toBe(null);
  });
});

it('offers the next lesson that is not done, then the ones before it', () => {
  expect(lessonAfter('shape', ['shape'])!.id).toBe('name');
  expect(lessonAfter('split', ['split', 'dots', 'shape'])!.id).toBe('name');
  expect(lessonAfter('dots', LESSONS.map((l) => l.id))).toBeUndefined();
});

describe('the practice figure', () => {
  it('is one closed solid that can be cut, with the dots of the line on its neck', async () => {
    const file = practiceModel(), m = readModel(file.name, new Uint8Array(await file.arrayBuffer()));
    const mesh = { positions: m.positions, indices: m.indices };
    expect(m.indices.length / 3).toBeLessThan(40_000);
    expect(volume(mesh)).toBeGreaterThan(0);
    const health = checkMesh(await loadEngine(), mesh);
    expect(health.issues.filter((i) => i.count > 0)).toEqual([]);
    expect(health.ready).toBe(true);
    const dots = neckDots({ min: [-16, -16, 0], max: [16, 16, 55.4] });
    expect(dots).toHaveLength(NECK.dots);
    for (const [x, y, z] of dots) {
      expect(Math.hypot(x, y)).toBeCloseTo(NECK.r, 6);
      expect(z).toBeCloseTo(NECK.z, 6);
    }
    // The first dot faces the person.
    expect(dots[0]![1]).toBeCloseTo(-NECK.r, 6);
  });
});
