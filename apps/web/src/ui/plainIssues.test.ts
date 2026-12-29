import { describe, expect, it } from 'vitest';
import type { Issue } from '@charm-studio/contours';
import { largerMm, plainError, plainNotes } from './plainIssues';

const issue = (code: string, severity: Issue['severity'] = 'warning'): Issue => ({ code, severity, message: `${code}: engine words` });

describe('problems in plain words', () => {
  it('says what was fixed and offers the one-click fix for what was not', () => {
    const notes = plainNotes([issue('thicken-conflict'), issue('noise', 'info')], { of: 'picture', thickened: true, stillThin: true, canRemoveThin: true });
    expect(notes.map((n) => n.tone)).toEqual(['look', 'fixed']);
    expect(notes[0]!.fix).toBe('remove-thin');
    expect(notes[1]!.text).toBe('Some lines were too thin to print. We made them thicker. We cleaned up tiny dots and pinholes.');
  });

  it('never shows an engine message or a word from the "do not say" list', () => {
    const codes = ['thin', 'narrow-gap', 'nozzle', 'noise', 'thin-removed', 'no-transparency', 'no-background', 'svg-text', 'svg-image', 'svg-clip', 'svg-css', 'svg-path', 'empty', 'self-intersection', 'orientation', 'touching', 'something-new', 'text-thin-strokes', 'text-missing-glyphs', 'text-curve-overlap', 'text-bold-closed', 'text-empty', 'thicken-lost'];
    for (const of of ['picture', 'text'] as const)
      for (const code of codes)
        for (const severity of ['warning', 'error'] as const)
          for (const n of plainNotes([issue(code, severity)], { of }))
            expect(n.text).not.toMatch(/engine words|region|contour|entit|silhouette|threshold|minimum|mm\b|backing|deboss|kernel/i);
  });

  it('an unknown error always stops, and an unknown warning is never silent', () => {
    expect(plainNotes([issue('new', 'error')], { of: 'picture' })).toMatchObject([{ tone: 'stop' }]);
    expect(plainNotes([issue('new')], { of: 'picture' })).toMatchObject([{ tone: 'look' }]);
  });

  it('keeps messages already written for people, and rewords the rest', () => {
    const file = 'This file could not be read as an image. Use a PNG, JPEG or SVG file.';
    expect(plainError(file)).toBe(file);
    expect(plainError('Cannot fit this size with the current artwork and backing.')).toContain('larger cookie');
    expect(plainError('The SVG contains no filled or stroked shapes.')).toContain('could not find a drawing');
    expect(plainError('BRep_API: command not done')).not.toContain('BRep');
  });
});

describe('a cookie that cannot be made at this size', () => {
  const fails = 'Cannot fit this size with the current artwork and backing.';
  it('offers the next size, in steps of 5 mm, while a size can help', () => {
    expect([50, 64.9, 65, 100].map((longestMm) => largerMm(fails, { longestMm, keepAspect: true }))).toEqual([55, 75, 75, 110]);
    expect(largerMm(fails, { longestMm: 145, keepAspect: true })).toBeNull();
    expect(largerMm(fails, { longestMm: 65, keepAspect: false })).toBeNull();
    expect(largerMm('The SVG contains no filled or stroked shapes.', { longestMm: 65, keepAspect: true })).toBeNull();
  });
});
