/**
 * The parts of a figure as a Bambu Studio project: laid on plates, with a filament for every colour. Parts printed with the same filaments lie
 * together, so that a plate of one colour needs no change of filament. Uses complete presets only; the file is not sliced here.
 */
import { arrange, makeSetup, plateGeometry, printerById, resolvePreset, toWorld, usableArea, type BambuCatalog, type PresetData, type VendorPresetData } from '@charm-studio/catalog';
import { modelingDefaults, printingDefaults, splitterDefaults } from '@charm-studio/defaults';
import { defaultPrintingSettings, type FilamentSlot } from '@charm-studio/document';
import { planPrint, type ObjectFeatures } from '@charm-studio/printopt';
import { buildBambuProject, TOWER_CLEARANCE_MM, TOWER_RESERVE_MM, type BambuExportResult, type PartMesh } from './project';
import { inTurns, purgePiece, type PurgePiece } from './purge';
import { MOST_PAINTED, type PartInput } from './writer';

export interface FigurePart extends PartMesh {
  name: string;
  /** Its filament, counted from 1. `paint` has those of single triangles. */
  filament: number;
}
export interface FigureInput {
  title: string;
  catalog: BambuCatalog;
  presets: PresetData;
  vendorPresets?: VendorPresetData | null;
  printerId: string;
  filaments: readonly Omit<FilamentSlot, 'id'>[];
  /** Lying as they are printed, in mm. */
  parts: readonly FigurePart[];
  /** Parts with several filaments are printed one after another ("by object"), each with a purge piece in place of the prime tower. */
  inTurn?: boolean;
  /** Each part with several filaments gets a plate, with a prime tower of its own. */
  alone?: boolean;
  /** Plastic of each filament that goes into the purge piece after a change, mm³. */
  purgeMm3?: number;
}
export type FigureResult = Exclude<BambuExportResult, { ok: true }> | (Extract<BambuExportResult, { ok: true }> & { /** The filaments of each plate, counted from 1. */ plates: number[][]; /** Plates printed one part after another, and the plastic in their purge pieces. */ turns: { plates: number; pieces: number; purgeMm3: number } });

const fail = (message: string): FigureResult => ({ ok: false, issues: [{ severity: 'error', message }] });

type Area = { x0: number; y0: number; x1: number; y1: number };
/** The largest straight area beside the places the printer keeps clear, with a margin. */
function clearOf(area: Area, excluded: readonly Area[], margin: number): Area {
  let a = area;
  for (const e of excluded) {
    if (e.x0 >= a.x1 || e.x1 <= a.x0 || e.y0 >= a.y1 || e.y1 <= a.y0) continue;
    a = [{ ...a, x0: e.x1 }, { ...a, x1: e.x0 }, { ...a, y0: e.y1 }, { ...a, y1: e.y0 }].sort((p, q) => (q.x1 - q.x0) * (q.y1 - q.y0) - (p.x1 - p.x0) * (p.y1 - p.y0))[0]!;
  }
  return { x0: a.x0 + margin, y0: a.y0 + margin, x1: a.x1 - margin, y1: a.y1 - margin };
}
/** Of a straight box, from its corners. */
function volumeOf(p: ArrayLike<number>): number {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3]!, p[i]!);
    hi[i % 3] = Math.max(hi[i % 3]!, p[i]!);
  }
  return hi.reduce((v, h, k) => v * (h - lo[k]!), 1);
}

export function buildFigureProject({ title, catalog, presets, vendorPresets, printerId, filaments, parts, inTurn, alone: apart, purgeMm3 }: FigureInput): FigureResult {
  const D = splitterDefaults.project, model = printerById(catalog, printerId);
  if (!model) return fail('Choose your printer first.');
  if (!model.presets.some((p) => p.nozzleMm === D.nozzleMm)) return fail(`${model.name} has no settings for a ${D.nozzleMm} mm nozzle.`);
  if (!parts.length) return fail('There is no part to save.');
  // Only filaments that are used, in the order given.
  const usedBy = parts.map((p) => {
    const used = new Set<number>(), n = p.indices.length / 3;
    for (let t = 0; t < n; t++) used.add(p.paint?.[t] || p.filament);
    return [...used].sort((a, b) => a - b);
  });
  const used = [...new Set(usedBy.flat())].sort((a, b) => a - b);
  if (used.some((f) => !filaments[f - 1])) return fail('A part has a colour without a filament.');
  if (used.length > MOST_PAINTED) return fail(`Bambu Studio takes at most ${MOST_PAINTED} colours. Choose fewer colours.`);
  const numberOf = (f: number): number => used.indexOf(f) + 1, slots = used.map((f, i) => ({ ...filaments[f - 1]!, id: `colour-${i + 1}` }));

  const setup = makeSetup(model, D.nozzleMm), { width, depth } = modelingDefaults.buildPlate, geometry = plateGeometry(model, { width, depth, height: width }, printingDefaults.plateGapRatio);
  const boxes = parts.map((p, i) => {
    const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < p.positions.length; k++) {
      const a = k % 3, v = p.positions[k]!;
      if (v < min[a]!) min[a] = v;
      if (v > max[a]!) max[a] = v;
    }
    return { id: `part-${i + 1}`, min, max, extruders: model.extruders.map((_, e) => e) };
  });
  const features = boxes.map((b, i): ObjectFeatures => {
    const heightMm = b.max[2] - b.min[2];
    return { id: b.id, name: parts[i]!.name, role: 'part', heightMm, regions: [{ kind: 'structural', cls: 'structural', minZ: 0, maxZ: heightMm }], note: null };
  });
  const planned = planPrint(catalog, setup, features, D.strategy);
  if (!planned.ok) return fail(planned.error);
  const plan = { ...planned.plan, globalSettings: { ...planned.plan.globalSettings, ...D.settings } };

  // The head passes over finished parts when they are printed one after another: what it needs is in the printer's preset.
  const head = resolvePreset(presets, 'machine', plan.machinePreset.name), mm = (key: string): number => Number.parseFloat(String(head[key])), P = { ...splitterDefaults.purge, ...(purgeMm3 && { volumeMm3: purgeMm3 }) };
  const room = { aroundMm: Math.max(mm('extruder_clearance_max_radius'), mm('extruder_clearance_dist_to_rod') || 0) + 1, underRodMm: mm('extruder_clearance_height_to_rod'), underLidMm: mm('extruder_clearance_height_to_lid') };
  if (inTurn && !(room.aroundMm > 0 && room.underRodMm > 0 && room.underLidMm > 0)) return fail(`Bambu Studio does not say how much room the head of the ${model.name} needs between parts. Save it layer by layer instead.`);
  const layerOf = (i: number): number => {
    const o = plan.objects.find((q) => q.id === boxes[i]!.id);
    return Math.min(...[o?.settings.layer_height, plan.globalSettings.layer_height, ...(o?.ranges.map((r) => r.settings.layer_height) ?? [])].flatMap((v) => (v === undefined ? [] : [Number.parseFloat(String(v))])).filter((v) => v > 0), splitterDefaults.project.nozzleMm / 2);
  };
  /** Each in the coordinates of its part, whose lowest corner is moved to 0, 0, 0. */
  const pieces = new Map<number, PurgePiece>();
  if (inTurn) parts.forEach((p, i) => {
    if (usedBy[i]!.length < 2) return;
    const { min } = boxes[i]!, piece = purgePiece({ positions: Float64Array.from(p.positions, (v, k) => v - min[k % 3]!), indices: p.indices, filament: p.filament, ...(p.paint && { paint: p.paint }) }, layerOf(i), P);
    if (piece) pieces.set(i, piece);
  });

  /** The parts of one colour by colour, then those with several, which share plates or (`alone`) have one each. */
  const build = (alone: boolean): FigureResult => {
    const groups = new Map<string, number[]>();
    parts.forEach((_, i) => {
      const key = usedBy[i]!.length === 1 ? String(usedBy[i]![0]) : alone ? `part ${i}` : 'several';
      groups.set(key, [...(groups.get(key) ?? []), i]);
    });
    const meshes = new Map<string, PartMesh>(), plateOf = new Map<string, number>(), plates: number[][] = [], extra = new Map<string, PartInput[]>(), turns = new Set<number>(), order: string[] = [];
    const painted = (p: FigurePart) => (p.paint ? { paint: Uint8Array.from(p.paint, (f) => (f ? numberOf(f) : 0)) } : {});
    for (const [key, list] of groups) {
      if (inTurn && key === 'several') {
        const area = clearOf(usableArea(geometry, boxes[0]!.extruders).area, geometry.excluded, printingDefaults.arrangeEdgeMarginMm), first = plates.length;
        // With its piece, from the part's own lowest corner.
        const sizes = list.map((i) => {
          const { min, max } = boxes[i]!, q = pieces.get(i), x0 = Math.min(0, q?.x0 ?? 0), y0 = Math.min(0, q?.y0 ?? 0);
          return { id: boxes[i]!.id, i, x0, y0, w: Math.max(max[0] - min[0], q?.x1 ?? 0) - x0, d: Math.max(max[1] - min[1], q?.y1 ?? 0) - y0, h: max[2] - min[2] };
        });
        const placed = inTurns(sizes, area.x1 - area.x0, area.y1 - area.y0, room);
        if (!placed) {
          const out = sizes.filter((s) => s.w > area.x1 - area.x0 || s.d > area.y1 - area.y0).map((s) => parts[s.i]!.name);
          return fail(`${out.join(', ')} ${out.length === 1 ? 'does' : 'do'} not fit on the plate of the ${model.name} together with the purge piece. Save it layer by layer, or cut ${out.length === 1 ? 'it' : 'them'} smaller first.`);
        }
        // A part alone on its plate prints by layer anyway: Bambu Studio's own tower wastes less there, when it finds room.
        const lone = (k: number): boolean => placed.filter((m) => m.plate === k).length === 1, tower = TOWER_RESERVE_MM + 2 * TOWER_CLEARANCE_MM + 8;
        for (const m of placed) {
          const s = sizes.find((v) => v.id === m.id)!, p = parts[s.i]!, k = first + m.plate, { min, max } = boxes[s.i]!, own = lone(m.plate) && (max[1] - min[1] + tower <= area.y1 - area.y0 || max[0] - min[0] + tower <= area.x1 - area.x0);
          if (own) {
            const [x, y] = toWorld(geometry, k, area.x0, area.y0), to = [x - min[0], y - min[1], 0];
            plateOf.set(m.id, k);
            order.push(m.id);
            plates[k] = usedBy[s.i]!;
            meshes.set(m.id, { indices: p.indices, positions: Float64Array.from(p.positions, (v, j) => v + to[j % 3]!), ...painted(p) });
            pieces.delete(s.i);
            continue;
          }
          const [wx, wy] = toWorld(geometry, k, area.x0 + m.x - s.x0, area.y0 + m.y - s.y0), by = [wx - min[0], wy - min[1], 0];
          plateOf.set(m.id, k);
          turns.add(k);
          order.push(m.id);
          plates[k] = [...new Set([...(plates[k] ?? []), ...usedBy[s.i]!])].sort((a, b) => a - b);
          meshes.set(m.id, { indices: p.indices, positions: Float64Array.from(p.positions, (v, j) => v + by[j % 3]!), ...painted(p) });
          const piece = pieces.get(s.i);
          if (piece) extra.set(m.id, piece.parts.map((e) => ({ ...e, filament: numberOf(e.filament), mesh: { ...e.mesh, positions: Float64Array.from(e.mesh.positions, (v, j) => v + [wx, wy, min[2]][j % 3]!) } })));
        }
        continue;
      }
      const r = arrange(geometry, list.map((i) => boxes[i]!), [], { spacingMm: printingDefaults.arrangeSpacingMm, edgeMarginMm: printingDefaults.arrangeEdgeMarginMm, maxPlates: printingDefaults.maxPlates, plateCount: 1 });
      const out = [...r.tooLarge, ...r.noRoom].map((id) => parts[boxes.findIndex((b) => b.id === id)]!.name);
      if (out.length) return fail(`${out.join(', ')} ${out.length === 1 ? 'does' : 'do'} not fit on the plate of the ${model.name}. Cut ${out.length === 1 ? 'it' : 'them'} smaller first.`);
      const first = plates.length;
      for (const m of r.moves) {
        const i = boxes.findIndex((b) => b.id === m.id), p = parts[i]!, k = first + m.plate;
        plateOf.set(m.id, k);
        plates[k] = [...new Set([...(plates[k] ?? []), ...usedBy[i]!])].sort((a, b) => a - b);
        // `moves` are for plates side by side, as `buildBambuProject` expects them: later groups start further on.
        meshes.set(m.id, { indices: p.indices, positions: Float64Array.from(p.positions, (v, j) => (j % 3 === 0 ? v + m.dx + first * geometry.pitchMm : j % 3 === 1 ? v + m.dy : v)), ...painted(p) });
        order.push(m.id);
      }
    }
    if (plates.length > printingDefaults.maxPlates) return fail(`The parts need more than ${printingDefaults.maxPlates} plates.`);
    // Printed one after another, the parts go in the order of the project.
    const ids = inTurn ? order : boxes.map((b) => b.id), nameOf = new Map(boxes.map((b, i) => [b.id, parts[i]!])), result = buildBambuProject({
      project: {
        name: title, rootIds: ids, nodes: Object.fromEntries(ids.map((id) => [id, { name: nameOf.get(id)!.name, filamentId: slots[numberOf(nameOf.get(id)!.filament) - 1]?.id ?? slots[0]!.id }])),
        printing: { ...defaultPrintingSettings(), printer: setup, filaments: slots, plates: plates.map((list, k) => ({ id: `plate-${k + 1}`, name: list.length === 1 ? slots[numberOf(list[0]!) - 1]!.colourName : `${list.length} colours` })) },
      },
      catalog, presets, vendorPresets: vendorPresets ?? null, plan, geometry, plateOf, meshes, ...(turns.size && { inTurn: turns, extra }),
    });
    const purged = [...pieces.values()].reduce((n, q) => n + q.parts.reduce((m, e) => m + volumeOf(e.mesh.positions) * (e.settings === P.full ? 1 : P.carryShare), 0), 0);
    return result.ok ? { ...result, plates: plates.map((l) => l.map(numberOf)), turns: { plates: turns.size, pieces: extra.size, purgeMm3: purged } } : result;
  };
  const together = build(!!apart && !inTurn);
  // A plate with several colours also needs room for a prime tower.
  return together.ok || parts.length < 2 || inTurn || apart ? together : build(true);
}
