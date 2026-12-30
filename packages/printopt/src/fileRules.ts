/**
 * What of an opened file may stay as its maker chose it, though it is a risk (W-65): support without a gap against the same material, and rinsing inside
 * parts where two materials share a nozzle. Worked out here, and only here, for the saved file and the page alike, in two steps:
 *
 * 1. The plan as it is now, alone, with the heights and modifiers that are really written: is there such a risk? If not, nothing is to be said.
 * 2. If so, it stays only when all that has to do with support, contact and materials is exactly as it was opened. One difference of any kind, also in a
 *    setting nobody here knows, and the safe value is written.
 *
 * So there is no list of dangerous changes: what is forgotten here falls on the safe side.
 */
import type { FilamentSlot, FileValues, Project, SceneNode } from '@charm-studio/document';
import { printSetting } from './printSettings';
import type { PlanObject, PrintPlan, Settings } from './strategy';
import { mixes, touchTypeOf, touchingOf, weldsAt } from './touching';

const material = (s: Pick<FilamentSlot, 'type' | 'name'> | undefined): string => (s ? `${s.type}${/support/i.test(s.name) ? ' for support' : ''}` : '-');
/** What is remembered of a filament when its file is opened: its material, and the nozzle that was chosen for it. */
export const openedFilament = (s: FilamentSlot): string => `${s.extruder === 'auto' ? '' : `nozzle ${s.extruder + 1} `}${material(s)}`.slice(0, 40);

/** A part's own filament and those it is painted with, by place; only those that are on it. A colour without a filament prints in its own. */
function worn(project: Project, n: SceneNode): [string, string][] {
  const base = n.filamentId ?? project.printing.filaments[0]?.id ?? '', paint = n.kind === 'mesh' ? n.paint : undefined;
  if (!paint) return [['own', base]];
  // Painted finer than its triangles: which colours those places have is packed away, so all count.
  const all = n.filePrint?.marks?.colour !== undefined;
  return paint.colours.flatMap((c, i): [string, string][] => (all || paint.of.includes(i.toString(16)) ? [[c.filamentId ? `paint ${i + 1}` : 'own', c.filamentId ?? base]] : []));
}
/** What is remembered of a part when its file is opened: the material at each of its places, how many parts its object has, and the helper shapes in it. */
export function openedMaterials(project: Project, n: SceneNode): string[] {
  const kin = Object.values(project.nodes).filter((x) => x.filePrint && x.filePrint.object === n.filePrint?.object), helpers = kin.flatMap((x) => (x.filePrint!.helper && !x.visible ? [x.filePrint!.helper] : []));
  return [
    ...worn(project, n).map(([place, id]) => `${place} ${material(project.printing.filaments.find((s) => s.id === id))}`),
    `of ${kin.filter((x) => x.visible).length}`, ...[...new Set(helpers)].sort().map((k) => `${k} ${helpers.filter((x) => x === k).length}`), ...(n.filePrint?.marks?.support ? ['support painted'] : []),
  ].map((x) => x.slice(0, 40));
}

const NAMED = /support|interface|interlocking|raft|flush|filament|prime|wipe/, OWN = 'extruder';
/** Whether a setting has to do with support, contact or materials. One that is not known here does. */
const matters = (k: string): boolean => { const s = printSetting(k); return !s || s.group === 'support' || s.group === 'colours' || NAMED.test(k); };
const RINSES = ['flush_into_infill', 'flush_into_objects'] as const;

export interface FileRules {
  /** Parts of which something that matters is not as it was opened. Support that would stick to them gets the usual gap. */
  again: Set<string>;
  /** Those of them where it would stick. */
  stuck: Set<string>;
  /** By place of the plate: the materials that share a nozzle there though they must not mix. `kept`: all of it is as it was opened, so it stays as its maker chose. `on`: a part there is rinsed into. */
  rinse: ({ types: string[]; kept: boolean; on: boolean } | null)[];
}
export function fileRules(project: Project, plan: PrintPlan, plateOf: ReadonlyMap<string, number>): FileRules {
  const file = project.printing.fromFile!, from = plan.fromFile!, slots = project.printing.filaments, planned = new Map(plan.objects.map((o) => [o.id, o])), inside = new Map(from.partOf);
  // The plan counts the filaments as the file does, from 1; the design names them.
  const typeOf = (n: string): string => { const s = slots[Number(n) - 1]; return s ? touchTypeOf(s) : ''; }, number = (id: string): string => String(Math.max(0, slots.findIndex((s) => s.id === id)) + 1);
  const setup = plan.machinePreset.name === file.machine && !!file.types && slots.length === Object.keys(file.types).length && slots.every((s) => file.types![s.id] === openedFilament(s));

  /** The same value, for all that matters. */
  const alike = (now: Settings, was: FileValues): boolean => [...new Set([...Object.keys(now), ...Object.keys(was)])].filter((k) => k !== OWN && matters(k)).every((k) => {
    if (printSetting(k)?.kind === 'filament') return (Number(now[k] ?? 0) > 0 ? slots[Number(now[k]) - 1]?.id : '0') === String(was[k] ?? '0');
    return now[k] !== undefined && was[k] !== undefined && String(now[k]) === String(was[k]);
  });
  const sameFilament = (now: unknown, was: unknown): boolean => (Number(now ?? 0) > 0 ? number(String(was)) === String(now) && slots.some((s) => s.id === was) : was === undefined || was === '0');

  const objects = plan.objects.filter((o) => !inside.has(o.id)).map((main) => {
    const set: PlanObject[] = [main, ...from.partOf.flatMap(([id, m]) => (m === main.id ? planned.get(id) ?? [] : []))], k = plateOf.get(main.id) ?? -1, plate = project.printing.plates[k], node = (o: PlanObject): SceneNode => project.nodes[o.id]!;
    const now: Settings = { ...plan.globalSettings, ...main.settings }, helpers = from.helpers.filter((h) => h.main === main.id), happens = (from.plates[k]?.events ?? []).filter((e) => e.kind === 'filament');
    // ---- 1: as it is now
    const touch = touchingOf({
      own: [...set.flatMap((o) => worn(project, node(o)).map(([, id]) => number(id))), ...happens.map((e) => String(e.filament))],
      places: [main.settings, ...set.map((o) => o.partSettings), ...main.ranges.map((r) => r.settings), ...helpers.filter((h) => h.kind === 'modifier').map((h) => ({ ...h.settings, extruder: h.filament }))],
      all: undefined, object: now,
    });
    const welds = weldsAt({ value: (key) => now[key] ?? plan.process.settings[key], prints: touch.prints.map(typeOf), typeOf }).length > 0;
    // ---- 2: beside what was opened
    const same = setup && set.every((o) => {
      const f = node(o).filePrint;
      return !!f?.types && f.types.join('|') === openedMaterials(project, node(o)).join('|') && !!f.plate && f.plate.id === plate?.id && alike(o.partSettings ?? {}, f.partSettings ?? {});
    }) && ((f) => {
      const ranges = f.ranges ?? [], was = file.plates?.[plate!.id]?.events?.filter((e) => e.kind === 'filament') ?? [];
      return alike(now, { ...file.settings, ...f.settings }) && was.length === happens.length &&
        main.ranges.length === ranges.length && main.ranges.every((r, i) => sameFilament(r.settings[OWN], ranges[i]!.settings[OWN]) && alike(r.settings, ranges[i]!.settings)) &&
        helpers.every((h) => { const said = project.nodes[h.id]!.filePrint!.partSettings ?? {}; return sameFilament(h.filament, said[OWN]) && alike(h.settings, said); });
    })(node(main).filePrint!);
    const held = String(now['enable_support'] ?? '0') === '1' || ['raft_layers', 'enforce_support_layers'].some((key) => Number(now[key] ?? 0) > 0);
    return { ids: set.map((o) => o.id), k, same, welds, inks: [...touch.prints, ...(held ? [touch.contact, touch.body] : [])], rinses: RINSES.some((key) => String(now[key] ?? '0') === '1') };
  });

  const rinse = project.printing.plates.map((pl, k): FileRules['rinse'][number] => {
    const on = objects.filter((o) => o.k === k), ids = new Set(on.flatMap((o) => o.inks));
    // Which nozzle prints a filament is only known where the file says so; else they may share one.
    const { mapMode, maps } = from.plates[k] ?? {}, used = slots.flatMap((s, i) => (ids.has(String(i + 1)) ? [{ type: touchTypeOf(s), nozzle: mapMode === 'Manual' ? maps?.[i] ?? 1 : 1 }] : []));
    const types = [...new Set(used.map((u) => u.nozzle))].map((z) => used.filter((u) => u.nozzle === z).map((u) => u.type)).filter(mixes).flat();
    // Nothing that was printed here has gone to another plate either.
    const all = Object.values(project.nodes).every((n) => n.filePrint?.plate?.id !== pl.id || !plateOf.has(n.id) || plateOf.get(n.id) === k);
    return types.length ? { types: [...new Set(types)].sort(), on: on.some((o) => o.rinses), kept: all && on.every((o) => o.same) } : null;
  });
  const of = (which: (o: (typeof objects)[number]) => boolean): Set<string> => new Set(objects.filter(which).flatMap((o) => o.ids));
  return { again: of((o) => !o.same), stuck: of((o) => !o.same && o.welds), rinse };
}
