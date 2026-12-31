import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { studioDefaults } from '@charm-studio/defaults';
import { findShapes, libraryGroups, libraryLoops, libraryShapes } from './cookieLibrary';

const svg = (id: string) => fileURLToPath(new URL(`../../public/library/${id}.svg`, import.meta.url));

describe('cookie library', () => {
  it('every listed shape ships as a millimeter SVG within the library size', () => {
    const groups = new Set(libraryGroups.map((g) => g.id));
    expect(new Set(libraryShapes.map((s) => s.id)).size).toBe(libraryShapes.length);
    for (const s of libraryShapes) {
      expect(groups.has(s.group), s.id).toBe(true);
      expect(existsSync(svg(s.id)), s.id).toBe(true);
      const text = readFileSync(svg(s.id), 'utf8');
      expect(text, s.id).toMatch(new RegExp(`width="${s.widthMm}mm" height="${s.heightMm}mm"`));
      // Traced at 75 mm on the longest side.
      expect(Math.max(s.widthMm, s.heightMm), s.id).toBeGreaterThan(70);
      expect(Math.max(s.widthMm, s.heightMm), s.id).toBeLessThanOrEqual(75);
    }
  });

  it('every shape has closed preview loops, centered, at the size a drop adds', () => {
    for (const s of libraryShapes) {
      const pts = libraryLoops(readFileSync(svg(s.id), 'utf8')).flat();
      const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
      expect(pts.length, s.id).toBeGreaterThan(20);
      expect(pts.every((q) => Number.isFinite(q[0]) && Number.isFinite(q[1])), s.id).toBe(true);
      expect(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)), s.id).toBeCloseTo(studioDefaults.addPiecePictureMm, 0);
      expect(Math.abs(Math.max(...xs) + Math.min(...xs)), s.id).toBeLessThan(0.1);
    }
  });

  it('search matches names, groups and tags, every word, in a group or all', () => {
    expect(findShapes('rabbit', null).map((s) => s.id)).toContain('bunny');
    expect(findShapes('', 'nature').every((s) => s.group === 'nature')).toBe(true);
    expect(findShapes('PUMPKIN halloween', null).map((s) => s.id)).toEqual(['pumpkin']);
    expect(findShapes('pumpkin', 'animals')).toEqual([]);
    expect(findShapes('', null)).toHaveLength(libraryShapes.length);
  });
});
