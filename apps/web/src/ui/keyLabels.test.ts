import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { chordLabel, SHORTCUTS, type ShortcutAction } from '../state/shortcutRegistry';

const SRC = fileURLToPath(new URL('..', import.meta.url));
const all: readonly ShortcutAction[] = SHORTCUTS;
const fixed = new Set(all.filter((a) => a.fixed).flatMap((a) => a.keys));
/** Default keys that only stand for actions whose key can be changed (Enter, Delete and arrows also have fixed uses). */
const changeable = [...new Set(all.filter((a) => !a.fixed).flatMap((a) => a.keys).filter((k) => !fixed.has(k)))];
const names = (skip: RegExp) => changeable.filter((k) => !skip.test(k)).map((k) => chordLabel(k).replace(/[+?]/g, '\\$&')).join('|');
/** "Move (M)", or "press M", written out in a text. "(2)" is a number and "hold ?" is code, so those are not looked for. */
const WRITTEN = new RegExp(`[a-z.] \\((?:${names(/^\d$/)})\\)|\\b(?:[Pp]ress|[Hh]old) (?:<kbd>)?(?:${names(/^\?$/)})(?![\\w+])`);

describe('keys named in texts', () => {
  it('finds a key written out', () => {
    for (const t of ["title=\"Move (M)\"", "'Copy (Ctrl+D)'", "'To go back, press W and click'"]) expect(t).toMatch(WRITTEN);
    for (const t of ["'Height (Z)'", "'Press Create.'", 'tip(`Move`, `move`)', "'press Ctrl+C'"]) expect(t).not.toMatch(WRITTEN);
  });

  it('come from the key bindings, never written out: the person may have changed them', () => {
    const found = (readdirSync(SRC, { recursive: true }) as string[])
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.ts$/.test(f))
      .flatMap((f) => readFileSync(`${SRC}/${f}`, 'utf8').split('\n').flatMap((line, i) => {
        const code = line.replace(/^\s*(\/\/|\/?\*).*/, '').replace(/\s\/\/ .*$/, '').replace(/\/\*.*?\*\//g, '');
        return WRITTEN.test(code) ? [`${f}:${i + 1}: ${code.trim().slice(0, 160)}`] : [];
      }));
    expect(found, 'use keyLabel or useKeyLabels').toEqual([]);
  });
});
