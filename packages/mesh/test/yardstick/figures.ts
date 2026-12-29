import type { TriMesh } from '../../src/types';

export const figures = ['doll', 'braid', 'turtle'] as const;
export type Figure = TriMesh & { truth: Uint8Array; groove?: Float64Array; rgb: Uint8Array };
const { sin, cos, PI, abs, max, min, sqrt, exp } = Math;
const bell = (x: number) => exp(-x * x);
const clamp = (x: number) => max(0, min(1, x));

// Nominal face ownership follows grid edges. Rough seams instead follow the
// zero contour of the same vertex field used to carve the groove.
export function figure(kind: typeof figures[number], rough: boolean, scale = 1): Figure {
  const n = 180 * scale, rows = 168 * scale;
  const grooveField = [-rows];
  const positions = [0, 0, 0], indices: number[] = [], truth: number[] = [], rgb: number[] = [];
  const id = (i: number, j: number) => j === 0 ? 0 : j === rows ? 1 + n * (rows - 1) : 1 + n * (j - 1) + i % n;
  for (let j = 0; j <= rows; j++) for (let i = 0; i < n; i++) {
    const u = i / scale - 90, v = j / scale, a = PI * u / 90;
    const braid = kind === 'braid';
    const line = (x: number, y: number) => braid ? min(9 - abs(x), y - 32, 146 - y) : y - 94;
    const wave = (x: number, y: number) => rough ? 1.6 * sin(x * 0.46 + y * 0.31) + 0.7 * cos(y + x * 1.2) : 0;
    if (j < rows) {
      const d = line(u + 0.5 / scale, v + 0.5 / scale);
      const mix = rough ? clamp(0.5 + (d - wave(u, v)) / 5) : Number(d > 0);
      const face = (p: number, q: number, r: number) => {
        indices.push(p, q, r);
        truth.push(Number(d > 0));
        rgb.push(Math.round(234 - 193 * mix), Math.round(164 - 99 * mix), Math.round(108 - 28 * mix));
      };
      if (j) face(id(i, j), id(i + 1, j), id(i, j + 1));
      if (j + 1 < rows) face(id(i + 1, j), id(i + 1, j + 1), id(i, j + 1));
    }
    if (!j || j === rows) continue;
    let z = v * 100 / 168, theta = a, r: number, stretch = 1;
    const d = line(u, v), w = wave(u, v);
    if (kind === 'turtle') {
      // Domed carapace, scalloped scutes, head and four swimming feet.
      const feet = bell((abs(a) - 0.96) / 0.23) + bell((abs(a) - 2.35) / 0.24);
      r = 70 * sqrt(1 - ((z - 50) / 50) ** 2) + bell((z - 36) / 10) * (37 * bell(a / 0.27) + 25 * feet)
        + clamp(d / 4) * sin(PI * z / 100) * (1.3 * cos(10 * a) + 1.5 * cos(z * 0.42));
      stretch = 1.17;
    } else if (braid) {
      theta += 0.16 * sin(z * 0.17) * bell(a / 1.2);
      const dress = 14 + 20 * bell((z - 8) / 28) + 6 * bell((z - 77) / 10) + 1.2 * cos(14 * a) * clamp((60 - z) / 40);
      const strand = 2.2 * cos(0.88 * z + abs(u) * 0.47 + 0.75 * sin(u * 0.4));
      r = dress + clamp(d / 3) * (5 + strand) * sqrt(max(0, 1 - (u / 10) ** 2));
    } else {
      // Short fringe over the forehead, long locks down the sides and back.
      const hem = 43 + 43 / (1 + exp(10 * (abs(a) - 1.04))) + 2 * cos(6 * a);
      z = v <= 94 ? hem * v / 94 : hem + (100 - hem) * (v - 94) / 74;
      const head = 21 * sqrt(max(0, 1 - ((z - 77) / 23) ** 2));
      const body = 8 + 15 * bell((z - 9) / 26) + 6 * bell((z - 45) / 7);
      const ears = 4 * bell((abs(a) - 1.28) / 0.18) * bell((z - 73) / 5);
      r = max(head + ears, body) + 3 * bell(a / 0.15) * bell((z - 73) / 3)
        + clamp(d / 3) * (4 + cos(19 * a) + 3 * bell((z - 56) / 10));
    }
    // Leave bridges where the groove fades, and blind pits rather than open
    // holes: even the degraded inputs have to be closed.
    const groove = (rough ? 0.55 + 0.45 * cos(7 * a + v * 0.15) : 1) * bell((d - w) / 1.6);
    grooveField.push(d - w);
    r -= groove + (rough ? 1.2 * bell((u - 6) / 1.2) * bell((v - 103) / 1.2) + 0.18 * sin(31 * a + v) : 0);
    if (kind !== 'turtle') r *= sqrt(clamp(z / 4) * clamp((100 - z) / 6));
    positions.push(r * sin(theta), -stretch * r * cos(theta), z);
  }
  grooveField.push(kind === 'braid' ? -rows : rows);
  positions.push(0, 0, 100);
  return {
    positions: Float32Array.from(positions), indices: Uint32Array.from(indices),
    truth: Uint8Array.from(truth), ...(rough && { groove: Float64Array.from(grooveField) }), rgb: Uint8Array.from(rgb)
  };
}

export const dark = (rgb: Uint8Array, t: number) => rgb[3 * t]! < 138;
