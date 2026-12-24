/** For tests: a small sliced plate, written the way Bambu Studio 02.09 writes, so that they need no Bambu Studio. */
export interface Sample { layers?: number; /** Parts one after another, each from the plate up. */ turns?: number; /** A block at 100 to 120 mm that a purge piece could be. */ piece?: boolean; hex?: [string, string]; minutes?: number; grams?: [number, number]; /** Flushed at each change, mm. */ flush?: number }
export function sampleCode({ layers = 40, turns = 1, piece = false, hex = ['#E8A33D', '#2F6FD0'], minutes = 129, grams = [20, 6], flush = 8 }: Sample = {}): string {
  const out: string[] = [], put = (...t: string[]) => out.push(...t);
  put('; HEADER_BLOCK_START', '; BambuStudio 02.09.02.65', `; model printing time: ${minutes - 6}m 0s; total estimated time: ${Math.floor(minutes / 60)}h ${minutes % 60}m 0s`, `; total layer number: ${layers * turns}`, `; total filament weight [g] : ${grams.join(',')}`, '; HEADER_BLOCK_END',
    `; filament_colour = ${hex.join(';')}`, '; filament_type = PLA;PLA', '; filament_density = 1.24,1.24', '; filament_diameter = 1.75,1.75', '; EXECUTABLE_BLOCK_START', `M73 P0 R${minutes}`, 'G90', 'M83', 'T0');
  const kind = (name: string, wide = 0.42) => put(`; FEATURE: ${name}`, `; LINE_WIDTH: ${wide}`);
  const ring = (x: number, y: number, r: number) => { put(`G1 X${x - r} Y${y - r} F9000`); for (const [a, b] of [[r, -r], [r, r], [-r, r], [-r, -r]] as const) put(`G1 X${x + a} Y${y + b} E${(0.066 * r).toFixed(3)} F3000`); };
  let now = 0;
  const change = () => { now = 1 - now; put(`T${now}`, '; FLUSH_START', `G1 E${flush} F500`, '; FLUSH_END', '; CP_TOOLCHANGE_WIPE', '; LINE_WIDTH: 0.5'); ring(160, 60, 10); };
  for (let turn = 0; turn < turns; turn++) for (let k = 1; k <= layers; k++) {
    const x = 70 + 60 * turn, size = 20 - (6 * k) / layers;
    put('; CHANGE_LAYER', `; Z_HEIGHT: ${(0.2 * k).toFixed(2)}`, '; LAYER_HEIGHT: 0.2', `G1 Z${(0.2 * k).toFixed(2)} F6000`, `; start printing object, unique label id: ${10 + turn}`);
    kind('Outer wall');
    ring(x, 70, size);
    kind('Sparse infill', 0.45);
    for (let q = -size + 2; q < size - 1; q += 3) put(`G1 X${x + q} Y${72 - size} F9000`, `G1 X${x + q} Y${68 + size} E${(0.066 * size).toFixed(3)} F6000`);
    if (k < layers / 2) { kind('Support'); ring(x, 100, 5); }
    change();
    kind('Outer wall');
    ring(x, 70, 4);
    if (piece) { kind('Outer wall'); ring(110, 110, 8); }
    put('; stop printing object, unique label id: 10', `M73 P50 R${Math.max(0, Math.round(minutes * (1 - (turn * layers + k) / (turns * layers))))}`);
  }
  put('; MACHINE_END_GCODE_START', 'G1 X0 Y0', '; EXECUTABLE_BLOCK_END', '');
  return out.join('\n');
}
