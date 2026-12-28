/** The answer to equations written row by row with their right side at the end; null when there is none. */
export function solved(m: Float64Array, n: number): number[] | null {
  const w = n + 1;
  for (let c = 0; c < n; c++) {
    let best = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r * w + c]!) > Math.abs(m[best * w + c]!)) best = r;
    if (!(Math.abs(m[best * w + c]!) > 1e-12)) return null;
    if (best !== c) for (let k = 0; k < w; k++) { const q = m[c * w + k]!; m[c * w + k] = m[best * w + k]!; m[best * w + k] = q; }
    for (let r = 0; r < n; r++) if (r !== c) { const f = m[r * w + c]! / m[c * w + c]!; if (f) for (let k = c; k < w; k++) m[r * w + k]! -= f * m[c * w + k]!; }
  }
  return Array.from({ length: n }, (_, r) => m[r * w + n]! / m[r * w + r]!);
}
