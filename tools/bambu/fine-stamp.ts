/**
 * Write a real stamp for the X2D two-nozzle slicer (0.2 mm details on a 0.4 mm backing), built by the
 * same kernel and export code as the app. Slicing it is a separate step with the owner's slicer.
 *
 *   node --import tsx tools/bambu/fine-stamp.ts <artwork.svg> <output.3mf>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { defaultContourOptions, importSvgArtwork, thicken } from '@charm-studio/contours';
import { commands, createProject, DocumentStore } from '@charm-studio/document';
import { Evaluator, initOCCT } from '@charm-studio/kernel';
import { buildFineStampProject, stampsOf, type PartMesh } from '@charm-studio/bambu3mf';

const [svg, out] = process.argv.slice(2);
if (!svg || !out) throw new Error('Usage: fine-stamp.ts <artwork.svg> <output.3mf>');
await initOCCT(createRequire(import.meta.url).resolve('replicad-opencascadejs/wasm'));
const ev = new Evaluator();
const art = importSvgArtwork(readFileSync(svg, 'utf8'), defaultContourOptions());
const thick = thicken(art.detail, { minFeatureWidthMm: 1, minGapMm: 0.6, stepMm: 0.05, longestMm: 65 });
const store = new DocumentStore(createProject('Fine stamp'));
commands.addCookieSet(store, { name: 'Fine', artwork: { detail: thick.regions, silhouette: art.silhouette, source: null } });
const p = store.project;
const r = await ev.evaluate({ generation: 1, nodes: p.nodes, rootIds: p.rootIds, quality: 'quality', knownMeshKeys: [] });
for (const q of r.results) if (q.error) throw new Error(`${p.nodes[q.id]?.name}: ${q.error}`);
const meshes = new Map<string, PartMesh>();
for (const id of stampsOf(p)) {
  const [m] = await ev.exportMeshes({ nodes: p.nodes, rootIds: p.rootIds, only: [id] });
  meshes.set(id, m!);
}
const built = buildFineStampProject({ project: p, catalog: bambuCatalog, presets: bambuPresets, meshes });
for (const i of built.issues) console.log(`${i.severity}: ${i.message}`);
if (!built.ok) process.exit(1);
writeFileSync(out, built.bytes);
console.log(JSON.stringify(built.summary));
