import type { Mesh } from './writer';

/** A level place that looks up: a top, or one step of a surface made of steps, such as the support the app makes. `down`, `up`: how much of its rim goes down from there, and how much goes on up, mm. `cell`: the side of the squares it is made of, when its whole rim goes along x and y in short pieces, else 0. */
export interface LevelStep { z: number; mm2: number; down: number; up: number; cell: number; faces: number[] }

/** All level places of a mesh that look up, by the corners they share. Two corners at the same place count as one only when the mesh has them as one. */
export function levelSteps({ positions: p, indices: t }: Pick<Mesh, 'positions' | 'indices'>): LevelStep[] {
  const level: number[] = [], isLevel = new Uint8Array(t.length / 3);
  const twice = (a: number, b: number, c: number): number => (p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[b + 1]! - p[a + 1]!) * (p[c]! - p[a]!);
  for (let q = 0; q < t.length; q += 3) {
    const a = 3 * t[q]!, b = 3 * t[q + 1]!, c = 3 * t[q + 2]!, z = p[a + 2]!;
    if (Math.max(Math.abs(z - p[b + 2]!), Math.abs(z - p[c + 2]!)) < 1e-5 && twice(a, b, c) > 0) { level.push(q); isLevel[q / 3] = 1; }
  }
  if (!level.length) return [];
  const many = p.length / 3, rim = new Set<number>(), leads = new Map<number, number>();
  const first = (i: number): number => { let k = i; while ((leads.get(k) ?? k) !== k) k = leads.get(k)!; if (k !== i) leads.set(i, k); return k; };
  for (const q of level) for (let i = 0; i < 3; i++) {
    const a = t[q + i]!, b = t[q + ((i + 1) % 3)]!;
    leads.set(first(a), first(b));
    // An edge that two level faces share is not the rim.
    if (!rim.delete(b * many + a)) rim.add(a * many + b);
  }
  const places = new Map<number, LevelStep>(), pieces = new Map<LevelStep, number>();
  for (const q of level) {
    const a = 3 * t[q]!, key = first(t[q]!), place = places.get(key) ?? { z: p[a + 2]!, mm2: 0, down: 0, up: 0, cell: Infinity, faces: [] };
    place.mm2 += twice(a, 3 * t[q + 1]!, 3 * t[q + 2]!) / 2;
    place.faces.push(q / 3);
    places.set(key, place);
  }
  // The face on the other side of each edge of the rim says which way it goes on.
  for (let q = 0; q < t.length; q += 3) if (!isLevel[q / 3]) for (let i = 0; i < 3; i++) {
    const a = t[q + i]!, b = t[q + ((i + 1) % 3)]!;
    if (!rim.has(b * many + a)) continue;
    const place = places.get(first(a))!, x = Math.abs(p[3 * a]! - p[3 * b]!), y = Math.abs(p[3 * a + 1]! - p[3 * b + 1]!), long = Math.hypot(x, y);
    pieces.set(place, (pieces.get(place) ?? 0) + 1);
    place.cell = Math.min(x, y) < 1e-4 ? Math.min(place.cell, long) : 0;
    if (p[3 * t[q + ((i + 2) % 3)]! + 2]! > p[3 * a + 2]!) place.up += long; else place.down += long;
  }
  // A box has such a rim too, but of few long pieces.
  for (const place of places.values()) { const many = pieces.get(place) ?? 0; if (many < 12 || place.down + place.up > 2 * many * place.cell) place.cell = 0; }
  return [...places.values()];
}
