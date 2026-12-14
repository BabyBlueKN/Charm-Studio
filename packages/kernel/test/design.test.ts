/**
 * Schema 14 designs build into exact stamps with a height per artwork piece (cookie production
 * plan P1 item 9). Heights are measured on the OCCT B-rep, never on a display mesh.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { getOC, makeBox, type Shape3D } from 'replicad';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defaultContourOptions, designArtwork, difference, importSvgArtwork, totalArea } from '@charm-studio/contours';
import { commands, createProject, designFromOutlines, DocumentStore, validateDesign, type CookieDesign, type StampNode } from '@charm-studio/document';
import { buildStampNode, buildCutterNode } from '../src/occt/stampNodes';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

const sqC = (id: string, cx: number, cy: number, h: number, cw = true) => {
  const pts: [number, number][] = [[cx - h, cy - h], [cx + h, cy - h], [cx + h, cy + h], [cx - h, cy + h]];
  return { id, segments: (cw ? pts : [...pts].reverse()).map((start, i) => ({ id: `${id}${i}`, start })) };
};

/** Readable coordinates: buttons upper left/right, a pouch line below, all inside a frame. */
function design(): CookieDesign {
  return {
    version: 1,
    treatments: [
      { id: 'outline', mode: 'raised', heightMm: 4, draftDeg: 5, crownMm: 0.5 },
      { id: 'button', mode: 'raised', heightMm: 2.5, draftDeg: 5, crownMm: 0.5 },
      { id: 'hollow', mode: 'hollow', heightMm: 2.5, draftDeg: 5, crownMm: 0.8 },
      { id: 'line', mode: 'raised', heightMm: 1.5, draftDeg: 5, crownMm: 0.5 },
    ],
    entities: [
      { id: 'frame', treatmentId: 'outline', outer: sqC('fo', 0, 0, 25), holes: [sqC('fh', 0, 0, 23, false)] },
      { id: 'b1', treatmentId: 'button', outer: sqC('b1o', -8, 8, 2), holes: [] },
      { id: 'b2', treatmentId: 'hollow', outer: sqC('b2o', 8, 8, 3), holes: [] },
      { id: 'pouch', kind: 'stroke', treatmentId: 'line', widthMm: 1.2, cap: 'round', path: { id: 'pp', closed: false, points: [{ id: 'q0', at: [-10, -8] }, { id: 'q1', at: [10, -8] }] } },
    ],
  };
}

const valid = (s: Shape3D) => {
  const c = new (getOC().BRepCheck_Analyzer)(s.wrapped as never, true, false, false);
  const ok = c.IsValid();
  c.delete();
  return ok;
};

/** Highest point of the solid inside a 0.4 mm column at stamp (x, y). */
function topAt(shape: Shape3D, x: number, y: number): number {
  const col = makeBox([x - 0.2, y - 0.2, -1], [x + 0.2, y + 0.2, 40]);
  const cut = shape.intersect(col);
  return cut.boundingBox.bounds[1][2];
}

function build() {
  const s = new DocumentStore(createProject());
  const base = { detail: [{ outer: [[-25, -25], [25, -25], [25, 25], [-25, 25]] as [number, number][], holes: [] }], silhouette: [{ outer: [[-25, -25], [25, -25], [25, 25], [-25, 25]] as [number, number][], holes: [] }], source: null };
  const ids = commands.addCookieSet(s, { name: 'Suit', artwork: base, handle: false });
  const d = design();
  const gen = designArtwork(d);
  expect(gen.issues.filter((i) => i.severity === 'error')).toEqual([]);
  expect(commands.setStampDesign(s, ids.stampId, d, { generated: gen })).toEqual([]);
  return { s, ids, gen };
}

describe('stamps built from a design', () => {
  it('flattens regions, strokes and hollow rims with one height per piece', () => {
    const gen = designArtwork(design());
    expect(gen.detailHeights.slice().sort()).toEqual([1.5, 2.5, 2.5, 4]);
    // The hollow button is a rim: its region has one hole, 0.8 mm inside a 6 mm square.
    const rim = gen.detail[gen.entityOf.indexOf('b2')]!;
    expect(rim.holes).toHaveLength(1);
    const xs = rim.holes[0]!.map((p) => p[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(6 - 2 * 0.8, 3);
    // The silhouette is the frame's outer square, holes filled.
    expect(gen.silhouette).toHaveLength(1);
    expect(gen.silhouette[0]!.holes).toHaveLength(0);
  });

  it('measures each piece at its own height on the exact solid', () => {
    const { s, ids } = build();
    const n = s.project.nodes[ids.stampId] as StampNode;
    const B = n.settings.backingMm;
    const r = buildStampNode(n);
    const shape = (r.shape ?? r.makeShape!()) as Shape3D;
    expect(valid(shape)).toBe(true);
    expect(shape.boundingBox.bounds[1][2]).toBeCloseTo(B + 4, 6);
    // Stamp coordinates are mirrored in X (the imprint reads correctly).
    expect(topAt(shape, -24, 0)).toBeCloseTo(B + 4, 6); // frame wall
    expect(topAt(shape, 8, 8)).toBeCloseTo(B + 2.5, 6); // solid button (readable x = -8)
    expect(topAt(shape, -8 - 2.6, 8)).toBeCloseTo(B + 2.5, 6); // hollow button rim
    expect(topAt(shape, -8, 8)).toBeCloseTo(B, 6); // hollow button centre: backing only
    expect(topAt(shape, 0, -8)).toBeCloseTo(B + 1.5, 6); // pouch line
    expect(topAt(shape, 0, 0)).toBeCloseTo(B, 6); // open backing
  });

  it('fits the cutter to the backing that the tallest piece needs', () => {
    const { s, ids } = build();
    const cutter = s.project.nodes[ids.cutterId!]!;
    if (cutter.kind !== 'cutter') throw new Error('no cutter');
    const r = buildCutterNode(cutter, s.project.nodes);
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(r.info.clearanceMm).toBeGreaterThan(0);
  });

  it('refuses overlapping pieces of different heights instead of merging them', () => {
    const d = design();
    const b1 = d.entities[1]!;
    if (b1.kind === 'stroke') throw new Error('unexpected');
    b1.outer = sqC('b1o', 0, -8, 2); // now sits on the 1.5 mm pouch line
    const gen = designArtwork(d);
    const s = new DocumentStore(createProject());
    const base = { detail: gen.detail, silhouette: gen.silhouette, source: null };
    const ids = commands.addCookieSet(s, { name: 'Clash', artwork: base, cutter: false, handle: false });
    commands.setStampDesign(s, ids.stampId, d, { generated: gen });
    expect(() => buildStampNode(s.project.nodes[ids.stampId] as StampNode)).toThrow(/different heights \(2\.5 and 1\.5 mm|different heights \(1\.5 and 2\.5 mm/);
    // The message says where, in readable (unmirrored) design coordinates: the button on the pouch line.
    expect(() => buildStampNode(s.project.nodes[ids.stampId] as StampNode)).toThrow(/overlap near \(-?0\.0, -8\.0\) mm/);
  });
});

describe('converting imported artwork into a design', () => {
  it('turns every traced teddy region into its own piece and regenerates the same artwork', () => {
    const svg = readFileSync(fileURLToPath(new URL('../../../fixtures/artwork/teddy-bear.svg', import.meta.url)), 'utf8');
    const art = importSvgArtwork(svg, defaultContourOptions());
    const d = designFromOutlines(art.detail, { heightMm: 3, draftDeg: 5, crownMm: 0.5, origin: 'svg', silhouette: art.silhouette });
    expect(validateDesign(d)).toEqual([]);
    expect(d.entities).toHaveLength(art.detail.length);
    expect(new Set(d.entities.map((e) => e.id)).size).toBe(art.detail.length);
    const gen = designArtwork(d);
    expect(gen.issues.filter((i) => i.severity === 'error')).toEqual([]);
    // Same material within float noise: symmetric difference area is effectively zero.
    const a = totalArea(art.detail);
    const diff = totalArea(difference(gen.detail, art.detail)) + totalArea(difference(art.detail, gen.detail));
    expect(diff / a).toBeLessThan(1e-6);
    expect(gen.detailHeights.every((h) => h === 3)).toBe(true);
    // The cookie keeps its outline: same silhouette, so the backing and cutter keep their size.
    const sa = totalArea(art.silhouette);
    const sdiff = totalArea(difference(gen.silhouette, art.silhouette)) + totalArea(difference(art.silhouette, gen.silhouette));
    expect(sdiff / sa).toBeLessThan(1e-6);
  });
});
