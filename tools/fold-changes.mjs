// Folds docs/changes/<YYYY-MM-DD>-<branch>.md into CHANGELOG.md and docs/TEST_RESULTS.md, newest
// first, then deletes the folded files. `--check` only validates. See docs/changes/README.md.
import { readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.env.CHARM_ROOT || process.cwd();
const dir = join(root, 'docs', 'changes');
const targets = { Changelog: join(root, 'CHANGELOG.md'), 'Test results': join(root, 'docs', 'TEST_RESULTS.md') };
const check = process.argv.includes('--check');

export function parseChange(name, text) {
  if (!/^\d{4}-\d{2}-\d{2}-[a-z0-9._-]+\.md$/i.test(name)) throw new Error(`${name}: name must be <YYYY-MM-DD>-<branch>.md`);
  const sections = {};
  const parts = text.replace(/\r\n/g, '\n').split(/^## (.+)$/m);
  if (parts[0].trim()) throw new Error(`${name}: text before the first section`);
  for (let i = 1; i < parts.length; i += 2) {
    const title = parts[i].trim(), body = parts[i + 1].trim();
    if (!(title in targets)) throw new Error(`${name}: unknown section "${title}" (use "Changelog" or "Test results")`);
    if (title in sections) throw new Error(`${name}: "${title}" appears twice`);
    if (!body) continue;
    if (!/^### /.test(body)) throw new Error(`${name}: "${title}" must start with a ### heading`);
    sections[title] = body.replace(/^### /gm, '## ');
  }
  if (!Object.keys(sections).length) throw new Error(`${name}: no entries`);
  return sections;
}

/** `entries` newest first; inserted under the file's title, above the older entries. */
export function fold(target, entries) {
  const nl = target.includes('\r\n') ? '\r\n' : '\n';
  const t = target.replace(/\r\n/g, '\n');
  const at = t.indexOf('\n## ');
  const head = at < 0 ? t.trimEnd() + '\n' : t.slice(0, at + 1);
  const rest = at < 0 ? '' : t.slice(at + 1);
  return (head + '\n' + entries.map((e) => e + '\n\n').join('') + rest).replace(/\n{3,}/g, '\n\n').replace(/\n/g, nl);
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain) {
  const files = readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'README.md').sort().reverse();
  const parsed = files.map((f) => ({ f, s: parseChange(f, readFileSync(join(dir, f), 'utf8')) }));
  if (check) {
    console.log(`${parsed.length} change file(s) valid.`);
  } else {
    for (const [title, path] of Object.entries(targets)) {
      const entries = parsed.map((p) => p.s[title]).filter(Boolean);
      if (entries.length) writeFileSync(path, fold(readFileSync(path, 'utf8'), entries));
    }
    for (const { f } of parsed) unlinkSync(join(dir, f));
    console.log(`Folded ${parsed.length} change file(s).`);
  }
}
