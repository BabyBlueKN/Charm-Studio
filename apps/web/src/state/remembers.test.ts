/** What a design remembers (its drawing, and what Ungroup took apart) changes nothing about the finished files. */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { beforeAll, expect, it } from 'vitest';
import { geometryPackage } from '@charm-studio/bambu3mf';
import { breakLines, designArtwork, strokePolylines } from '@charm-studio/contours';
import { commands, createProject, designFromOutlines, DocumentStore, outlinesMark, parseProject, serializeProject, type Project, type StampArtwork } from '@charm-studio/document';
import { Evaluator, initOCCT } from '@charm-studio/kernel';
import { takeApart } from './lineGroups';

beforeAll(() => initOCCT(createRequire(import.meta.resolve('@charm-studio/kernel')).resolve('replicad-opencascadejs/wasm')));

/** A cookie made of two lines that meet, taken apart, which remembers a drawing too. */
function design(): Project {
  const old = parseProject(readFileSync('fixtures/designs/schema-28.wcad', 'utf8')), { sketch } = Object.values(old.nodes).find((n) => n.kind === 'sketch')!;
  const s = new DocumentStore(createProject()), d = designFromOutlines(strokePolylines([[[-8, 0], [8, 0]], [[0, 0], [0, -9]]], 1.2, [false, false], 'round', 'round'), { heightMm: 3, draftDeg: 5, crownMm: 0.5 });
  const made = (): StampArtwork => { const { detail, silhouette, detailHeights } = designArtwork(d); return { detail, silhouette, source: null, text: null, detailHeights }; };
  const e = d.entities[0]!, whole = made();
  takeApart(d, [e.id], new Map([[e.id, breakLines(whole.detail[0]!)]]));
  const artwork = made();
  const { stampId } = commands.addCookieSet(s, { name: 'Lines', handle: true, artwork: { ...artwork, drawing: { sketch, made: outlinesMark(artwork) } } });
  expect(commands.setStampDesign(s, stampId, d, { generated: { detail: artwork.detail, silhouette: artwork.silhouette, detailHeights: artwork.detailHeights! } })).toEqual([]);
  return s.project;
}

/** Everything in the 3MF files, without the time of day the zip notes. */
async function printed(p: Project): Promise<Map<string, string>> {
  const meshes = await new Evaluator().exportMeshes({ nodes: p.nodes, rootIds: p.rootIds });
  const out = new Map<string, string>();
  for (const [name, file] of Object.entries(unzipSync(geometryPackage(p, meshes.map((m) => [m.id, m]))))) {
    if (!name.endsWith('.3mf')) continue;
    for (const [part, bytes] of Object.entries(unzipSync(file))) out.set(`${name}/${part}`, Buffer.from(bytes).toString('base64'));
  }
  return out;
}

it('the 3MF of a design that remembers is the same, byte for byte, as of one that does not', async () => {
  const p = parseProject(serializeProject(design())), bare = structuredClone(p);
  let drawings = 0, taken = 0;
  for (const n of Object.values(bare.nodes)) {
    if (n.kind !== 'stamp') continue;
    if (n.artwork.drawing) { drawings++; delete n.artwork.drawing; }
    if (n.artwork.design?.ungrouped) { taken++; delete n.artwork.design.ungrouped; }
  }
  expect([drawings, taken]).toEqual([1, 1]);
  expect(JSON.parse(serializeProject(p))).toMatchObject({ schemaVersion: 29 });
  expect(JSON.parse(serializeProject(bare))).toMatchObject({ schemaVersion: 28 });
  const a = await printed(p), b = await printed(bare);
  expect(a.size).toBeGreaterThan(3);
  expect([...a.keys()]).toEqual([...b.keys()]);
  for (const [k, v] of a) expect(v === b.get(k), k).toBe(true);
}, 300_000);
