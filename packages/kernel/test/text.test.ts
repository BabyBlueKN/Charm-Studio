/** Phase 4: text stamps (Bút Lụa) with every backing shape, and extruded text, as exact solids. */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultCutterSettings, commands, createProject, defaultBackingSettings, defaultTextSpec, DocumentStore, type BackingSettings } from '@charm-studio/document';
import { loadFont, textArtwork } from '@charm-studio/typography';
import { Evaluator } from '../src/occt/evaluator';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);
const butLua = loadFont(new Uint8Array(readFileSync('apps/web/public/fonts/but-lua/ButLua-Regular.ttf')));
let gen = 0;
async function evaluate(s: DocumentStore) {
  return new Evaluator().evaluate({ generation: ++gen, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'performance', knownMeshKeys: [] });
}
function textStamp(content: string, backing: Partial<BackingSettings>, standard: 'R23.3-P1' | 'V6.1' | 'V7' | 'V7.1' = 'R23.3-P1') {
  const text = defaultTextSpec(content);
  const art = textArtwork(butLua, text);
  const s = new DocumentStore(createProject());
  const ids = commands.addCookieSet(s, { standard, cutterSettings: defaultCutterSettings(), name: content, artwork: { detail: art.regions, silhouette: art.regions, source: null, text }, backing: { ...defaultBackingSettings(), ...backing } });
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
    expect(cutter!.bounds!.max[2] - cutter!.bounds!.min[2]).toBeCloseTo(17, 6);
    expect(handle!.error).toBeUndefined();
  }, 300_000);

  // V6.0 could not mount on script text (no room for Ø34 on the auto backing). V6.1 and V7 grow the
  // backing for their mount, so new text sets build with their handle.
  it('"Bánh quy" builds with the default V7.1 WedgeLock and with V6.1 on a backing grown for the mount', async () => {
    for (const [shape, standard] of [['auto', 'V7.1'], ['pill', 'V7.1'], ['auto', 'V6.1']] as const) {
      const { s, ids } = textStamp('Bánh quy', { shape }, standard);
      const r = await evaluate(s);
      for (const x of r.results) expect(x.error, `${shape} ${x.id}`).toBeUndefined();
      const st = r.results.find((x) => x.id === ids.stampId)!;
      expect(st.info!.recessX, shape).toBeDefined();
      expect(st.info!.minRemainingMm, shape).toBe(1.5);
    }
  }, 300_000);

  // Regression (2026-12-11, owner report): "Kayden" and "Jayden" never finished (over a minute, then
  // a timeout) while "Bánh quy" took a second; neighbouring script letters sent drafting into a
  // pathological case. Each now builds in about 1.5 s in Node.
  it('"Kayden" and "Jayden" build quickly on the pill and the automatic backing, with the recess', async () => {
    for (const name of ['Kayden', 'Jayden']) {
      for (const shape of ['pill', 'auto'] as const) {
        const { s, ids } = textStamp(name, { shape });
        const t0 = performance.now();
        const r = await evaluate(s);
        const ms = performance.now() - t0;
        const st = r.results.find((x) => x.id === ids.stampId)!;
        expect(st.error, `${name} ${shape}`).toBeUndefined();
        expect(st.info!.recessX, `${name} ${shape}`).toBeDefined();
        expect(r.results.find((x) => x.id === ids.cutterId)!.error).toBeUndefined();
        expect(ms, `${name} ${shape}`).toBeLessThan(15_000);
      }
    }
  }, 120_000);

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

describe('faceted parts build their exact solid only when needed (1.1.1 text-stamp timeouts)', () => {
  it('a long script name evaluates from its planar faces; measuring builds the same solid', async () => {
    const { s, ids } = textStamp('Happy Birthday Emma', {});
    const ev = new Evaluator();
    const req = () => ({ generation: ++gen, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'quality' as const, knownMeshKeys: [] });
    const r = await ev.evaluate(req());
    for (const x of r.results) expect(x.error, x.id).toBeUndefined();
    const st = r.results.find((x) => x.id === ids.stampId)!;
    expect(st.mesh).toBeDefined();
    // Not built yet: evaluation needs only the faces (display mesh, exact volume and bounds).
    const entries = [...(ev as unknown as { shapes: { map: Map<string, { lazy?: { built: unknown } }> } }).shapes.map.values()];
    const lazy = entries.filter((e) => e.lazy);
    expect(lazy.length).toBe(2); // stamp and cutter
    for (const e of lazy) expect(e.lazy!.built).toBeNull();
    // The exact solid, built on demand, has exactly the volume computed from the faces.
    const props = await ev.properties({ nodes: s.project.nodes, rootIds: s.project.rootIds, ids: [ids.stampId] });
    expect(props.objects[0]!.volume).toBeCloseTo(st.volume!, 3);
    // Rotated a quarter turn, the bounds from the transformed faces swap width and depth.
    const w = st.bounds!.max[0] - st.bounds!.min[0], d = st.bounds!.max[1] - st.bounds!.min[1];
    commands.setTransform(s, ids.stampId, { rotation: [0, 0, 90] });
    const r2 = await ev.evaluate(req());
    const b = r2.results.find((x) => x.id === ids.stampId)!.bounds!;
    expect(b.max[0] - b.min[0]).toBeCloseTo(d, 6);
    expect(b.max[1] - b.min[1]).toBeCloseTo(w, 6);
  }, 300_000);
});
