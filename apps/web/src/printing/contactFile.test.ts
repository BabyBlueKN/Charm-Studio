/** A file of ours with a contact of another material, opened again and changed: the gap comes back as soon as the two could stick. */
import { describe, expect, it } from 'vitest';
import { makeSetup, plateGeometry, printerById, slotFor } from '@charm-studio/catalog';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { buildFigureProject } from '@charm-studio/bambu3mf';
import { printingDefaults } from '@charm-studio/defaults';
import { commands, DocumentStore, parseProject, serializeProject, type Project } from '@charm-studio/document';
import { fileRules, materialName, NO_CHANGES, openedMaterials, type OwnChanges } from '@charm-studio/printopt';
import { fileRinse } from './contact';
import { openWithSettings, planFile } from './fileSettingsHarness';

const of = (name: string) => { const f = bambuCatalog.filaments.find((x) => x.name === name)!; return slotFor(f, f.colours[0]!); };
const block = (name: string) => ({ name, filament: 1, positions: [0, 0, 0, 30, 0, 0, 30, 30, 0, 0, 30, 0, 0, 0, 30, 30, 0, 30, 30, 30, 30, 0, 30, 30], indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] });
const file = (() => {
  const r = buildFigureProject({ title: 'F', catalog: bambuCatalog, presets: bambuPresets, printerId: 'N2S', filaments: [of('Bambu PLA Basic'), of('Bambu PETG HF')], parts: [block('A'), block('B')], touch: 2 });
  if (!r.ok) throw new Error(r.issues[0]!.message);
  return r.bytes;
})();
/** The gap under each part of the file saved from it, and whether it is said that it was put back. */
async function gaps(project: Project, own: OwnChanges = NO_CHANGES): Promise<{ gaps: number[]; said: boolean }> {
  const { cfg, model, issues } = (await planFile(project, own)).save();
  return { gaps: model.split('<object id=').slice(1).map((o) => Number(/key="support_top_z_distance" value="([^"]+)"/.exec(o)?.[1] ?? cfg['support_top_z_distance'])), said: issues.some((i) => i.message.includes('The usual gap was put back')) };
}
const open = () => { const { project } = openWithSettings(file), store = new DocumentStore(project), [pla, petg] = project.printing.filaments; return { store, pla: pla!, petg: petg!, first: project.rootIds[0]! }; };
/** As designs were saved before the materials were remembered. */
const older = (project: Project): Project => { const p = structuredClone(project); delete p.printing.fromFile!.types; for (const n of Object.values(p.nodes)) delete n.filePrint?.types; return p; };

it('stays as its maker saved it while no material is changed', async () => {
  const { store, pla } = open();
  expect(await gaps(store.project)).toEqual({ gaps: [0, 0], said: false });
  commands.updateFilament(store, pla.id, { hex: '#00FF00' });
  expect(await gaps(parseProject(serializeProject(store.project)))).toEqual({ gaps: [0, 0], said: false });
  expect(await gaps(older(store.project))).toEqual({ gaps: [0, 0], said: false });
});
it('gets its gap back under a part that is given the material of the contact, and only there', async () => {
  const { store, petg, first } = open();
  commands.assignFilament(store, [first], petg.id);
  for (const p of [store.project, parseProject(serializeProject(store.project)), older(store.project)]) {
    const r = await gaps(p);
    expect(r.said).toBe(true);
    expect(r.gaps.filter((g) => g >= 0.04)).toHaveLength(1);
    expect(r.gaps.filter((g) => g === 0)).toHaveLength(1);
  }
});
it('gets it back everywhere when either filament becomes the other material, or the contact is taken away', async () => {
  const changes: ((o: ReturnType<typeof open>) => void)[] = [
    ({ store, pla, petg }) => commands.updateFilament(store, pla.id, { ...petg }),
    ({ store, pla, petg }) => commands.updateFilament(store, petg.id, { ...pla }),
    ({ store, petg }) => commands.removeFilament(store, petg.id),
  ];
  for (const change of changes) {
    const o = open();
    change(o);
    for (const p of [o.store.project, older(o.store.project)]) {
      const r = await gaps(p);
      expect(r.said).toBe(true);
      for (const g of r.gaps) expect(g).toBeGreaterThanOrEqual(0.04);
    }
  }
});

/* ------------------------------------------------------------------ every way a material comes to a part */

const PLACES = ['base', 'second base', 'paint', 'range', 'modifier', 'walls', 'filling', 'later', 'contact', 'body'] as const;
type PlaceOf = (typeof PLACES)[number];
/** The file with a filament of its own at each of these places, as if its maker had saved it so: all but the contact in PLA. Each can be changed by itself. */
function many(inUse: ReadonlySet<PlaceOf>) {
  const { project } = openWithSettings(file), slots = project.printing.filaments, [pla, petg] = slots, [a, b] = project.rootIds.map((id) => project.nodes[id]!), f = a!.filePrint!, id = {} as Record<PlaceOf, string>;
  for (const place of PLACES) { id[place] = `f-${place.replace(' ', '-')}`; slots.push({ ...(place === 'contact' ? petg! : pla!), id: id[place] }); }
  a!.filamentId = id.base;
  b!.filamentId = id['second base'];
  if (inUse.has('paint') && a!.kind === 'mesh') a!.paint = { of: '000000111111', colours: [{ hex: '#FF0000', filamentId: id.paint }, { hex: '#FFFFFF', filamentId: id.base }] };
  if (inUse.has('range')) f.ranges = [{ minZ: 5, maxZ: 10, settings: { extruder: id.range } }];
  if (inUse.has('walls')) f.partSettings = { ...f.partSettings, wall_filament: id.walls };
  if (inUse.has('filling')) f.settings = { ...f.settings, sparse_infill_filament: id.filling };
  if (inUse.has('modifier')) { const h = structuredClone(a!); h.id = 'helper'; h.name = 'Inside'; h.visible = false; if (h.kind === 'mesh') delete h.paint; h.filePrint = { ...structuredClone(f), part: 7, helper: 'modifier', settings: {}, partSettings: { extruder: id.modifier } }; delete h.filePrint.ranges; project.nodes['helper'] = h; project.rootIds.push('helper'); }
  const file0 = project.printing.fromFile!, plate = project.printing.plates[0]!.id;
  file0.settings = { ...file0.settings, support_interface_filament: id.contact, support_filament: id.body };
  if (inUse.has('later')) file0.plates = { ...file0.plates, [plate]: { ...file0.plates?.[plate], events: [{ z: 12, kind: 'filament', filamentId: id.later }] } };
  file0.types = Object.fromEntries(slots.map((s) => [s.id, materialName(s)]));
  file0.settings = { ...file0.settings, flush_into_infill: '1' };
  if (inUse.has('second base')) f.settings = { ...f.settings, flush_into_infill: '0' };
  for (const n of [a!, b!]) n.filePrint!.types = openedMaterials(project, n);
  return { project, id, a: a!, b: b! };
}
/** The filaments that go on from a height on, on one plate of the saved file. */
const laterOn = (events: string, k: number): string[] => [...(events.split('<plate>')[k + 1] ?? '').matchAll(/type="2" extruder="(\d+)"/g)].map((m) => m[1]!);
/** Read from the saved file, not from the plan: objects whose support lies against the same material without a gap. */
async function welded(project: Project, own: OwnChanges = NO_CHANGES): Promise<string[]> {
  const made = await planFile(project, own), { cfg, model, ranges, events } = made.save(), type = (n: string | undefined): string => (cfg['filament_type'] as string[])[Number(n ?? 0) - 1] ?? '', bad: string[] = [];
  model.split('<object id=').slice(1).forEach((o, i) => {
    const all = (k: string, text = o): string[] => [...text.matchAll(new RegExp(`key="${k}" value="([^"]+)"`, 'g'))].map((m) => m[1]!), heights = [...ranges.matchAll(/opt_key="extruder">([^<]+)</g)].map((m) => m[1]!);
    const node = project.nodes[project.rootIds.filter((r) => r !== 'helper')[i]!]!, paint = node.kind === 'mesh' ? (node.paint?.colours ?? []).map((c) => project.printing.filaments.find((s) => s.id === c.filamentId)!.type) : [];
    // Painted all over, its own filament is not in it.
    const own = String(project.printing.filaments.findIndex((s) => s.id === node.filamentId) + 1), mine = new Set([...['extruder', 'wall_filament', 'sparse_infill_filament', 'solid_infill_filament'].flatMap((k) => all(k)).filter((n) => !paint.length || n !== own), ...(i === 0 ? heights : [])].filter((n) => n !== '0').map(type).concat(paint, laterOn(events, made.plateOf.get(node.id)!).map(type)));
    const layers = Number(all('support_interface_top_layers')[0] ?? cfg['support_interface_top_layers']), k = layers === 0 ? 'support_filament' : 'support_interface_filament', by = all(k)[0] ?? String(cfg[k] ?? '0');
    const gap = Number(all('support_top_z_distance')[0] ?? cfg['support_top_z_distance']);
    if (gap < 0.04 && (by === '0' || mine.has(type(by)))) bad.push(`${node.name}: ${type(by) || 'its own'} against ${[...mine].join()} with ${gap}`);
  });
  return bad;
}
it('no way a material comes to a part is left out: each one changed to that of the contact gets its gap back', async () => {
  for (const place of PLACES.filter((p) => p !== 'contact' && p !== 'body')) {
    const { project, id } = many(new Set([place]));
    expect(await welded(project), `${place}, untouched`).toEqual([]);
    expect(await gaps(project), `${place}, untouched`).toEqual({ gaps: [0, 0], said: false });
    const slot = project.printing.filaments.find((s) => s.id === id[place])!, petg = project.printing.filaments.find((s) => s.id === id.contact)!;
    Object.assign(slot, { ...petg, id: slot.id });
    expect(await welded(project), place).toEqual([]);
    expect((await gaps(project)).said, place).toBe(true);
  }
}, 60_000);
/** What the saved file does on each plate, read from the file: the materials at each place of its parts, whether they are held, and whether it is rinsed inside them. */
async function rinsedPlates(project: Project, own: OwnChanges = NO_CHANGES) {
  const { result, plateOf, save } = await planFile(project, own), { cfg, model, events } = save();
  if (!result.ok) throw new Error(result.error);
  const types = cfg['filament_type'] as string[], roots = project.rootIds.filter((x) => x !== 'helper'), rules = fileRules(project, result.plan, plateOf), out = [];
  for (let k = 0; k < project.printing.plates.length; k++) {
    const parts = model.split('<object id=').slice(1).flatMap((o, i) => {
      const n = project.nodes[roots[i]!]!, one = (key: string): string => new RegExp(`key="${key}" value="([^"]+)"`).exec(o)?.[1] ?? String(cfg[key] ?? '0'), f = n.filePrint!;
      if (plateOf.get(n.id) !== k) return [];
      const at = (id: string): string => project.printing.filaments.find((s) => s.id === id)!.type, paint = n.kind === 'mesh' && n.paint ? n.paint.colours.filter((_, c) => (n.kind === 'mesh' ? n.paint!.of : '').includes(String(c))).map((c) => at(c.filamentId!)) : [at(n.filamentId!)];
      const inside = [...(f.ranges ?? []).flatMap((x) => x.settings.extruder as string), ...(i === 0 && project.nodes['helper'] ? [project.nodes['helper']!.filePrint!.partSettings!.extruder as string] : []), ...[f.partSettings?.wall_filament, f.settings?.sparse_infill_filament].flatMap((x) => (x as string | undefined) ?? [])].map(at);
      const later = laterOn(events, k).map((x) => types[Number(x) - 1]!);
      const held = one('enable_support') === '1', support = held ? ['support_interface_filament', 'support_filament'].map((x) => (Number(one(x)) ? types[Number(one(x)) - 1]! : '')) : [];
      return [{ all: [...paint, ...inside, ...later, ...support].filter(Boolean), look: JSON.stringify([n.id, paint, inside, later, support]), rinse: one('flush_into_infill') === '1' }];
    });
    out.push({ mixed: new Set(parts.flatMap((p) => p.all)).size > 1, look: JSON.stringify(parts.map((p) => p.look)), rinses: parts.some((p) => p.rinse), said: fileRinse(rules.rinse, [k]) });
  }
  return out;
}
it('after any row of changes the page can make, no support sticks, no changed plate rinses a mix into its parts, and the page says what the file does', async () => {
  let seed = 20261227;
  const random = (n: number): number => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >>> 8) % n; };
  const pitch = plateGeometry(printerById(bambuCatalog, 'N2S')!, { width: 256, depth: 256, height: 256 }, printingDefaults.plateGapRatio).pitchMm, seen = { gapBack: 0, keptMix: 0, stopped: 0 };
  for (let run = 0; run < 120; run++) {
    const { project, id, a, b } = many(new Set(PLACES.filter(() => random(2) === 1))), petg = project.printing.filaments[1]!, pla = project.printing.filaments[0]!, told: string[] = [], file1 = project.printing.fromFile!;
    // Half of them come without support.
    if (random(2)) { file1.settings = { ...file1.settings, enable_support: '0' }; for (const n of [a, b]) delete n.support; }
    project.printing.plates.push({ ...project.printing.plates[0]!, id: 'second', name: 'Second' });
    const opened = await rinsedPlates(structuredClone(project));
    let own: OwnChanges = NO_CHANGES, printer = false;
    for (let step = random(4); step > 0; step--) {
      const place = PLACES[random(PLACES.length)]!, slot = project.printing.filaments.find((s) => s.id === id[place]), what = random(9), n = random(2) ? a : b;
      told.push(`${what} ${place} ${n.name}`);
      if (what <= 1) { if (slot) Object.assign(slot, { ...(random(2) ? petg : pla), id: slot.id }); }
      else if (what === 2) n.filamentId = id[PLACES[random(PLACES.length)]!];
      else if (what === 3) { if (a.kind === 'mesh' && a.paint) a.paint = { ...a.paint, colours: a.paint.colours.map((c, i) => (i === random(2) ? { ...c, filamentId: id[place] } : c)) }; }
      else if (what === 4) { if (n.support) delete n.support; else n.support = 'tree'; }
      else if (what === 5) { if (slot && place === 'contact') Object.assign(slot, { ...pla, id: slot.id }); }
      else if (what === 6) { const there = n.transform.position[0] > pitch / 2; n.transform.position = [n.transform.position[0] + (there ? -pitch : pitch), n.transform.position[1], n.transform.position[2]]; }
      else if (what === 7) { project.printing.printer = makeSetup(printerById(bambuCatalog, 'C12')!, 0.4); printer = true; }
      else own = { all: { ...own.all, ...(random(2) ? { flush_into_infill: String(random(2)) } : { support_interface_top_layers: String(2 + random(2)) }) }, parts: {} };
    }
    const p = parseProject(serializeProject(project)), why = `run ${run}: ${told.join(', ')}`;
    expect(await welded(p, own), why).toEqual([]);
    if ((await gaps(p, own)).said) seen.gapBack++;
    (await rinsedPlates(p, own)).forEach((now, k) => {
      expect(!!now.said?.kept, `${why}, plate ${k + 1}, page and file`).toBe(now.mixed && now.rinses);
      if (!now.mixed) return;
      // A part that was taken away leaves the others as they were.
      const touched = printer || (JSON.parse(now.look) as string[]).some((x) => !opened[k]!.look.includes(JSON.stringify(x))) || own.all.flush_into_infill !== undefined && own.all.flush_into_infill !== '1';
      if (touched) expect(now.rinses, `${why}, plate ${k + 1}`).toBe(false);
      if (now.rinses) seen.keptMix++; else seen.stopped++;
    });
    if (!told.length) expect(await rinsedPlates(p)).toEqual(opened);
  }
  // Else it would show nothing.
  for (const n of Object.values(seen)) expect(n, JSON.stringify(seen)).toBeGreaterThan(10);
}, 240_000);
it('one of two painted colours changed to a material the part has elsewhere, on a filament that is not used, counts', async () => {
  const { project, id, a } = many(new Set(['paint']));
  if (a.kind !== 'mesh') throw new Error('not a mesh');
  a.filamentId = id.contact;
  a.paint = { of: '000000111111', colours: [{ hex: '#FF0000', filamentId: id.paint }, { hex: '#FFFFFF', filamentId: id.filling }] };
  a.filePrint!.types = openedMaterials(project, a);
  expect(a.filePrint!.types).toEqual(['paint 1 PLA', 'paint 2 PLA']);
  expect((await gaps(project)).gaps).toEqual([0, 0]);
  a.paint = { ...a.paint, colours: [{ hex: '#FF0000', filamentId: id.contact }, a.paint.colours[1]!] };
  expect(await welded(project)).toEqual([]);
  expect((await gaps(project)).said).toBe(true);
});

describe('rinsing inside the parts of an opened file with PLA and PETG', () => {
  const both = (settings: Record<string, string> = {}) => { const { store, petg, first } = open(); commands.assignFilament(store, [first], petg.id); const p = structuredClone(store.project), f = p.printing.fromFile!; f.settings = { ...f.settings, flush_into_infill: '1', ...settings }; for (const n of Object.values(p.nodes)) if (n.filePrint) n.filePrint.types = openedMaterials(p, n); return p; };
  /** What the saved file does, object by object, and what the page says. */
  async function rinsing(p: Project, own: OwnChanges = NO_CHANGES) {
    const { result, plateOf, save } = await planFile(p, own), { cfg, model } = save();
    if (!result.ok) throw new Error(result.error);
    return { file: model.split('<object id=').slice(1).map((o) => /key="flush_into_infill" value="([^"]+)"/.exec(o)?.[1] ?? cfg['flush_into_infill']), page: fileRinse(fileRules(p, result.plan, plateOf).rinse, [...new Set(plateOf.values())]) };
  }
  it('stays on while nobody changed anything, and the page says so', async () => {
    expect(await rinsing(both())).toEqual({ file: ['1', '1'], page: { all: false, kept: true, why: 'On, as in the file. PETG and PLA share a nozzle, and a mix of them makes a part weak.' } });
    expect((await rinsing(both({ flush_into_infill: '0' }))).page).toBeNull();
    // On for one of the two only: that one still gets the mix.
    const one = both();
    one.nodes[one.rootIds[1]!]!.filePrint!.settings = { ...one.nodes[one.rootIds[1]!]!.filePrint!.settings, flush_into_infill: '0' };
    expect(await rinsing(one)).toMatchObject({ file: expect.arrayContaining(['0', '1']) as string[], page: { kept: true } });
  });
  it('is off in both once a material or the switch was changed here', async () => {
    const off = { file: ['0', '0'], page: { all: true, why: 'Off: PETG and PLA share a nozzle' } }, p = both(), n = p.nodes[p.rootIds[1]!]!;
    n.filePrint!.types = ['own ABS'];
    expect(await rinsing(p)).toEqual(off);
    expect(await rinsing(both({ flush_into_infill: '0' }), { all: { flush_into_infill: '1' }, parts: {} })).toEqual(off);
  });
  it('is off in both once support in another material is switched on here', async () => {
    const { store } = open(), p = structuredClone(store.project), f = p.printing.fromFile!;
    f.settings = { ...f.settings, flush_into_infill: '1', enable_support: '0' };
    for (const n of Object.values(p.nodes)) delete n.support;
    expect(await rinsing(p)).toEqual({ file: ['1', '1'], page: null });
    p.nodes[p.rootIds[0]!]!.support = 'tree';
    expect(await rinsing(p)).toEqual({ file: ['0', '0'], page: { all: true, why: 'Off: PETG and PLA share a nozzle' } });
  });
  it('is nobody’s business with one material', async () => {
    const { store } = open(), p = structuredClone(store.project), f = p.printing.fromFile!;
    f.settings = { ...f.settings, flush_into_infill: '1', support_interface_filament: '0' };
    for (const n of Object.values(p.nodes)) delete n.support;
    expect(await rinsing(p)).toEqual({ file: ['1', '1'], page: null });
  });
});
it('a gap set here counts as a change, and so does support that the maker did not ask for', async () => {
  const { store } = open(), p = structuredClone(store.project), f = p.printing.fromFile!;
  f.settings = { ...f.settings, support_interface_filament: '0' };
  for (const n of Object.values(p.nodes)) if (n.filePrint) n.filePrint.types = openedMaterials(p, n);
  expect((await gaps(p)).gaps).toEqual([0, 0]);
  p.nodes[p.rootIds[0]!]!.support = 'off';
  expect((await gaps(p)).gaps.filter((g) => g === 0)).toHaveLength(1);
});
