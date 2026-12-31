/** W-16c: notices say it plainly, and no limitation of the engine is ever lost on the way. */
import { describe, expect, it } from 'vitest';
import { mayHaveWayOut, partNotices, plainNotice } from './partNotices';

describe('plain notices', () => {
  it('keeps the stamp and cutter closures separate even when both are large', () => {
    const list = partNotices({ issues: ['Stamp', 'Cutter'].map(message => ({ severity: 'warning', code: 'cutter-space-closed', message })) });
    expect(list.map(n => n.detail)).toEqual(['Stamp', 'Cutter']);
  });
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

  it('a lock that does not fit keeps its own sentence and can be turned off; a way out is looked for only when a part cannot be made', () => {
    const lock = plainNotice({ severity: 'error', code: 'lock-fit', message: 'The stamp is too small for the lock.' });
    expect(lock).toEqual({ severity: 'error', text: 'The stamp is too small for the lock.', fix: 'no-lock' });
    expect([lock, ...partNotices({ error: 'boom' })].map(mayHaveWayOut)).toEqual(['made', 'made']);
    expect(mayHaveWayOut(plainNotice({ severity: 'warning', code: 'recess-no-room', message: 'x' }))).toBeNull();
    expect(mayHaveWayOut(plainNotice({ severity: 'error', code: 'design-empty', message: 'x' }))).toBeNull();
  });

  it('a large open space that is not cut out: a larger cookie is looked for; a small one is only told', () => {
    const n = (severity: 'info' | 'warning') => plainNotice({ severity, code: 'cutter-space-closed', message: 'x' });
    expect(n('warning').text).toContain('The open space behind it is not cut out');
    expect([mayHaveWayOut(n('warning')), mayHaveWayOut(n('info'))]).toEqual(['opens', null]);
    const solid = plainNotice({ severity: 'warning', code: 'cutter-space-pressed', message: 'x' });
    expect(solid.text).toContain('presses the dough flat');
    expect(mayHaveWayOut(solid)).toBe('opens');
  });

  it('reports a failed part that has no notes of its own', () => {
    expect(partNotices({ error: 'boom' })).toMatchObject([{ severity: 'error', detail: 'boom', fix: 'undo' }]);
    expect(partNotices(undefined)).toEqual([]);
  });
});
