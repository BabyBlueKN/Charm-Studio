/**
 * Slices the Fast, Fine detail and Ultra fine detail files saved by apps/web/e2e/export-quality.spec.ts
 * in the installed Bambu Studio, and reports each plate's time and layer heights.
 *
 *   node --import tsx tools/bambu/slice-quality.ts [--studio "C:/Program Files/Bambu Studio"]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';

const i = process.argv.indexOf('--studio');
const exe = join(i > 0 ? process.argv[i + 1]! : 'C:/Program Files/Bambu Studio', 'bambu-studio.exe');
const out = resolve('tools/bambu/out');
let failed = 0;
for (const q of ['fast', 'fine', 'ultra']) {
  const file = join(out, `quality-${q}.3mf`);
  if (!existsSync(file)) { console.log(`NOT RUN ${q}: ${file} is missing; run export-quality.spec.ts first`); failed++; continue; }
  const dir = join(out, `sliced-${q}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  spawnSync(exe, ['--outputdir', dir, '--slice', '0', '--export-3mf', 'sliced.3mf', file], { cwd: dir, timeout: 900_000 });
  const rj = join(dir, 'result.json');
  const r = existsSync(rj) ? (JSON.parse(readFileSync(rj, 'utf8')) as { return_code?: number; error_string?: string; sliced_plates?: { plate_index: number; main_predication?: number }[] }) : null;
  const plates = r?.sliced_plates ?? [];
  const ok = r?.return_code === 0 && plates.length > 0;
  if (!ok) failed++;
  let heights = '';
  const z = join(dir, 'sliced.3mf');
  if (existsSync(z)) {
    const files = unzipSync(readFileSync(z));
    const g = Object.keys(files).find((k) => k.endsWith('.gcode'));
    if (g) {
      const hs = [...strFromU8(files[g]!).matchAll(/^; LAYER_HEIGHT: ([0-9.]+)/gm)].map((m) => Number(m[1]));
      const n = new Map<number, number>();
      for (const h of hs) n.set(h, (n.get(h) ?? 0) + 1);
      // Objects with different heights share plate layers, so many thin in-between layers appear; the common ones tell the quality.
      const common = [...n].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([h, c]) => `${h.toFixed(3)}×${c}`);
      heights = ` · ${hs.length} layers · most common heights ${common.join(', ')}`;
    }
  }
  const time = plates.map((p) => `plate ${p.plate_index ?? 1}: ${Math.round((p.main_predication ?? 0) / 60)} min`).join(', ');
  console.log(`${ok ? 'PASS' : 'FAIL'} ${q}: ${String(r?.error_string ?? 'no result')} · ${time}${heights}`);
}
process.exit(failed ? 1 : 0);
