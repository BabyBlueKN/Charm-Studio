/** A file of ours with a contact of another material, opened again and changed: the gap comes back as soon as the two could stick. */
import { describe, expect, it } from 'vitest';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { buildFigureProject } from '@charm-studio/bambu3mf';
import { commands, DocumentStore, parseProject, serializeProject, type Project } from '@charm-studio/document';
import { materialsOf, NO_CHANGES, withOwnChanges, type OwnChanges } from '@charm-studio/printopt';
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
async function gaps(project: Project): Promise<{ gaps: number[]; said: boolean }> {
  const { cfg, model, issues } = (await planFile(project)).save();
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
  file0.types = Object.fromEntries(slots.map((s) => [s.id, s.type]));
  for (const n of [a!, b!]) n.filePrint!.types = materialsOf(project, n);
  return { project, id, a: a!, b: b! };
}
/** Read from the saved file, not from the plan: objects whose support lies against the same material without a gap. */
async function welded(project: Project): Promise<string[]> {
  const { cfg, model, ranges } = (await planFile(project)).save(), type = (n: string | undefined): string => (cfg['filament_type'] as string[])[Number(n ?? 0) - 1] ?? '', bad: string[] = [];
  const later = Object.values(project.printing.fromFile!.plates ?? {}).flatMap((p) => p.events ?? []).flatMap((e) => (e.kind === 'filament' ? project.printing.filaments.find((s) => s.id === e.filamentId)?.type ?? [] : []));
  model.split('<object id=').slice(1).forEach((o, i) => {
    const all = (k: string, text = o): string[] => [...text.matchAll(new RegExp(`key="${k}" value="([^"]+)"`, 'g'))].map((m) => m[1]!), heights = [...ranges.matchAll(/opt_key="extruder">([^<]+)</g)].map((m) => m[1]!);
    const node = project.nodes[project.rootIds.filter((r) => r !== 'helper')[i]!]!, paint = node.kind === 'mesh' ? (node.paint?.colours ?? []).map((c) => project.printing.filaments.find((s) => s.id === c.filamentId)!.type) : [];
    // Painted all over, its own filament is not in it.
    const own = String(project.printing.filaments.findIndex((s) => s.id === node.filamentId) + 1), mine = new Set([...['extruder', 'wall_filament', 'sparse_infill_filament', 'solid_infill_filament'].flatMap((k) => all(k)).filter((n) => !paint.length || n !== own), ...(i === 0 ? heights : [])].filter((n) => n !== '0').map(type).concat(paint, later));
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
it('after any row of changes no support lies without a gap against its own material', async () => {
  let seed = 20261227;
  const random = (n: number): number => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >>> 8) % n; };
  let changed = 0;
  for (let run = 0; run < 60; run++) {
    const { project, id, a, b } = many(new Set(PLACES.filter(() => random(2) === 1))), petg = project.printing.filaments[1]!, pla = project.printing.filaments[0]!, told: string[] = [];
    for (let step = 1 + random(4); step > 0; step--) {
      const place = PLACES[random(PLACES.length)]!, slot = project.printing.filaments.find((s) => s.id === id[place]), what = random(5);
      told.push(`${what} ${place}`);
      if (what <= 2) { if (slot) Object.assign(slot, { ...(random(2) ? petg : pla), id: slot.id }); }
      else if (what === 3) (random(2) ? a : b).filamentId = id[PLACES[random(PLACES.length)]!];
      else project.printing.fromFile!.settings = { ...project.printing.fromFile!.settings, support_interface_filament: random(3) ? id[place] : '0' };
    }
    const r = await gaps(project);
    if (r.said) changed++;
    expect(await welded(parseProject(serializeProject(project))), `run ${run}: ${told.join(', ')}`).toEqual([]);
  }
  // Else it would show nothing.
  expect(changed).toBeGreaterThan(20);
}, 120_000);

describe('rinsing inside the parts of an opened file with PLA and PETG', () => {
  const both = (settings: Record<string, string> = {}) => { const { store, petg, first } = open(); commands.assignFilament(store, [first], petg.id); const p = structuredClone(store.project), f = p.printing.fromFile!; f.settings = { ...f.settings, flush_into_infill: '1', ...settings }; for (const n of Object.values(p.nodes)) if (n.filePrint) n.filePrint.types = materialsOf(p, n); return p; };
  /** What the saved file does, object by object, and what the page says. */
  async function rinsing(p: Project, own: OwnChanges = NO_CHANGES) {
    const { result, plateOf } = await planFile(p);
    if (!result.ok) throw new Error(result.error);
    const plan = withOwnChanges(result.plan, own), { cfg, model } = (await planFile(p, own)).save();
    return { file: model.split('<object id=').slice(1).map((o) => /key="flush_into_infill" value="([^"]+)"/.exec(o)?.[1] ?? cfg['flush_into_infill']), page: fileRinse(plan.fromFile!.rinse, [...new Set(plateOf.values())], plan.globalSettings.flush_into_infill === '1') };
  }
  it('stays on while nobody changed anything, and the page says so', async () => {
    expect(await rinsing(both())).toEqual({ file: ['1', '1'], page: { all: false, kept: true, why: 'On, as in the file. PETG and PLA share a nozzle, and a mix of them makes a part weak.' } });
    expect((await rinsing(both({ flush_into_infill: '0' }))).page).toBeNull();
  });
  it('is off in both once a material or the switch was changed here', async () => {
    const off = { file: ['0', '0'], page: { all: true, why: 'Off: PETG and PLA share a nozzle' } }, p = both(), n = p.nodes[p.rootIds[1]!]!;
    n.filePrint!.types = ['ABS', 'PETG', '0'];
    expect(await rinsing(p)).toEqual(off);
    expect(await rinsing(both({ flush_into_infill: '0' }), { all: { flush_into_infill: '1' }, parts: {} })).toEqual(off);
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
  for (const n of Object.values(p.nodes)) if (n.filePrint) n.filePrint.types = materialsOf(p, n);
  expect((await gaps(p)).gaps).toEqual([0, 0]);
  p.nodes[p.rootIds[0]!]!.support = 'off';
  expect((await gaps(p)).gaps.filter((g) => g === 0)).toHaveLength(1);
});
