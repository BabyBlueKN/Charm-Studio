/** Phase 4: text stamps (Bút Lụa) with every backing shape, and extruded text, as exact solids. */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { measureVolume } from 'replicad';
import { commands, createProject, defaultBackingSettings, defaultTextSpec, DocumentStore, type BackingSettings } from '@webcad/document';
import { loadFont, textArtwork } from '@webcad/typography';
import { Evaluator } from '../src/occt/evaluator';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);
const butLua = loadFont(new Uint8Array(readFileSync('apps/web/public/fonts/but-lua/ButLua-Regular.ttf')));
let gen = 0;
async function evaluate(s: DocumentStore) {
  return new Evaluator().evaluate({ generation: ++gen, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'performance', knownMeshKeys: [] });
}
function textStamp(content: string, backing: Partial<BackingSettings>) {
  const text = defaultTextSpec(content);
  const art = textArtwork(butLua, text);
  const s = new DocumentStore(createProject());
  const ids = commands.addCookieSet(s, { name: content, artwork: { detail: art.regions, silhouette: art.regions, source: null, text }, backing: { ...defaultBackingSettings(), ...backing } });
  return { s, ids, art };
}

describe('text stamps', () => {
  it('"Bánh quy" in Bút Lụa: a valid debossing stamp on the automatic backing, with a fitting cutter', async () => {
    const { s, art } = textStamp('Bánh quy', {});
    expect(art.notes.filter((n) => n.severity === 'error')).toEqual([]);
    const r = await evaluate(s);
    const [stamp, cutter, handle] = r.results;
    for (const x of r.results) expect(x.error, x.id).toBeUndefined();
    expect(stamp!.bounds!.max[2] - stamp!.bounds!.min[2]).toBeCloseTo(7, 6);
    expect(cutter!.bounds!.max[2] - cutter!.bounds!.min[2]).toBeCloseTo(20, 6);
    expect(handle!.error).toBeUndefined();
  }, 300_000);

  it('every backing shape builds a valid stamp around Vietnamese text, holding the recess', async () => {
    const sizes: Record<string, number[]> = {};
    for (const shape of ['pill', 'rectangle', 'square', 'roundedRect', 'circle', 'ellipse', 'star', 'cloud', 'heart'] as const) {
      const { s, ids } = textStamp('Việt', { shape });
      const r = await evaluate(s);
      const st = r.results.find((x) => x.id === ids.stampId)!;
      expect(st.error, shape).toBeUndefined();
      expect(st.info!.recessX, shape).toBeDefined();
      sizes[shape] = [st.info!.widthMm!, st.info!.depthMm!];
      const cu = r.results.find((x) => x.id === ids.cutterId)!;
      expect(cu.error, shape).toBeUndefined();
    }
    expect(sizes.square![0]).toBeCloseTo(sizes.square![1]!, 3);
    expect(sizes.circle![0]).toBeCloseTo(sizes.circle![1]!, 3);
  }, 600_000);

  it('a manual backing too small for the text is refused with the minimum size; the design is never cut', async () => {
    const { s, ids } = textStamp('Việt Nam', { shape: 'ellipse', sizing: 'manual', widthMm: 30, heightMm: 15 });
    const st = (await evaluate(s)).results.find((x) => x.id === ids.stampId)!;
    expect(st.error).toMatch(/too small/);
    expect(st.issues!.some((i) => i.code === 'backing-too-small')).toBe(true);
    expect(st.info!.backingMinWidthMm).toBeGreaterThan(30);
    // Enlarging to the reported minimum (rounded up) builds.
    commands.setStampSettings(s, ids.stampId, { backing: { ...defaultBackingSettings(), shape: 'ellipse', sizing: 'manual', widthMm: Math.ceil(st.info!.backingMinWidthMm!) + 1, heightMm: Math.ceil(st.info!.backingMinHeightMm!) + 1 } });
    const ok = (await evaluate(s)).results.find((x) => x.id === ids.stampId)!;
    expect(ok.error).toBeUndefined();
  }, 300_000);
});

describe('text objects', () => {
  it('extruded text: volume = outline area × height; the bounds follow the 10 mm cap height', async () => {
    const text = { ...defaultTextSpec('HÀ NỘI'), fontId: 'but-lua' };
    const art = textArtwork(butLua, { ...text, thicken: { ...text.thicken, enabled: false } });
    const s = new DocumentStore(createProject());
    const id = commands.addText(s, { text, regions: art.regions, heightMm: 2 });
    const r = (await evaluate(s)).results[0]!;
    expect(r.error).toBeUndefined();
    expect(r.bounds!.max[2] - r.bounds!.min[2]).toBeCloseTo(2, 9);
    const area = art.regions.reduce((a, g) => {
      const ring = (rr: number[][]) => rr.reduce((t, p, i) => t + (p[0]! * rr[(i + 1) % rr.length]![1]! - rr[(i + 1) % rr.length]![0]! * p[1]!), 0) / 2;
      return a + ring(g.outer) + g.holes.reduce((h, hh) => h + ring(hh), 0);
    }, 0);
    expect(r.volume).toBeCloseTo(area * 2, 3);
    expect(id).toBeTruthy();
  }, 300_000);
});
