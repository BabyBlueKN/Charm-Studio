/**
 * Test files only: a second opinion on a saved 3MF, from its bytes alone. It takes nothing from the code it judges (`fileRules`, `touching`, `keepGap`),
 * not even the list of materials that part from each other, so a mistake there cannot hide here. Whole triangles of paint only.
 */
import { strFromU8, unzipSync } from 'fflate';

export interface Refereed {
  objects: { name: string; plate: number; /** Support would weld itself to it: no gap, and no other material that comes off. */ welds: boolean; /** All of it that has to do with support, contact and materials. */ look: string; gap: number }[];
  /** `mixed`: PLA and PETG go through one nozzle there. `rinses`: a part there takes what is rinsed out. */
  plates: { mixed: boolean; rinses: boolean; look: string }[];
}
const ABOUT = /support|interface|raft|flush_into/, FILAMENTS = ['extruder', 'wall_filament', 'sparse_infill_filament', 'solid_infill_filament'];
const metas = (xml: string): Record<string, string> => Object.fromEntries([...xml.matchAll(/<metadata key="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));

export function referee(bytes: Uint8Array): Refereed {
  const z = unzipSync(bytes), text = (k: string): string => (z[k] ? strFromU8(z[k]) : ''), cfg = JSON.parse(text('Metadata/project_settings.config')) as Record<string, string | string[]>, types = cfg['filament_type'] as string[], printer = String(cfg['printer_settings_id']);
  const model = text('Metadata/model_settings.config'), plateXml = model.split('<plate>').slice(1), rangeXml = text('Metadata/layer_config_ranges.xml').split('<object id="').slice(1), changes = text('Metadata/custom_gcode_per_layer.xml').split('<plate>').slice(1);
  const plateOf = (id: string): number => plateXml.findIndex((p) => p.includes(`<metadata key="object_id" value="${id}"/>`));
  const objects = model.split('<plate>')[0]!.split('<object id="').slice(1).map((xml, i) => {
    const id = /^\d+/.exec(xml)![0], [head, ...parts] = xml.split('<part id="'), own = metas(head!), plate = plateOf(id), one = (k: string): string | undefined => own[k] ?? (cfg[k] === undefined ? undefined : String(cfg[k]));
    const used = new Set<string>(), use = (n: string | undefined): void => { if (n && n !== '0') used.add(n); };
    for (const p of parts) {
      const mine = metas(p), normal = p.includes('subtype="normal_part"'), painted = [...text(`3D/Objects/object_${/^\d+/.exec(p)![0]}.model`).matchAll(/<triangle [^>]*?(?:paint_color="([^"]+)")?\/>/g)].map((m) => m[1]);
      if (!normal && !p.includes('subtype="modifier_part"')) continue;
      for (const k of FILAMENTS.slice(1)) use(mine[k]);
      if (!normal) { use(mine['extruder']); continue; }
      for (const c of new Set(painted)) use(c === undefined ? mine['extruder'] ?? own['extruder'] : c.length === 1 ? String(Number.parseInt(c, 16) / 4) : String(Number.parseInt(c[0]!, 16) + 3));
    }
    for (const k of FILAMENTS.slice(1)) use(own[k]);
    const ranges = rangeXml.find((r) => r.startsWith(`${i + 1}"`)) ?? '', later = [...(changes[plate] ?? '').matchAll(/type="2" extruder="(\d+)"/g)].map((m) => m[1]!);
    for (const m of ranges.matchAll(/opt_key="([^"]+)">([^<]*)</g)) if (FILAMENTS.includes(m[1]!)) use(m[2]);
    later.forEach(use);
    const prints = [...used].map((n) => types[Number(n) - 1]!), by = (k: string): string | null => { const n = Number(one(k) ?? 0); return n ? types[n - 1]! : null; };
    const off = (t: string | null): boolean => t !== null && ['PLA', 'PETG'].includes(t) && prints.every((p) => (t === 'PLA' ? /^PETG(-|$)/ : /^PLA(-|$)/).test(p)), contact = by('support_interface_filament'), body = by('support_filament'), zero = (k: string): boolean => one(k) !== undefined && Number(one(k)) < 0.04;
    const welds = (zero('support_top_z_distance') && !off(one('support_interface_top_layers') === '0' ? body : contact)) || ((zero('support_bottom_z_distance') || zero('raft_contact_distance')) && !(off(contact) && off(body)));
    const held = one('enable_support') === '1' || Number(one('raft_layers') ?? 0) > 0 || Number(one('enforce_support_layers') ?? 0) > 0, keys = [...new Set([...Object.keys(cfg), ...Object.keys(own)])].filter((k) => ABOUT.test(k)).sort();
    // Another roll of the same material is only another colour.
    const look = JSON.stringify([printer, types, plate, [...new Set(prints)].sort(), keys.map((k) => [k, one(k)]), ranges.replace(/^\d+/, '').replace(/(opt_key="(?:extruder|\w+_filament)">)(\d+)/g, (_, a: string, n: string) => a + (types[Number(n) - 1] ?? '')), later.map((n) => types[Number(n) - 1]), parts.map((p) => [/subtype="([^"]+)"/.exec(p)?.[1], Object.entries(metas(p)).flatMap(([k, v]) => (FILAMENTS.includes(k) ? [[k, types[Number(v) - 1] ?? '']] : ABOUT.test(k) ? [[k, v]] : []))])]);
    return { name: own['name']!, plate, welds, look, gap: Number(one('support_top_z_distance')), all: [...prints, ...(held ? [contact, body] : [])], rinses: one('flush_into_infill') === '1' || one('flush_into_objects') === '1' };
  });
  return {
    objects: objects.map(({ all: _, rinses: __, ...o }) => o),
    plates: plateXml.map((_, k) => { const on = objects.filter((o) => o.plate === k); return { mixed: new Set(on.flatMap((o) => o.all).filter(Boolean)).size > 1, rinses: on.some((o) => o.rinses), look: JSON.stringify(on.map((o) => o.look)) }; }),
  };
}
/** What must not be in the file `now`, saved from a design whose file, saved untouched, is `opened`: a risk its maker did not take in exactly the same way. */
export function faults(now: Refereed, opened: Refereed): string[] {
  const was = new Map(opened.objects.map((o) => [o.name, o]));
  // Rinsing may have been switched off for a neighbour's sake. That is no change to its support.
  const support = (look: string | undefined): string | undefined => look?.replace(/\["flush_into_\w+","[^"]*"\],?/g, '');
  return [
    ...now.objects.filter((o) => o.welds && support(o.look) !== support(was.get(o.name)?.look)).map((o) => `support welds itself to ${o.name}`),
    // A part that was taken away leaves the others as they were.
    ...now.plates.flatMap((p, k) => (p.mixed && p.rinses && (JSON.parse(p.look) as string[]).some((l) => !(JSON.parse(opened.plates[k]!.look) as string[]).includes(l)) ? [`a mix is rinsed into plate ${k + 1}`] : [])),
  ];
}
