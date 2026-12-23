import { describe, expect, it } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { makeSetup, printerById } from '@charm-studio/catalog';
import { defaultCutterSettings, commands, createProject, DocumentStore, type Project } from '@charm-studio/document';
import { rect } from '@charm-studio/contours';
import { featuresOf, planPrint, type ObjectFeatures, type PlanObject } from '../src';

const a1 = printerById(cat, 'N2S')!;
const x2d = printerById(cat, 'N6')!;

function cookieSet(mode: 'deboss' | 'emboss' = 'deboss') {
  const s = new DocumentStore(createProject('t'));
  const ids = commands.addCookieSet(s, { standard: 'R23.3-P1', cutterSettings: defaultCutterSettings(), name: 'Set', mode, artwork: { detail: [rect(-5, -5, 5, 5)], silhouette: [rect(-20, -20, 20, 20)], source: null } });
  return { s, ids };
}
const heightOf = (p: Project, id: string): number => {
  const n = p.nodes[id]!;
  if (n.kind === 'stamp') return n.settings.mode === 'deboss' ? n.settings.backingMm + n.settings.detailMm : n.settings.backingMm;
  if (n.kind === 'cutter') return n.settings.heightMm;
  if (n.kind === 'handle') return 30;
  return 10;
};
const feats = (p: Project): ObjectFeatures[] => p.rootIds.map((id) => featuresOf(p, p.nodes[id]!, heightOf(p, id)));
const zones = (f: ObjectFeatures) => f.regions.map((r) => [r.kind, r.cls, +r.minZ.toFixed(4), +r.maxZ.toFixed(4)]);

describe('feature regions', () => {
  it('keeps the upright V7 and V6 bases dimensional and identifies the print hold', () => {
    const s = new DocumentStore(createProject());
    commands.addCookieSet(s, { name: 'V6', artwork: { detail: [rect(-5,-5,5,5)], silhouette: [rect(-20,-20,20,20)], source: null } });
    const [stamp,,handle] = feats(s.project);
    expect(zones(stamp!)[0]).toEqual(['handle-recess','dimensional',0,2.5]);
    // Fine layers only for the part inside the stamp (owner, 2026-12-16): the V7.1 handle has print settings of its own.
    expect(zones(handle!)[0]).toEqual(['handle-base','precision',0,2.12]);
    expect(zones(handle!)[1]!.slice(0, 3)).toEqual(['handle','structural',2.12]);
    expect(handle!.note).toBeNull();
    const old = new DocumentStore(createProject());
    commands.addCookieSet(old, { name: 'V6.0', standard: 'V6.0', artwork: { detail: [rect(-5,-5,5,5)], silhouette: [rect(-20,-20,20,20)], source: null } });
    expect(zones(feats(old.project)[2]!)[0]).toEqual(['handle-base','dimensional',0,5.98]);
    const v61 = new DocumentStore(createProject());
    commands.addCookieSet(v61, { name: 'V6.1', standard: 'V6.1', artwork: { detail: [rect(-5,-5,5,5)], silhouette: [rect(-20,-20,20,20)], source: null } });
    expect(zones(feats(v61.project)[2]!)[0]).toEqual(['handle-base','dimensional',0,5.66]);
  });
  it('splits a debossing stamp at the recess, the transition and the detail, from its own settings', () => {
    const { s, ids } = cookieSet();
    const [stamp, cutter, handle] = feats(s.project);
    expect(zones(stamp!)).toEqual([
      ['handle-recess', 'dimensional', 0, 2],
      ['stamp-backing', 'structural', 2, 3.8],
      ['backing-transition', 'precision', 3.8, 4],
      ['raised-detail', 'precision', 4, 7],
    ]);
    // The final 5 mm of an R23.5 cutter use the precision zone.
    expect(zones(cutter!)).toEqual([
      ['cutter-lip', 'structural', 0, 4],
      ['cutter-wall', 'structural', 4, 12],
      ['cutter-blade', 'precision', 12, 17],
    ]);
    // The V3 fin handle prints on its side: one dimensional region (its height is the base length).
    expect(zones(handle!)).toEqual([['handle', 'dimensional', 0, 30]]);
    // A 1.0 knob stands on its base.
    commands.setHandleSettings(s, ids.handleId!, { style: 'knob' });
    expect(zones(feats(s.project)[2]!)).toEqual([
      ['handle-base', 'dimensional', 0, 1.9],
      ['handle', 'structural', 1.9, 30],
    ]);
    commands.setHandleSettings(s, ids.handleId!, { style: 'fin' });
    // Non-default sizes move every boundary.
    commands.setStampSettings(s, ids.stampId, { backingMm: 5, detailMm: 2.5 });
    expect(zones(feats(s.project)[0]!)).toEqual([
      ['handle-recess', 'dimensional', 0, 2],
      ['stamp-backing', 'structural', 2, 4.8],
      ['backing-transition', 'precision', 4.8, 5],
      ['raised-detail', 'precision', 5, 7.5],
    ]);
  });

  it('splits an embossing stamp at the engraving floor', () => {
    const { s } = cookieSet('emboss');
    expect(zones(feats(s.project)[0]!)).toEqual([
      ['handle-recess', 'dimensional', 0, 2],
      ['stamp-backing', 'structural', 2, 3.3],
      ['backing-transition', 'precision', 3.3, 3.5],
      ['engraved-detail', 'precision', 3.5, 6.5],
    ]);
  });

  it('gives a stamp turned on its side no ranges, and says why', () => {
    const { s, ids } = cookieSet();
    commands.setTransform(s, ids.stampId, { ...s.project.nodes[ids.stampId]!.transform, rotation: [90, 0, 0] });
    const f = feats(s.project)[0]!;
    expect(f.regions).toHaveLength(1);
    expect(f.note).toMatch(/printing orientation/);
  });
});

describe('strategies', () => {
  const A1 = makeSetup(a1, 0.2);

  it('Intelligent on the A1 0.2: fast structural layers, fine detail layers, boundaries exactly on the geometry', () => {
    const { s } = cookieSet();
    const r = planPrint(cat, A1, feats(s.project), 'intelligent');
    if (!r.ok) throw new Error(r.error);
    const p = r.plan;
    expect(p.process.name).toBe('0.12mm Draft @BBL A1 0.2 nozzle');
    expect(p.precision.name).toBe('0.06mm High Quality @BBL A1 0.2 nozzle');
    const stamp = p.objects[0]!;
    expect(stamp.ranges.map((x) => [x.kind, x.minZ, x.maxZ])).toEqual([
      ['handle-recess', 0, 2],
      ['stamp-backing', 2, 3.8],
      ['backing-transition', 3.8, 4],
      ['raised-detail', 4, 7],
    ]);
    for (const x of stamp.ranges) expect(x.layerHeightMm).toBeLessThanOrEqual(x.cls === 'precision' ? 0.06 : 0.12);
    // First layer 0.1 mm, then whole layers to each boundary.
    const first = 0.1;
    let z = first;
    for (const x of stamp.ranges) {
      z = (x.minZ === 0 ? first : z) + x.layers * x.layerHeightMm;
      expect(Math.abs(z - x.maxZ)).toBeLessThan(1e-7);
    }
    const detail = stamp.ranges.find((x) => x.kind === 'raised-detail')!;
    expect(detail.settings).toMatchObject({ layer_height: '0.06', outer_wall_speed: ['60'] });
    expect(stamp.ranges.find((x) => x.kind === 'stamp-backing')!.settings).toEqual({ layer_height: '0.12' }); // 1.8 mm of backing above the 2.0 mm socket: 15 layers
    expect(stamp.settings.slice_closing_radius).toBe('0.01');
    // Handle: no detail, so no slice-closing change.
    expect(p.objects[2]!.settings.slice_closing_radius).toBeUndefined();
    expect(p.nozzle).toBeNull();
  });

  it('follows changed geometry and printer (X2D 0.4: 0.24 / 0.12 mm) and explains the nozzle limitation', () => {
    const { s, ids } = cookieSet();
    commands.setStampSettings(s, ids.stampId, { backingMm: 5 });
    const r = planPrint(cat, makeSetup(x2d, 0.4), feats(s.project), 'intelligent');
    if (!r.ok) throw new Error(r.error);
    expect(r.plan.process.name).toBe('0.24mm Standard @BBL X2D');
    expect(r.plan.precision.name).toBe('0.12mm High Quality @BBL X2D');
    expect(r.plan.objects[0]!.ranges.find((x) => x.kind === 'raised-detail')).toMatchObject({ minZ: 5, maxZ: 8 });
    expect(r.plan.nozzle!.supported).toBe(false);
    expect(r.plan.nozzle!.message).toMatch(/cannot use 0\.4 mm for the cutter, handle and backing and 0\.2 mm for the detail/);
    expect(r.plan.nozzle!.desired.map((d) => d.nozzleMm)).toEqual([0.4, 0.4, 0.4, 0.2, 0.2]);
  });

  it('refuses mixed X2D nozzles instead of planning them', () => {
    const setup = makeSetup(x2d, 0.2);
    setup.nozzles[1] = { ...setup.nozzles[1]!, diameterMm: 0.4 };
    const r = planPrint(cat, setup, feats(cookieSet().s.project), 'intelligent');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/different nozzle sizes/);
  });

  it('uniform strategies use one preset without ranges; Maximum Detail also slices finer', () => {
    const f = feats(cookieSet().s.project);
    const speed = planPrint(cat, A1, f, 'max-speed');
    const bal = planPrint(cat, A1, f, 'balanced');
    const det = planPrint(cat, A1, f, 'max-detail');
    if (!speed.ok || !bal.ok || !det.ok) throw new Error('plan failed');
    expect(speed.plan.process.name).toBe('0.14mm Extra Draft @BBL A1 0.2 nozzle');
    expect(bal.plan.process.name).toBe('0.10mm Standard @BBL A1 0.2 nozzle');
    expect(det.plan.process.name).toBe('0.06mm High Quality @BBL A1 0.2 nozzle');
    for (const p of [speed.plan, bal.plan, det.plan]) expect(p.objects.every((o) => o.ranges.length === 0)).toBe(true);
    expect(det.plan.globalSettings).toEqual({ resolution: '0.004' });
    expect(speed.plan.globalSettings).toEqual({});
    expect(speed.plan.objects[0]!.settings.slice_closing_radius).toBeUndefined();
  });

  it('keeps a fine zone whose whole layers would come out just under what the printer prints, instead of making it coarse', () => {
    const r = planPrint(cat, makeSetup(a1, 0.4), feats(cookieSet().s.project), 'custom', { structuralLayerMm: 0.16, precisionLayerMm: 0.08 });
    if (!r.ok) throw new Error(r.error);
    // 5 mm of cutting edge and 3 mm of picture: 63 and 38 layers would be 0.079 mm, and the printer starts at 0.08.
    expect(r.plan.objects[1]!.ranges.at(-1)).toMatchObject({ kind: 'cutter-blade', minZ: 12, maxZ: 17, layers: 62 });
    expect(r.plan.objects[0]!.ranges.at(-1)).toMatchObject({ kind: 'raised-detail', minZ: 4, maxZ: 7, layers: 37 });
    for (const o of r.plan.objects) for (const x of o.ranges) expect(x.layerHeightMm).toBeGreaterThanOrEqual(0.08 - 1e-6);
  });

  it('custom layer heights are used and checked against the printer', () => {
    const f = feats(cookieSet().s.project);
    const ok = planPrint(cat, A1, f, 'custom', { structuralLayerMm: 0.1, precisionLayerMm: 0.04 });
    if (!ok.ok) throw new Error(ok.error);
    expect(ok.plan.objects[0]!.ranges.find((x) => x.kind === 'raised-detail')!.layerHeightMm).toBe(0.04);
    expect(ok.plan.objects[0]!.ranges.find((x) => x.kind === 'stamp-backing')!.layerHeightMm).toBeLessThanOrEqual(0.1);
    const bad = planPrint(cat, A1, f, 'custom', { structuralLayerMm: 0.2, precisionLayerMm: 0.06 });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toMatch(/0\.04–0\.14 mm/);
  });
});

describe('shared layering on prime tower plates', () => {
  const A1 = makeSetup(a1, 0.2);

  it('gives every part on a two-filament plate one range list, cut at each part, keeping each critical height', () => {
    const { s } = cookieSet();
    const ids = s.project.rootIds.slice();
    const f = feats(s.project);
    const r = planPrint(cat, A1, f, 'intelligent', null, [{ label: 'Plate 1', ids: [ids[0]!, ids[2]!] }]);
    if (!r.ok) throw new Error(r.error);
    const [stamp, cutter, handle] = r.plan.objects as [PlanObject, PlanObject, PlanObject];
    const sig = (o: PlanObject) => o.ranges.map((x) => [x.minZ, x.maxZ, x.layerHeightMm]);
    // The shorter object's ranges are the start of the taller one's.
    const [short, tall] = stamp.heightMm < handle.heightMm ? [stamp, handle] : [handle, stamp];
    expect(sig(tall).slice(0, sig(short).length)).toEqual(sig(short));
    expect(short.ranges.at(-1)!.maxZ).toBeCloseTo(short.heightMm, 6);
    expect(stamp.layerHeightMm).toBe(handle.layerHeightMm);
    // Every boundary of each part is still a layer boundary.
    for (const o of [stamp, handle]) for (const reg of f.find((x) => x.id === o.id)!.regions) expect(o.ranges.some((x) => Math.abs(x.maxZ - reg.maxZ) < 1e-6)).toBe(true);
    // Recess and detail keep their precision where they were.
    expect(stamp.ranges.find((x) => x.minZ >= 4 - 1e-9)!.cls).toBe('precision');
    // The cutter is on another plate: its own plan, unchanged.
    const alone = planPrint(cat, A1, f, 'intelligent');
    if (!alone.ok) throw new Error(alone.error);
    expect(cutter.ranges).toEqual(alone.plan.objects[1]!.ranges);
    expect(r.plan.notes.some((n) => n.includes('prime tower'))).toBe(true);
  });

  it('primeTowerGroups lists only plates with two or more filaments and two or more parts', async () => {
    const { primeTowerGroups } = await import('../src');
    const { s } = cookieSet();
    const ids = s.project.rootIds.slice();
    const pla = commands.addFilament(s, { vendor: 'Bambu Lab', name: 'PLA', type: 'PLA', productId: 'GFA00', colourName: 'White', colourCode: null, hex: '#FFFFFF', custom: null, extruder: 'auto' });
    const petg = commands.addFilament(s, { vendor: 'Bambu Lab', name: 'PETG', type: 'PETG', productId: 'GFG02', colourName: 'Black', colourCode: null, hex: '#000000', custom: null, extruder: 'auto' });
    commands.assignFilament(s, ids, pla);
    expect(primeTowerGroups(s.project, new Map(ids.map((id) => [id, 0])))).toEqual([]);
    commands.assignFilament(s, [ids[1]!], petg);
    expect(primeTowerGroups(s.project, new Map(ids.map((id) => [id, 0])))).toEqual([{ label: 'Plate 1', ids }]);
    // Cutter alone on plate 2: no tower anywhere; off-plate parts are ignored.
    expect(primeTowerGroups(s.project, new Map([[ids[0]!, 0], [ids[1]!, 1], [ids[2]!, -1]]))).toEqual([]);
  });
});
