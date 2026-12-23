/**
 * Opened, not changed and saved: is it the same print? (W-26e)
 *
 * For every project in `roundTripCases.ts`: Bambu Studio loads and saves it, so what is read is a file it wrote
 * itself. That file is opened with its print settings and saved the way the app does. Bambu Studio slices both, and
 * the two are compared plate by plate: filament, layers and their heights, changes of filament, pauses, time, size,
 * lines of G-code, and the settings in the G-code's own list. Nothing is sent to a printer.
 *
 *   node --import tsx tools/bambu/check-round-trip.ts [--only pause,vase] [--studio "C:/Program Files/Bambu Studio"] [--file some.3mf]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { openWithSettings, planFile } from '../../apps/web/src/printing/fileSettingsHarness';
import { caseFile, CASES } from './roundTripCases';

const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const exe = join(arg('--studio') ?? 'C:/Program Files/Bambu Studio', 'bambu-studio.exe'), out = resolve('tools/bambu/out/round-trip');
if (!existsSync(exe)) {
  console.log(`not_run: Bambu Studio not found at ${exe}`);
  process.exit(0);
}
mkdirSync(out, { recursive: true });

interface Sliced { result: { return_code?: number; error_string?: string; sliced_plates?: Record<string, unknown>[] } | null; plates: Map<number, string>; saved: Uint8Array | null }
function studio(dir: string, name: string, bytes: Uint8Array, slice: boolean): Sliced {
  const to = join(dir, name), input = join(dir, `${name}.3mf`);
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  writeFileSync(input, bytes);
  spawnSync(exe, ['--outputdir', to, ...(slice ? ['--slice', '0'] : []), '--export-3mf', 'studio.3mf', input], { cwd: to, timeout: 600_000 });
  const plates = new Map<number, string>();
  for (let k = 1; k <= 36; k++) { const f = join(to, `plate_${k}.gcode`); if (existsSync(f)) plates.set(k, readFileSync(f, 'utf8')); }
  const r = join(to, 'result.json'), s = join(to, 'studio.3mf');
  return { result: existsSync(r) ? JSON.parse(readFileSync(r, 'utf8')) as Sliced['result'] : null, plates, saved: existsSync(s) ? new Uint8Array(readFileSync(s)) : null };
}

/** What a sliced plate says about the print. */
function facts(code: string) {
  const head = (name: string) => new RegExp(`^; ${name}\\s*: (.*)$`, 'm').exec(code)?.[1]?.trim() ?? '';
  const config = new Map([...code.slice(code.indexOf('; CONFIG_BLOCK_START'), code.indexOf('; CONFIG_BLOCK_END')).matchAll(/^; ([\w.-]+) = (.*)$/gm)].map((m) => [m[1]!, m[2]!.trim()]));
  const body = code.slice(code.indexOf('; EXECUTABLE_BLOCK_START')).split(/\r?\n/), layers: string[] = [], changes: string[] = [], pauses: string[] = [], lines: string[] = [], parts = new Set<string>();
  const used = new Map<string, number>();
  const min = [Infinity, Infinity], max = [-Infinity, -Infinity];
  let z = 0, x = 0, y = 0, inside = false, tool = '0', feature = '';
  for (const raw of body) {
    let m: RegExpExecArray | null;
    if ((m = /^; Z_HEIGHT: ([\d.]+)/.exec(raw))) z = Number(m[1]);
    else if ((m = /^; LAYER_HEIGHT: ([\d.]+)/.exec(raw))) { const l = `${z}/${Number(m[1])}`; if (l !== layers.at(-1)) layers.push(l); }
    else if ((m = /^; start printing object, unique label id: (\d+)/.exec(raw))) { parts.add(m[1]!); inside = true; }
    else if ((m = /^; FEATURE: (.*)/.exec(raw))) feature = m[1]!.trim();
    else if (/^; stop printing object/.test(raw)) inside = false;
    const line = raw.replace(/;.*/, '').trim();
    if (!line) continue;
    lines.push(line);
    if ((m = /^T(\d+)$/.exec(line)) && Number(m[1]) < 64) { if (m[1] !== tool) changes.push(`T${m[1]} at ${z}`); tool = m[1]!; }
    else if (/^M400 U1\b/.test(line)) pauses.push(String(z));
    else if (/^G[0123] /.test(line)) {
      const e = Number(/E(-?[\d.]+)/.exec(line)?.[1] ?? 0);
      const at = (axis: string, was: number) => { const v = new RegExp(`${axis}(-?[\\d.]+)`).exec(line); return v ? Number(v[1]) : was; };
      x = at('X', x); y = at('Y', y);
      if (!(e > 0) || !feature || feature === 'Custom') continue;
      used.set(feature, (used.get(feature) ?? 0) + e);
      if (inside && !/tower|support|brim|skirt/i.test(feature)) { min[0] = Math.min(min[0]!, x); min[1] = Math.min(min[1]!, y); max[0] = Math.max(max[0]!, x); max[1] = Math.max(max[1]!, y); }
    }
  }
  return { parts: parts.size, config, layers, changes, pauses, lines, used, box: [...min, ...max].map((v) => v.toFixed(1)).join(' '), length: head('total filament length \\[mm\\]'), weight: head('total filament weight \\[g\\]'), time: head('model printing time').replace(/;.*/, '') };
}
/** Share of the lines of G-code that both have, in any order. */
function alike(a: string[], b: string[]): number {
  const count = new Map<string, number>();
  for (const l of a) count.set(l, (count.get(l) ?? 0) + 1);
  let both = 0;
  for (const l of b) { const n = count.get(l) ?? 0; if (n) { both++; count.set(l, n - 1); } }
  return both / Math.max(a.length, b.length, 1);
}
const seconds = (t: string) => [['d', 86400], ['h', 3600], ['m', 60], ['s', 1]].reduce((n, [u, f]) => n + Number(new RegExp(`(\\d+)${u}`).exec(t)?.[1] ?? 0) * Number(f), 0);
/** Names and notes that do not change the print. */
const NOT_THE_PRINT = /^(different_settings_to_system|inherits_group|filament_ids|filament_settings_id|print_settings_id|printer_settings_id|filename_format|thumbnail_size|.*_notes|filament_colour_type|filament_multi_colour|compatible_.*|print_compatible_printers|upward_compatible_machine|default_.*_profile|filament_vendor)$/;

/** What differs between two sliced projects, and the smallest share of equal lines of a plate. */
function compare(first: Sliced, second: Sliced, random: boolean) {
  const found: string[] = [];
  let least = 1;
  for (const k of new Set([...first.plates.keys(), ...second.plates.keys()])) {
    const a = first.plates.get(k), b = second.plates.get(k), at = first.plates.size > 1 ? `plate ${k}: ` : '';
    if (!a || !b) { found.push(`${at}${a ? 'not in the saved file' : 'only in the saved file'}`); least = 0; continue; }
    const x = facts(a), y = facts(b), say = (what: string, p: string, q: string) => { if (p !== q) found.push(`${at}${what} ${p || 'none'} → ${q || 'none'}`); };
    say('filament (g)', x.weight, y.weight);
    say('layers', String(x.layers.length), String(y.layers.length));
    if (x.layers.length === y.layers.length && x.layers.join() !== y.layers.join()) found.push(`${at}layer heights differ`);
    if (x.changes.join() !== y.changes.join()) found.push(`${at}filament changes ${x.changes.length} (${x.changes.slice(0, 3).join(', ')}) → ${y.changes.length} (${y.changes.slice(0, 3).join(', ')})`);
    say('pauses at', x.pauses.join(', '), y.pauses.join(', '));
    // Bambu Studio moves a second or two between two runs of one and the same file.
    if (Math.abs(seconds(x.time) - seconds(y.time)) > Math.max(2, 0.005 * seconds(x.time))) say('time', x.time, y.time);
    say('printed area (mm)', x.box, y.box);
    say('prints of a part', String(x.parts), String(y.parts));
    for (const f of new Set([...x.used.keys(), ...y.used.keys()])) { const p = x.used.get(f) ?? 0, q = y.used.get(f) ?? 0; if (Math.abs(p - q) > Math.max(1, (random ? 0.05 : 0.002) * p)) found.push(`${at}${f.toLowerCase()} ${p.toFixed(0)} → ${q.toFixed(0)} mm of filament`); }
    for (const key of new Set([...x.config.keys(), ...y.config.keys()])) if (!NOT_THE_PRINT.test(key) && x.config.get(key) !== y.config.get(key)) found.push(`${at}setting ${key}: ${(x.config.get(key) ?? 'none').slice(0, 60)} → ${(y.config.get(key) ?? 'none').slice(0, 60)}`);
    least = Math.min(least, alike(x.lines, y.lines));
  }
  return { found, least };
}

const only = arg('--only')?.split(','), own = arg('--file');
const cases = own ? [{ name: basename(own).replace(/\W+/g, '_'), about: own, bytes: new Uint8Array(readFileSync(own)), code: [] as string[], direct: true, random: false }] : CASES.filter((c) => !only || only.includes(c.name)).map((c) => ({ ...c, bytes: caseFile(c) }));
let differ = 0;
const table: string[] = [];
for (const c of cases) {
  const dir = join(out, c.name);
  mkdirSync(dir, { recursive: true });
  const found: string[] = [];
  const theirs = own || c.direct ? c.bytes : studio(dir, 'made', c.bytes, false).saved;
  if (!theirs) { console.log(`FAIL ${c.name}: Bambu Studio could not read the project`); differ++; continue; }
  const first = studio(dir, 'before', theirs, true);
  let told: string[] = [];
  let second: Sliced | null = null;
  try {
    const { project, found: read } = openWithSettings(theirs, c.code ?? []), saved = (await planFile(project)).save();
    told = [...read.view.left.map((l) => `${l.label}: ${l.text}`), ...saved.issues.map((i) => i.message)];
    second = studio(dir, 'after', saved.bytes, true);
  } catch (e) { found.push(`not saved: ${e instanceof Error ? e.message : String(e)}`); }
  if (first.result?.return_code !== 0) found.push(`the original is not sliced: ${first.result?.error_string}`);
  if (second && second.result?.return_code !== first.result?.return_code) found.push(`the saved one: ${second.result?.error_string}`);
  let least = 1, runs = 1;
  if (second && !found.length) {
    let got = compare(first, second, c.random === true);
    // Bambu Studio does not always slice one file the same way. Only a run of the original that agrees in everything counts.
    while (got.found.length && runs < 4) { const again = compare(studio(dir, 'again', theirs, true), second, c.random === true); runs++; if (!again.found.length) got = again; }
    found.push(...got.found);
    least = got.least;
  }
  if (found.length) differ++;
  table.push(`| ${c.name} | ${c.about} | ${second ? `${(100 * least).toFixed(least > 0.999 && least < 1 ? 2 : 1)} %` : '-'} | ${found.length ? found.slice(0, 40).join('; ') : runs > 1 ? `the same as run ${runs} of the original` : 'the same'} |`);
  console.log(`${found.length ? 'DIFFERS' : 'same   '} ${c.name} (${c.about}), ${(100 * least).toFixed(2)} % of the lines${runs > 1 && !found.length ? `, as run ${runs} of the original` : ''}`);
  for (const f of found) console.log(`    ${f}`);
  if (process.argv.includes('--told')) for (const t of told) console.log(`      told: ${t}`);
}
writeFileSync(join(out, 'table.md'), `| Project | What it holds | Same lines of G-code | What differs |\n|---|---|---|---|\n${table.join('\n')}\n`);
console.log(differ ? `${differ} of ${cases.length} differ` : `all ${cases.length} are the same print`);
process.exit(differ ? 1 : 0);
