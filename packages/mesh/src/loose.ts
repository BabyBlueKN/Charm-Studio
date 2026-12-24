/** Loose bits of a model (CX-62): crumbs that hang in the air beside it, and closed hollows inside that nobody will ever see. */
import { findBodies, pick } from './bodies';
import type { Local } from './cut';
import { edges, triangleArea, volumes } from './topology';
import type { TriMesh, Vec3 } from './types';

export interface LooseSizes {
  /** A body of its own is a crumb when it is no longer than this, mm, and holds no more than `crumbShare` of the largest one. */
  crumbMm: number;
  crumbShare: number;
  /** A closed hollow with no more than this share of the body around it is a leftover. A larger one was made on purpose. */
  hollowShare: number;
}
/** `hidden`: a hollow inside. `face`: its skin, to be shown before it goes. */
export interface LooseBit { shells: number[]; hidden: boolean; centre: Vec3; areaMm2: number; face: TriMesh }

/** The model has to be sound (`checkMesh`). */
export function looseBits(mesh: Local, sizes: LooseSizes): LooseBit[] {
  const e = edges(mesh.indices);
  if (e.shells < 2) return [];
  const { bodies } = findBodies(mesh, e), volume = volumes(mesh, e.shell, e.shells), largest = Math.max(...bodies.map(([s]) => volume[s!]!));
  const bit = (shells: number[], hidden: boolean): LooseBit => {
    const { positions, indices } = pick(mesh, e.shell, shells), n = indices.length / 3, centre: Vec3 = [0, 0, 0];
    let areaMm2 = 0;
    for (let t = 0; t < n; t++) areaMm2 += triangleArea(positions, indices, t);
    for (let i = 0; i < positions.length; i++) centre[i % 3]! += positions[i]! / (positions.length / 3);
    return { shells, hidden, centre, areaMm2, face: { positions, indices } };
  };
  const long = ({ positions: p }: TriMesh): number => { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3]!, p[i]!); hi[i % 3] = Math.max(hi[i % 3]!, p[i]!); } return Math.max(...lo.map((v, k) => hi[k]! - v)); };
  const out: LooseBit[] = [];
  for (const shells of bodies) {
    const own = volume[shells[0]!]!;
    if (own < largest && own <= sizes.crumbShare * largest) { const crumb = bit(shells, false); if (long(crumb.face) <= sizes.crumbMm) { out.push(crumb); continue; } }
    for (const s of shells.slice(1)) if (-volume[s]! <= sizes.hollowShare * own) out.push(bit([s], true));
  }
  // What lies in a hollow that goes would lie in solid material.
  return out.filter((b) => !b.hidden || !bodies.some(([s]) => !out.some((o) => o.shells.includes(s!)) && within(mesh, e.shell, s!, b.face)));
}
/** Whether a shell lies in the box of a hollow: near enough, as a hollow with something in it is kept. */
function within({ positions: p, indices: x }: TriMesh, shell: Int32Array, s: number, { positions: q }: TriMesh): boolean {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < q.length; i++) { lo[i % 3] = Math.min(lo[i % 3]!, q[i]!); hi[i % 3] = Math.max(hi[i % 3]!, q[i]!); }
  for (let t = 0; t < shell.length; t++) if (shell[t] === s) for (let i = 3 * t; i < 3 * t + 3; i++) if ([0, 1, 2].some((k) => p[3 * x[i]! + k]! < lo[k]! || p[3 * x[i]! + k]! > hi[k]!)) return false;
  return true;
}

/** The model without them. */
export function withoutBits(mesh: Local, bits: readonly LooseBit[]): Local {
  const e = edges(mesh.indices), gone = new Set(bits.flatMap((b) => b.shells)), q = pick(mesh, e.shell, Array.from({ length: e.shells }, (_, s) => s).filter((s) => !gone.has(s)));
  return { ...q, source: q.source.map((t) => mesh.source[t]!) };
}
