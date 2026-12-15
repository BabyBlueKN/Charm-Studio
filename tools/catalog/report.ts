/**
 * Where every vendor's settings come from, as a table:
 *
 *   node --import tsx tools/catalog/report.ts ["Bambu Lab A1 0.4 nozzle"]
 *
 * Without a printer preset it counts products by the sources they use on any printer.
 */
import { bambuCatalog } from '../../packages/catalog/src/bambu';
import { vendorData } from '../../packages/catalog/src/vendorData';
import { mergeVendors } from '../../packages/catalog/src/vendors';
import { presetFor } from '../../packages/catalog/src/catalog';
import type { SettingsKind } from '../../packages/catalog/src/types';

const machine = process.argv[2];
const t0 = performance.now();
const cat = mergeVendors(bambuCatalog, vendorData);
const ms = performance.now() - t0;
const KINDS: SettingsKind[] = ['studio', 'vendor', 'named', 'orca', 'generic'];
console.log(`| Brand | Products | Colours | ${KINDS.join(' | ')} | none |`);
console.log(`|---|---|---|${KINDS.map(() => '---').join('|')}|---|`);
for (const b of vendorData.brands) {
  const list = cat.filaments.filter((f) => f.vendorData?.brand === b.id);
  const kinds = list.map((f) => new Set(machine ? [presetFor(f, machine)?.settings?.kind] : f.presets.map((p) => p.settings!.kind)));
  console.log(`| ${b.name} | ${list.length} | ${list.reduce((n, f) => n + f.colours.length, 0)} | ${KINDS.map((k) => kinds.filter((s) => s.has(k)).length).join(' | ')} | ${list.filter((f) => (machine ? !presetFor(f, machine) : f.presets.length === 0)).length} |`);
}
const own = cat.filaments.filter((f) => !f.vendorData);
console.log(`| Bambu Lab | ${own.length} | ${own.reduce((n, f) => n + f.colours.length, 0)} | ${machine ? own.filter((f) => presetFor(f, machine)).length : own.length} | - | - | - | - | ${machine ? own.filter((f) => !presetFor(f, machine)).length : 0} |`);
console.log(`merged in ${ms.toFixed(0)} ms`);
for (const f of cat.filaments) if (f.vendorData && f.presets.length === 0) console.log(`no settings: ${f.name} (${f.type}): ${f.vendorData.noSettings}`);
