/** For tests: G-code of simple bodies, written the way Bambu Studio 02.09 writes, to try the checks of the layers on (W-65). */
export interface Made { /** What lies in a layer, z its top; between two rectangles, mm. */ at: (z: number, k: number) => Body[]; layers: number; /** mm/s: slow enough takes longer. */ speed?: number; coolS?: number; /** At each change, mm of filament. */ flush?: number }
export interface Body { x0: number; y0: number; x1: number; y1: number; kind?: 'part' | 'support' | 'brim'; id?: number; /** Its lines run this way. */ along?: 'x' | 'y'; /** Only lines, no walls round them. */ open?: true; /** Its filament. */ tool?: number; /** How thick its lines are, mm. */ high?: number }
export const HIGH = 0.2, WIDE = 0.42;

/** A solid body in each layer: two walls, then lines beside each other. */
export function madeCode({ at, layers, speed = 50, coolS = 6, flush = 30 }: Made): string {
  const out: string[] = [], put = (...t: string[]) => out.push(...t), e = (mm: number): string => (0.0349 * mm).toFixed(4), f = `F${60 * speed}`;
  put('; HEADER_BLOCK_START', '; BambuStudio 02.09.02.65', `; total layer number: ${layers}`, '; HEADER_BLOCK_END', '; filament_colour = #E8A33D;#2F6FD0', '; filament_type = PLA;PLA', '; filament_density = 1.24,1.24', '; filament_diameter = 1.75,1.75',
    `; layer_height = ${HIGH}`, `; line_width = ${WIDE}`, '; nozzle_diameter = 0.4', `; slow_down_layer_time = ${coolS},${coolS}`, '; sparse_infill_density = 15%', '; support_top_z_distance = 0.2', '; EXECUTABLE_BLOCK_START', 'G90', 'M83', 'T0');
  let tool = 0;
  const kind = (name: string) => put(`; FEATURE: ${name}`, `; LINE_WIDTH: ${WIDE}`), go = (x: number, y: number) => put(`G1 X${x.toFixed(3)} Y${y.toFixed(3)} F30000`), draw = (x: number, y: number, mm: number) => put(`G1 X${x.toFixed(3)} Y${y.toFixed(3)} E${e(mm)} ${f}`);
  for (let k = 1; k <= layers; k++) {
    const z = HIGH * k;
    put('; CHANGE_LAYER', `; Z_HEIGHT: ${z.toFixed(2)}`, `; LAYER_HEIGHT: ${HIGH}`, `G1 Z${z.toFixed(2)} F6000`);
    for (const b of at(z, k)) {
      if ((b.tool ?? tool) !== tool) { tool = b.tool!; put(`T${tool}`, '; FLUSH_START', `G1 E${flush} F500`, '; FLUSH_END'); }
      put(`; start printing object, unique label id: ${b.id ?? 10}`);
      put(`; LAYER_HEIGHT: ${b.high ?? HIGH}`);
      const what = b.kind ?? 'part';
      let { x0, y0, x1, y1 } = b;
      for (let w = 0; w < (b.open ? 0 : 2) && x1 - x0 > WIDE && y1 - y0 > WIDE; w++) {
        kind(what === 'support' ? 'Support' : what === 'brim' ? 'Brim' : w ? 'Inner wall' : 'Outer wall');
        [x0, y0, x1, y1] = [x0 + WIDE / 2, y0 + WIDE / 2, x1 - WIDE / 2, y1 - WIDE / 2];
        go(x0, y0);
        draw(x1, y0, x1 - x0); draw(x1, y1, y1 - y0); draw(x0, y1, x1 - x0); draw(x0, y0, y1 - y0);
        [x0, y0, x1, y1] = [x0 + WIDE / 2, y0 + WIDE / 2, x1 - WIDE / 2, y1 - WIDE / 2];
      }
      if (x1 - x0 > WIDE && y1 - y0 > WIDE) {
        kind(what === 'support' ? 'Support interface' : what === 'brim' ? 'Brim' : 'Bottom surface');
        const across = b.along === 'y';
        for (let q = (across ? x0 : y0) + WIDE / 2; q < (across ? x1 : y1); q += WIDE) {
          if (across) { go(q, y0); draw(q, y1, y1 - y0); } else { go(x0, q); draw(x1, q, x1 - x0); }
        }
      }
      put(`; stop printing object, unique label id: ${b.id ?? 10}`);
    }
  }
  put('; MACHINE_END_GCODE_START', '; EXECUTABLE_BLOCK_END', '');
  return out.join('\n');
}
