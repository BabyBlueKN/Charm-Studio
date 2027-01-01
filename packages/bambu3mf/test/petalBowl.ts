/** A made-up bowl for the tests: it stands on a round foot, and `petals` wide petals round its rim hang down a little, so each begins in the air and joins the rest `dropMm` higher. */
export interface Bowl { positions: number[]; indices: number[] }
export function petalBowl({ petals = 6, dropMm = 0.9, size = 1 }: { petals?: number; dropMm?: number; size?: number } = {}): Bowl {
  const round = 180, radii = [0, 4, 8, 11, 14, 17, 20, 21.5, 23, 24.5, 26, 27.5, 29, 30.5, 32], thick = 2, positions: number[] = [], indices: number[] = [];
  /** The underside: flat on the plate, up like a cone, and out to the petals. */
  const under = (r: number, a: number): number => {
    if (r <= 8) return 0;
    if (r <= 20) return ((r - 8) / 12) * 10;
    const out = Math.sin(((r - 20) / 12) * Math.PI) ** 2, side = Math.max(0, Math.cos(petals * a));
    // Between the petals it rises on.
    return 10 + (r - 20) * 0.05 - (dropMm + (r - 20) * 0.05) * out * side;
  };
  const at = (r: number, a: number, top: boolean): void => { positions.push(size * r * Math.cos(a), size * r * Math.sin(a), size * (under(r, a) + (top ? thick : 0))); };
  for (const top of [false, true]) { at(0, 0, top); for (const r of radii.slice(1)) for (let k = 0; k < round; k++) at(r, (2 * Math.PI * k) / round, top); }
  const rings = radii.length - 1, one = 1 + rings * round, on = (ring: number, k: number, top: boolean): number => (top ? one : 0) + (ring === 0 ? 0 : 1 + (ring - 1) * round + (k % round));
  const face = (a: number, b: number, c: number, turn: boolean): void => { indices.push(a, ...(turn ? [c, b] : [b, c])); };
  for (const top of [false, true]) for (let k = 0; k < round; k++) {
    face(on(0, 0, top), on(1, k, top), on(1, k + 1, top), !top);
    for (let g = 1; g < rings; g++) { face(on(g, k, top), on(g + 1, k, top), on(g + 1, k + 1, top), !top); face(on(g, k, top), on(g + 1, k + 1, top), on(g, k + 1, top), !top); }
  }
  for (let k = 0; k < round; k++) { const [a, b, c, d] = [on(rings, k, false), on(rings, k + 1, false), on(rings, k + 1, true), on(rings, k, true)]; indices.push(a, b, c, a, c, d); }
  return { positions, indices };
}
