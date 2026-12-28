/** For tests: a figure whose parts can be told apart by colour, small enough to be cut in seconds. */
type D3 = readonly [number, number, number];

/** A blue ball of 30 mm with four knobs of other colours that stick out: a head, two arms and a tail. */
const way = (x: number, y: number, z: number): D3 => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
/** None on the middle, and no two that mirror one another: those would be taken for a left and a right half. */
const KNOBS: readonly { at: D3; colour: string }[] = [{ at: way(0.5, 0.1, 1), colour: '0.9 0.1 0.1' }, { at: way(1, 0.5, -0.1), colour: '0.1 0.7 0.2' }, { at: way(-1, -0.2, 0.3), colour: '0.9 0.8 0.1' }, { at: way(0.4, -1, 0.1), colour: '0.9 0.4 0.9' }];
/** `size`: another figure whose parts get the same keys. `rows`: coarser, to be cut sooner. */
export function ballObj(size = 1, rows = 60): ArrayBuffer {
  const cols = 2 * rows, at: { p: string; colour: string }[] = [], v: string[] = [], f: string[] = [];
  const far = (d: D3): { l: number; colour: string } => KNOBS.reduce((r, k) => {
    const to = d[0] * k.at[0] + d[1] * k.at[1] + d[2] * k.at[2], inside = 28 * 28 * (to * to - 1) + 100, l = inside > 0 && to > 0 ? 28 * to + Math.sqrt(inside) : 0;
    return l > r.l ? { l, colour: k.colour } : r;
  }, { l: 30, colour: '0.1 0.2 0.8' });
  for (let i = 0; i <= rows; i++) for (let j = 0; j < cols; j++) {
    const a = (Math.PI * i) / rows, b = (2 * Math.PI * j) / cols, d = [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)] as const, { l, colour } = far(d);
    at.push({ p: d.map((c) => (size * l * c).toFixed(4)).join(' '), colour });
  }
  // One colour for each triangle.
  const face = (a: number, b: number, c: number): void => { for (const k of [a, b, c]) v.push(`v ${at[k]!.p} ${at[a]!.colour}`); f.push(`f ${v.length - 2} ${v.length - 1} ${v.length}`); };
  const id = (i: number, j: number): number => (i === 0 ? 0 : i === rows ? rows * cols : i * cols + (j % cols));
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    if (i > 0) face(id(i, j), id(i + 1, j), id(i, j + 1));
    if (i < rows - 1) face(id(i, j + 1), id(i + 1, j), id(i + 1, j + 1));
  }
  return new TextEncoder().encode([...v, ...f].join('\n')).buffer as ArrayBuffer;
}
