/**
 * Ready-made shapes as lines and curves (W-63, slice 6). They follow the outlines of the shape library
 * (packages/contours/src/shapes.ts, and the flower of the picture library) within 0.1 mm at 65 mm; a test
 * compares them. Each entry of a path is a corner [x, y, bend] in mm at that size, counter-clockwise. The
 * bend is that of the way to the next corner: 0 a straight line, else the tangent of a quarter of the angle
 * the curve turns through, below 0 for a curve that goes in.
 */
import { SKETCH_LIMITS, type SketchData, type SketchEntity, type SketchId } from './types';

export interface ReadyShape { id: string; label: string; path: ReadonlyArray<readonly [number, number, number]> }
/** The longest side the paths below are written for, mm. */
const WRITTEN_FOR = 65;

export const READY_SHAPES: readonly ReadyShape[] = [
  { id: 'heart', label: 'Heart', path: [
    [0, 15.686, 0.1495], [-4.242, 24.81, 0.2869], [-20.372, 29.447, 0.1992], [-30.502, 21.385, 0.2015], [-31.829, 9.095, 0.1156],
    [-25.878, -1.291, 0.0321], [-14.161, -12.341, -0.048], [-3.282, -23.271, -0.12], [0, -30.093, -0.12], [3.282, -23.271, -0.048],
    [14.161, -12.341, 0.0321], [25.878, -1.291, 0.1156], [31.829, 9.095, 0.2015], [30.502, 21.385, 0.1992], [20.372, 29.447, 0.2869],
    [4.242, 24.81, 0.1495],
  ] },
  { id: 'star', label: 'Star', path: [
    [0, 30.952, 0], [-9.039, 9.19, 0], [-32.5, 7.307, 0], [-14.625, -8.026, 0], [-20.086, -30.952, 0], [0, -18.667, 0], [20.086, -30.952, 0],
    [14.625, -8.026, 0], [32.5, 7.307, 0], [9.039, 9.19, 0],
  ] },
  { id: 'flower', label: 'Flower', path: [
    [12.756, -21.691, 0.2414], [23.004, -21.518, 0.2044], [29.563, -13.359, 0.3148], [25.022, -0.36, 0.4139], [27.151, 17.543, 0.3406],
    [12.912, 21.145, 0.1934], [8.707, 29.338, 0.5985], [-12.756, 21.162, 0.2069], [-21.492, 21.381, 0.1381], [-27.601, 16.664, 0.4222],
    [-24.849, -0.36, 0.3816], [-28.37, -16.042, 0.1746], [-21.39, -22.127, 0.2136], [-12.591, -21.691, 0.8552],
  ] },
  { id: 'cloud', label: 'Cloud', path: [
    [30.724, -10.779, 0.5634], [23.524, 5.167, 0.5124], [4.787, 15.323, 0.6089], [-20.585, 8.879, 0.5503], [-31.269, -8.655, 0.4358],
    [-20.404, -20.32, 0], [19.962, -20.313, 0.3797],
  ] },
  { id: 'egg', label: 'Egg', path: [
    [20.503, -21.367, 0.1297], [25.244, -6.964, 0.1749], [16.575, 22.507, 0.1018], [7.92, 30.339, 0.2727], [-7.92, 30.339, 0.1018],
    [-16.575, 22.507, 0.1749], [-25.244, -6.964, 0.1297], [-20.503, -21.367, 0.543],
  ] },
  { id: 'oval', label: 'Oval', path: [
    [19.53, -17.923, 0.2159], [19.53, 17.924, 0.1322], [10.238, 29.223, 0.3202], [-10.238, 29.223, 0.1322], [-19.53, 17.924, 0.2159],
    [-19.53, -17.923, 0.1322], [-10.238, -29.223, 0.3202], [10.238, -29.223, 0.1322],
  ] },
  { id: 'flutedCircle', label: 'Fluted circle', path: [
    [31.473, -3.778, 0.2718], [31.473, 3.778, 0.0868], [28.253, 7.571, 0.0868], [29.146, 12.465, 0.2718], [25.368, 19.009, 0.0868],
    [20.683, 20.683, 0.0868], [19.009, 25.368, 0.2718], [12.465, 29.146, 0.0868], [7.57, 28.253, 0.0868], [3.778, 31.473, 0.2718],
    [-3.778, 31.473, 0.0868], [-7.57, 28.253, 0.0868], [-12.465, 29.146, 0.2718], [-19.009, 25.368, 0.0868], [-20.683, 20.683, 0.0868],
    [-25.368, 19.009, 0.2718], [-29.146, 12.465, 0.0868], [-28.253, 7.57, 0.0868], [-31.473, 3.778, 0.2718], [-31.473, -3.778, 0.0868],
    [-28.253, -7.57, 0.0868], [-29.146, -12.465, 0.2718], [-25.368, -19.009, 0.0868], [-20.683, -20.683, 0.0868], [-19.009, -25.368, 0.2718],
    [-12.465, -29.146, 0.0868], [-7.57, -28.253, 0.0868], [-3.778, -31.473, 0.2718], [3.778, -31.473, 0.0868], [7.57, -28.253, 0.0868],
    [12.465, -29.146, 0.2718], [19.009, -25.368, 0.0868], [20.683, -20.683, 0.0868], [25.368, -19.009, 0.2718], [29.146, -12.465, 0.0868],
    [28.253, -7.57, 0.0868],
  ] },
  { id: 'hexagon', label: 'Hexagon', path: [
    [32.5, 0, 0], [16.25, 28.146, 0], [-16.25, 28.146, 0], [-32.5, 0, 0], [-16.25, -28.146, 0], [16.25, -28.146, 0],
  ] },
  { id: 'plaque', label: 'Plaque', path: [
    [32.5, -18.107, 0], [32.5, 18.107, -0.4142], [27.393, 23.214, 0], [-27.393, 23.214, -0.4142], [-32.5, 18.107, 0], [-32.5, -18.107, -0.4142],
    [-27.393, -23.214, 0], [27.393, -23.214, -0.4142],
  ] },
  { id: 'gingerbread', label: 'Gingerbread person', path: [
    [-6.759, 30.408, 0.5937], [-4.783, 12.552, 0.1612], [-9.277, 10.294, 0.0076], [-23.544, 10.251, 0.9804], [-23.558, 1.356, 0.0089],
    [-11.446, 1.312, 0], [-11.444, -6.029, 0.1625], [-9.993, -10.344, 0.087], [-10.868, -11.896, 0], [-15.729, -25.631, 0.2524],
    [-15.015, -30.222, 0.2122], [-10.909, -32.487, 0.2075], [-6.473, -31.001, 0.1125], [-5.467, -29.575, 0.0257], [0, -14.044, 0.0257],
    [5.467, -29.575, 0.1125], [6.473, -31.001, 0.2075], [10.909, -32.487, 0.2122], [15.016, -30.222, 0.2524], [15.729, -25.631, 0],
    [10.868, -11.896, 0.087], [9.993, -10.344, 0.1625], [11.444, -6.029, 0], [11.446, 1.312, 0.0089], [23.558, 1.356, 0.9804], [23.544, 10.251, 0.0076],
    [9.277, 10.294, 0.1612], [4.783, 12.552, 0.5937], [6.759, 30.408, 0.3146],
  ] },
];

/** Add a ready-made shape with its middle at (x, y) and its longest side `size` mm. Null when there is no room for it in the sketch. */
export function addReadyShape(s: SketchData, id: string, x: number, y: number, size: number): { sketch: SketchData; ids: SketchId[] } | null {
  const shape = READY_SHAPES.find((r) => r.id === id);
  if (!shape || !(size > 0)) return null;
  const { path } = shape, k = size / WRITTEN_FOR;
  if (s.points.length + 2 * path.length > SKETCH_LIMITS.points || s.entities.length + path.length > SKETCH_LIMITS.entities) return null;
  const used = new Set([...s.points, ...s.entities].map((q) => q.id));
  const fresh = (letter: string): SketchId => {
    let n = 1;
    while (used.has(letter + n)) n++;
    used.add(letter + n);
    return letter + n;
  };
  const points = [...s.points], entities: SketchEntity[] = [...s.entities], ids: SketchId[] = [];
  const at = path.map(([px, py]) => {
    const p = { id: fresh('p'), x: x + px * k, y: y + py * k };
    points.push(p);
    return p;
  });
  path.forEach(([, , bend], i) => {
    const a = at[i]!, b = at[(i + 1) % at.length]!;
    if (!bend) {
      const line = fresh('l');
      entities.push({ id: line, kind: 'line', a: a.id, b: b.id });
      ids.push(line);
      return;
    }
    // From the middle between the ends to the middle of the circle.
    const h = (1 - bend * bend) / (4 * bend), c = { id: fresh('p'), x: (a.x + b.x) / 2 - (b.y - a.y) * h, y: (a.y + b.y) / 2 + (b.x - a.x) * h };
    points.push(c);
    const arc = fresh('a');
    entities.push({ id: arc, kind: 'arc', c: c.id, ...(bend > 0 ? { a: a.id, b: b.id } : { a: b.id, b: a.id }) });
    ids.push(arc);
  });
  return { sketch: { ...s, points, entities }, ids };
}
