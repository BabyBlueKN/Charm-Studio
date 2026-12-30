/** What a sliced plate says about each part of a cookie set: read from Bambu Studio's G-code for `check-cookie-set.ts`. */

import { FIRST_LABEL } from '../../packages/bambu3mf/src/labels';

// The writer assigns FIRST_LABEL + the exported root index. Studio can
// renumber objects, so follow the instance label in each file independently.
function instances(model: string) {
  const objects = new Map<string, { settings: string }>();
  for (const [, id, body] of model.matchAll(/<object id="(\d+)"[^>]*>([\s\S]*?)<\/object>/g)) {
    if (objects.has(id!)) throw new Error('ambiguous object identity: duplicate object id');
    objects.set(id!, { settings: body!.split(/<part\b/)[0]! });
  }
  const labels = new Map<string, { settings: string }>();
  for (const [block] of model.matchAll(/<model_instance>[\s\S]*?<\/model_instance>/g)) {
    const ids = [...block.matchAll(/key="object_id" value="(\d+)"/g)];
    const tags = [...block.matchAll(/key="identify_id" value="(\d+)"/g)];
    const label = tags[0]?.[1], object = objects.get(ids[0]?.[1] ?? '');
    if (!object || !label || Number(label) === 0 || ids.length !== 1 || tags.length !== 1 || labels.has(label))
      throw new Error('missing or ambiguous instance identity');
    labels.set(label, object);
  }
  if (objects.size !== labels.size || new Set(labels.values()).size !== objects.size)
    throw new Error('missing or repeated object identity');
  return labels;
}

export function matchParts(parts: PartFacts[], roots: readonly string[], source: string, sliced: string) {
  const original = instances(source), kept = instances(sliced), remaining = new Set(roots);
  const matches = new Map<PartFacts, { id: string; settings: string }>();
  if (original.size !== roots.length || kept.size !== roots.length)
    throw new Error('object identity count differs from exported roots');
  for (const part of parts) {
    const after = kept.get(part.id);
    const id = original.has(part.id) && roots[Number(part.id) - FIRST_LABEL];
    if (!after || !id || !remaining.delete(id))
      throw new Error('unknown or repeated object identity for label ' + part.id);
    matches.set(part, { id, settings: after.settings });
  }
  if (remaining.size) throw new Error('missing sliced object identity');
  return matches;
}

// A material can have several rows, one for each extruder variant. If the
// slice does not identify the variant, only a unanimous value is usable.
export function toolValue(settings: Record<string, string | string[]>, key: string, slot: number, variant?: string) {
  const values = [settings[key] ?? []].flat(), owners = [settings.filament_self_index ?? []].flat();
  const variants = [settings.filament_extruder_variant ?? []].flat();
  if (!owners.length) return values[slot];
  const rows = owners.flatMap((owner, i) => Number(owner) === slot + 1 ? [i] : []);
  const selected = variant && rows.length > 1 ? rows.filter((i) => variants[i] === variant) : rows;
  const distinct = new Set(selected.map((i) => values[i]));
  return distinct.size === 1 ? values[selected[0]!] : undefined;
}

interface ToolFacts { nozzleC: Set<number>; volumeMm3: number }
export interface ZoneFacts { fromMm: number; toMm: number; /** Thickness of each layer that lies in the zone, without repeats. */ layersMm: number[]; count: number; /** The fastest move of each kind of line, mm/s. */ speed: Record<string, number>; /** Millimetres of each kind of line. */ length: Record<string, number>; /** Accelerations used for each kind of line, mm/s². */ push: Record<string, number[]>; /** Widths of the lines of each kind, mm. */ widths: Record<string, number[]>; /** The most plastic in a second, mm³. */ flow: number }
export interface PartFacts { id: string; box: [number, number, number, number]; topMm: number; /** Plastic pushed out, mm³. */ volumeMm3: number; /** Heights a layer of this part ends on. */ tops: number[]; kinds: Set<string>; filaments: Set<number>; tools: Map<number, ToolFacts>; nozzleC: Set<number>; zone(from: number, to: number): ZoneFacts }
export interface PlateFacts { config: Map<string, string>; parts: PartFacts[]; bedC: number[]; changes: number; tower: boolean; brimOf: Set<string>; support: boolean; minutes: number; grams: number }

interface Line { z: number; kind: string; mm: number; speed: number; push: number; width: number; flow: number }
const AREA = Math.PI * (1.75 / 2) ** 2;
const seconds = (t: string) => [['d', 86400], ['h', 3600], ['m', 60], ['s', 1]].reduce((n, [u, f]) => n + Number(new RegExp(`(\\d+)${u}`).exec(t)?.[1] ?? 0) * Number(f), 0);

export function plateFacts(code: string): PlateFacts {
  const head = (name: string) => new RegExp(`${name}\\s*: ([^;\\n]*)`).exec(code.slice(0, 4000))?.[1]?.trim() ?? '';
  const config = new Map([...code.slice(code.indexOf('; CONFIG_BLOCK_START'), code.indexOf('; CONFIG_BLOCK_END')).matchAll(/^; ([\w.-]+) = (.*)$/gm)].map((m) => [m[1]!, m[2]!.trim()]));
  const found = new Map<string, { lines: Line[]; box: [number, number, number, number]; e: number; filaments: Set<number>; tools: Map<number, ToolFacts>; nozzleC: Set<number> }>();
  const hot = new Map<number, number>();
  const beds = new Set<number>(), brimOf = new Set<string>();
  let x = 0, y = 0, z = 0, f = 0, kind = '', part = '', tool = 0, changes = 0, tower = false, support = false, push = 0, width = 0;
  // Bambu Studio marks where a part starts and stops only when there are several on the plate.
  const alone = !code.includes('\n; start printing object');
  for (const raw of code.slice(code.indexOf('; EXECUTABLE_BLOCK_START')).split(/\r?\n/)) {
    let m: RegExpExecArray | null;
    if (raw.startsWith(';')) {
      if ((m = /^; Z_HEIGHT: ([\d.]+)/.exec(raw))) z = Number(m[1]);
      else if ((m = /^; FEATURE: (.*)/.exec(raw))) kind = m[1]!.trim();
      else if ((m = /^; LINE_WIDTH: ([\d.]+)/.exec(raw))) width = Number(m[1]);
      else if ((m = /^; start printing object, unique label id: (\d+)/.exec(raw))) part = m[1]!;
      else if (raw.startsWith('; stop printing object')) part = '';
      else if (alone && (m = /^; OBJECT_ID: (\d+)/.exec(raw))) part = m[1]!;
      continue;
    }
    const line = raw.replace(/;.*/, '').trim();
    if ((m = /^T(\d+)(?: H-?\d+)?$/.exec(line)) && Number(m[1]) < 64) { if (part || kind) changes += Number(m[1]) === tool ? 0 : 1; tool = Number(m[1]); continue; }
    if ((m = /^M1[49]0 S(\d+)/.exec(line))) { beds.add(Number(m[1])); continue; }
    if (/^M10[49]\s/.test(line)) {
      const target = /(?:^|\s)T(\d+)(?=\s|$)/.exec(line);
      const degrees = /\sS(\d+(?:\.\d+)?)(?=\s|$)/.exec(line);
      // Untargeted standby commands do not describe the printing nozzle.
      if (degrees && (target || !/pre (cooling|heating)/.test(raw))) {
        hot.set(target ? Number(target[1]) : tool, Number(degrees[1]));
      }
      continue;
    }
    if ((m = /^M204 (?:P\d+ )?S(\d+)/.exec(line))) { push = Number(m[1]); continue; }
    if (!(m = /^G([0123]) /.exec(line))) continue;
    const at = (axis: string) => { const v = new RegExp(`${axis}(-?[\\d.]+)`).exec(line); return v ? Number(v[1]) : undefined; };
    const nx = at('X') ?? x, ny = at('Y') ?? y, e = at('E') ?? 0;
    f = at('F') ?? f;
    let mm = Math.hypot(nx - x, ny - y);
    if (Number(m[1]) > 1) {
      const i = at('I') ?? 0, j = at('J') ?? 0, r = Math.hypot(i, j), a = Math.atan2(-j, -i), b = Math.atan2(ny - y - j, nx - x - i);
      let turn = Number(m[1]) === 3 ? b - a : a - b;
      if (turn <= 1e-9) turn += 2 * Math.PI;
      mm = r * turn;
    }
    x = nx; y = ny;
    if (!(e > 0) || !(mm > 0)) continue;
    if (/tower/i.test(kind)) { tower = true; continue; }
    if (/support/i.test(kind)) support = true;
    if (/brim|skirt/i.test(kind)) { brimOf.add(part || 'plate'); continue; }
    if (!part || !kind || kind === 'Custom') continue;
    let p = found.get(part);
    if (!p) found.set(part, (p = { lines: [], box: [Infinity, Infinity, -Infinity, -Infinity], e: 0, filaments: new Set(), tools: new Map(), nozzleC: new Set() }));
    p.box = [Math.min(p.box[0], x), Math.min(p.box[1], y), Math.max(p.box[2], x), Math.max(p.box[3], y)];
    p.e += e;
    p.filaments.add(tool);
    const degrees = hot.get(tool) ?? 0;
    p.nozzleC.add(degrees);
    let extrusion = p.tools.get(tool);
    if (!extrusion) p.tools.set(tool, (extrusion = { nozzleC: new Set(), volumeMm3: 0 }));
    extrusion.nozzleC.add(degrees);
    extrusion.volumeMm3 += e * AREA;
    const last = p.lines.at(-1);
    const flow = (e * AREA * f) / 60 / mm;
    if (last && last.z === z && last.kind === kind && last.speed === f && last.push === push && last.width === width) { last.mm += mm; if (mm > 0.5) last.flow = Math.max(last.flow, flow); }
    // Very short moves are rounded too coarsely to tell their flow.
    else p.lines.push({ z, kind, mm, speed: f, push, width, flow: mm > 0.5 ? flow : 0 });
  }
  const parts = [...found].map(([id, p]): PartFacts => {
    const tops = [...new Set(p.lines.map((l) => l.z))].sort((a, b) => a - b);
    return {
      id, box: p.box, topMm: tops.at(-1) ?? 0, volumeMm3: p.e * AREA, tops, kinds: new Set(p.lines.map((l) => l.kind)), filaments: p.filaments, tools: p.tools, nozzleC: p.nozzleC,
      zone(from, to) {
        const inside = (t: number) => t > from + 1e-4 && t <= to + 1e-4, speed: Record<string, number> = {}, length: Record<string, number> = {}, push: Record<string, Set<number>> = {}, widths: Record<string, Set<number>> = {};
        let flow = 0;
        for (const l of p.lines) if (inside(l.z)) { speed[l.kind] = Math.max(speed[l.kind] ?? 0, l.speed / 60); length[l.kind] = (length[l.kind] ?? 0) + l.mm; (push[l.kind] ??= new Set()).add(l.push); (widths[l.kind] ??= new Set()).add(l.width); flow = Math.max(flow, l.flow); }
        const sorted = (r: Record<string, Set<number>>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, [...v].sort((a, b) => a - b)]));
        const heights = tops.flatMap((t, i) => (inside(t) ? [Math.round((t - (tops[i - 1] ?? 0)) * 1000) / 1000] : []));
        return { fromMm: from, toMm: to, layersMm: [...new Set(heights)].sort((a, b) => a - b), count: heights.length, speed, length, push: sorted(push), widths: sorted(widths), flow };
      },
    };
  });
  return { config, parts, bedC: [...beds].filter((b) => b > 0), changes, tower, brimOf, support, minutes: Math.round(seconds(head('total estimated time')) / 60), grams: Number(head('total filament weight \\[g\\]').split(',').reduce((n, v) => n + Number(v), 0).toFixed(2)) };
}
