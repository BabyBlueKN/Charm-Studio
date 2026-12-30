/** A saved project as the estimate takes it (packages/bambu3mf/src/estimate.ts), for comparing it with what the slicer made of the same file. */
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { paintMark } from '@charm-studio/bambu3mf';
import type { EstimateFilament } from '../../packages/bambu3mf/src/estimate';
import type { Config, ObjectInput, PlateInput } from '../../packages/bambu3mf/src/writer';

const marks = new Map(Array.from({ length: 32 }, (_, i) => [paintMark(i + 1), i + 1]));
const keys = (text: string): Record<string, string> => Object.fromEntries([...text.matchAll(/<metadata key="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));

/** An object of several solids is taken as one, each in its filament. Heights of layers that follow the shape are read with it. */
export function projectOf(file: string) {
  const zip = unzipSync(readFileSync(file)), config = strFromU8(zip['Metadata/model_settings.config']!), settings = JSON.parse(strFromU8(zip['Metadata/project_settings.config']!)) as Record<string, string | string[]>, main = strFromU8(zip['3D/3dmodel.model']!), ids: number[] = [], heights = new Map((zip['Metadata/layer_heights_profile.txt'] ? strFromU8(zip['Metadata/layer_heights_profile.txt']) : '').split('\n').filter(Boolean).map((l): [number, string] => [Number(/object_id=(\d+)/.exec(l)![1]), l.split('|')[1]!]));
  const said = zip['Metadata/layer_config_ranges.xml'] ? strFromU8(zip['Metadata/layer_config_ranges.xml']) : '';
  /** Heights with settings of their own, of the object at this place, from 1 on. */
  const rangesOf = (n: number) => [...(new RegExp(`<object id="${n}">([\\s\\S]*?)</object>`).exec(said)?.[1] ?? '').matchAll(/<range min_z="([^"]+)" max_z="([^"]+)">([\s\S]*?)<\/range>/g)].map((r) => ({ minZ: Number(r[1]), maxZ: Number(r[2]), settings: Object.fromEntries([...r[3]!.matchAll(/opt_key="([^"]+)">([^<]*)</g)].map((o) => [o[1]!, o[2]!])) }));
  const objects = [...config.matchAll(/<object id="(\d+)">([\s\S]*?)<\/object>/g)].map(([, id, body]): ObjectInput => {
    ids.push(Number(id));
    const [head, ...parts] = body!.split('<part '), own = keys(head!), filament = Number(own.extruder ?? 1), positions: number[] = [], indices: number[] = [], paint: number[] = [];
    // Turned or moved up as the plate has it; along the plate it makes no difference.
    const place = new RegExp(`<item objectid="${id}"[^>]*transform="([^"]+)"`).exec(main)?.[1]!.split(' ').map(Number) ?? [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
    for (const p of parts) {
      if (!p.includes('subtype="normal_part"')) continue;
      const part = Number(/^id="(\d+)"/.exec(p)![1]), ink = Number(keys(p).extruder ?? filament), text = strFromU8(zip[`3D/Objects/object_${part}.model`]!), from = positions.length / 3;
      for (const m of text.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)) { const [x, y, z] = [Number(m[1]), Number(m[2]), Number(m[3])]; for (let k = 0; k < 3; k++) positions.push(place[k]! * x + place[3 + k]! * y + place[6 + k]! * z + place[9 + k]!); }
      for (const m of text.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"(?: paint_color="([^"]+)")?/g)) { indices.push(from + Number(m[1]), from + Number(m[2]), from + Number(m[3])); paint.push((m[4] && marks.get(m[4])) || ink); }
    }
    let low = Infinity;
    for (let k = 2; k < positions.length; k += 3) low = Math.min(low, positions[k]!);
    for (let k = 2; k < positions.length; k += 3) positions[k]! -= low;
    return { name: id!, filament, mesh: { positions, indices, paint: Uint8Array.from(paint) }, settings: own, ranges: rangesOf(ids.length), transform: place, ...(heights.get(ids.length) && { layers: heights.get(ids.length) }) } as unknown as ObjectInput;
  });
  const plates = config.split('<plate>').slice(1).map((body): PlateInput => { const k = keys(body.split('<model_instance>')[0]!); return { objects: [...body.matchAll(/key="object_id" value="(\d+)"/g)].map((m) => ids.indexOf(Number(m[1]))), printSequence: k.print_sequence ?? settings.print_sequence, filamentMapMode: k.filament_map_mode, filamentMaps: k.filament_maps?.split(' ').map(Number) } as unknown as PlateInput; });
  const at = (key: string, i: number, or: number): number => { const v = settings[key], n = Number(Array.isArray(v) ? v[i] ?? v[0] : v); return Number.isFinite(n) ? n : or; }, hexes = settings.filament_colour as string[];
  // What a file leaves out is in the profile of the filament; these are the ones of PLA there.
  const filaments = hexes.map((hex, i): EstimateFilament => ({ hex, gramsPerCm3: at('filament_density', i, catalog.filaments.find((f) => f.id === (settings.filament_ids as string[])[i])?.densityGcm3 ?? 1.24), flow: at('filament_max_volumetric_speed', i * Math.max(1, Math.round([settings.filament_max_volumetric_speed ?? []].flat().length / hexes.length)), 21), coolSeconds: at('slow_down_layer_time', i, 4), primeMm3: at('filament_prime_volume', i, 30) }));
  return { objects, plates, settings: settings as Config, filaments };
}
