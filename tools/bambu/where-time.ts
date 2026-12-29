/**
 * Where the time of a sliced plate goes: every move of its G-code is planned as Bambu Studio's own clock does it (speeds up and slows down, how fast it goes round a
 * corner, the limits of each axis), so that the hours can be split by what is printed. The slicer itself only writes one figure for the plate, which is the check.
 */
import { readFileSync } from 'node:fs';

export interface Spent {
  /** What the slicer says: all, and without getting ready. */
  said: number; saidPrinting: number;
  /** As planned here, without the printer's own start and end. */
  planned: number;
  /** By kind of line as the slicer names it, and `travel`, `lift` (up or down only), `pull` (filament back and forth without a way), `wipe`, `change`, `wait`: s, mm, moves. */
  by: Record<string, { s: number; mm: number; n: number; /** At full speed, without speeding up and slowing down, s. */ level: number }>;
  /** The time between the lines, by the kind of line it goes to, and how often the filament was pulled back for it. */
  to: Record<string, { s: number; n: number; pulls: number }>;
  /** `level`: the lines at full speed; `held`: of the slicer's support. */
  layers: { z: number; s: number; lines: number; level: number; held: number; parts: number; pulls: number; between: number; /** The same, but not on the way to support. */ free: number }[];
}
interface Block { mm: number; v: number; a: number; inV: number; outV: number; safe: number; most: number; key: string; layer: number; /** Filament is pulled back. */ back: boolean }

const NOT_LINES = new Set(['travel', 'lift', 'pull', 'wipe', 'change', 'wait']);
const clock = (t: string): number => [...t.matchAll(/(\d+)([dhms])/g)].reduce((s, [, n, u]) => s + Number(n) * { d: 86400, h: 3600, m: 60, s: 1 }[u as 'd'], 0);

export function whereTime(file: string): Spent {
  const text = readFileSync(file, 'latin1'), head = /model printing time: ([^;]*); total estimated time: (.*)/.exec(text.slice(0, 3000)), set = (k: string): number[] => (new RegExp(`^; ${k} = (.*)$`, 'm').exec(text.slice(0, 200_000))?.[1] ?? '').split(',').map(Number);
  const one = (k: string): number => set(k)[0] ?? 0, topA = [one('machine_max_acceleration_x'), one('machine_max_acceleration_y'), one('machine_max_acceleration_z'), one('machine_max_acceleration_e')], topV = [one('machine_max_speed_x'), one('machine_max_speed_y'), one('machine_max_speed_z'), one('machine_max_speed_e')], jerk = [one('machine_max_jerk_x'), one('machine_max_jerk_y'), one('machine_max_jerk_z'), one('machine_max_jerk_e')], aE = one('machine_max_acceleration_extruding'), aT = one('machine_max_acceleration_travel'), aR = one('machine_max_acceleration_retracting');
  const by: Spent['by'] = {}, to: Spent['to'] = {}, layers: Spent['layers'] = [], blocks: Block[] = [];
  let x = 0, y = 0, z = 0, e = 0, f = 0, rel = false, relE = true, acc = one('default_acceleration') || 6000, accT = acc, kind = 'other', wiping = false, changing = false, runs = false, before: { dir: number[]; v: number } | null = null, layer = -1, planned = 0;
  let way = 0, pulls = 0, from = '';
  const book = (key: string, s: number, mm: number, level: number, at: number, back = false): void => { const b = (by[key] ??= { s: 0, mm: 0, n: 0, level: 0 }); b.s += s; b.mm += mm; b.n++; b.level += level; planned += s; const l = layers[at]; const line = !NOT_LINES.has(key); if (l) { l.s += s; if (line && !key.startsWith('Support')) { l.lines += s; l.level += level; } else if (line) l.held += s; else if (key !== 'change') l.between += s; if (key === 'pull' && back) l.pulls++; } if (!line) { way += s; if (back) pulls++; } else if (way) { const t = (to[key === from ? `${key}, the next` : key] ??= { s: 0, n: 0, pulls: 0 }); t.s += way; t.n++; t.pulls += pulls; if (l && !/^(Support|Brim)/.test(key)) l.free += way; way = pulls = 0; } if (line) from = key; };
  const flush = (): void => {
    // From the end back, then from the start on: no move ends faster than the next can begin.
    for (let i = blocks.length - 1, next = 0; i >= 0; i--) { const b = blocks[i]!; b.outV = i === blocks.length - 1 ? b.safe : next; b.inV = Math.min(b.most, Math.sqrt(b.outV ** 2 + 2 * b.a * b.mm)); next = b.inV; }
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i]!; if (i) b.inV = Math.min(b.inV, blocks[i - 1]!.outV); b.outV = Math.min(b.outV, Math.sqrt(b.inV ** 2 + 2 * b.a * b.mm));
      const up = (b.v ** 2 - b.inV ** 2) / (2 * b.a), down = (b.v ** 2 - b.outV ** 2) / (2 * b.a);
      let s: number;
      if (up + down <= b.mm) s = (b.v - b.inV) / b.a + (b.v - b.outV) / b.a + (b.mm - up - down) / b.v;
      else { const top = Math.sqrt((2 * b.a * b.mm + b.inV ** 2 + b.outV ** 2) / 2); s = (top - b.inV) / b.a + (top - b.outV) / b.a; }
      book(b.key, s, b.mm, b.mm / b.v, b.layer, b.back);
    }
    blocks.length = 0; before = null;
  };
  for (const raw of text.split('\n')) {
    const l = raw.trim();
    if (l.startsWith(';')) {
      if (l.startsWith('; EXECUTABLE_BLOCK_START')) runs = true;
      else if (l.startsWith('; FEATURE:')) { kind = l.slice(10).trim(); changing = kind === 'Custom' || kind === 'Flush'; }
      else if (l.startsWith('; CHANGE_LAYER')) { layer++; layers.push({ z: 0, s: 0, lines: 0, level: 0, held: 0, parts: 0, pulls: 0, between: 0, free: 0 }); }
      else if (l.startsWith('; Z_HEIGHT:') && layers[layer]) layers[layer]!.z = Number(l.slice(11));
      else if (l.startsWith('; WIPE_START')) wiping = true; else if (l.startsWith('; WIPE_END')) wiping = false;
      else if (l.startsWith('; start printing object') && layers[layer]) layers[layer]!.parts++;
      else if (l.startsWith('; MACHINE_END_GCODE_START')) break;
      continue;
    }
    if (!runs || !l) continue;
    const code = /^([GMT]\d+(?:\.\d+)?)/.exec(l)?.[1], w = (k: string): number | undefined => { const m = new RegExp(`(?:^|\\s)${k}(-?\\d*\\.?\\d+)`).exec(l.split(';')[0]!); return m ? Number(m[1]) : undefined; };
    if (!code) continue;
    if (code[0] === 'T' && Number(code.slice(1)) < 32) { changing = true; continue; }
    if (code === 'G90') rel = false; else if (code === 'G91') rel = true; else if (code === 'M83') relE = true; else if (code === 'M82') relE = false;
    else if (code === 'G92') { e = w('E') ?? e; x = w('X') ?? x; y = w('Y') ?? y; z = w('Z') ?? z; }
    else if (code === 'M204') { const s = w('S'); if (s !== undefined) { acc = Math.min(s, aE); accT = Math.min(s, aT); } else { acc = Math.min(w('P') ?? acc, aE); accT = Math.min(w('T') ?? accT, aT); } }
    else if (code === 'G4' || code === 'M400') { const s = w('S') ?? (w('P') ?? 0) / 1000; if (s) { flush(); if (layer >= 0) book(changing ? 'change' : 'wait', s, 0, s, layer); } }
    else if (/^G[0-3]$/.test(code)) {
      const F = w('F'); if (F !== undefined) f = F / 60;
      const X = w('X'), Y = w('Y'), Z = w('Z'), E = w('E'), nx = X === undefined ? x : rel ? x + X : X, ny = Y === undefined ? y : rel ? y + Y : Y, nz = Z === undefined ? z : rel ? z + Z : Z, de = E === undefined ? 0 : relE ? E : E - e;
      if (E !== undefined && !relE) e = E;
      const dx = nx - x, dy = ny - y, dz = nz - z, arc = code === 'G2' || code === 'G3', I = w('I') ?? 0, J = w('J') ?? 0;
      let mm = Math.hypot(dx, dy), inDir = [dx, dy], outDir = [dx, dy];
      if (arc && Math.hypot(I, J) > 0) {
        const r = Math.hypot(I, J), a = Math.atan2(-J, -I), c = Math.atan2(dy - J, dx - I), s = code === 'G3' ? 1 : -1; let t = s * (c - a); while (t <= 1e-9) t += 2 * Math.PI;
        mm = r * t; inDir = [-s * Math.sin(a) * mm, s * Math.cos(a) * mm]; outDir = [-s * Math.sin(c) * mm, s * Math.cos(c) * mm];
      }
      x = nx; y = ny; z = nz;
      const flat = mm, all = Math.hypot(flat, dz), long = all > 0 ? all : Math.abs(de);
      if (!long || !f || layer < 0) continue;
      const travel = de === 0 && all > 0, pull = all === 0, d = (dir: number[]): number[] => [(flat ? dir[0]! / flat : 0) * (flat / long), (flat ? dir[1]! / flat : 0) * (flat / long), dz / long, de / long];
      const into = d(inDir), out = d(outDir);
      let v = f, a = pull ? aR : travel ? accT : acc;
      for (let k = 0; k < 4; k++) { const part = k < 2 ? Math.max(Math.abs(into[k]!), Math.abs(out[k]!)) : Math.abs(into[k]!); if (part * v > topV[k]! && topV[k]!) v = topV[k]! / part; if (part * a > topA[k]! && topA[k]!) a = topA[k]! / part; }
      // How fast it may start from standing, and go round the corner.
      let safe = v; for (let k = 0; k < 4; k++) { const p = Math.abs(into[k]!) * v; if (p > jerk[k]!) safe = Math.min(safe, (v * jerk[k]!) / p); }
      let most = safe;
      if (before) {
        const both = Math.min(before.v, v); let share = 1;
        for (let k = 0; k < 4; k++) { const v0 = before.dir[k]! * both, v1 = into[k]! * both, j = v0 > v1 ? (v1 > 0 || v0 < 0 ? v0 - v1 : Math.max(v0, -v1)) : v1 < 0 || v0 > 0 ? v1 - v0 : Math.max(-v0, v1); if (j * share > jerk[k]!) share = jerk[k]! / j; }
        most = Math.max(safe, both * share);
      }
      blocks.push({ mm: long, v, a, inV: 0, outV: 0, safe, most, key: changing ? 'change' : wiping ? 'wipe' : pull ? 'pull' : travel ? (flat < 1e-6 ? 'lift' : 'travel') : de < 0 ? 'wipe' : kind, layer, back: pull && de < 0 });
      before = { dir: out, v };
    }
  }
  flush();
  return { said: clock(head?.[2] ?? ''), saidPrinting: clock(head?.[1] ?? ''), planned, by, to, layers };
}
if (process.argv[1]?.endsWith('where-time.ts')) for (const f of process.argv.slice(2)) {
  const r = whereTime(f); console.log(`${f.split(/[\\/]/).slice(-2).join('/')}: slicer ${(r.said / 60).toFixed(1)} min, printing ${(r.saidPrinting / 60).toFixed(1)}; planned here ${(r.planned / 60).toFixed(1)}; ${r.layers.length} layers`);
  for (const [k, b] of Object.entries(r.by).sort((a, b) => b[1].s - a[1].s)) console.log(`  ${k.padEnd(24)} ${(b.s / 60).toFixed(1).padStart(7)} min, at full speed ${(b.level / 60).toFixed(1).padStart(6)}, ${(b.mm / 1000).toFixed(1).padStart(7)} m, ${b.n} moves`);
  for (const [k, b] of Object.entries(r.to).sort((a, b) => b[1].s - a[1].s)) console.log(`  on the way to ${k.padEnd(34)} ${(b.s / 60).toFixed(1).padStart(6)} min, ${b.n} times, ${b.pulls} pulled back, ${((1000 * b.s) / b.n).toFixed(0)} ms each`);
}
