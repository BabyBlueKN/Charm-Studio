import { describe, expect, it } from 'vitest';
import { toolChangeDefaults } from '@charm-studio/defaults';
import { LAYER_LIMITS, LayerReader, LayersError, LINE_KINDS, readLayers } from '../src/layers';

/** Written here in the way Bambu Studio 02.09 writes: two parts, two filaments, a curve, a change with its flush. */
const CODE = `; HEADER_BLOCK_START
; BambuStudio 02.09.02.65
; model printing time: 3m 0s; total estimated time: 4m 0s
; total layer number: 2
; total filament weight [g] : 0.10,0.20
; HEADER_BLOCK_END
; CONFIG_BLOCK_START
; filament_colour = #FF0000;#00ff00FF
; filament_density = 1.25,1
; filament_diameter = 1.75,1.75
; filament_type = PLA;PETG
; CONFIG_BLOCK_END
; EXECUTABLE_BLOCK_START
M73 P0 R4
G90
M83
T1000
T0
; FEATURE: Custom
G1 X0 Y0 Z.2 F6000
G1 X100 E10
M73 P25 R3
; CHANGE_LAYER
; Z_HEIGHT: 0.2
; LAYER_HEIGHT: 0.2
; start printing object, unique label id: 8
G1 X10 Y10 F6000
; FEATURE: Outer wall
; LINE_WIDTH: 0.42
G1 F1200
G1 X20 Y10 E.4
G3 X20 Y30 I0 J10 E1.2 ; half a circle
G1 E-.8 F1800
; stop printing object, unique label id: 8
; start printing object, unique label id: 12
G1 X50 Y50 F6000
G1 E.8 F1800
; FEATURE: Sparse infill
; LINE_WIDTH: 0.45
G1 X60.5 Y50 E.5 F1200
; stop printing object, unique label id: 12
M73 P50 R2
; CHANGE_LAYER
; Z_HEIGHT: 0.48
; LAYER_HEIGHT: 0.28
M620 S1A
T1
G1 E18 F500
; FLUSH_START
G1 E20 F500
; FLUSH_END
G1 X-40 E3 F9000
; CP_TOOLCHANGE_WIPE
; LINE_WIDTH: 0.5
G1 X100 Y100
G1 X110 E.5 F1200
; start printing object, unique label id: 8
; FEATURE: Newer kind
G1 X115 E.25
; MACHINE_END_GCODE_START
G1 X0 Y0 E5
M73 P100 R0
; EXECUTABLE_BLOCK_END
`;
const bytes = (t: string): Uint8Array => new TextEncoder().encode(t);
/** One layer in which filament 0 comes back after 1: two changes, and with a nozzle for each no filament has to be loaded. `map`: the nozzle of each. */
const BACK = (map: string): string => `; HEADER_BLOCK_START
; total estimated time: 4m 0s
; HEADER_BLOCK_END
; CONFIG_BLOCK_START
; filament_colour = #FF0000;#00FF00;#0000FF
; filament_map = ${map}
; machine_load_filament_time = 30
; machine_unload_filament_time = 20
; machine_switch_extruder_time = 6
; CONFIG_BLOCK_END
; EXECUTABLE_BLOCK_START
G90
M83
T0
; CHANGE_LAYER
; Z_HEIGHT: 0.2
; LAYER_HEIGHT: 0.2
; FEATURE: Outer wall
G1 X10 E1 F1200
${[1, 0, 2].map((t, i) => `M620 S${t}A\nT${t}\n; CP_TOOLCHANGE_WIPE\n; FEATURE: Outer wall\nG1 X${20 + 10 * i} E1 F1200`).join('\n')}
; EXECUTABLE_BLOCK_END
`;
const GRAM = (Math.PI * 0.875 ** 2) / 1000;

describe('reading the layers of a sliced plate', () => {
  it('counts no loading where each filament has a tool of its own, whatever the profile says of it', () => {
    const code = BACK('1,1,1'), tools = readLayers(bytes(code.replace('; filament_map = ', '; handle_hotend_as_extruder = 1\n; filament_map = ')));
    expect(tools.changeSeconds).toBe(toolChangeDefaults.seconds);
    expect(readLayers(bytes(code)).changeSeconds).toBeGreaterThan(40);
  });
  it('counts the time of a change by every change, also when a filament comes back in the same layer', () => {
    // 0 1 0 2, and 0 shares a nozzle with 2: of three changes only the last one loads.
    const shared = readLayers(bytes(BACK('1,2,1'))), one = readLayers(bytes(BACK('1,1,1')));
    expect(shared.layers.map((l) => l.order)).toEqual([[0, 1, 2]]);
    expect(one.changeSeconds - shared.changeSeconds).toBeCloseTo(50 - (50 + 2 * 6) / 3, 6);
    // 0 1 0 2, and 1 shares it with 2: 1 is thrown out for 2 as well.
    expect(readLayers(bytes(BACK('1,2,2'))).changeSeconds).toBeCloseTo(shared.changeSeconds, 6);
  });
  const p = readLayers(bytes(CODE)), named = (i: number) => LINE_KINDS[p.kind[i]!];

  it('gives each layer its height and its lines, in the order they are printed', () => {
    expect(p.layers.map((l) => [l.z, l.heightMm, l.changes])).toEqual([[0.2, 0.2, 0], [0.48, 0.28, 1]]);
    expect(p.layers[0]!.from).toBe(0);
    expect(p.layers[0]!.to).toBe(p.layers[1]!.from);
    expect(p.layers[1]!.to).toBe(p.count);
    expect([p.slicerLayers, p.parts, p.madeBy]).toEqual([2, [0, 8, 12], 'BambuStudio 02.09.02.65']);
  });

  it('knows the filament a plate begins with when it is not the first', () => {
    // The start code of the printers loads it, and that part of their code is written with spaces in front.
    for (const load of ['M620 S1A   ; switch material if AMS exist\n    M400\n    T1\n', '  M620 S1A H-1 B\n  T1 H-1\n', '\tT1\n']) {
      const q = readLayers(bytes(CODE.replace('T1000\nT0\n', `${load}T1000\n`)));
      expect(q.layers[0]!.order).toEqual([1]);
      expect([...q.filament.slice(0, q.layers[0]!.to)].every((f) => f === 1)).toBe(true);
      // Nothing was changed yet: the plate begins with it, and the T1 later on asks for what is there.
      expect(q.layers.map((l) => l.changes)).toEqual([0, 0]);
      expect(q.filaments[0]!.grams).toBe(0);
    }
  });

  it('keeps kind, width, height, filament and part of a line', () => {
    expect([...p.xy.slice(0, 4)]).toEqual([10, 10, 20, 10]);
    expect([named(0), p.width[0], p.height[0], p.filament[0], p.part[0]]).toEqual(['outer-wall', 420, 200, 0, 1]);
    const filling = p.layers[0]!.to - 1;
    expect([named(filling), p.width[filling], p.part[filling]]).toEqual(['filling', 450, 2]);
    // The tower follows a change without its name; nothing of the change itself is drawn.
    const [tower, last] = [p.layers[1]!.from, p.count - 1];
    expect([last - tower, named(tower), p.filament[tower], p.part[tower], p.height[tower]]).toEqual([1, 'tower', 1, 0, 280]);
    expect([named(last), p.unknown]).toEqual(['other', ['Newer kind']]);
  });

  it('draws a curve as straight lines that lie on it', () => {
    const n = p.layers[0]!.to - 2;
    expect(n).toBeGreaterThan(10);
    for (let i = 1; i <= n; i++) {
      const [x0, y0, x1, y1] = p.xy.slice(4 * i, 4 * i + 4) as unknown as [number, number, number, number];
      expect(Math.hypot(x1 - 20, y1 - 20)).toBeCloseTo(10, 4);
      expect(10 - Math.hypot((x0 + x1) / 2 - 20, (y0 + y1) / 2 - 20)).toBeLessThanOrEqual(LAYER_LIMITS.curveMm + 1e-4);
      expect((x0 + x1) / 2).toBeGreaterThan(19.9);
    }
    expect([...p.xy.slice(4 * n + 2, 4 * n + 4)]).toEqual([20, 30]);
  });

  it('counts plastic by filament, and what is flushed, but not what is only put back', () => {
    expect(p.layers[0]!.grams[0]).toBeCloseTo(2.1 * GRAM * 1.25, 8);
    expect(p.layers[1]!.grams).toEqual([0, expect.closeTo(20.75 * GRAM, 8)]);
    expect(p.layers[1]!.flushedGrams).toBeCloseTo(20 * GRAM, 8);
    expect(p.filaments.map((f) => [f.type, f.colour])).toEqual([['PLA', '#FF0000'], ['PETG', '#00FF00']]);
    expect(p.slicerGrams).toBeCloseTo(0.3);
  });

  it('counts what a printer flushes by itself, which the file only notes (X2D)', () => {
    const q = readLayers(bytes(CODE.replace('; FLUSH_START\nG1 E20 F500\n; FLUSH_END', ';VG1 E4 F523\n; VFLUSH_START\n;VG1 E12.5 F523\n;VG1 E7.5 F523\n;VG1 Enone F523\n; VFLUSH_END')));
    expect(q.layers[1]!.grams).toEqual([0, expect.closeTo(20.75 * GRAM, 8)]);
    expect(q.layers[1]!.flushedGrams).toBeCloseTo(20 * GRAM, 8);
    expect(q.count).toBe(p.count);
  });

  it('gives the plastic of a plate with one filament to that one, though no command names it', () => {
    const one = CODE.replace('T0\n', '').replace('T1\n', ''), of = (code: string) => readLayers(bytes(code)).filaments.map((f) => f.grams > 0);
    expect(of(one.replace('; EXECUTABLE_BLOCK_START', '; filament: 2\n; EXECUTABLE_BLOCK_START'))).toEqual([false, true]);
    // With several, the commands say it.
    expect(of(one.replace('; EXECUTABLE_BLOCK_START', '; filament: 1,2\n; EXECUTABLE_BLOCK_START'))).toEqual([true, false]);
  });

  it('counts the plastic in the lines of each kind, and tells a purge piece by its place', () => {
    const of = (q: typeof p, k: (typeof LINE_KINDS)[number]) => q.kindGrams[LINE_KINDS.indexOf(k)]!;
    expect(of(p, 'outer-wall')).toBeCloseTo(1.6 * GRAM * 1.25, 8);
    expect(of(p, 'filling')).toBeCloseTo(0.5 * GRAM * 1.25, 8);
    expect([of(p, 'tower'), of(p, 'piece')]).toEqual([expect.closeTo(0.5 * GRAM, 8), 0]);
    // The filling of the second part stands in it, and the tower too, which stays a tower.
    const q = readLayers(bytes(CODE), LAYER_LIMITS, [{ x0: 45, y0: 45, x1: 112, y1: 105 }]);
    expect([of(q, 'piece'), of(q, 'filling'), of(q, 'tower')]).toEqual([expect.closeTo(0.5 * GRAM * 1.25, 8), 0, expect.closeTo(0.5 * GRAM, 8)]);
    expect(LINE_KINDS[q.kind[q.layers[0]!.to - 1]!]).toBe('piece');
    expect(q.count).toBe(p.count);
  });

  it("keeps to the slicer's time", () => {
    expect([p.seconds, p.readySeconds]).toEqual([240, 60]);
    // From "3 minutes left" to "2 minutes left"; the last one ends before the printer has parked.
    expect(p.layers[0]!.seconds).toBeCloseTo(60, 6);
    expect(p.layers[1]!.seconds).toBeGreaterThan(0);
    expect(p.layers[1]!.seconds).toBeLessThan(120);
  });

  it('reads the same from pieces of any size, with either end of line', () => {
    for (const [text, size] of [[CODE, 1], [CODE, 7], [CODE.replace(/\n/g, '\r\n'), 64]] as const) {
      const r = new LayerReader(), b = bytes(text);
      for (let i = 0; i < b.length; i += size) r.push(b.subarray(i, i + size));
      expect(r.end()).toEqual(p);
    }
  });

  it('starts again at the plate when parts are printed one after another', () => {
    const again = CODE.replace('; MACHINE_END_GCODE_START', '; CHANGE_LAYER\n; Z_HEIGHT: 0.2\n; LAYER_HEIGHT: 0.2\n; FEATURE: Brim\nG1 X130 E1\n; MACHINE_END_GCODE_START');
    expect(readLayers(bytes(again)).layers.map((l) => l.z)).toEqual([0.2, 0.48, 0.2]);
  });

  it('refuses what is not sliced or too much to show', () => {
    const code = (f: () => unknown): string => { try { f(); return 'read'; } catch (e) { return e instanceof LayersError ? e.code : String(e); } };
    expect(code(() => readLayers(bytes('solid nothing\n')))).toBe('not-sliced');
    expect(code(() => readLayers(new Uint8Array(0)))).toBe('not-sliced');
    expect(code(() => readLayers(bytes(CODE), { ...LAYER_LIMITS, lines: 5 }))).toBe('too-large');
    expect(code(() => readLayers(bytes(CODE), { ...LAYER_LIMITS, layers: 1 }))).toBe('too-large');
    expect(code(() => { const r = new LayerReader(); for (let i = 0; i < 6; i++) r.push(new Uint8Array(2 ** 20).fill(65)); })).toBe('broken');
  });

  // The code that a project adds for each layer is copied by the slicer as it is, so all of this can stand in a file.
  it('gives only numbers that can be drawn, whatever the file says', () => {
    const all = (s: ReturnType<typeof readLayers>): number[] => [...s.xy, s.seconds, s.readySeconds, s.slicerGrams, s.slicerLayers, ...s.layers.flatMap((l) => [l.z, l.heightMm, l.seconds, l.flushedGrams, ...l.grams]), ...s.filaments.flatMap((x) => [x.grams, x.gramsPerCm3])];
    const first = (more: string) => CODE.replace('; CHANGE_LAYER\n', (m) => `${m}${more}\n`), many = '9'.repeat(400);
    for (const code of [first(`G1 X9 F0.${'0'.repeat(306)}1 E1`), first('; Z_HEIGHT: 1e300'), CODE.replace('total estimated time: 4m 0s', `total estimated time: ${many}d`), CODE.replace('density = 1.25,1', 'density = 1e300,-5'), CODE.replace('diameter = 1.75,1.75', 'diameter = 1e200,0'), CODE.replace('number: 2', 'number: Infinity'), CODE.replace('0.10,0.20', '1e308,1e308')])
      expect(all(readLayers(bytes(code))).filter((v) => !Number.isFinite(v))).toEqual([]);
    for (const w of ['X', 'Y', 'E', 'F', 'I']) expect(() => readLayers(bytes(first(`G2 ${w}${many}`))), w).toThrow('cannot be');
  });

  it('does not grow or hang with words that come again and again', () => {
    const more = (line: string, n: number) => readLayers(bytes(CODE.replace('; CHANGE_LAYER\n', (m) => `${m}${line.repeat(n)}`)));
    // Each end of the print took a kilobyte.
    expect(readLayers(bytes(CODE + '; MACHINE_END_GCODE_START\n'.repeat(1000))).layers).toHaveLength(2);
    expect(() => more('; MACHINE_END_GCODE_START\n; CHANGE_LAYER\n', 2)).toThrow('after its end');
    expect(readLayers(bytes(CODE.replace('; CHANGE_LAYER\n', (m) => m + Array.from({ length: 1000 }, (_, i) => `; FEATURE: ${i}\n`).join('')))).unknown).toHaveLength(50);
    // Took minutes: the time was looked for again at each digit, and at each time it was named.
    const t = performance.now();
    for (const time of ['9'.repeat(200_000), `${'; total estimated time: '.repeat(20_000)}\r1`]) readLayers(bytes(CODE.replace('total estimated time: 4m 0s', `total estimated time: ${time}`)));
    expect(performance.now() - t).toBeLessThan(3000);
  });
});
