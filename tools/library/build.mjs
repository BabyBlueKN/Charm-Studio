/**
 * Builds the shipped shape library from the drawings: traces each drawn shape (trace.mts, the same
 * steps as the picture import) into apps/web/public/library/<id>.svg and writes the index the app
 * reads (apps/web/src/library/index.json: group, name, tags, size). Shapes not drawn yet are left
 * out of the index; shapes already built are kept unless --force.
 *
 * Usage: node tools/library/build.mjs [--src dir] [--force]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const src = arg('--src', join(homedir(), '.charm-studio', 'library-src'));
const force = process.argv.includes('--force');
const outDir = join(root, 'apps', 'web', 'public', 'library');
const indexFile = join(root, 'apps', 'web', 'src', 'library', 'index.json');
mkdirSync(outDir, { recursive: true });
mkdirSync(dirname(indexFile), { recursive: true });

const catalog = JSON.parse(readFileSync(join(root, 'tools', 'library', 'catalog.json'), 'utf8'));
const old = existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, 'utf8')) : { shapes: [] };
const known = new Map(old.shapes.map((s) => [s.id, s]));
const shapes = [];
for (const g of catalog.groups) {
  for (const s of g.shapes) {
    const svg = join(outDir, s.id + '.svg'), png = join(src, s.id + '.png');
    let size = known.get(s.id) && existsSync(svg) && !force ? { widthMm: known.get(s.id).widthMm, heightMm: known.get(s.id).heightMm } : null;
    if (!size && existsSync(png)) {
      const r = spawnSync(process.execPath, ['--import', 'tsx', join(root, 'tools', 'library', 'trace.mts'), png, svg, '75'], { cwd: join(root, 'apps', 'web'), encoding: 'utf8' });
      if (r.status !== 0) { console.error(`${s.id}: trace failed\n${r.stderr}`); continue; }
      const m = JSON.parse(r.stdout.trim().split('\n').pop());
      const problems = [m.silhouette !== 1 && `${m.silhouette} outlines`, m.addedMm2 > 0 && `thickened ${m.addedMm2} mm²`, ...m.issues].filter(Boolean);
      console.log(`${s.id}: ${m.widthMm} × ${m.heightMm} mm, ${m.regions} regions, ${Math.round(m.bytes / 1024)} KB${problems.length ? ' · ' + problems.join('; ') : ''}`);
      size = { widthMm: m.widthMm, heightMm: m.heightMm };
    }
    if (size) shapes.push({ id: s.id, name: s.name, group: g.id, tags: s.tags, ...size });
  }
}
writeFileSync(indexFile, JSON.stringify({ groups: catalog.groups.map((g) => ({ id: g.id, name: g.name })), shapes }, null, 1) + '\n');
console.log(`${shapes.length} of ${catalog.groups.reduce((n, g) => n + g.shapes.length, 0)} shapes in the library`);
