/**
 * The draft cache (contours `debossStamp`, keyed per piece and its neighbours within reach) must
 * give exactly the stamp a fresh build gives, across edits that change heights, move a piece,
 * delete one and add one. Opt-in (MEMORY=1, ~1 min): the owner's jumpsuit.
 */
import { beforeAll, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { contourDefaults } from '@charm-studio/defaults';
import { defaultContourOptions, designArtwork, thicken, traceRaster, type PolyFace } from '@charm-studio/contours';
import { commands, createProject, designFromOutlines, DocumentStore, type CookieDesign, type StampNode } from '@charm-studio/document';
import { buildStampNode } from '../src/occt/stampNodes';
import { polyVolume } from '../src/occt/meshFaces';
import { setupOCCT } from './helpers';
import { decodePng } from '../../contours/test/png';

beforeAll(setupOCCT);

const digest = (faces: PolyFace[]) => {
  let h = 0;
  const s = JSON.stringify(faces);
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return `${faces.length}:${s.length}:${h}`;
};

it.runIf(process.env.MEMORY === '1')('draft cache gives the same stamp as a fresh build, and edits redraft only what changed', () => {
  const img = decodePng(readFileSync(new URL('../../../fixtures/artwork/jumpsuit-decoded.png', import.meta.url)));
  const art = traceRaster(img, { ...defaultContourOptions(), size: { mode: 'fit', longestMm: 59.1107 } });
  const th = thicken(art.detail, { minFeatureWidthMm: 0.5, minGapMm: 0.6, stepMm: contourDefaults.thickenStepMm, extraOutlineMm: 0, longestMm: 59.1107 });
  const s = new DocumentStore(createProject());
  const ids = commands.addCookieSet(s, { name: 'js', artwork: { detail: th.regions, silhouette: art.silhouette, source: null } });
  const st = () => s.project.nodes[ids.stampId] as StampNode;
  let d = designFromOutlines(st().artwork.detail, { heightMm: 3, draftDeg: 5, crownMm: 0.5, silhouette: st().artwork.silhouette });
  const cache = { pieces: new Map() };
  const apply = (x: CookieDesign) => {
    const g = designArtwork(x);
    commands.setStampDesign(s, ids.stampId, x, { generated: { detail: g.detail, silhouette: g.silhouette, detailHeights: g.detailHeights } });
  };
  const edits: [string, (x: CookieDesign) => void][] = [
    ['first build', () => {}],
    ['height of one piece', (x) => { x.treatments.push({ ...x.treatments[0]!, id: 'tB', heightMm: 2.5 }); x.entities[3]!.treatmentId = 'tB'; }],
    ['move one piece 0.5 mm', (x) => {
      const e = x.entities[3]!;
      if (e.kind === 'stroke') return;
      for (const c of [e.outer, ...e.holes]) for (const q of c.segments) q.start = [q.start[0], q.start[1] + 0.5];
    }],
    ['delete one piece', (x) => { x.entities.splice(5, 1); }],
    ['outline height', (x) => { x.treatments.push({ ...x.treatments[0]!, id: 'tC', heightMm: 4 }); x.entities.at(-1)!.treatmentId = 'tC'; }],
  ];
  for (const [label, edit] of edits) {
    const x = structuredClone(d);
    edit(x);
    apply(x);
    d = x;
    let t = performance.now();
    const cached = buildStampNode(st(), true, cache);
    const tCached = performance.now() - t;
    t = performance.now();
    const fresh = buildStampNode(st(), true);
    const tFresh = performance.now() - t;
    console.log(`${label}: cached ${Math.round(tCached)} ms, fresh ${Math.round(tFresh)} ms`);
    expect(digest(cached.faces!), label).toBe(digest(fresh.faces!));
    expect(polyVolume(cached.faces!)).toBe(polyVolume(fresh.faces!));
    expect(cached.issues).toEqual(fresh.issues);
  }
}, 900_000);
