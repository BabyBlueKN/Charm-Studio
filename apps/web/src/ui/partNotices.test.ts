/** W-16c: notices say it plainly, and no limitation of the engine is ever lost on the way. */
import { describe, expect, it } from 'vitest';
import { partNotices, plainNotice } from './partNotices';

describe('plain notices', () => {
  it('keeps the engine sentence as the detail of a plain one', () => {
    const n = plainNotice({ severity: 'warning', code: 'remaining-too-thin', message: '1.2 mm remains under the recess' });
    expect(n).toMatchObject({ severity: 'warning', detail: '1.2 mm remains under the recess', fix: 'thicker' });
    expect(n.text).not.toMatch(/recess|backing/i);
  });

  it('shows the engine sentence itself for a code it does not know', () => {
    expect(plainNotice({ severity: 'info', code: 'brand-new', message: 'Something new.' })).toEqual({ severity: 'info', text: 'Something new.' });
  });

  it('says the same sentence once, with every detail, and the serious ones first', () => {
    const list = partNotices({ issues: [
      { severity: 'info', code: 'draft-reduced', message: 'First place.' },
      { severity: 'info', code: 'draft-reduced', message: 'Second place.' },
      { severity: 'error', code: 'design-empty', message: 'Nothing to build.' },
    ] });
    expect(list.map((n) => n.severity)).toEqual(['error', 'info']);
    expect(list[1]!.detail).toBe('First place. Second place.');
  });

  it('two cookies in one picture: says what happened and offers to take them apart', () => {
    const n = plainNotice({ severity: 'info', code: 'separate-cookies', message: 'The picture has 2 separate outlines.' });
    expect(n).toMatchObject({ fix: 'apart', detail: 'The picture has 2 separate outlines.' });
    expect(n.text).toContain('The drawing behind the picture and a handle you placed by hand go away then; Undo brings them back.');
    expect(n.text).not.toMatch(/outline|blade|backing|plate/i);
  });

  it('reports a failed part that has no notes of its own', () => {
    expect(partNotices({ error: 'boom' })).toMatchObject([{ severity: 'error', detail: 'boom', fix: 'undo' }]);
    expect(partNotices(undefined)).toEqual([]);
  });
});
