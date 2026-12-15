// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ES module without types
import { fold, parseChange } from './fold-changes.mjs';

const script = fileURLToPath(new URL('./fold-changes.mjs', import.meta.url));

describe('parseChange', () => {
  it('moves the whole entry up one level, keeping its subsections under it', () => {
    const s = parseChange('2026-12-15-claude-x.md', '## Changelog\n\n### Entry\n\n- a\n\n#### Detail\n\n- b\n');
    expect(s.Changelog).toBe('## Entry\n\n- a\n\n### Detail\n\n- b');
    expect(s['Test results']).toBeUndefined();
  });

  it('refuses a bad name, unknown or repeated sections, text before them, a missing ### and no entries', () => {
    expect(() => parseChange('changes.md', '## Changelog\n\n### A\n')).toThrow(/name must be/);
    expect(() => parseChange('2026-12-15-x.md', '## Notes\n\n### A\n')).toThrow(/unknown section "Notes"/);
    expect(() => parseChange('2026-12-15-x.md', '## Changelog\n\n### A\n\n## Changelog\n\n### B\n')).toThrow(/appears twice/);
    expect(() => parseChange('2026-12-15-x.md', 'intro\n\n## Changelog\n\n### A\n')).toThrow(/text before the first section/);
    expect(() => parseChange('2026-12-15-x.md', '## Changelog\n\n- no heading\n')).toThrow(/must start with a ### heading/);
    expect(() => parseChange('2026-12-15-x.md', '## Changelog\n\n## Test results\n')).toThrow(/no entries/);
  });
});

describe('fold', () => {
  const old = '# Changelog\n\n## 2026-12-14 old\n\n```\na\n\n\n\nb\n```\n\n| x |\n|---|\n\n\n## 2026-12-13 older\n\n- c\n';

  it('puts new entries under the title, newest first, and keeps older history byte for byte', () => {
    const out = fold(old, ['## new 2\n\n- n2\n\n', '## new 1\n\n- n1']);
    expect(out.startsWith('# Changelog\n\n## new 2\n\n- n2\n\n## new 1\n\n- n1\n\n## 2026-12-14 old')).toBe(true);
    expect(out.endsWith(old.slice(old.indexOf('## 2026-12-14')))).toBe(true);
  });

  it('keeps CRLF line endings, and works on a file with no entries yet', () => {
    const crlf = old.replace(/\n/g, '\r\n');
    const out = fold(crlf, ['## new\n\n- n']);
    expect(out).toContain('# Changelog\r\n\r\n## new\r\n\r\n- n\r\n\r\n## 2026-12-14 old');
    expect(out.replace(/\r\n/g, '')).toBe(out.replace(/\r?\n/g, ''));
    expect(fold('# Test results\n', ['## first\n\n- a'])).toBe('# Test results\n\n## first\n\n- a\n');
  });
});

describe('the script', () => {
  it('folds every change file newest first (by date, then name), writes both files and deletes the folded files', () => {
    const root = mkdtempSync(join(tmpdir(), 'charm-fold-'));
    try {
      mkdirSync(join(root, 'docs', 'changes'), { recursive: true });
      writeFileSync(join(root, 'CHANGELOG.md'), '# Changelog\n\n## old\n\n- old\n');
      writeFileSync(join(root, 'docs', 'TEST_RESULTS.md'), '# Test results\n\n## old\n\n- old\n');
      writeFileSync(join(root, 'docs', 'changes', 'README.md'), 'kept');
      writeFileSync(join(root, 'docs', 'changes', '2026-12-15-claude-a.md'), '## Changelog\n\n### A\n\n## Test results\n\n### A tests\n');
      writeFileSync(join(root, 'docs', 'changes', '2026-12-15-claude-b.md'), '## Changelog\n\n### B\n');
      writeFileSync(join(root, 'docs', 'changes', '2026-12-16-claude-c.md'), '## Changelog\n\n### C\n');
      const run = (...a: string[]) => execFileSync(process.execPath, [script, ...a], { env: { ...process.env, CHARM_ROOT: root }, encoding: 'utf8' });
      expect(run('--check')).toContain('3 change file(s) valid');
      run();
      expect(readFileSync(join(root, 'CHANGELOG.md'), 'utf8')).toBe('# Changelog\n\n## C\n\n## B\n\n## A\n\n## old\n\n- old\n');
      expect(readFileSync(join(root, 'docs', 'TEST_RESULTS.md'), 'utf8')).toBe('# Test results\n\n## A tests\n\n## old\n\n- old\n');
      expect(readdirSync(join(root, 'docs', 'changes'))).toEqual(['README.md']);

      // A bad file stops the run before anything is written.
      writeFileSync(join(root, 'docs', 'changes', '2026-12-17-claude-d.md'), '## Changelog\n\n### D\n');
      writeFileSync(join(root, 'docs', 'changes', '2026-12-17-claude-e.md'), '## Notes\n\n### E\n');
      expect(() => run()).toThrow();
      expect(readFileSync(join(root, 'CHANGELOG.md'), 'utf8')).not.toContain('## D');
      expect(readdirSync(join(root, 'docs', 'changes'))).toHaveLength(3);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
