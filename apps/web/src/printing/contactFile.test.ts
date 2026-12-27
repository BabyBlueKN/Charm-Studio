/** A file of ours with a contact of another material, opened again and changed: the gap comes back as soon as the two could stick. */
import { expect, it } from 'vitest';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { buildFigureProject } from '@charm-studio/bambu3mf';
import { commands, DocumentStore, parseProject, serializeProject, type Project } from '@charm-studio/document';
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
