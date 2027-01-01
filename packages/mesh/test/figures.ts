/**
 * The test set of the automatic split: made-up figures and objects, each with the parts a person would want. The parts were written down before
 * the split was ever run on them, and are changed only when the figure itself was made wrong, never to suit a result.
 *
 * A figure stands on 0, looks to -y, and its left is +x. What is not in a part is the body. `aside`: never used to choose a rule or a number;
 * reported apart (docs/development/SPLIT_TEST_SET.md). Simple solids put together here, a likeness of nobody and of no known character.
 */
import type { Engine } from '../src/index';
import type { Vec3 } from '../src/types';
import { along, any, ball, block, disc, meshOfBits, mirrored, moved, ring, rod, spun, turned, where, without, type Bit, type Made, type Rgb, type Solid } from './solids';

/** `of`: the things it is made of, by the names of the bits. `seam`: where a person would put it. `flat`: it needs a flat side to lie on. */
export interface Want { name: string; of: readonly string[]; seam: string; flat?: true }
export interface Figure {
  id: string;
  /** What of the brief it is there for. */
  tries: string;
  aside?: true;
  bits: readonly Bit[];
  parts: readonly Want[];
  /** Right as well, whether they are there or not: nothing is counted for or against. */
  either?: readonly Want[];
  edgeMm?: number;
  /** Each bit is a closed piece of its own in the file. */
  pieces?: true;
}
export const makeFigure = (engine: Engine, { bits, edgeMm, pieces }: Figure): Made => meshOfBits(engine, bits, { ...(edgeMm && { edgeMm }), ...(pieces && { pieces }) });

const SKIN: Rgb = [240, 200, 175], TAN: Rgb = [205, 145, 110], DARK: Rgb = [120, 78, 55], WHITE: Rgb = [248, 248, 246], BLACK: Rgb = [30, 28, 32], RED: Rgb = [200, 45, 45], BLUE: Rgb = [45, 95, 180], NAVY: Rgb = [35, 45, 90], GREEN: Rgb = [70, 150, 80], YELLOW: Rgb = [245, 205, 70], ORANGE: Rgb = [235, 130, 50], BROWN: Rgb = [115, 70, 42], PINK: Rgb = [240, 140, 170], PURPLE: Rgb = [125, 80, 165], GREY: Rgb = [150, 152, 158], CREAM: Rgb = [245, 230, 200], TEAL: Rgb = [45, 150, 150], GLASS: Rgb = [150, 200, 225];
const bit = (name: string, rgb: Rgb, solid: Solid, paint?: Bit['paint']): Bit => ({ name, rgb, solid, ...(paint && { paint }) });
/** The same thing on both sides, named left and right. `solid`: that on the left. */
const both = (name: string, rgb: Rgb, solid: Solid, paint?: (side: 1 | -1) => Bit['paint']): Bit[] => [bit(`${name} left`, rgb, solid, paint?.(1)), bit(`${name} right`, rgb, mirrored(solid), paint?.(-1))];
const pair = (name: string, seam: string, flat?: true): Want[] => ['left', 'right'].map((s) => ({ name: `${name} ${s}`, of: [`${name} ${s}`], seam, ...(flat && { flat }) }));
const one = (name: string, of: string | readonly string[], seam: string, flat?: true): Want => ({ name, of: typeof of === 'string' ? [of] : of, seam, ...(flat && { flat }) });
/** An eye in front at `c`: white with a colored ring and a dark middle. */
const eyes = (c: Vec3, r: Vec3, iris: Rgb = BROWN): Bit[] => both('eye', WHITE, ball(c, r), (s) => [0.38, 0.72].map((k, i) => ({ rgb: i ? iris : BLACK, on: (p: Vec3) => Math.hypot((p[0] - s * c[0]) / r[0], (p[2] - c[2]) / r[2]) < k })));
const EYES = pair('eye', 'round the white, in the crease to the face', true), HANDS = pair('hand', 'at the end of the sleeve', true), SHOES = pair('shoe', 'where the shoe meets the leg', true);

interface Look {
  skin?: Rgb; shirt?: Rgb; trousers?: Rgb | null; shoe?: Rgb | null; hair?: Rgb | null; long?: boolean; iris?: Rgb;
  /** Half as wide as the skirt at its hem; without one it wears trousers. */
  skirt?: number; skirtRgb?: Rgb; arms?: 'down' | 'out' | 'front'; short?: boolean; shirtPaint?: Bit['paint']; skirtPaint?: Bit['paint'];
}
/** A child of about 120 mm. Bits: shoe, trousers or leg, shirt (with its sleeves), skirt, hand or arm, face (with neck and ears), hair, eye. */
function child({ skin = SKIN, shirt = RED, trousers = NAVY, shoe = BROWN, hair = BROWN, long = false, iris = BLUE, skirt, skirtRgb = BLUE, arms = 'down', short = false, shirtPaint, skirtPaint }: Look): Bit[] {
  const shoulder: Vec3 = [11, 0, 70], elbow: Vec3 = arms === 'down' ? [20, -1, 59] : arms === 'out' ? [25, -1, 71] : [19, -7, 60], wrist: Vec3 = arms === 'down' ? [23, -6, 48] : arms === 'out' ? [37, -2, 74] : [10, -21, 61];
  const halfway = shoulder.map((v, k) => v + 0.75 * (elbow[k]! - v)) as Vec3, sleeve = short ? rod(shoulder, halfway, 5.6, 6.4) : along([shoulder, elbow, wrist], [5.4, 5, 5]), over = wrist.map((v, k) => v + 0.18 * (v - elbow[k]!)) as Vec3;
  const body = any(turned([[11, 45], [12, 52], [13, 64], [8, 76]], [0, 0], 0.75), sleeve, mirrored(sleeve));
  return [
    ...(shoe ? both('shoe', shoe, ball([8, -3, 5], [6.6, 10, 6.4])) : []),
    ...(skirt ? both('leg', skin, rod([8, 0, 6], [6, 0, 40], 4, 5)) : trousers ? [bit('trousers', trousers, any(rod([8, 0, 8], [6, 0, 42], 5.6, 6.5), rod([-8, 0, 8], [-6, 0, 42], 5.6, 6.5), ball([0, 0, 44], [12.4, 9.6, 8])))] : []),
    bit('shirt', shirt, body, shirtPaint),
    ...(skirt ? [bit('skirt', skirtRgb, turned([[skirt * 0.96, 22], [skirt, 25], [skirt * 0.72, 40], [12.6, 54]], [0, 0], 0.9), skirtPaint)] : []),
    ...(short ? both('arm', skin, any(along([shoulder, elbow, wrist], [4, 3.9, 3.5]), ball(over, 4.3))) : both('hand', skin, ball(over, [4.4, 4.4, 4.8]))),
    bit('face', skin, any(rod([0, 0, 72], [0, 0, 86], 4.6), ball([0, 0, 100], [18, 17, 18]), ball([18, 0, 98], [3, 3, 4.5]), ball([-18, 0, 98], [3, 3, 4.5]))),
    ...eyes([6.8, -15.6, 99], [3.3, 1.9, 4.2], iris),
    ...(hair ? [hairOf(hair, long)] : []),
  ];
}
const cap = (out = 20.4): Solid => without(where(ball([0, 1.8, 102], out), (p) => p[2] - 91), ball([0, -19, 96], [14.5, 18, 15.5]));
function hairOf(rgb: Rgb, long: boolean): Bit {
  const strand = along([[16, -5, 102], [16.5, -7, 86], [11, -12, 74], [10, -12.5, 60]], [5, 4.4, 3.8, 2.4]);
  return bit('hair', rgb, long ? any(cap(), ball([0, 10.5, 82], [18, 8, 30]), strand, mirrored(strand)) : cap());
}
const HAIR = one('Hair', 'hair', 'along the hairline on the brow, the cheeks and the neck', true), FACE = one('Face', 'face', 'round the neck, where the collar starts', true), TROUSERS = one('Trousers', 'trousers', 'at the waist, under the hem of the shirt', true);
const DRESSED = [...EYES, ...HANDS, ...SHOES, HAIR, FACE, TROUSERS];

/** A beast of about 90 mm on four legs, its head to the front. Bits: body, all in one color but for the eyes. */
function beast(rgb: Rgb, { head = [0, -38, 66] as Vec3, neck = 9, leg = 6.5, paint }: { head?: Vec3; neck?: number; leg?: number; paint?: Bit['paint'] } = {}): Bit[] {
  const limb = (y: number): Solid => along([[10, y, 4], [9.5, y, 22], [8, y * 0.85, 38]], [leg, leg - 0.6, leg + 2.5]);
  return [
    bit('body', rgb, any(ball([0, 0, 42], [17, 31, 16]), ...[-20, 20].flatMap((y) => [limb(y), mirrored(limb(y))]), rod([0, -20, 46], [0, head[1] + 4, head[2] - 4], neck + 2, neck), ball(head, [14, 15, 13]), ball([0, head[1] - 13, head[2] - 4], [8, 8, 6.5])), paint),
    ...eyes([7.4, head[1] - 12, head[2] + 4], [2.8, 2, 3.4]),
  ];
}
const spots = (rgb: Rgb, list: readonly (readonly [Vec3, number])[]): NonNullable<Bit['paint']> => [{ rgb, on: (p) => list.some(([c, r]) => Math.hypot(...c.map((v, k) => v - p[k]!)) < r) }];
const petals = (at: Vec3, r: number): Solid => any(...[0, 1, 2, 3, 4].map((i) => { const a = (2 * Math.PI * i) / 5; return ball([at[0] + r * 0.75 * Math.cos(a), at[1], at[2] + r * 0.75 * Math.sin(a)], [r * 0.55, r * 0.34, r * 0.55]); }));
const beside = (bits: readonly Bit[], d: Vec3, name: string): Bit[] => bits.map((b) => ({ ...b, name: `${name} ${b.name}`, solid: moved(b.solid, d), ...(b.paint && { paint: b.paint.map((q) => ({ ...q, on: (p: Vec3) => q.on([p[0] - d[0], p[1] - d[1], p[2] - d[2]]) })) }) }));
const named = (list: readonly Want[], name: string): Want[] => list.map((w) => ({ ...w, name: `${name} ${w.name}`, of: w.of.map((o) => `${name} ${o}`) }));

const MOUTH_IN = (p: Vec3): number => 1 - Math.hypot(p[0] / 6, (p[2] - 89.5) / 4);
const hat = (rgb: Rgb): Bit => bit('hat', rgb, any(disc([0, 1.5, 109], 27, 1.8), turned([[20.8, 108], [19.5, 118], [16, 126], [8, 130]], [0, 1.5])));
const WING: Solid = any(rod([8, 12, 46], [24, 14, 54], 4, 3), ball([30, 14, 60], [18, 3, 11]), ball([25, 14, 51], [13, 2.6, 9]));

export const FIGURES: readonly Figure[] = [
  {
    id: 'plain-child', tries: 'a plain figure, for comparison',
    bits: child({}), parts: DRESSED,
  },
  {
    id: 'scarf-and-boots', tries: 'one color in two places: scarf and boots',
    bits: [...child({ shirt: CREAM, shoe: RED, trousers: TEAL }), bit('scarf', RED, any(ring([0, 0, 78], 7.5, 4), rod([5, -9, 77], [8, -12, 58], 3.6, 4)))],
    parts: [...DRESSED, one('Scarf', 'scarf', 'round the neck, along both edges of the scarf', true)],
  },
  {
    id: 'hat-and-shoes', tries: 'hat and shoes of one color',
    bits: [...child({ hair: YELLOW, shirt: GREEN, shoe: BROWN }), hat(BROWN)],
    parts: [...DRESSED, one('Hat', 'hat', 'under the brim, where it sits on the hair', true)],
  },
  {
    id: 'small-mouth', tries: 'a small mouth, 6 by 3 mm',
    edgeMm: 0.8,
    bits: [...child({ hair: BLACK, skin: TAN, shirt: YELLOW }), bit('mouth', RED, ball([0, -14, 90], [3, 1.5, 1.5]))],
    parts: [...DRESSED, one('Mouth', 'mouth', 'round the lips', true)],
  },
  {
    id: 'open-mouth', tries: 'an open mouth with teeth and a tongue',
    edgeMm: 0.8,
    bits: [
      ...child({ hair: ORANGE, shirt: BLUE, trousers: BROWN }).map((b) => (b.name === 'face' ? { ...b, solid: without(b.solid, ball([0, -17, 89.5], [6, 6, 4])) } : b)),
      bit('mouth', [110, 25, 35], where(ball([0, -2, 90], [13, 14, 9]), (p) => Math.min(3 * MOUTH_IN(p) + 0.5, -11.6 - p[1])), [{ rgb: WHITE, on: (p) => p[2] > 91.3 }, { rgb: PINK, on: (p) => p[2] < 88 }]),
    ],
    parts: [...DRESSED, one('Mouth', 'mouth', 'round the lips; teeth, tongue and the dark inside are one part', true)],
  },
  {
    id: 'long-hair', tries: 'long hair over the shoulders and the back',
    bits: child({ long: true, hair: BROWN, skirt: 24, skirtRgb: PURPLE, shirt: PINK, short: true, shoe: PURPLE }),
    parts: [...EYES, HAIR, FACE, ...SHOES, one('Skirt', 'skirt', 'at the waist', true), ...pair('arm', 'at the edge of the short sleeve', true), ...pair('leg', 'under the hem of the skirt, and at the shoe')],
  },
  {
    id: 'cape', tries: 'a cape on the back',
    bits: [...child({ shirt: YELLOW, trousers: GREY, shoe: BROWN, hair: BLACK, arms: 'out' }), bit('cape', PURPLE, any(where(turned([[30, 9], [27, 30], [20, 55], [12, 77]], [0, 2], 0.85), (p) => Math.min(p[1] - 6 + 0.06 * (p[2] - 20), 20)), ring([0, 0, 76], 8, 2.6)))],
    parts: [...DRESSED, one('Cape', 'cape', 'along the back, and round the collar', true)],
  },
  {
    id: 'sitting', tries: 'sitting on the ground, legs to the front',
    bits: [
      ...child({ shirt: ORANGE, hair: BLACK, skin: DARK }).filter((b) => b.name !== 'trousers' && !b.name.startsWith('shoe')).map((b) => beside([b], [0, 0, -34], '')[0]!).map((b) => ({ ...b, name: b.name.trim() })),
      bit('trousers', TEAL, any(ball([0, 1, 10], [14, 12, 10]), rod([7, -2, 7], [11, -36, 6.4], 7, 5.8), rod([-7, -2, 7], [-11, -36, 6.4], 7, 5.8))),
      ...both('shoe', WHITE, ball([11.5, -42, 8.5], [6.4, 6.4, 9.5])),
    ],
    parts: DRESSED,
  },
  {
    id: 'sitting-on-a-stool', tries: 'sitting, and a stool under it', aside: true,
    bits: [
      ...child({ shirt: PURPLE, hair: YELLOW }).filter((b) => b.name !== 'trousers' && !b.name.startsWith('shoe')),
      bit('trousers', GREY, any(ball([0, 1, 44], [13, 11, 8.5]), rod([7, 0, 43], [8.5, -24, 42], 6.4, 6), rod([-7, 0, 43], [-8.5, -24, 42], 6.4, 6), rod([8.5, -24, 42], [8.5, -25, 12], 6, 5.2), rod([-8.5, -24, 42], [-8.5, -25, 12], 6, 5.2))),
      ...both('shoe', BLACK, ball([8.5, -28, 5], [6.4, 10, 6.4])),
      bit('stool', BROWN, any(disc([0, 3, 33], 18, 4), ...[[11, -6], [-11, -6], [11, 13], [-11, 13]].map(([x, y]) => rod([x! * 1.15, y! * 1.1, 0], [x!, y!, 32], 3)))),
    ],
    parts: [...DRESSED, one('Stool', 'stool', 'where the trousers touch the seat', true)],
  },
  {
    id: 'cat', tries: 'an animal on four legs, a tail, one thing round its neck',
    bits: [
      ...beast(ORANGE), bit('tail', ORANGE, along([[0, 29, 46], [4, 42, 54], [8, 46, 70], [4, 44, 82]], [5, 4.4, 4, 3.4])), bit('body', ORANGE, any(...[1, -1].map((s) => rod([s * 8, -36, 75], [s * 11, -36, 86], 5, 1.4)))),
      bit('collar', BLUE, spun(ring([0, -26, 54], 9.6, 2.6), 0, 42, [0, -26, 54])), bit('nose', PINK, ball([0, -58.5, 64], [2.8, 2, 2.2])),
    ],
    parts: [...EYES, one('Collar', 'collar', 'along both edges of the collar'), one('Nose', 'nose', 'round the nose', true)],
    either: [one('Tail', 'tail', 'at the root of the tail; it may stay on a body of one color')],
  },
  {
    id: 'cow', tries: 'four legs, horns, and large patches that are a pattern',
    bits: [
      ...beast(WHITE, { paint: spots(BLACK, [[[14, -6, 50], 12], [[-16, 12, 46], 13], [[10, 24, 40], 9], [[-10, -30, 72], 8], [[6, -20, 20], 8]]) }),
      bit('muzzle', PINK, ball([0, -51.5, 61], [9.5, 8.5, 7.5])), ...both('horn', CREAM, rod([7, -36, 76], [14, -38, 88], 3.6, 1.2)),
      bit('hooves', BROWN, any(...[-20, 20].flatMap((y) => [1, -1].map((s) => disc([s * 10, y, 3.5], 7.6, 3.5))))), bit('body', WHITE, any(...[1, -1].map((s) => ball([s * 15, -33, 71], [7, 3, 4])))),
    ],
    parts: [...EYES, one('Muzzle', 'muzzle', 'round the muzzle', true), ...pair('horn', 'at the root of the horn', true)],
    either: [one('Hooves', 'hooves', 'above each hoof')],
  },
  {
    id: 'horse-with-a-horn', tries: 'four legs, mane, tail and a horn', aside: true,
    bits: [
      ...beast(WHITE, { head: [0, -36, 80], neck: 8 }), bit('mane', PURPLE, along([[0, -30, 95], [0, -22, 84], [0, -14, 70], [0, -8, 60]], [5, 6.5, 6.5, 4])),
      bit('tail', PURPLE, along([[0, 30, 46], [0, 41, 44], [0, 45, 28], [0, 43, 14]], [4, 6, 6.5, 2.5])), bit('horn', YELLOW, rod([0, -41, 91], [0, -48, 110], 3.8, 0.9)),
    ],
    parts: [...EYES, one('Mane', 'mane', 'along the neck, where the mane starts'), one('Tail', 'tail', 'at the root of the tail', true), one('Horn', 'horn', 'at the brow', true)],
  },
  {
    id: 'bird', tries: 'wings, a beak and feet of one color',
    bits: [
      bit('body', BLUE, any(ball([0, 0, 42], [25, 24, 30]), ball([0, -3, 76], [18, 18, 17]), rod([0, 20, 34], [0, 42, 26], 8, 5))), bit('belly', CREAM, ball([0, -9, 40], [18, 18, 22])),
      ...both('wing', NAVY, spun(ball([27, 3, 46], [5, 16, 23]), 1, 12, [25, 3, 60])), bit('beak', ORANGE, rod([0, -18, 74], [0, -31, 71], 5, 1.2)), ...both('foot', ORANGE, any(ball([10, -8, 3], [8, 12, 4.4]), rod([10, -3, 3], [10, -2, 18], 3.6))),
      ...eyes([7, -19, 80], [3.6, 2, 3.9]),
    ],
    parts: [...EYES, one('Belly', 'belly', 'round the light belly'), ...pair('wing', 'where the wing lies on the body', true), one('Beak', 'beak', 'round the beak', true), ...pair('foot', 'where the leg goes into the body', true)],
  },
  {
    id: 'dragon', tries: 'a tail, wings, horns and a row of spikes',
    bits: [
      bit('body', GREEN, any(ball([0, 0, 38], [22, 20, 27]), ball([0, -8, 76], [18, 18, 16]), ball([0, -24, 71], [11, 9, 8]), rod([12, -4, 20], [14, -8, 6], 10, 7.5), rod([-12, -4, 20], [-14, -8, 6], 10, 7.5), rod([17, -8, 52], [26, -19, 46], 5.5, 4.6), rod([-17, -8, 52], [-26, -19, 46], 5.5, 4.6), along([[0, 12, 22], [0, 30, 12], [6, 48, 7], [18, 60, 6]], [14, 10, 6.4, 3]))),
      bit('belly', YELLOW, ball([0, -7.5, 36], [15.5, 16, 21])), ...both('wing', PURPLE, WING), ...both('horn', CREAM, rod([8, -4, 88], [13, 4, 103], 3.8, 1)),
      bit('spikes', ORANGE, any(...([[9, 84], [18, 62], [22, 48], [24, 34], [32, 23]] as const).map(([y, z], i) => rod([0, y - 3, z - 1], [0, y + 5, z + 5], 4 - 0.3 * i, 1)))),
      ...eyes([9, -22, 81], [3.4, 2.2, 3.9], ORANGE),
    ],
    parts: [...EYES, one('Belly', 'belly', 'round the belly'), ...pair('wing', 'where the wing meets the back', true), ...pair('horn', 'at the root of the horn', true)],
    either: [one('Spikes', 'spikes', 'at the root of each spike')],
  },
  {
    id: 'lollipop', tries: 'a thing in the hand',
    bits: [...child({ arms: 'front', hair: BLACK, shirt: YELLOW, trousers: BLUE, shoe: WHITE }), bit('stick', WHITE, rod([10, -24.5, 52], [14, -27, 82], 1.9)), bit('candy', PINK, spun(disc([14.5, -27.5, 91], 11, 3, 1), 2, 8, [14.5, -27.5, 91]))],
    parts: [...DRESSED, one('Lollipop', ['stick', 'candy'], 'where the stick goes into the hand')],
  },
  {
    id: 'pot-in-both-hands', tries: 'a thing in both hands',
    bits: [...child({ arms: 'front', hair: ORANGE, shirt: WHITE, trousers: GREEN, shoe: BLACK }), bit('pot', ORANGE, turned([[8, 50], [10.5, 66], [12, 66.5], [12, 71]], [0, -31])), bit('plant', GREEN, any(rod([0, -31, 70], [0, -31, 78], 7, 2), ball([6, -33, 82], [5.5, 3, 7]), ball([-6, -33, 82], [5.5, 3, 7])))],
    parts: [...DRESSED, one('Pot', 'pot', 'where the hands touch the pot', true), one('Plant', 'plant', 'at the rim of the pot', true)],
  },
  {
    id: 'two-friends', tries: 'two figures touching: hand in hand, like colors on both',
    bits: [...beside(child({ arms: 'out', shirt: RED, hair: BROWN }), [41.5, 0, 0], 'A'), ...beside(child({ arms: 'out', shirt: BLUE, trousers: GREY, hair: YELLOW, shoe: BLACK }), [-41.5, 0, 0], 'B')],
    parts: [...named([...EYES, ...SHOES, HAIR, FACE, TROUSERS], 'A'), ...named([...EYES, ...SHOES, HAIR, FACE, TROUSERS, one('Shirt', 'shirt', 'where its own hand ends at the other hand')], 'B'), one('Hands that hold', ['A hand right', 'B hand left'], 'at the ends of the two sleeves', true), { ...HANDS[0]!, name: 'A hand left', of: ['A hand left'] }, { ...HANDS[1]!, name: 'B hand right', of: ['B hand right'] }],
  },
  {
    id: 'hugging-a-bear', tries: 'two figures touching: a child holds a bear', aside: true,
    bits: [
      ...child({ arms: 'front', shirt: GREEN, trousers: NAVY, hair: YELLOW, shoe: WHITE }),
      bit('bear', BROWN, any(ball([0, -23, 52], [10, 9, 12]), ball([0, -25, 70], [9.5, 9, 9]), ball([7.5, -24, 78], 3.6), ball([-7.5, -24, 78], 3.6), rod([6, -28, 44], [10, -33, 38], 4.6), rod([-6, -28, 44], [-10, -33, 38], 4.6))), bit('snout', CREAM, ball([0, -33, 67.5], [4.6, 3.2, 3.8])),
    ],
    parts: [...DRESSED, one('Bear', ['bear'], 'where the bear touches the shirt and the hands')],
    either: [one('Snout', 'snout', 'round the snout', true)],
  },
  {
    id: 'glasses', tries: 'glasses in front of the eyes',
    edgeMm: 0.8,
    bits: [...child({ hair: GREY, shirt: CREAM, trousers: BROWN, shoe: BLACK }), bit('glasses', BLACK, any(...[1, -1].flatMap((s) => [spun(ring([s * 7, -17.2, 99], 6.2, 1.3, 1), 2, s * 14, [s * 7, -17.2, 99]), rod([s * 13, -15.4, 100], [s * 18.5, -2, 101], 1.3)]), rod([1.6, -18.2, 100], [-1.6, -18.2, 100], 1.3)))],
    parts: [...DRESSED, one('Glasses', 'glasses', 'along the frame, where it lies on the face and the ears', true)],
  },
  {
    id: 'stripes-and-dots', tries: 'patterns: a striped shirt and a dotted skirt',
    bits: child({ skirt: 25, skirtRgb: WHITE, hair: BROWN, shoe: RED, shirt: WHITE, shirtPaint: [{ rgb: BLUE, on: (p) => ((p[2] % 6) + 6) % 6 < 3 }], skirtPaint: [{ rgb: RED, on: (p) => { const a = (Math.atan2(p[1], p[0]) * 9) / Math.PI, r = Math.floor((p[2] - 20) / 8), u = a + 0.5 * (r % 2), d = u - Math.round(u); return Math.hypot(d * 7.5, ((p[2] - 20) % 8) - 4) < 2; } }] }),
    parts: [...EYES, ...HANDS, ...SHOES, HAIR, FACE, one('Skirt', 'skirt', 'at the waist; the dots stay on it', true), ...pair('leg', 'under the hem of the skirt, and at the shoe')],
  },
  {
    id: 'checked-dress', tries: 'patterns: a checked dress in three colors', aside: true,
    bits: child({ skirt: 27, skirtRgb: RED, shirt: RED, hair: BLACK, skin: TAN, shoe: BLACK, short: true, shirtPaint: [{ rgb: YELLOW, on: (p) => ((p[2] % 9) + 9) % 9 < 1.6 }, { rgb: GREEN, on: (p) => ((p[0] % 8) + 8) % 8 < 1.6 }], skirtPaint: [{ rgb: YELLOW, on: (p) => ((p[2] % 9) + 9) % 9 < 1.6 }, { rgb: GREEN, on: (p) => { const u = (Math.atan2(p[1], p[0]) * 8) / Math.PI; return Math.abs(u - Math.round(u)) < 0.12; } }] }),
    parts: [...EYES, ...SHOES, HAIR, FACE, ...pair('arm', 'at the edge of the short sleeve', true), ...pair('leg', 'under the hem of the dress, and at the shoe')],
    either: [one('Skirt', 'skirt', 'at the waist', true)],
  },
  {
    id: 'near-colors', tries: 'near colors: light skin, straw hair, a cream shirt, sand trousers',
    bits: child({ skin: [243, 208, 180], hair: [228, 192, 138], shirt: [246, 234, 212], trousers: [214, 188, 150], shoe: [176, 140, 104] }),
    parts: DRESSED,
  },
  {
    id: 'bare-shoulders', tries: 'bare shoulders: no seam in the skin',
    bits: [
      ...child({ hair: [110, 40, 30], skirt: 27, skirtRgb: TEAL, shoe: TEAL, long: false }).filter((b) => !/^(shirt|hand|face)/.test(b.name)),
      bit('face', SKIN, any(rod([0, 0, 70], [0, 0, 86], 4.6), ball([0, 0, 100], [18, 17, 18]), ball([0, 0, 71], [13, 8.4, 6.5]), ...[1, -1].map((s) => along([[s * 11, 0, 71], [s * 20, -1, 60], [s * 23, -6, 46]], [4.6, 4.1, 3.8])))),
      bit('top', TEAL, turned([[11.5, 50], [12, 56], [13.6, 70]], [0, 0], 0.78)),
    ],
    parts: [...EYES, ...SHOES, HAIR, one('Head, shoulders and arms', 'face', 'along the upper edge of the top, never through the skin', true), ...pair('leg', 'under the hem of the dress, and at the shoe')],
    either: [one('Top', 'top', 'at the waist', true)],
  },
  {
    id: 'two-braids', tries: 'long hair: two braids with ribbons', aside: true,
    bits: [
      ...child({ hair: ORANGE, shirt: GREEN, trousers: BLUE, shoe: YELLOW, arms: 'front' }), bit('hair', ORANGE, any(...[1, -1].map((s) => any(...Array.from({ length: 9 }, (_, i) => ball([s * (19 + 2.2 * Math.sin(i / 2)) + (i % 2 ? 1 : -1), -4 - i, 92 - 5 * i], [4.8 - 0.1 * i, 4.6, 4.4])))))),
      ...both('ribbon', BLUE, any(ball([23, -14, 47], [5.6, 3.4, 3.2]), ball([19, -14, 47], [3.4, 3.4, 4.4]))),
    ],
    parts: [...DRESSED, ...pair('ribbon', 'round the ribbon', true)],
  },
  {
    id: 'astronaut', tries: 'one color nearly all over, a large helmet, a thing on the back',
    bits: [
      bit('suit', WHITE, any(...child({}).filter((b) => b.name === 'shirt' || b.name === 'trousers').map((b) => b.solid), ball([0, 0, 58], [15.5, 13, 19]), ball([0, 0, 93], [22, 21, 21]), ...[1, -1].map((s) => rod([s * 11, 0, 69], [s * 23, -5, 52], 7, 6.4)))),
      bit('visor', NAVY, where(ball([0, -5, 94], [17, 18.5, 14.5]), (p) => -6 - p[1])), bit('pack', GREY, block([0, 15.5, 56], [12, 7, 15], 3)), ...both('glove', ORANGE, ball([24, -7, 45], [6, 6, 6])), ...both('boot', ORANGE, ball([8, -3, 6], [8.4, 11.5, 7.6])),
      bit('badge', RED, disc([7, -12.4, 64], 3.6, 1.6, 1)),
    ],
    parts: [one('Visor', 'visor', 'round the visor', true), one('Pack', 'pack', 'where it lies on the back', true), ...pair('glove', 'at the end of the sleeve', true), ...pair('boot', 'at the top of the boot', true), one('Badge', 'badge', 'round the badge', true)],
  },
  {
    id: 'turtle', tries: 'four legs under a shell, a light belly',
    bits: [
      bit('body', GREEN, any(ball([0, -40, 30], [13, 14, 13]), rod([0, -24, 20], [0, -36, 26], 8, 7.5), rod([0, 27, 12], [0, 39, 8], 5, 1.6), ball([0, 0, 15], [26, 29, 10]))),
      bit('legs', GREEN, any(...[1, -1].flatMap((s) => [rod([s * 16, -18, 14], [s * 27, -26, 6], 8, 6.5), rod([s * 16, 18, 14], [s * 25, 25, 6], 8, 6.5)]))),
      bit('shell', BROWN, where(ball([0, 0, 17], [32, 35, 31]), (p) => p[2] - 16), [{ rgb: [150, 100, 60], on: (p) => Math.hypot(p[0], p[1]) < 11 }]), bit('belly', YELLOW, where(ball([0, 0, 14], [23, 26, 12]), (p) => 9 - p[2])), ...eyes([6, -50.5, 35], [3, 2.2, 3.5]),
    ],
    parts: [...EYES, one('Shell', 'shell', 'along the lower rim of the shell', true)],
    either: [one('Belly', 'belly', 'round the belly', true), one('Legs', 'legs', 'where each leg comes out of the shell')],
  },
  {
    id: 'octopus', tries: 'eight arms in the color of the body, and a hat',
    bits: [
      bit('body', PURPLE, any(ball([0, 0, 50], [25, 24, 28]), ...Array.from({ length: 8 }, (_, i) => { const a = ((i + 0.5) * Math.PI) / 4, go = (r: number, z: number): Vec3 => [r * Math.cos(a), r * Math.sin(a), z]; return along([go(13, 30), go(27, 14), go(39, 5.5), go(50, 7)], [9, 7, 5, 3]); }))),
      bit('hat', YELLOW, any(disc([0, 0, 74], 22, 2), turned([[13.5, 74], [12.5, 92]]))), bit('band', RED, turned([[14.6, 76], [14.4, 81]])), ...eyes([9, -20.5, 54], [5, 3, 6.4], GREEN),
    ],
    parts: [...EYES, one('Hat', 'hat', 'under the brim, where it sits on the head', true), one('Hat band', 'band', 'along both edges of the band')],
  },
  {
    id: 'robot', tries: 'flat faces and straight edges',
    bits: [
      bit('body', GREY, any(block([0, 0, 52], [20, 14, 20]), rod([0, 0, 70], [0, 0, 80], 5), ...[1, -1].map((s) => rod([s * 20, 0, 64], [s * 29, -2, 44], 4.5)), ...[1, -1].map((s) => rod([s * 10, 0, 10], [s * 10, 0, 34], 5.5)))),
      bit('head', TEAL, block([0, 0, 92], [18, 14, 14], 2)), bit('panel', YELLOW, block([0, -14, 54], [12, 2, 9])), ...both('foot', ORANGE, block([10, -3, 5.5], [8, 12, 5.5])), ...both('claw', ORANGE, block([30, -2, 38], [6, 6, 6])),
      bit('antenna', RED, any(rod([0, 0, 104], [0, 0, 114], 2), ball([0, 0, 117], 4.6))), ...eyes([7.5, -14, 94], [4, 2, 4], BLUE),
    ],
    parts: [...EYES, one('Head', 'head', 'at the lower face of the head', true), one('Panel', 'panel', 'round the panel', true), ...pair('foot', 'at the upper face of the foot', true), ...pair('claw', 'where the arm goes into it', true), one('Antenna', 'antenna', 'at the top of the head', true)],
  },
  {
    id: 'vase', tries: 'no figure at all: a vase with flowers',
    bits: [
      bit('vase', BLUE, turned([[16, 0], [26, 24], [23, 46], [11, 64], [15, 72]])), bit('band', WHITE, turned([[27, 27], [26, 38]])),
      bit('leaves', GREEN, any(rod([0, 0, 68], [0, 0, 92], 5, 3), rod([3, 0, 70], [20, 0, 88], 4, 2.6), rod([-3, 0, 70], [-20, 0, 86], 4, 2.6), ball([11, -6, 79], [9, 3, 5]), ball([-11, -6, 79], [9, 3, 5]))),
      ...([['middle', 0, 98, RED], ['left', 24, 93, PINK], ['right', -24, 91, YELLOW]] as const).map(([w, x, z, rgb]) => bit(`flower ${w}`, rgb, any(petals([x, -1, z], 11), ball([x, -2.5, z], 4.5)))),
    ],
    parts: [one('Band', 'band', 'along both edges of the band'), one('Leaves', 'leaves', 'at the mouth of the vase', true), ...['middle', 'left', 'right'].map((w) => one(`Flower ${w}`, `flower ${w}`, 'where the stem goes into the flower', true))],
  },
  {
    id: 'car', tries: 'no figure at all: a car with four wheels of one color',
    bits: [
      bit('body', RED, any(block([0, 0, 22], [24, 50, 12], 5), block([0, 4, 41], [20, 27, 10], 5))), ...both('side window', GLASS, block([12, 4, 42], [8.8, 20, 6.2], 2)), bit('front window', GLASS, block([0, -16, 42], [15, 7.8, 6.2], 2)), bit('back window', GLASS, block([0, 24, 42], [15, 7.8, 6.2], 2)),
      ...[-29, 29].flatMap((y, i) => both(i ? 'back wheel' : 'front wheel', BLACK, disc([23, y, 11.5], 11.5, 5, 0), (s) => [{ rgb: GREY, on: (p) => s * p[0] > 26 && Math.hypot(p[1] - y, p[2] - 11.5) < 5.5 }])), ...both('lamp', YELLOW, disc([15, -50, 25], 4.6, 2, 1)),
    ],
    parts: [...pair('front wheel', 'round the wheel, where it goes into the body', true), ...pair('back wheel', 'round the wheel, where it goes into the body', true), ...pair('side window', 'along its frame', true), one('Front window', 'front window', 'along its frame', true), one('Back window', 'back window', 'along its frame', true), ...pair('lamp', 'round the lamp', true)],
  },
  {
    id: 'house', tries: 'no figure at all: a house with a roof, a door and windows',
    bits: [
      bit('walls', CREAM, block([0, 0, 28], [30, 24, 28])), bit('roof', RED, where(block([0, 0, 74], [36, 30, 21], 0.5), (p) => 0.7 * (34 - Math.abs(p[0]) - 1.02 * (p[2] - 55)))), bit('chimney', BROWN, block([17, 8, 84], [5, 5, 11])), bit('door', GREEN, block([0, -24.5, 15], [7.5, 2, 15])),
      ...both('window', BLUE, block([19, -24.5, 33], [6, 1.8, 7]), (s) => [{ rgb: WHITE, on: (p) => Math.abs(p[0] - s * 19) < 0.9 || Math.abs(p[2] - 33) < 0.9 }]),
    ],
    parts: [one('Roof', 'roof', 'under the roof, on the walls', true), one('Chimney', 'chimney', 'where it goes into the roof'), one('Door', 'door', 'round the door', true), ...pair('window', 'round the frame; the cross stays on it', true)],
  },
  {
    id: 'toadstool', tries: 'no figure at all: a cap with spots that stand out', aside: true,
    bits: [
      bit('stem', CREAM, turned([[17, 0], [13, 14], [11, 36], [14, 50]])), bit('cap', RED, where(ball([0, 0, 50], [42, 42, 34]), (p) => p[2] - 46)),
      bit('spots', WHITE, any(...([[0, 20], [60, 48], [130, 50], [200, 46], [270, 50], [330, 46]] as const).map(([a, b]) => { const t = (a * Math.PI) / 180, u = (b * Math.PI) / 180; return ball([42 * Math.cos(t) * Math.sin(u), 42 * Math.sin(t) * Math.sin(u), 50 + 34 * Math.cos(u)], [7, 7, 4.4]); }))),
      bit('grass', GREEN, turned([[27, 0], [25, 4], [14, 7]])),
    ],
    parts: [one('Cap', 'cap', 'under the cap, round the stem', true), one('Grass', 'grass', 'round the foot of the stem', true)],
    either: [one('Spots', 'spots', 'round each spot', true)],
  },
  {
    id: 'rocket', tries: 'no figure at all: fins, rings and a round window',
    bits: [
      bit('body', WHITE, turned([[13, 16], [18, 34], [18.5, 60], [15, 84]])), bit('tip', RED, turned([[15.6, 84], [12, 98], [5, 112], [1, 117]])), bit('nozzle', GREY, turned([[13.5, 6], [9, 17]])),
      ...['front', 'left', 'right'].map((w, i) => { const a = -90 + 120 * i; return bit(`fin ${w}`, RED, spun(any(along([[15, 0, 38], [25, 0, 24], [30, 0, 3]], [3, 3, 3]), along([[15, 0, 26], [24, 0, 14], [30, 0, 3]], [3, 3, 3])), 2, a, [0, 0, 0])); }),
      bit('window', BLUE, disc([0, -18, 62], 7, 2.4, 1)), bit('window ring', YELLOW, ring([0, -18, 62], 8, 2, 1)),
    ],
    parts: [one('Tip', 'tip', 'where the white ends', true), one('Nozzle', 'nozzle', 'under the white body', true), ...['front', 'left', 'right'].map((w) => one(`Fin ${w}`, `fin ${w}`, 'where the fin stands on the body', true)), one('Window', ['window', 'window ring'], 'round the yellow ring', true)],
  },
  {
    id: 'cake', tries: 'very many pieces in one file: 47 of them', pieces: true,
    bits: [
      bit('plate', GREY, disc([0, 0, 2], 46, 2)), bit('cake', BROWN, disc([0, 0, 18], 36, 15)), bit('icing', PINK, turned([[37, 27], [37, 35], [34, 38]])), bit('cake top', BROWN, disc([0, 0, 48], 22, 11)), bit('icing top', PINK, turned([[23, 53], [23, 61], [20, 63]])),
      ...Array.from({ length: 24 }, (_, i) => bit('berries', RED, ball([30 * Math.cos((i * Math.PI) / 12), 30 * Math.sin((i * Math.PI) / 12), 40], 3.5))),
      ...Array.from({ length: 6 }, (_, i) => { const a = (i * Math.PI) / 3, at = (z: number): Vec3 => [14 * Math.cos(a), 14 * Math.sin(a), z]; return [bit('candles', WHITE, rod(at(60), at(78), 2.4)), bit('flames', YELLOW, ball(at(83), [2.6, 2.6, 4.4]))]; }).flat(), ...Array.from({ length: 6 }, (_, i) => bit('pearls', WHITE, ball([46 * Math.cos(((i + 0.5) * Math.PI) / 3), 46 * Math.sin(((i + 0.5) * Math.PI) / 3), 4], 3.4))),
    ],
    parts: [one('Cake', 'cake', 'on the plate, and under the icing', true), one('Icing', 'icing', 'on the lower cake', true), one('Top cake', 'cake top', 'on the lower icing', true), one('Top icing', 'icing top', 'on the top cake', true)],
    either: [one('Berries', 'berries', 'on the icing'), one('Candles', 'candles', 'in the top icing'), one('Flames', 'flames', 'on the candles'), one('Pearls', 'pearls', 'on the rim of the plate')],
  },
  {
    id: 'child-in-pieces', tries: 'very many pieces in one file: a child whose every thing is a closed piece', pieces: true,
    bits: [...child({ hair: BLACK, shirt: PURPLE, trousers: GREY }), ...[57, 63, 69].map((z) => bit('buttons', YELLOW, ball([0, -10, z], [2, 1.6, 2])))],
    parts: DRESSED, either: [one('Buttons', 'buttons', 'round each button', true)],
  },
  {
    id: 'gray-child', tries: 'no colors at all: a figure',
    bits: [...child({ arms: 'out' }), hat(GREY)].map((b) => ({ name: b.name, solid: b.solid, rgb: GREY })),
    parts: [one('Hat', 'hat', 'under the brim, where it sits on the hair', true), one('Head', ['face', 'hair', 'eye left', 'eye right'], 'at the neck, in the collar', true)],
    either: [...HANDS, ...SHOES, HAIR, FACE, ...EYES, TROUSERS],
  },
  {
    id: 'gray-dog', tries: 'no colors at all: an animal', aside: true,
    bits: [...beast(GREY), bit('body', GREY, any(along([[0, 29, 48], [0, 40, 58], [0, 42, 70]], [4.6, 4, 3]), ...[1, -1].map((s) => ball([s * 14, -35, 64], [4, 7, 11]))))].map((b) => ({ name: b.name, solid: b.solid, rgb: GREY })),
    parts: [], either: EYES,
  },
  {
    id: 'cactus', tries: 'no figure at all: a pot, a plant with arms, a flower', aside: true,
    bits: [
      bit('pot', ORANGE, any(turned([[17, 0], [22, 28]]), turned([[25, 27], [25, 35]]))), bit('cactus', GREEN, any(ball([0, 0, 62], [16, 16, 34]), along([[12, 0, 56], [27, 0, 58], [28, 0, 74]], [6, 6.4, 6]), along([[-12, 0, 64], [-25, 0, 66], [-26, 0, 80]], [5.4, 5.6, 5]))),
      bit('flower', PINK, any(ball([0, 0, 98], [5, 5, 5]), ...Array.from({ length: 6 }, (_, i) => ball([7 * Math.cos((i * Math.PI) / 3), 7 * Math.sin((i * Math.PI) / 3), 97], [5, 5, 2.6])))), ...eyes([5.5, -15, 66], [2.7, 1.8, 3.4]),
    ],
    parts: [...EYES, one('Pot', 'pot', 'at the rim of the pot', true), one('Flower', 'flower', 'on top of the plant', true)],
  },
];
