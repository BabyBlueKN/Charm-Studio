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
    if (!/^### \S/.test(body)) throw new Error(`${name}: "${title}" must start with a ### heading`);
    // One level up for the whole entry, so its own subsections keep their place under it.
    sections[title] = body.replace(/^(#{3,}) /gm, (_, h) => h.slice(1) + ' ');
  }
  if (!Object.keys(sections).length) throw new Error(`${name}: no entries`);
  return sections;
}

/**
 * `entries` newest first, inserted under the file's title and above the older entries. Only the
 * seams are normalised: the title and every older entry are kept byte for byte, line endings too.
 */
export function fold(target, entries) {
  const nl = target.includes('\r\n') ? '\r\n' : '\n';
  const at = target.indexOf('\n## ');
  const head = (at < 0 ? target : target.slice(0, at + 1)).replace(/\s+$/, '');
  const rest = at < 0 ? '' : target.slice(at + 1);
  const added = entries.map((e) => e.trim().replace(/\r?\n/g, nl)).join(nl + nl);
  return head + nl + nl + added + nl + (rest ? nl + rest : '');
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain) {
  const files = readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'README.md').sort().reverse();
  const parsed = files.map((f) => ({ f, s: parseChange(f, readFileSync(join(dir, f), 'utf8')) }));
  if (check) {
    console.log(`${parsed.length} change file(s) valid.`);
  } else {
    // Everything is parsed and computed before anything is written, then both files, then deletion.
    const out = Object.entries(targets).map(([title, path]) => {
      const entries = parsed.map((p) => p.s[title]).filter(Boolean);
      return entries.length ? [path, fold(readFileSync(path, 'utf8'), entries)] : null;
    }).filter(Boolean);
    for (const [path, text] of out) writeFileSync(path, text);
    for (const { f } of parsed) unlinkSync(join(dir, f));
    console.log(`Folded ${parsed.length} change file(s).`);
  }
}
