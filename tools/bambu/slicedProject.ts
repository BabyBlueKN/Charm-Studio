/** A saved project as the estimate takes it (packages/bambu3mf/src/estimate.ts), for comparing it with what the slicer made of the same file. */
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { paintMark } from '@charm-studio/bambu3mf';
import type { EstimateFilament } from '../../packages/bambu3mf/src/estimate';
import type { Config, ObjectInput, PlateInput } from '../../packages/bambu3mf/src/writer';

const marks = new Map(Array.from({ length: 32 }, (_, i) => [paintMark(i + 1), i + 1]));
const keys = (text: string): Record<string, string> => Object.fromEntries([...text.matchAll(/<metadata key="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));

/** As the app has it: each solid of an object is a part with its filament and its own settings, and helper shapes come after the part they stand behind. Heights of layers that follow the shape are read with it. */
export function projectOf(file: string) {
  const zip = unzipSync(readFileSync(file)), config = strFromU8(zip['Metadata/model_settings.config']!), settings = JSON.parse(strFromU8(zip['Metadata/project_settings.config']!)) as Record<string, string | string[]>, main = strFromU8(zip['3D/3dmodel.model']!), ids: number[] = [], heights = new Map((zip['Metadata/layer_heights_profile.txt'] ? strFromU8(zip['Metadata/layer_heights_profile.txt']) : '').split('\n').filter(Boolean).map((l): [number, string] => [Number(/object_id=(\d+)/.exec(l)![1]), l.split('|')[1]!]));
  const said = zip['Metadata/layer_config_ranges.xml'] ? strFromU8(zip['Metadata/layer_config_ranges.xml']) : '';
  /** Heights with settings of their own, of the object at this place, from 1 on. */
  const rangesOf = (n: number) => [...(new RegExp(`<object id="${n}">([\\s\\S]*?)</object>`).exec(said)?.[1] ?? '').matchAll(/<range min_z="([^"]+)" max_z="([^"]+)">([\s\S]*?)<\/range>/g)].map((r) => ({ minZ: Number(r[1]), maxZ: Number(r[2]), settings: Object.fromEntries([...r[3]!.matchAll(/opt_key="([^"]+)">([^<]*)</g)].map((o) => [o[1]!, o[2]!])) }));
  const objects = [...config.matchAll(/<object id="(\d+)">([\s\S]*?)<\/object>/g)].map(([, id, body]): ObjectInput => {
    ids.push(Number(id));
    const [head, ...parts] = body!.split('<part '), own = keys(head!), filament = Number(own.extruder ?? 1), solids = parts.filter((p) => /subtype="(normal|modifier)_part"/.test(p));
    // Turned or moved up as the plate has it; along the plate it makes no difference.
    const turned = (text: string | undefined): number[] => text?.split(' ').map(Number) ?? [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], place = turned(new RegExp(`<item objectid="${id}"[^>]*transform="([^"]+)"`).exec(main)?.[1]), moved = (m: number[], [x, y, z]: number[]): number[] => [0, 1, 2].map((k) => m[k]! * x! + m[3 + k]! * y! + m[6 + k]! * z! + m[9 + k]!);
    const volumes = solids.map((p) => {
      const part = Number(/^id="(\d+)"/.exec(p)![1]), { extruder, name, matrix: _m, ...more } = keys(p), ink = Number(extruder ?? filament), text = strFromU8(zip[`3D/Objects/object_${part}.model`]!), within = turned(new RegExp(`<component [^>]*objectid="${part}"[^>]*transform="([^"]+)"`).exec(main)?.[1]), positions: number[] = [], indices: number[] = [], paint: number[] = [];
      for (const m of text.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)) positions.push(...moved(place, moved(within, [Number(m[1]), Number(m[2]), Number(m[3])])));
      for (const m of text.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"(?: paint_color="([^"]+)")?/g)) { indices.push(Number(m[1]), Number(m[2]), Number(m[3])); paint.push((m[4] && marks.get(m[4])) || ink); }
      return { name: name ?? '', filament: ink, settings: more as Config, helper: p.includes('subtype="modifier_part"'), mesh: { positions, indices, paint: Uint8Array.from(paint) } };
    }), lead = volumes.find((v) => !v.helper)!;
    let low = Infinity;
    for (const v of volumes) if (!v.helper) for (let k = 2; k < v.mesh.positions.length; k += 3) low = Math.min(low, v.mesh.positions[k]!);
    for (const { mesh } of volumes) for (let k = 2; k < mesh.positions.length; k += 3) mesh.positions[k]! -= low;
    const extra = volumes.filter((v) => v !== lead).map(({ helper, ...v }) => (helper ? { ...v, kind: 'modifier_part' } : { ...v, own: true as const }));
    return { name: id!, filament: lead.filament, mesh: lead.mesh, partSettings: lead.settings, extra, settings: own, ranges: rangesOf(ids.length), transform: place, ...(heights.get(ids.length) && { layers: heights.get(ids.length) }) } as unknown as ObjectInput;
  });
  const plates = config.split('<plate>').slice(1).map((body): PlateInput => { const k = keys(body.split('<model_instance>')[0]!); return { objects: [...body.matchAll(/key="object_id" value="(\d+)"/g)].map((m) => ids.indexOf(Number(m[1]))), printSequence: k.print_sequence ?? settings.print_sequence, filamentMapMode: k.filament_map_mode, filamentMaps: k.filament_maps?.split(' ').map(Number) } as unknown as PlateInput; });
  const at = (key: string, i: number, or: number): number => { const v = settings[key], n = Number(Array.isArray(v) ? v[i] ?? v[0] : v); return Number.isFinite(n) ? n : or; }, hexes = settings.filament_colour as string[];
  // What a file leaves out is in the profile of the filament; these are the ones of PLA there.
  const filaments = hexes.map((hex, i): EstimateFilament => ({ hex, gramsPerCm3: at('filament_density', i, catalog.filaments.find((f) => f.id === (settings.filament_ids as string[])[i])?.densityGcm3 ?? 1.24), flow: at('filament_max_volumetric_speed', i * Math.max(1, Math.round([settings.filament_max_volumetric_speed ?? []].flat().length / hexes.length)), 21), coolSeconds: at('slow_down_layer_time', i, 4), primeMm3: at('filament_prime_volume', i, 30) }));
  return { objects, plates, settings: settings as Config, filaments };
}
