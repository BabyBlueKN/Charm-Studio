/** The colours of the parts made clean after a cut: made-up skins, painted by place, with every colour known. */
import { splitterDefaults } from '@charm-studio/defaults';
import { describe, expect, it } from 'vitest';
import { carryColours, cleanColours, likeOf, type CleanedPart, type TriMesh, type WantedPlace } from '../src/index';

type Part = TriMesh & { source: Int32Array };
type Rgb = [number, number, number];
const SIZES = splitterDefaults.cleanColours.sizes;
const SKIN: Rgb = [253, 203, 178], DARK: Rgb = [14, 13, 11], WHITE: Rgb = [250, 248, 248], RED: Rgb = [226, 26, 40], BLUE: Rgb = [30, 90, 200], GOLD: Rgb = [250, 210, 80], BLUSH: Rgb = [248, 168, 160];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => a.map((v, k) => Math.round(v + t * (b[k]! - v))) as Rgb;

/** A flat skin from -half to half in small squares, without what lies in the hole; its rim there meets a cut face. `paint`: the colour at a place. */
class Model {
  readonly colours: number[] = [];
  sheet(half: number, keep: (x: number, y: number) => boolean, paint: (x: number, y: number) => Rgb, z = (_x: number, _y: number): number => 0, stepMm = 0.2): Part {
    const n = Math.round((2 * half) / stepMm), points: number[] = [], indices: number[] = [], source: number[] = [], id = new Map<string, number>();
    const at = (i: number, j: number, low: boolean): number => { const key = `${i},${j},${low}`; let v = id.get(key); if (v === undefined) { id.set(key, (v = points.length / 3)); const x = i * stepMm - half, y = j * stepMm - half; points.push(x, y, low ? -2 : z(x, y)); } return v; };
    const on = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < n && j < n && keep((i + 0.5) * stepMm - half, (j + 0.5) * stepMm - half);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (on(i, j)) {
      const [a, b, c, d] = [at(i, j, false), at(i + 1, j, false), at(i + 1, j + 1, false), at(i, j + 1, false)], rgb = paint((i + 0.5) * stepMm - half, (j + 0.5) * stepMm - half);
      for (const t of [[a, b, c], [a, c, d]]) { indices.push(...(t as number[])); source.push(this.colours.length / 3); this.colours.push(...rgb); }
      // The wall of the cut, only where the skin ends inside.
      const wall = (oi: number, oj: number, p: [number, number], q: [number, number]): void => {
        if (on(oi, oj) || oi < 0 || oj < 0 || oi >= n || oj >= n) return;
        const [e, f, g, h] = [at(...p, false), at(...q, false), at(...q, true), at(...p, true)];
        indices.push(f, e, h, f, h, g); source.push(-1, -1);
      };
      wall(i, j - 1, [i, j], [i + 1, j]); wall(i + 1, j, [i + 1, j], [i + 1, j + 1]); wall(i, j + 1, [i + 1, j + 1], [i, j + 1]); wall(i - 1, j, [i, j + 1], [i, j]);
    }
    return { positions: Float32Array.from(points), indices: Uint32Array.from(indices), source: Int32Array.from(source) };
  }
  /** Every cleaning is also checked for skin that lost its colour, and for cut faces that got one. */
  clean(...parts: Part[]): CleanedPart[] { return this.cleanWith([], ...parts); }
  cleanWith(wanted: readonly WantedPlace[], ...parts: Part[]): CleanedPart[] {
    const made = cleanColours(parts, Uint8Array.from(this.colours), null, SIZES, undefined, wanted);
    made.forEach((c, i) => { let wrong = 0; c.shown?.forEach((v, t) => { if ((v === -1) !== (parts[i]!.source[t] === -1)) wrong++; }); expect(wrong, `faces of part ${i} without their color`).toBe(0); });
    return made;
  }
  /** What a cleaned part shows at a place. */
  at(part: Part, r: CleanedPart, x: number, y: number): Rgb {
    let best = -1, least = Infinity;
    for (let t = 0; t < part.source.length; t++) if (part.source[t] !== -1) {
      const [px, py] = [0, 1].map((k) => (part.positions[3 * part.indices[3 * t]! + k]! + part.positions[3 * part.indices[3 * t + 1]! + k]! + part.positions[3 * part.indices[3 * t + 2]! + k]!) / 3), d = Math.hypot(px! - x, py! - y);
      if (d < least) [best, least] = [t, d];
    }
    const s = (r.shown ?? part.source)[best]!, c = Math.max(s, likeOf(s));
    return [0, 1, 2].map((k) => this.colours[3 * c + k]!) as Rgb;
  }
}
const near = (a: Rgb, b: Rgb, most = 12): void => expect(Math.hypot(...a.map((v, k) => v - b[k]!)), `${a} against ${b}`).toBeLessThan(most);
const r = Math.hypot, EYE = 4;
/** An eye that was taken out of a face: what is left round the hole, and the eye. */
const faceWith = (m: Model, more: (x: number, y: number) => Rgb | null, eyePaint: (x: number, y: number) => Rgb = () => DARK): [Part, Part] => [
  m.sheet(12, (x, y) => r(x, y) > EYE, (x, y) => more(x, y) ?? SKIN), m.sheet(12, (x, y) => r(x, y) <= EYE, eyePaint),
];

describe('the colors of the parts after a cut', () => {
  it('takes the dark rim and its pale mixes off the face, and skin off the eye', () => {
    const m = new Model(), [face, eye] = faceWith(m, (x, y) => (r(x, y) < 4.4 ? DARK : r(x, y) < 4.8 ? mix(SKIN, DARK, 0.5) : r(x, y) < 5.4 ? mix(SKIN, DARK, 0.08) : null), (x) => (x > 3.2 ? SKIN : DARK)), [a, b] = m.clean(face, eye);
    for (const d of [4.2, 4.6, 5.1, 8]) near(m.at(face, a!, d, 0), SKIN, 8);
    near(m.at(eye, b!, 3.6, 0), DARK);
    expect([a!.one, b!.one]).toEqual([true, true]);
    expect(b!.colours).toHaveLength(1);
  });
  it('takes a speck of the eye a little away from the cut', () => {
    const m = new Model(), [face, eye] = faceWith(m, (x, y) => (r(x - 6.5, y) < 0.4 ? DARK : null)), [a] = m.clean(face, eye);
    near(m.at(face, a!, 6.5, 0), SKIN);
  });
  it('takes the blurred rim of a mark along with the mark', () => {
    const m = new Model(), [face, eye] = faceWith(m, (x, y) => { const d = r(x - 4.4, y); return d < 1.2 ? DARK : d < 1.5 ? mix(DARK, SKIN, 0.35) : d < 1.8 ? mix(DARK, SKIN, 0.7) : null; }), [a] = m.clean(face, eye);
    for (const d of [4.2, 4.6, 5.4, 5.7, 6.0, 6.4]) near(m.at(face, a!, d, 0), SKIN, 8);
    expect(a!.one).toBe(true);
  });
  it('keeps a button in the color of the part that was cut off', () => {
    const m = new Model(), [face, eye] = faceWith(m, (x, y) => (r(x - 8.5, y) < 1.5 ? DARK : r(x, y) < 4.4 ? DARK : null)), [a] = m.clean(face, eye);
    near(m.at(face, a!, 8.5, 0), DARK);
    near(m.at(face, a!, -4.2, 0), SKIN);
    expect(a!.one).toBe(false);
    expect(a!.colours.map((c) => c.rgb)).toHaveLength(2);
  });
  it('leaves a color that runs softly into another one as it is', () => {
    const run = (x: number): Rgb => mix(WHITE, RED, Math.max(0, Math.min(1, (x + 6) / 12))), m = new Model(), part = m.sheet(12, () => true, (x) => run(x)), [a] = m.clean(part, m.sheet(3, () => true, () => BLUE));
    for (let x = -7; x <= 7; x += 0.5) near(m.at(part, a!, x, 0), run(x), 8);
  });
  it('keeps blush beside the cut', () => {
    const m = new Model(), [face, eye] = faceWith(m, (x, y) => (r(x, y + 7) < 2.6 ? BLUSH : null)), [a] = m.clean(face, eye);
    near(m.at(face, a!, 0, -7), BLUSH);
    near(m.at(face, a!, 0, -4.7), BLUSH);
  });
  it('keeps the white and the shine of an eye', () => {
    const m = new Model(), [face, eye] = faceWith(m, () => null, (x, y) => (x > 1.5 || r(x + 1.5, y - 1.5) < 0.8 ? WHITE : DARK)), [, b] = m.clean(face, eye);
    near(m.at(eye, b!, 2.5, 0), WHITE);
    near(m.at(eye, b!, -1.5, 1.5), WHITE);
    near(m.at(eye, b!, -2, -1), DARK);
  });
  // Real details stay: what stands free of the cut, or is plainly more than a streak. Colours measured on painted figures.
  it('keeps the dark brown of the iris in both eyes of a pair alike, and still takes the brown streak at the cut', () => {
    const BROWN: Rgb = [47, 32, 30], streak = mix(DARK, SKIN, 0.25);
    for (const way of [1, -1]) {
      const m = new Model(), [face, eye] = faceWith(m, () => null, (x, y) => (r(x, y) > 3.7 ? streak : r(x, y) < 3 && y < -1.4 - 0.2 * way * x ? BROWN : DARK)), [, b] = m.clean(face, eye);
      for (const x of [-1, 0, 1]) near(m.at(eye, b!, x, -2.3), BROWN, 6);
      near(m.at(eye, b!, 0, 1), DARK, 6);
      near(m.at(eye, b!, 0, 3.9), DARK, 6);
      near(m.at(eye, b!, 3.9, 0), DARK, 6);
    }
  });
  it('keeps a thin gray sheen inside an eye', () => {
    const GREY: Rgb = [112, 111, 108], m = new Model(), [face, eye] = faceWith(m, () => null, (x, y) => (r(x, y) > 1.8 && r(x, y) < 2.25 && y > 0.4 ? GREY : r(x, y) < 0.9 ? WHITE : DARK)), [, b] = m.clean(face, eye);
    for (const [x, y] of [[0, 2], [1.4, 1.4], [-1.4, 1.4]]) near(m.at(eye, b!, x!, y!), GREY, 6);
  });
  it('keeps the small shine of a gem of one color, and takes the rim of its setting', () => {
    const PINK: Rgb = [249, 100, 156], SETTING: Rgb = [170, 110, 30], m = new Model(), [ring, gem] = [m.sheet(8, (x, y) => r(x, y) > EYE, () => SETTING), m.sheet(8, (x, y) => r(x, y) <= EYE, (x, y) => (r(x, y) > 3.5 ? SETTING : r(x + 1, y - 1) < 0.4 ? WHITE : PINK))], [, b] = m.clean(ring, gem);
    near(m.at(gem, b!, -1, 1), WHITE);
    near(m.at(gem, b!, 3.8, 0), PINK);
    near(m.at(gem, b!, 1, 0), PINK);
    expect(b!.colours).toHaveLength(2);
  });
  it('leaves a piece of the other part as it is, and names it, when no color of the part is plainly the one below', () => {
    const LEAF: Rgb = [102, 153, 60], m = new Model(), scrap = m.sheet(5, (x, y) => r(x + 5, y) > 2, (x, y) => (r(x + 5, y) < 3.4 ? GOLD : y > 1.6 ? RED : y < -1.6 ? LEAF : BLUE)), dress = m.sheet(5, (x, y) => r(x + 5, y) <= 2, () => GOLD), [a] = m.clean(scrap, dress);
    near(m.at(scrap, a!, -2.3, 0), GOLD);
    near(m.at(scrap, a!, -4.5, 2.7), GOLD);
    expect(a!.raised.some((q) => Math.hypot(...q.rgb.map((v, k) => v - GOLD[k]!)) < 12)).toBe(true);
  });
  it('takes specks of brightly lit skin off the tips of the lashes', () => {
    const LIT: Rgb = [255, 241, 227], m = new Model(), [face, eye] = faceWith(m, () => null, (x, y) => (x > 3.3 && y > -0.8 && y < 1 ? LIT : r(x, y) < 1.5 ? WHITE : DARK)), [, b] = m.clean(face, eye);
    near(m.at(eye, b!, 3.7, 0.2), DARK);
    near(m.at(eye, b!, 0, 0), WHITE);
  });
  it('takes a streak of the other part also when a darker tone of it lies round it', () => {
    const PETAL: Rgb = [252, 240, 247], DEEP: Rgb = [170, 17, 28], m = new Model(), streak = (x: number, y: number, more: number): boolean => x > 0 && x < 6.6 + more && Math.abs(y) < 0.55 + more;
    const [flower, hair] = [m.sheet(12, (x, y) => r(x, y) > EYE, (x, y) => (streak(x, y, 0) ? [240, 32, 44] : streak(x, y, 0.2) ? DEEP : PETAL)), m.sheet(12, (x, y) => r(x, y) <= EYE, () => [240, 32, 44])], [a] = m.clean(flower, hair);
    for (const x of [4.3, 5.2, 6.3, 6.7]) near(m.at(flower, a!, x, 0), PETAL);
  });
  it('keeps both colors of a flower, with no mixes between them', () => {
    const m = new Model(), flower = m.sheet(6, (x, y) => r(x, y) < 5 && r(x, y + 4) > 1, (x, y) => (r(x, y) < 1.6 ? GOLD : r(x, y) < 1.9 ? mix(GOLD, RED, 0.5) : RED)), stem = m.sheet(6, (x, y) => r(x, y + 4) <= 1, () => BLUE), [a] = m.clean(flower, stem);
    expect(a!.colours).toHaveLength(2);
    near(m.at(flower, a!, 0, 0), GOLD);
    near(m.at(flower, a!, 3, 0), RED);
    for (let x = 1.5; x < 2.1; x += 0.1) { const is = m.at(flower, a!, x, 0); expect([GOLD, RED].some((c) => Math.hypot(...is.map((v, k) => v - c[k]!)) < 12)).toBe(true); }
  });
  it('makes an uneven part of one color the same all over', () => {
    const m = new Model(), hair = m.sheet(10, (x, y) => r(x, y) > 2, (x, y) => mix(BLUE, [10, 50, 130], 0.5 + 0.3 * Math.sin(x) * Math.cos(y))), pin = m.sheet(10, (x, y) => r(x, y) <= 2, () => GOLD), [a] = m.clean(hair, pin);
    expect(a!.one).toBe(true);
    expect(new Set([...a!.shown!].filter((s) => s !== -1)).size).toBe(1);
  });
  it('takes painted shadow lines off a part that has a second color, and keeps its gem, belt and dots', () => {
    const YELLOW: Rgb = [253, 207, 85], SHADOW: Rgb = [141, 98, 14], GEM: Rgb = [230, 57, 130];
    const m = new Model(), line = (x: number): boolean => Math.abs(x + 7) < 0.15 || Math.abs(x - 7) < 0.15, belt = (y: number): boolean => Math.abs(y + 8) < 0.8, dot = (x: number, y: number): boolean => x > 2.5 && x < 6 && y > 4 && y < 11 && Math.hypot((x % 1.6) - 0.8, (y % 1.6) - 0.8) < 0.45;
    const hair = m.sheet(12, (x, y) => r(x, y) > 2, (x, y) => (r(x + 4, y - 6) < 1.5 ? GEM : belt(y) || dot(x, y) ? SHADOW : line(x) && y > -5 ? SHADOW : YELLOW), (x) => -0.3 * Math.exp(-(((Math.abs(x) - 7) / 0.4) ** 2)), 0.1), pin = m.sheet(12, (x, y) => r(x, y) <= 2, () => GOLD, undefined, 0.1), [a] = m.clean(hair, pin);
    for (const x of [-7, 7]) for (const y of [-4, 0, 9]) near(m.at(hair, a!, x, y), YELLOW);
    near(m.at(hair, a!, -4, 6), GEM);
    near(m.at(hair, a!, 3, -8), SHADOW);
    near(m.at(hair, a!, 4, 7.2), SHADOW);
  });
  it('takes light and shade that runs softly over a part that has a second color', () => {
    const m = new Model(), LIGHT: Rgb = [252, 213, 91], DEEP: Rgb = [215, 155, 40], GEM: Rgb = [230, 57, 130];
    const hair = m.sheet(12, (x, y) => r(x, y) > 2, (x, y) => (r(x + 6, y - 7) < 1.5 ? GEM : mix(DEEP, LIGHT, Math.max(0, Math.min(1, (x + 11) / 12))))), pin = m.sheet(12, (x, y) => r(x, y) <= 2, () => BLUE), [a] = m.clean(hair, pin);
    const main = m.at(hair, a!, 8, 0);
    for (const x of [-11, -8, -5, -3]) near(m.at(hair, a!, x, -3), main, 35);
    near(m.at(hair, a!, -6, 7), GEM);
  });
  it('keeps eyebrows that are thinner than a printed line, and the soft blush of that face', () => {
    const m = new Model(), brow = (x: number, y: number): boolean => Math.abs(y - 8) < 0.2 && Math.abs(Math.abs(x) - 6) < 4, blush = (x: number, y: number): number => Math.max(0, Math.min(1, (3 - r(Math.abs(x) - 7, y + 6)) / 2.5));
    const face = m.sheet(12, (x, y) => r(x, y) > EYE, (x, y) => (brow(x, y) ? DARK : mix(SKIN, BLUSH, blush(x, y))), undefined, 0.1), eye = m.sheet(12, (x, y) => r(x, y) <= EYE, () => DARK, undefined, 0.1), [a] = m.clean(face, eye);
    expect(a!.one).toBe(false);
    for (const x of [-7, 7]) { near(m.at(face, a!, x, 8), DARK); near(m.at(face, a!, x, -6), BLUSH); }
  });
  it('keeps brows and blush on a tan and on a brown face, which are stronger colors than pale skin', () => {
    for (const [skin, brow, blushed] of [[[240, 190, 150], [110, 65, 35], [228, 140, 118]], [[224, 164, 120], [95, 55, 30], [212, 118, 92]], [[176, 112, 70], [70, 38, 20], [168, 76, 52]], [[198, 134, 66], [84, 48, 20], [190, 92, 52]]] as Rgb[][]) {
      const m = new Model(), blush = (x: number, y: number): number => Math.max(0, Math.min(1, (3 - r(Math.abs(x) - 7, y + 5)) / 2.5));
      const face = m.sheet(12, (x, y) => r(x, y) > EYE, (x, y) => (Math.abs(y - 8) < (x < 0 ? 0.2 : 0.5) && Math.abs(Math.abs(x) - 6) < 3 ? brow! : Math.abs(y + 9.5) < 0.8 && Math.abs(x) < 2.5 ? RED : mix(skin!, blushed!, blush(x, y))), undefined, 0.1), eye = m.sheet(12, (x, y) => r(x, y) <= EYE, () => DARK, undefined, 0.1), [a] = m.clean(face, eye);
      for (const x of [-7, 7]) { near(m.at(face, a!, x, 8), brow!); near(m.at(face, a!, x, -5), blushed!, 20); }
      near(m.at(face, a!, 0, -9.5), RED);
    }
  }, 30_000);
  it('keeps thin lines drawn on the smooth skin of an orange figure, and takes the same ones as shadows in its folds', () => {
    const ORANGE: Rgb = [240, 130, 40], LINE: Rgb = [140, 62, 10], m = new Model();
    for (const [wide, fold] of [[0.3, 0], [0.4, 0], [0.3, 0.3]] as const) {
      const body = m.sheet(12, (x, y) => r(x, y) > 2, (x, y) => (r(x, y - 9) < 1.5 ? GOLD : Math.abs(Math.abs(x) - 7) < wide / 2 && y < 8 ? LINE : ORANGE), (x) => -fold * Math.exp(-(((Math.abs(x) - 7) / 0.4) ** 2)), 0.1), pin = m.sheet(12, (x, y) => r(x, y) <= 2, () => BLUE, undefined, 0.1), [a] = m.clean(body, pin);
      for (const x of [-7, 7]) near(m.at(body, a!, x, 0), fold ? ORANGE : LINE);
    }
  }, 30_000);
  it('keeps the dark line between two lips, and shade on a pale part', () => {
    const LIPS: Rgb = [245, 108, 115], LINE: Rgb = [172, 42, 50], m = new Model(), mouth = m.sheet(3, (x, y) => r(x, 2 * y) < 2.8 && r(x, y) > 0.3, (x, y) => (Math.abs(y - 0.7) < 0.15 ? LINE : x > 1.6 ? WHITE : LIPS), undefined, 0.1), pin = m.sheet(3, (x, y) => r(x, y) <= 0.3, () => BLUE, undefined, 0.1), [a] = m.clean(mouth, pin);
    near(m.at(mouth, a!, 0, 0.7), LINE);
  });
  it('keeps two real tones of one color', () => {
    const m = new Model(), pale: Rgb = [173, 238, 226], deep: Rgb = [60, 180, 160], skirt = m.sheet(12, (x, y) => r(x, y) > 2, (x) => (x > 0 ? pale : deep)), pin = m.sheet(12, (x, y) => r(x, y) <= 2, () => GOLD), [a] = m.clean(skirt, pin);
    near(m.at(skirt, a!, 6, 0), pale);
    near(m.at(skirt, a!, -6, 0), deep);
  });
  it('names a piece of the other part that stands up from the skin, and keeps its color', () => {
    const m = new Model(), lash = (x: number, y: number): boolean => x > 0 && x < 6 && Math.abs(y) < 1.2;
    const face = m.sheet(12, (x, y) => r(x, y) > EYE, (x, y) => (lash(x, y) ? DARK : SKIN), (x, y) => (lash(x, y) ? 1.5 * (1.2 - Math.abs(y)) : 0)), eye = m.sheet(12, (x, y) => r(x, y) <= EYE, () => DARK), [a] = m.clean(face, eye);
    near(m.at(face, a!, 5, 0), DARK);
    expect(a!.raised).toHaveLength(1);
    near(a!.raised[0]!.rgb, DARK);
  });
  it('cleans a part that was cut twice beside both cuts, each of its own remains', () => {
    const m = new Model(), hole = (x: number, y: number, at: number): number => r(x - at, y), body = m.sheet(12, (x, y) => hole(x, y, -5) > 3 && hole(x, y, 5) > 3, (x, y) => (hole(x, y, -5) < 3.4 ? DARK : hole(x, y, 5) < 3.4 ? RED : SKIN));
    const [a] = m.clean(body, m.sheet(12, (x, y) => hole(x, y, -5) <= 3, () => DARK), m.sheet(12, (x, y) => hole(x, y, 5) <= 3, () => RED));
    expect(a!.one).toBe(true);
    near(m.at(body, a!, -8.2, 0), SKIN);
    near(m.at(body, a!, 8.2, 0), SKIN);
  });
  it('keeps a stripe in the color of the other part that runs on from the cut over flat skin', () => {
    const m = new Model(), stripe = (x: number, y: number): boolean => x < 17 && Math.abs(y) < 0.6, body = m.sheet(20, (x) => x > 0, (x, y) => (stripe(x, y) ? DARK : SKIN)), [a] = m.clean(body, m.sheet(20, (x) => x <= 0, () => DARK));
    for (const d of [5, 10, 15]) near(m.at(body, a!, d, 0), DARK);
    expect(a!.one).toBe(false);
    expect(a!.raised).toHaveLength(1);
  });
  it('measures what is a streak by the size of the part: on a small one a mark of some mm is a detail', () => {
    const mark = (x: number, y: number): boolean => x > 0.8 && Math.abs(y) < 0.6, m = new Model(), [face, eye] = faceWith(m, () => null, (x, y) => (mark(x, y) ? SKIN : DARK)), [, b] = m.clean(face, eye);
    for (const d of [1.5, 2.5, 3.5]) near(m.at(eye, b!, d, 0), SKIN);
    // As long a streak along the edge is one.
    const n = new Model(), [skin, dot] = faceWith(n, () => null, (x, y) => (r(x, y) > 3.2 && x > 0 && Math.abs(y) < 1.6 ? SKIN : DARK)), [, c] = n.clean(skin, dot);
    near(n.at(dot, c!, 3.7, 0), DARK);
    expect(c!.one).toBe(true);
  });
  it('leaves a thin shade between two colors alone when it lies far from every cut', () => {
    const shade = mix(DARK, SKIN, 0.5), m = new Model(), [face, eye] = faceWith(m, (x) => (x > 10.6 ? DARK : x > 10.2 ? shade : null)), [a] = m.clean(face, eye);
    for (const y of [-6, 0, 6]) near(m.at(face, a!, 10.4, y), shade);
  });
  it('names an area at the cut in the main color of a part that did not lie beside it, also in brighter light, and leaves it', () => {
    const LIT: Rgb = [43, 103, 213], m = new Model(), [face, eye] = faceWith(m, (x, y) => (r(x - 5.5, y) < 1.2 ? LIT : r(x + 5.5, y) < 1.2 ? RED : r(x, y - 5.5) < 1.2 ? mix(SKIN, BLUE, 0.8) : null)), hair = m.sheet(3, () => true, () => BLUE);
    for (const q of [0, 1, 2]) for (let v = q; v < hair.positions.length; v += 3) hair.positions[v]! += 60;
    const [a] = m.clean(face, eye, hair);
    near(m.at(face, a!, 5.5, 0), LIT);
    // Red is no other part's: a detail, and not named.
    near(m.at(face, a!, -5.5, 0), RED);
    // A streak that is mostly blue is named with it.
    expect(a!.raised).toHaveLength(2);
    near(a!.raised.find((q) => q.at[0] > 2)!.rgb, LIT);
    near(a!.raised.find((q) => q.at[1] > 2)!.rgb, mix(SKIN, BLUE, 0.8));
  });
  it('keeps a small stripe that runs further from the cut than a streak reaches on a part of that size', () => {
    const m = new Model(), part = m.sheet(4, (x) => x > 0, (x, y) => (x < 3 && Math.abs(y) < 0.3 ? DARK : SKIN), undefined, 0.1), cut = m.sheet(4, (x) => x <= 0, () => DARK, undefined, 0.1), [a] = m.clean(part, cut);
    for (const x of [0.5, 1.5, 2.8]) near(m.at(part, a!, x, 0), DARK);
  });
  it('takes a speck off a lash: far along the skin, but with the cut close behind', () => {
    // The skin goes up and down a ridge of 1 mm, so its far foot lies more than 2 mm along the skin from the cut, and 1 mm straight.
    const ridge = (x: number): number => 1.2 * Math.max(0, 1 - Math.abs(2 * x - 1)), m = new Model(), part = m.sheet(4, (x) => x > 0, (x, y) => (x < 0.9 && Math.abs(y) < 0.4 ? SKIN : DARK), ridge, 0.1), cut = m.sheet(4, (x) => x <= 0, () => SKIN, undefined, 0.1), [a] = m.clean(part, cut);
    for (const x of [0.25, 0.55, 0.85]) near(m.at(part, a!, x, 0), DARK);
  });
  it('cleans one named place by hand with its blurred rim, and no other, also when it is cut anew', () => {
    const LONG = (m: Model, half = 12): [Part, Part] => [m.sheet(half, (x, y) => r(x, y) > EYE, (x, y) => { const d = Math.max(Math.abs(y) - 0.8, 0); return Math.abs(x) < 4 || Math.abs(x) > 10.6 ? SKIN : r(x - 9, y - 1.6) < 0.3 ? DARK : d === 0 ? DARK : d < 0.3 ? mix(DARK, SKIN, 0.5) : SKIN; }), m.sheet(half, (x, y) => r(x, y) <= EYE, () => DARK)];
    const m = new Model(), [face, eye] = LONG(m), [a] = m.clean(face, eye);
    // A band on either side, too long for a streak, so both are named.
    expect(a!.raised).toHaveLength(2);
    const want = a!.raised.find((q) => q.at[0] > 0)!, [b] = m.cleanWith([want], face, eye);
    expect(Math.abs(want.way[2])).toBeCloseTo(1);
    for (const y of [0, 0.7, 0.9, 1.5]) near(m.at(face, b!, 8, y), SKIN, 8);
    // A speck right beside it goes along.
    near(m.at(face, b!, 9, 1.6), SKIN, 8);
    near(m.at(face, b!, -8, 0), DARK);
    expect(b!.raised.map((q) => q.at[0] > 0)).toEqual([false]);
    // Cut anew: other parts and other triangles, the same place.
    const n = new Model(), [face2, eye2] = LONG(n, 11), [c] = n.cleanWith([want], face2, eye2);
    near(n.at(face2, c!, 8, 0), SKIN);
    near(n.at(face2, c!, -8, 0), DARK);
    // Both: the part is of one colour then. And never a place of another colour, nor the part itself.
    expect(m.cleanWith(a!.raised, face, eye)[0]!.one).toBe(true);
    expect(m.cleanWith([{ ...want, rgb: RED }, { at: [0, 8, 0], rgb: SKIN, areaMm2: 900 }], face, eye)[0]!.raised).toHaveLength(2);
  });
  it('changes no shape, gives only colors the part has, and says the color of all of it', () => {
    const m = new Model(), [face, eye] = faceWith(m, (x, y) => (r(x, y) < 4.4 ? DARK : null)), before = [face, eye].map((p) => structuredClone(p)), out = m.clean(face, eye);
    [face, eye].forEach((p, i) => {
      expect(p).toEqual(before[i]);
      const own = new Set(p.source);
      for (const s of out[i]!.shown ?? []) expect(s === -1 || own.has(Math.max(s, likeOf(s)))).toBe(true);
      expect(own.has(likeOf(out[i]!.main))).toBe(true);
    });
  });
  it('is carried over to the part with its pegs', () => {
    const m = new Model(), [face, eye] = faceWith(m, (x, y) => (r(x, y) < 4.4 ? DARK : null)), [a] = m.clean(face, eye), turned = face.source.length - 1;
    const pegged: Part = { positions: face.positions, indices: Uint32Array.from({ length: face.indices.length }, (_, i) => face.indices[3 * (turned - Math.floor(i / 3)) + (i % 3)]!), source: face.source.slice().reverse() };
    expect([...carryColours(face, a!.shown!, pegged)].reverse()).toEqual([...a!.shown!]);
  });
  it('leaves parts with no skin alone', () => {
    const m = new Model(), [face] = faceWith(m, () => null), bare: Part = { ...face, source: new Int32Array(face.source.length).fill(-1) };
    expect(m.clean(bare, face)[0]).toMatchObject({ shown: null, colours: [], one: false });
  });
});
