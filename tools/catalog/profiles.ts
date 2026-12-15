/**
 * Reading slicer profile folders (Bambu Studio and OrcaSlicer use the same format): every JSON
 * file below a folder by its preset name, with inheritance and `include` templates resolved.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

export type Raw = Record<string, unknown>;

export function readJson(path: string): Raw {
  return JSON.parse(readFileSync(path, 'utf8')) as Raw;
}

/** Every .json file below a folder, in a fixed order. */
export function jsonFiles(dir: string): string[] {
  return readdirSync(dir)
    .sort()
    .flatMap((f) => {
      const path = join(dir, f);
      return statSync(path).isDirectory() ? jsonFiles(path) : f.endsWith('.json') ? [path] : [];
    });
}

export interface Profiles {
  names: string[];
  raw: Map<string, Raw>;
  resolve(name: string): Raw;
}

/**
 * Resolve a profile by name: own keys, then included templates, then the inherited parent.
 * Vendor presets sit in subfolders (filament/SUNLU, filament/Polymaker), so the search is
 * recursive. Two files with one preset name would make the result depend on the file order.
 */
export function resolver(...dirs: string[]): Profiles {
  const byName = new Map<string, Raw>();
  for (const dir of dirs)
    for (const path of jsonFiles(dir)) {
      const d = readJson(path);
      if (typeof d.name !== 'string') continue;
      if (byName.has(d.name)) throw new Error(`Two profiles are named "${d.name}" (${path}).`);
      byName.set(d.name, d);
    }
  const cache = new Map<string, Raw>();
  const resolve = (name: string): Raw => {
    const hit = cache.get(name);
    if (hit) return hit;
    const own = byName.get(name);
    if (!own) throw new Error(`Profile not found: ${name}`);
    const out: Raw = {};
    if (typeof own.inherits === 'string' && own.inherits) Object.assign(out, resolve(own.inherits));
    for (const inc of (own.include as string[] | undefined) ?? []) Object.assign(out, resolve(inc));
    Object.assign(out, own);
    cache.set(name, out);
    return out;
  };
  return { names: [...byName.keys()], raw: byName, resolve };
}

export const str = (v: unknown, i = 0): string | null => {
  const x = Array.isArray(v) ? v[i] : v;
  return typeof x === 'string' && x !== 'nil' && x !== '' ? x : null;
};
export const num = (v: unknown, i = 0): number | null => {
  const s = str(v, i);
  if (s === null) return null;
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? n : null;
};
