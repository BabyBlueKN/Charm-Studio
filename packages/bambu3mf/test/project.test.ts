import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { catalogFor, genericPresetFor, makeSetup, mergeVendors, plateGeometry, plateRect, PLATE_TYPES, printerById, slotFor } from '@charm-studio/catalog';
import { vendorData } from '@charm-studio/catalog/vendors';
import { vendorPresets } from '@charm-studio/catalog/vendor-presets';
import { commands, createProject, DocumentStore, type FilamentSlot } from '@charm-studio/document';
import { rect } from '@charm-studio/contours';
import { featuresOf, planPrint, primeTowerGroups } from '@charm-studio/printopt';
import { bambuPlateOrigin, buildBambuProject, filamentWhenNone, type PartInput, type PartMesh } from '../src';

const a1 = printerById(cat, 'N2S')!;
const g = plateGeometry(a1, { width: 256, depth: 256, height: 256 }, 0.2);

/** A box mesh with its footprint centred at (cx, cy), document coordinates. */
function box(cx: number, cy: number, w: number, h: number): PartMesh {
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - w / 2, y1 = cy + w / 2;
  const v = [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], [x0, y0, h], [x1, y0, h], [x1, y1, h], [x0, y1, h]];
  const f = [[0, 3, 2], [0, 2, 1], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  return { positions: new Float32Array(v.flat()), indices: new Uint32Array(f.flat()) };
}

const pla: Omit<FilamentSlot, 'id'> = { vendor: 'Bambu Lab', name: 'Bambu PLA Basic', type: 'PLA', productId: 'GFA00', colourName: 'Jade White', colourCode: '10100', hex: '#FFFFFF', custom: null, extruder: 'auto' };
const custom: Omit<FilamentSlot, 'id'> = { vendor: 'Other', name: 'Test PETG', type: 'PETG', productId: null, colourName: 'Blue', colourCode: null, hex: '#2255CC', custom: { densityGcm3: 1.27, nozzleTempC: { min: 230, max: 250 }, bedTempC: 70, maxVolumetricSpeedMm3S: 10 }, extruder: 'auto' };
const HEIGHTS = { stamp: 7, cutter: 20, handle: 26.5 } as Record<string, number>;

/** A cookie set on the A1 0.2; `place` gives each part's plate (-1: none) and x, y offset from the plate centre. */
function setup(opts: { filaments?: Omit<FilamentSlot, 'id'>[]; cutterFilament?: number; place?: Record<string, [number, number, number]>; shared?: boolean; flow?: [filament: number, most: number] } = {}) {
  const s = new DocumentStore(createProject('Test set'));
  commands.setPrinter(s, makeSetup(a1, 0.2));
  commands.addCookieSet(s, { name: 'Box', artwork: { detail: [rect(-5, -5, 5, 5)], silhouette: [rect(-20, -20, 20, 20)], source: null } });
  const ids = s.project.rootIds.slice();
  const slots = (opts.filaments ?? [pla]).map((f) => commands.addFilament(s, f) as unknown as string);
  if (slots.length) commands.assignFilament(s, ids, slots[0]!);
  if (opts.cutterFilament !== undefined) commands.assignFilament(s, [ids[1]!], slots[opts.cutterFilament]!);
  const place = opts.place ?? { stamp: [0, 0, -60], cutter: [1, 0, 0], handle: [0, 0, 60] };
  const plates = Math.max(...Object.values(place).map((p) => p[0])) + 1;
  for (let k = 1; k < plates; k++) commands.addPlate(s);
  const p = s.project;
  const meshes = new Map<string, PartMesh>();
  const plateOf = new Map<string, number>();
  for (const id of ids) {
    const kind = p.nodes[id]!.kind;
    const [k, dx, dy] = place[kind]!;
    const r = plateRect(g, Math.max(k, 0));
    meshes.set(id, box((r.x0 + r.x1) / 2 + dx + (k < 0 ? 400 : 0), dy, 40, HEIGHTS[kind]!));
    plateOf.set(id, k);
  }
  const feats = ids.map((id) => featuresOf(p, p.nodes[id]!, HEIGHTS[p.nodes[id]!.kind]!));
  const planned = planPrint(cat, p.printing.printer!, feats, 'intelligent', null, opts.shared === false ? [] : primeTowerGroups(p, plateOf));
  if (!planned.ok) throw new Error(planned.error);
  const plan = { ...planned.plan, ...(opts.flow && { maxFlow: { [slots[opts.flow[0]]!]: opts.flow[1] } }) };
  return { s, ids, run: () => buildBambuProject({ project: s.project, catalog: cat, presets: bambuPresets, plan, geometry: g, plateOf, meshes }) };
}

const unzip = (bytes: Uint8Array) => {
  const z = unzipSync(bytes);
  return { z, cfg: JSON.parse(strFromU8(z['Metadata/project_settings.config']!)) as Record<string, string | string[]>, model: strFromU8(z['3D/3dmodel.model']!), settings: strFromU8(z['Metadata/model_settings.config']!) };
};

describe('Bambu plate grid', () => {
  it('follows Bambu Studio: square-ish columns, rows going towards -y, 1.2 × plate pitch', () => {
    expect(bambuPlateOrigin(0, 1, 256, 256)).toEqual([0, 0]);
    expect(bambuPlateOrigin(1, 2, 256, 256)).toEqual([307.2, 0]);
    expect(bambuPlateOrigin(2, 3, 256, 256)).toEqual([0, -307.2]); // 3 plates: 2 columns
    expect(bambuPlateOrigin(4, 5, 256, 256)).toEqual([307.2, -307.2]); // 5 plates: 3 columns
    expect(bambuPlateOrigin(2, 5, 256, 256)).toEqual([614.4, 0]);
  });
});

describe('Bambu Studio project export', () => {
  it('writes every part at its place on its plate, with the printer, process and filament presets', () => {
    const r = setup().run();
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
    const { cfg, model } = unzip(r.bytes);
    expect(cfg.printer_settings_id).toBe('Bambu Lab A1 0.2 nozzle');
    expect(cfg.print_settings_id).toBe('0.12mm Draft @BBL A1 0.2 nozzle');
    expect(cfg.filament_settings_id).toEqual(['Bambu PLA Basic @BBL A1 0.2 nozzle']);
    expect(r.summary.plates.map((p) => p.objects.length)).toEqual([2, 1]);
    // Plate 1 centre is (128, 128); the stamp sits 60 mm in front of it; the cutter is on plate 2 (x + 307.2).
    const items = [...model.matchAll(/<item [^>]*transform="1 0 0 0 1 0 0 0 1 ([-\d.]+) ([-\d.]+) 0"/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(items[0]![0]).toBeCloseTo(128, 3);
    expect(items[0]![1]).toBeCloseTo(68, 3);
    expect(items[1]![0]).toBeCloseTo(128 + 307.2, 3);
    expect(items[1]![1]).toBeCloseTo(128, 3);
  });

  it('lowers the flow of a filament where the plan asks for it, says so in the file, and never raises it', () => {
    const file = (flow?: [number, number]) => {
      const r = setup({ filaments: [pla, custom], cutterFilament: 1, flow }).run();
      if (!r.ok) throw new Error('export failed');
      const { filament_max_volumetric_speed: most, different_settings_to_system: changed } = unzip(r.bytes).cfg;
      return { most, plaChanged: changed![1]!.includes('filament_max_volumetric_speed') };
    };
    expect(file()).toEqual({ most: ['2', '10'], plaChanged: false });
    expect(file([1, 8])).toEqual({ most: ['2', '8'], plaChanged: false });
    expect(file([1, 12])).toEqual({ most: ['2', '10'], plaChanged: false });
    expect(file([0, 1.5])).toEqual({ most: ['1.5', '10'], plaChanged: true });
  });

  it('a flow taken from the general settings of a wide nozzle becomes that of the fine one (W-71)', () => {
    const wide = genericPresetFor(cat, 'PETG', 'Bambu Lab A1 0.4 nozzle')!.maxVolumetricSpeedMm3S, fine = genericPresetFor(cat, 'PETG', 'Bambu Lab A1 0.2 nozzle')!.maxVolumetricSpeedMm3S;
    expect(fine).toBeLessThan(wide);
    const r = setup({ filaments: [pla, { ...custom, custom: { ...custom.custom!, maxVolumetricSpeedMm3S: wide } }], cutterFilament: 1 }).run();
    if (!r.ok) throw new Error('export failed');
    expect(unzip(r.bytes).cfg.filament_max_volumetric_speed).toEqual(['2', String(fine)]);
  });

  it('exports cookie parts with Bambu PLA Tough+ when the project has no filaments, and says so', () => {
    const r = setup({ filaments: [] }).run();
    if (!r.ok) throw new Error('export failed');
    // CURRENT_STANDARD, 16 December 2026: every cookie-cutter part in PLA Tough+.
    expect(unzip(r.bytes).cfg).toMatchObject({ filament_settings_id: ['Bambu PLA Tough+ @BBL A1 0.2 nozzle'], filament_ids: ['GFA10'] });
    expect(r.issues.some((i) => i.severity === 'warning' && i.message.includes('no filaments') && i.message.includes('PLA Tough+ (White)'))).toBe(true);
    expect(filamentWhenNone(cat, { objects: [{ role: 'part' }] as never }).name).toBe('Bambu PLA Basic');
  });

  it('writes a custom filament as the generic preset with its own temperatures and density', () => {
    const r = setup({ filaments: [pla, custom], cutterFilament: 1 }).run();
    if (!r.ok) throw new Error('export failed');
    const { cfg, settings } = unzip(r.bytes);
    expect(cfg.filament_settings_id).toEqual(['Bambu PLA Basic @BBL A1 0.2 nozzle', 'Generic PETG @BBL A1 0.2 nozzle']);
    expect((cfg.nozzle_temperature as string[])[1]).toBe('240');
    expect((cfg.filament_density as string[])[1]).toBe('1.27');
    expect((cfg.textured_plate_temp as string[])[1]).toBe('70');
    expect(cfg.filament_colour).toEqual(['#FFFFFF', '#2255CC']);
    expect(settings).toContain('<metadata key="extruder" value="2"/>');
    expect(r.issues.some((i) => i.severity === 'info' && i.message.includes('custom'))).toBe(true);
  });

  it('names every build plate by a word Bambu Studio knows: any other it takes for a Cool Plate without saying so', () => {
    const knows = ['Cool Plate', 'Engineering Plate', 'High Temp Plate', 'Textured PEI Plate'];
    for (const t of PLATE_TYPES) {
      const { s: store, run } = setup();
      commands.setPrinter(store, { ...makeSetup(a1, 0.2), bedType: t.name });
      const r = run();
      if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
      expect(knows).toContain(unzip(r.bytes).cfg.curr_bed_type);
      expect(unzip(r.bytes).cfg.curr_bed_type).toBe(t.temp === 'smoothPei' ? 'High Temp Plate' : t.name);
    }
  });

  it('says how much is purged at each change of filament, so that Bambu Studio does not open it with 0 (regression, 2026-12-28)', () => {
    const r = setup({ filaments: [pla, custom], cutterFilament: 1, place: { stamp: [0, 0, -60], cutter: [0, 0, 0], handle: [0, 0, 60] } }).run();
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
    const { cfg } = unzip(r.bytes), amounts = (cfg.flush_volumes_matrix as string[]).map(Number);
    expect(amounts).toHaveLength(4);
    expect([amounts[0], amounts[3]]).toEqual([0, 0]);
    // PLA and PETG do not mix: at least so much in both directions.
    expect(Math.min(amounts[1]!, amounts[2]!)).toBeGreaterThanOrEqual(650);
    expect(cfg.flush_multiplier).toEqual(['1']);
    // One filament is never changed: its file stays as it was.
    const alone = setup().run();
    if (!alone.ok) throw new Error('not made');
    expect(unzip(alone.bytes).cfg.flush_volumes_matrix).toBeUndefined();
  });
  it('refuses a part that is on no plate', () => {
    const r = setup({ place: { stamp: [0, 0, -60], cutter: [-1, 0, 0], handle: [0, 0, 60] } }).run();
    expect(r.ok).toBe(false);
    expect(r.issues.find((i) => i.severity === 'error')!.message).toContain('is not on a plate');
  });

  it('places the prime tower clear of the parts on a two-filament plate, and refuses unshared layer heights there', () => {
    const place: Record<string, [number, number, number]> = { stamp: [0, 0, -60], cutter: [0, 0, 0], handle: [0, 0, 60] };
    const r = setup({ filaments: [pla, custom], cutterFilament: 1, place }).run();
    if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
    const { cfg } = unzip(r.bytes);
    const [x, y] = [Number((cfg.wipe_tower_x as string[])[0]), Number((cfg.wipe_tower_y as string[])[0])];
    // Parts occupy x 108–148 (plate coordinates), y 48–208; the tower (60 mm reserved + 3 mm brim + 3 mm clearance) avoids them.
    const t = { x0: x - 6, x1: x + 66, y0: y - 6, y1: y + 66 };
    expect(t.x1 <= 108 || t.x0 >= 148).toBe(true);
    expect(t.x0).toBeGreaterThanOrEqual(0);
    expect(t.y1).toBeLessThanOrEqual(256);
    const bad = setup({ filaments: [pla, custom], cutterFilament: 1, place, shared: false }).run();
    expect(bad.ok).toBe(false);
    expect(bad.issues.some((i) => i.message.includes('prime tower'))).toBe(true);
  });
});

describe('parts that reach below the main part', () => {
  it('stands the foot of a support on the plate and lifts the part with it (regression)', () => {
    const s = new DocumentStore(createProject('Feet'));
    commands.setPrinter(s, makeSetup(a1, 0.4));
    commands.addCookieSet(s, { name: 'Box', artwork: { detail: [rect(-5, -5, 5, 5)], silhouette: [rect(-20, -20, 20, 20)], source: null } });
    commands.addFilament(s, pla);
    const id = s.project.rootIds[0]!, plan = planPrint(cat, s.project.printing.printer!, [featuresOf(s.project, s.project.nodes[id]!, 7)], 'intelligent', null, []);
    if (!plan.ok) throw new Error(plan.error);
    const p = plateRect(g, 0), x = (p.x0 + p.x1) / 2, at = (low: number, high: number) => { const m = box(x, 0, 20, high - low); return { ...m, positions: Float64Array.from(m.positions, (v, i) => (i % 3 === 2 ? v + low : v)) }; };
    const heights = (extra: PartInput[]) => {
      const r = buildBambuProject({ project: s.project, catalog: cat, presets: bambuPresets, plan: plan.plan, geometry: g, plateOf: new Map([[id, 0]]), meshes: new Map([[id, at(0.8, 7)]]), extra: new Map([[id, extra]]) });
      if (!r.ok) throw new Error(r.issues[0]!.message);
      const files = unzipSync(r.bytes);
      return Object.keys(files).filter((n) => n.startsWith('3D/Objects/')).map((n) => { const z = [...strFromU8(files[n]!).matchAll(/<vertex [^>]*z="([^"]+)"/g)].map((m) => Number(m[1])); return [Math.min(...z), Math.max(...z)].map((v) => Math.round(1000 * v) / 1000); }).sort((a, b) => a[0]! - b[0]!);
    };
    const foot: PartInput = { name: 'Foot', mesh: at(0, 0.6), filament: 1, settings: {} };
    expect(heights([foot])).toEqual([[0, 0.6], [0.8, 7]]);
    // Something that is not printed does not lift the object.
    expect(heights([{ ...foot, kind: 'negative_part' }])).toEqual([[-0.8, -0.2], [0, 6.2]]);
  });
});

describe('filaments of other vendors', () => {
  const full = mergeVendors(cat, vendorData);
  const build = (names: string[], nozzle: number, extra: object = {}) => {
    const s = new DocumentStore(createProject('Vendors'));
    commands.setPrinter(s, makeSetup(a1, nozzle));
    commands.addCookieSet(s, { name: 'Box', artwork: { detail: [rect(-5, -5, 5, 5)], silhouette: [rect(-20, -20, 20, 20)], source: null } });
    const id = s.project.rootIds[0]!;
    for (const n of names) {
      const f = full.filaments.find((x) => x.name === n)!;
      commands.addFilament(s, slotFor(f, f.colours[0]!));
    }
    const plan = planPrint(cat, s.project.printing.printer!, [featuresOf(s.project, s.project.nodes[id]!, 7)], 'intelligent', null, []);
    if (!plan.ok) throw new Error(plan.error);
    const r = plateRect(g, 0);
    return buildBambuProject({
      project: s.project, catalog: catalogFor(full, s.project.printing.filaments.map((f) => f.productId)), presets: bambuPresets, vendorPresets, plan: plan.plan, geometry: g,
      plateOf: new Map([[id, 0]]), meshes: new Map([[id, box((r.x0 + r.x1) / 2, 0, 40, 7)]]), ...extra,
    });
  };

  it('writes the settings of every source into the filament slots', () => {
    const r = build(['PolyLite PLA', 'Polymaker G-Flex PETG', 'Hatchbox PLA'], 0.4);
    if (!r.ok) throw new Error(r.issues[0]!.message);
    const { cfg } = unzip(r.bytes);
    expect(cfg.filament_settings_id).toEqual(['PolyLite PLA @BBL A1', 'Polymaker G-Flex PETG @BBL A1', 'Hatchbox PLA @BBL A1']);
    expect(cfg.filament_type).toEqual(['PLA', 'PETG', 'PLA']);
    expect(cfg.filament_vendor).toEqual(['Polymaker', 'Polymaker', 'Hatchbox']);
    expect((cfg.nozzle_temperature as string[])[1]).toBe('230');
    expect((cfg.hot_plate_temp as string[])[1]).toBe('70');
    expect(r.summary.filaments.map((f) => f.settings)).toContain("Uses Polymaker's recommended settings.");
  });

  it('refuses the export when there are no settings or the data is missing, and never uses another material', () => {
    expect(build(['eSUN ABS+CF'], 0.4).ok).toBe(false);
    expect(build(['PolyLite PLA'], 0.4, { catalog: cat }).ok).toBe(false);
    expect(() => build(['Polymaker G-Flex PETG'], 0.4, { vendorPresets: null })).toThrow('missing');
  });

  it('puts a custom ABS on the general ABS preset, not PLA (regression)', () => {
    const t = setup({ filaments: [{ ...custom, name: 'Test ABS', type: 'ABS', custom: { ...custom.custom!, nozzleTempC: { min: 240, max: 260 }, bedTempC: 90 } }] });
    const r = t.run();
    if (!r.ok) throw new Error(r.issues[0]!.message);
    expect(unzip(r.bytes).cfg).toMatchObject({ filament_settings_id: ['Generic ABS @BBL A1 0.2 nozzle'], filament_type: ['ABS'] });
  });
});
