/**
 * What of an opened file may stay as its maker chose it, and what is for us to say (W-65): support without a gap, and rinsing inside the parts. Nothing
 * of this is carried along with a plan. It is worked out here, and only here, from the plan as it is now beside the file as it was opened: by the saved
 * file and by the page alike. So no change can pass it by, whatever made it. A change ends the maker's word; whether anything is wrong is asked then.
 */
import { touchFilamentDefaults } from '@charm-studio/defaults';
import type { Project, SceneNode } from '@charm-studio/document';
import type { PrintPlan, Settings } from './strategy';
import { mayTouch, mixes, touchingOf, type Touching } from './touching';

const has = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);
type Slot = Project['printing']['filaments'][number];
/** The material of a filament as it counts here: one made for support has the type of what it is made for. `-`: it is gone. */
export const materialName = (s: Pick<Slot, 'type' | 'name'> | undefined): string => (s ? `${s.type}${/support/i.test(s.name) ? ' for support' : ''}` : '-');

/** A part's own filament and those it is painted with, by place; only those that are on it. A colour without a filament prints in its own. */
function worn(project: Project, n: SceneNode): [string, string][] {
  const base = n.filamentId ?? project.printing.filaments[0]?.id ?? '', paint = n.kind === 'mesh' ? n.paint : undefined;
  if (!paint) return [['own', base]];
  // Painted finer than its triangles: which colours those places have is packed away, so all count.
  const all = n.filePrint?.marks?.colour !== undefined;
  return paint.colours.flatMap((c, i): [string, string][] => (all || paint.of.includes(i.toString(16)) ? [[c.filamentId ? `paint ${i + 1}` : 'own', c.filamentId ?? base]] : []));
}
/** What is remembered of a part when its file is opened: the material at each of these places. All others are named in the file's own settings, which nobody changes. */
export const openedMaterials = (project: Project, n: SceneNode): string[] => worn(project, n).map(([place, id]) => `${place} ${materialName(project.printing.filaments.find((s) => s.id === id))}`);

const SUPPORT = { contact: 'support_interface_filament', body: 'support_filament', layers: 'support_interface_top_layers', gap: 'support_top_z_distance', on: 'enable_support', rinse: 'flush_into_infill' } as const;
type Values = Readonly<Record<string, unknown>> | undefined;

export interface FileRules {
  /** Parts that are not as they were opened: support without a gap has to be asked about again. */
  again: Set<string>;
  /** Those of them where such support would stick, so that the usual gap is put back. */
  stuck: Set<string>;
  /** By place of the plate: the materials that share a nozzle there though they must not mix. `kept`: all of it is as it was opened, so it stays as its maker chose. `on`: it is switched on for a part there. */
  rinse: ({ types: string[]; kept: boolean; on: boolean } | null)[];
}
export function fileRules(project: Project, plan: PrintPlan, plateOf: ReadonlyMap<string, number>): FileRules {
  const file = project.printing.fromFile!, slots = project.printing.filaments, name = (id: string): string => materialName(slots.find((s) => s.id === id)), type = (id: string): string => slots.find((s) => s.id === id)?.type ?? '';
  const mainOf = new Map(plan.fromFile!.partOf), byId = new Map(plan.objects.map((o) => [o.id, o])), again = new Set<string>(), stuck = new Set<string>(), moved = new Set<string>(), about = new Map<string, { touch: Touching; now: Settings }>();
  const inside = Object.values(project.nodes).filter((h) => h.filePrint?.helper === 'modifier' && !h.visible);
  for (const o of plan.objects) {
    const n = project.nodes[o.id]!, f = n.filePrint, events = plan.fromFile!.plates[plateOf.get(o.id) ?? -1]?.events ?? [];
    // The parts of one object of the file have its support in common.
    const now: Settings = { ...plan.globalSettings, ...(byId.get(mainOf.get(o.id) ?? o.id) ?? o).settings }, was: Values = { ...file.settings, ...f?.settings };
    // The plan counts the filaments, the design names them.
    const id = (k: string): string => { const v = Number(now[k] ?? 0); return v > 0 ? slots[v - 1]?.id ?? '-' : '0'; }, own = worn(project, n);
    const touch = touchingOf({
      own: [...own.map(([, x]) => x), ...events.flatMap((e) => (e.kind === 'filament' ? [slots[e.filament - 1]?.id ?? '-'] : []))],
      places: [f?.settings, f?.partSettings, ...(f?.ranges ?? []).map((r) => r.settings), ...inside.filter((h) => f && h.filePrint!.object === f.object).map((h) => h.filePrint!.partSettings)],
      all: undefined, object: { ...now, [SUPPORT.contact]: id(SUPPORT.contact), [SUPPORT.body]: id(SUPPORT.body) },
    });
    about.set(o.id, { touch, now });
    const same = (k: string): boolean => String(now[k] ?? '') === String(was[k] ?? ''), named = (k: string): boolean => id(k) === String(was[k] ?? '0');
    const evident = touch.touches !== null && !/ for support$/.test(name(touch.touches)) && touch.prints.some((x) => type(x).split('-')[0] === type(touch.touches!).split('-')[0]);
    const known = !!f?.types && !!file.types, ids = [...touch.prints, touch.contact, touch.body].filter((x) => x !== null);
    // Of designs saved before the materials were remembered, only what can be seen.
    const others = known ? openedMaterials(project, n).join() !== f.types!.join() || ids.some((x) => !own.some(([, y]) => x === y) && name(x) !== file.types![x]) : evident || (!!file.types && !f);
    if (others || plan.machinePreset.name !== file.machine || !named(SUPPORT.contact) || !named(SUPPORT.body) || !same(SUPPORT.on) || !same(SUPPORT.layers)) moved.add(o.id);
    if (moved.has(o.id) || !same(SUPPORT.gap)) again.add(o.id);
    if (again.has(o.id) && !(touch.touches !== null && mayTouch(type(touch.touches), touch.prints.map(type))) && now[SUPPORT.gap] !== undefined && !(Number.parseFloat(String(now[SUPPORT.gap])) >= touchFilamentDefaults.sameLeastMm)) stuck.add(o.id);
  }
  const rinse = project.printing.plates.map((pl, k): FileRules['rinse'][number] => {
    const on = plan.objects.filter((o) => plateOf.get(o.id) === k), ids = new Set(on.flatMap((o) => { const { touch, now } = about.get(o.id)!; return [...touch.prints, ...(String(now[SUPPORT.on] ?? '0') === '1' ? [touch.contact, touch.body] : [])]; }));
    // Which nozzle prints a filament is only known where the file says so; else they may share one.
    const { mapMode, maps } = plan.fromFile!.plates[k] ?? {}, opened = file.plates && has(file.plates, pl.id) ? file.plates[pl.id]!.nozzles : undefined;
    const used = slots.flatMap((s, i) => (ids.has(s.id) ? [{ id: s.id, type: s.type, nozzle: maps?.[i] ?? 1 }] : [])), group = (z: number): string[] => used.filter((u) => mapMode !== 'Manual' || u.nozzle === z).map((u) => u.type);
    const types = [...new Set(used.map((u) => u.nozzle))].map(group).filter(mixes).flat();
    if (!types.length) return null;
    const nozzles = !opened || (mapMode === opened.mode && used.every((u) => u.nozzle === (opened.of.find((x) => x.filamentId === u.id)?.nozzle ?? 1)));
    const rinses = (o: (typeof on)[number]): string => String(about.get(o.id)!.now[SUPPORT.rinse] ?? '0'), wished = (o: (typeof on)[number]): string => String({ ...file.settings, ...project.nodes[o.id]!.filePrint?.settings }[SUPPORT.rinse] ?? '0');
    return { types: [...new Set(types)].sort(), on: on.some((o) => rinses(o) === '1'), kept: nozzles && on.every((o) => !moved.has(o.id) && rinses(o) === wished(o) && project.nodes[o.id]!.filePrint?.plate?.id === pl.id) };
  });
  return { again, stuck, rinse };
}
