/**
 * The assembly sheet of a split model (CX-50): takes the pictures, writes the numbers and names into them, and puts them together with
 * the steps (`assembly.ts`) as one file (`sheetHtml.ts`). It draws beside the 3D view, so nothing the person has set up there changes.
 */
import type { Vec3 } from '@charm-studio/core';
import { magnetDefaults, splitterDefaults } from '@charm-studio/defaults';
import { magnetsToBuy } from '@charm-studio/mesh';
import { innermost, PartPictures, type PartShape, type PictureAsk, type PicturePlace } from '@charm-studio/render';
import { assemble, pegList, type AssemblyPart, type Joining, type LoosePeg, type Meeting, type PartThen } from './assembly';
import { gluedThrough, gluedWords, onlyTouch, type JointMagnets, type ShownMagnet } from './magnets';
import type { CutStep } from './recipe';
import { sheetHtml, type SheetFilament, type SheetMagnets, type SheetPart, type SheetPicture } from './sheetHtml';

export interface SheetInput {
  title: string;
  tallMm: number;
  /** `named`: the person or the plan gave it a name. `way`: where it goes when the parts are fully apart. */
  parts: (AssemblyPart & { number: number; name: string; named: boolean; min: Vec3; max: Vec3; shape: PartShape; tint: string; pieces: number })[];
  pegs: { id: string; between: [string, string]; shape: PartShape; peg: LoosePeg }[];
  /** The joints with magnets, and each magnet as it sits in its part, with its pen mark. */
  magnets: JointMagnets[];
  discs: ShownMagnet[];
  meetings: Meeting[];
  cuts: CutStep[];
  /** Parts as they were after each step, by their name. */
  then: PartThen[];
  picture: ImageBitmap | null;
  filaments: { of: Record<string, SheetFilament[]>; pegs: SheetFilament; painted: boolean } | null;
  /** What was printed with a part to hold it, by part, in words. */
  own?: { key: string; what: string }[];
}

/** From the front, a little to one side and above, as the 3D view starts. */
const FRONT: Vec3 = [0.28, -1, 0.22], BEHIND: Vec3 = [-0.45, 1, 0.3];
const LINE = '#e8590c', DARK = '#1c2230', PALE = '#6b7384', FONT = 'system-ui, "Segoe UI", Roboto, Arial, sans-serif';
/** At most about this much, as the file is to be sent and opened on a phone. */
const MOST_BYTES = 5e6;

const add = (a: Vec3, b: Vec3, f = 1): Vec3 => [a[0] + f * b[0], a[1] + f * b[1], a[2] + f * b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const middleOf = (p: { min: Vec3; max: Vec3 }): Vec3 => add(p.min, p.max).map((v) => v / 2) as Vec3;
const sizeOf = (p: { min: Vec3; max: Vec3 }): Vec3 => add(p.max, p.min, -1);
/** Lets the page breathe between two pictures. */
const breath = (): Promise<void> => new Promise((r) => setTimeout(r));

export async function makeSheet(input: SheetInput): Promise<string> {
  // A model in very many parts gets smaller pictures, so that the file stays one that can be sent.
  for (const share of [input.parts.length > 60 ? 0.6 : input.parts.length > 24 ? 0.8 : 1, 0.5, 0.35]) {
    const html = await drawSheet(input, share);
    if (html.length < MOST_BYTES || share === 0.35) return html;
  }
  throw new Error('unreachable');
}

async function drawSheet(input: SheetInput, share: number): Promise<string> {
  const { parts } = input, of = new Map(parts.map((p) => [p.key, p])), middle = (key: string): Vec3 => middleOf(of.get(key)!);
  const { first, steps } = assemble(parts, input.meetings, input.cuts, new Map(input.then.map((p) => [p.key, p])), middle);
  // Numbered in the order they are put together. Not when a part is only known as "Part 7": then the numbers are those of the app.
  const order = [...new Set([first, ...steps.flat().flatMap((j) => [j.onto, j.part])])], number = new Map(parts.map((p) => [p.key, parts.every((q) => q.named) ? order.indexOf(p.key) + 1 : p.number]));
  const all: PicturePlace[] = parts.map((p) => ({ id: p.key })), whole = Math.hypot(...sizeOf({ min: [0, 1, 2].map((k) => Math.min(...parts.map((p) => p.min[k]!))) as Vec3, max: [0, 1, 2].map((k) => Math.max(...parts.map((p) => p.max[k]!))) as Vec3 }));
  const px = (n: number): number => Math.round(n * share), tag = (key: string): Tag => ({ number: number.get(key)!, name: of.get(key)!.name });
  const pictures = new PartPictures([...parts.map((p) => ({ id: p.key, shape: p.shape, tint: p.tint })), ...input.pegs.map((p) => ({ id: p.id, shape: p.shape, tint: splitterDefaults.pegs.colour })), ...input.discs.map((d) => ({ id: d.id, shape: d.shape, tint: d.mark ? magnetDefaults.mark.colour : magnetDefaults.colour }))], input.picture);
  try {
    /* The whole figure, and with the parts moved apart: from the front, and from behind when some parts only show there. */
    const { canvas } = pictures.take({ show: all, way: FRONT, width: px(800), height: px(800) });
    const wholeShot: SheetPicture = { src: jpeg(canvas), width: px(800), height: px(800), about: 'The whole figure' };
    await breath();
    const apart = farEnough(pictures, input), hidden = apart.hidden, views = [{ way: FRONT, about: 'The parts moved apart, from the front' }, ...(hidden.length ? [{ way: BEHIND, about: 'The parts moved apart, from behind' }] : [])];
    const apartShots: SheetPicture[] = [];
    for (const { way, about } of views) {
      const c = labelled(pictures, apart.show, way, parts.map((p) => tag(p.key)), share);
      apartShots.push({ src: jpeg(c), width: c.width, height: c.height, about });
      await breath();
    }

    /* Each part alone: the side that is seen on the figure, and the side that goes in. */
    const outs = new Map(steps.flat().map((j) => [j.part, j.out])), sheetParts: SheetPart[] = [];
    for (const key of order) {
      const p = of.get(key)!, out = outs.get(key), side = Math.max(120, px(224));
      const shot = (way: Vec3, about: string): SheetPart['pictures'][number] => ({ src: jpeg(pictures.take({ show: [{ id: key }], way, width: side, height: side }).canvas), about });
      const outside = out && dot(unit(FRONT), out) < 0.2 ? unit(add(unit([FRONT[0], FRONT[1] * (out[1] > 0.3 ? -0.4 : 0.6), FRONT[2]]), out, 1.1)) : FRONT;
      sheetParts.push({ key, ...tag(key), size: p.size, pieces: p.pieces, filaments: input.filaments?.of[key] ?? null, pictures: [shot(outside, p.name), ...(out ? [shot(intoWay(out), `${p.name}, the side that goes in`)] : [])] });
      await breath();
    }

    /* The magnets of each joint in their pockets, seen from the other part: which way round each goes. */
    const magnets = await magnetsShown(input, pictures, new Map(input.then.map((p) => [p.key, p])), (key) => of.get(key)!.name, px);

    /* The steps: what is there already faint, what is new in its colours with a line around it, and an arrow to its place. */
    const wide = px(800), high = px(640), stepShots: { joins: Joining[]; picture: SheetPicture }[] = [];
    const start = pictures.take({ show: [{ id: first, line: LINE }], way: FRONT, width: wide, height: high, margin: [px(60), px(24)] });
    mark(start.canvas, start.seen, [{ at: 0, ...tag(first), strong: true }], [], share);
    for (const joins of split(steps, pictures, of, whole)) {
      const { shown, news, pegsShown, waiting } = laidOut(joins, input, of, whole), way = bestWay(pictures, shown, news.map((n) => n.id), joins.map((j) => j.out), [...pegsShown.map((q) => q.id), ...waiting]);
      const { canvas: c, seen } = pictures.take({ show: shown, way, width: wide, height: high, margin: [px(46), px(36)], frame: { show: [...news, ...news.map(({ id }) => ({ id })), ...pegsShown], least: 0.5 } });
      const at = (id: string): number => shown.findIndex((q) => q.id === id), offset = (id: string): Vec3 => news.find((n) => n.id === id)!.offset!, main = joins.map((j) => j.part);
      mark(c, seen, [...[...main, ...joins.flatMap((j) => j.along)].map((id) => ({ at: at(id), ...tag(id), strong: true })), ...[...new Set(joins.flatMap((j) => [j.onto, ...j.also.map((o) => o.onto)]))].map((id) => ({ at: at(id), ...tag(id), strong: false }))], joins.flatMap((j) => [j, ...j.also].flatMap((o) => (o.at ? [{ from: add(o.at, offset(j.part)), to: o.at }] : []))), share);
      stepShots.push({ joins, picture: { src: jpeg(c), width: wide, height: high, about: `${joins.map((j) => of.get(j.part)!.name).join(' and ')} on ${of.get(joins[0]!.onto)!.name}` } });
      await breath();
    }
    const pegs = pegList(stepShots.map((q) => q.joins)).map((kind) => {
      const { id, between: [a, b] } = input.pegs.find(({ peg }) => sameSize(peg, kind))!, along = stepShots.flatMap((q) => q.joins).find((j) => [j, ...j.also].some((o) => (o.part === a && o.onto === b) || (o.part === b && o.onto === a)))!.out;
      // From the side, and a little from its end.
      const across = add([0.35, -1, 0.5], along, -dot([0.35, -1, 0.5], along));
      return { ...kind, src: jpeg(pictures.take({ show: [{ id }], way: unit(add(unit(across), along, 0.45)), width: 224, height: 224, margin: [24, 24] }).canvas) };
    });
    return sheetHtml({
      title: input.title, tallMm: input.tallMm, whole: wholeShot, apart: apartShots, parts: sheetParts,
      pegs, ...(magnets && { magnets }),
      pegFilament: input.filaments?.pegs ?? null, painted: !!input.filaments?.painted, ...(input.own?.length && { own: input.own }),
      first: { key: first, picture: { src: jpeg(start.canvas), width: wide, height: high, about: `${of.get(first)!.name}, the part to start with` } }, steps: stepShots,
    });
  } finally {
    pictures.dispose();
  }
}

const sameSize = (a: LoosePeg, b: LoosePeg): boolean => a.shape === b.shape && !!a.drill === !!b.drill && !!a.pivot === !!b.pivot && Math.abs((a.roomMm ?? 0) - (b.roomMm ?? 0)) < 0.005 && Math.abs(a.widthMm - b.widthMm) < 0.06 && Math.abs(a.lengthMm - b.lengthMm) < 0.06;
/** What to buy, and for each joint with magnets the two faces, a little from the side where that hides nothing. Null without magnets. */
async function magnetsShown(input: SheetInput, pictures: PartPictures, then: ReadonlyMap<string, PartThen>, name: (key: string) => string, px: (n: number) => number): Promise<SheetMagnets | null> {
  const made = input.magnets.filter((m) => m.pairs.length), side = Math.max(200, px(360));
  if (!made.length) return null;
  const discsIn = (m: JointMagnets, part: string): PicturePlace[] => input.discs.filter((d) => d.part === part && d.between[0] === m.between[0] && d.between[1] === m.between[1]).map(({ id }) => ({ id }));
  const joints: SheetMagnets['joints'] = [];
  for (const m of made) {
    const faces: SheetMagnets['joints'][number]['faces'] = [];
    for (const part of m.between) {
      const pockets = m.pairs.map((p, i) => p.pockets[m.parts[i]!.indexOf(part)]!), discs = discsIn(m, part);
      const ask = { show: [{ id: part }, ...discs], width: side, height: side, margin: [12, 12] as const, frame: { show: discs, least: 0.35 } };
      const { canvas } = pictures.take({ ...ask, way: pocketLook(pictures, ask, pockets[0]!.way, discs.map((d) => d.id)) });
      faces.push({ part, seen: pockets.map((p) => p.mark === 'seen'), picture: { src: jpeg(canvas), width: side, height: side, about: `${name(part)}, with its magnets toward ${name(m.between.find((k) => k !== part)!)}` } });
      await breath();
    }
    joints.push({ between: m.between, faces });
  }
  const buy = magnetsToBuy(made).map((b) => {
    // One that has its mark on the side that is seen.
    const disc = input.discs.find((d) => d.mark && made.some((m) => m.magnet.diameterMm === b.magnet.diameterMm && m.magnet.thickMm === b.magnet.thickMm && m.between.join() === d.between.join()))!, id = disc.id.replace(/ mark$/, ''), m = made.find((q) => q.between.join() === disc.between.join())!;
    return { ...b, roomMm: (m.pairs[0]!.pockets[0].diameterMm - b.magnet.diameterMm) / 2, src: jpeg(pictures.take({ show: [{ id }, { id: disc.id }], way: pocketWay(m.pairs.flatMap((p, i) => p.pockets.filter((_, k) => m.parts[i]![k] === disc.part))[0]!.way, 0.9), width: 224, height: 224, margin: [40, 40] }).canvas) };
  });
  const met = input.meetings.map((q) => ({ between: [...q.between] as [string, string], pegs: q.pegs?.length ?? 0, ...(q.pegs && { loose: q.pegs }), ...(q.built && { built: q.built }), why: q.why ?? null }));
  return { buy, joints, glued: gluedThrough(met, made, input.cuts, then).map((g) => ({ between: g.between, text: gluedWords(g, name) })), dry: onlyTouch(met, made, input.cuts, then) };
}
/** To the eye out of a pocket, turned to one side and up by a little, so that its depth shows. */
function pocketWay(into: Vec3, tilt: number): Vec3 {
  const out = into.map((v) => -v) as Vec3, side: Vec3 = Math.abs(out[2]) > 0.8 ? [0.3, -1, 0] : unit([-out[1], out[0], 0]);
  return unit(add(add(out, side, 0.7 * tilt), [0, 0, 1], Math.abs(out[2]) > 0.8 ? 0 : tilt));
}
/**
 * To the eye out of the pockets of a joint, leaning a little. At the bottom of a deep seat its edge would hide them: then straighter, as far
 * as needed, and at last straight in, along the way the part comes out.
 */
export function pocketLook(pictures: Pick<PartPictures, 'look'>, ask: Omit<PictureAsk, 'way'>, into: Vec3, discs: readonly string[]): Vec3 {
  const seen = (tilt: number): number => Math.min(...shares(pictures, { ...ask, way: pocketWay(into, tilt) }, discs)), most = seen(0);
  return pocketWay(into, [0.35, 0.2, 0.1].find((tilt) => seen(tilt) >= 0.93 * most) ?? 0);
}
const jpeg = (c: HTMLCanvasElement): string => c.toDataURL('image/jpeg', 0.85);
const pegsOf = (input: SheetInput, a: string, b: string): SheetInput['pegs'] => input.pegs.filter(({ between: [x, y] }) => (x === a && y === b) || (x === b && y === a));
/** To the eye from the side of a part that goes in: a little from one side and above, so that a plug or a hole shows its depth. */
function intoWay(out: Vec3): Vec3 {
  const side = Math.abs(out[2]) > 0.8 ? ([0.3, -1, 0] as Vec3) : unit([-out[1], out[0], 0]);
  return unit(add(add([-out[0], -out[1], -out[2]], side, 0.4), [0, 0, 1], Math.abs(out[2]) > 0.8 ? 0 : 0.35));
}

/** How much of each of these parts is seen, as a share of what would be seen of it with nothing before it. */
function shares(pictures: Pick<PartPictures, 'look'>, ask: PictureAsk, of: readonly string[]): number[] {
  const n = new Uint32Array(ask.show.length + 1);
  pictures.look(ask).ids.forEach((v) => { n[v]!++; });
  return of.map((id) => {
    const alone = pictures.look({ ...ask, only: [id] }).ids.reduce((k, v) => k + Number(v > 0), 0);
    return alone ? n[ask.show.findIndex((s) => s.id === id) + 1]! / alone : 0;
  });
}

/** Moves the parts apart until each can be seen, from the front or from behind, and tells which ones do not show from the front. */
function farEnough(pictures: PartPictures, input: SheetInput): { show: PicturePlace[]; hidden: string[] } {
  const { parts } = input;
  let best: { show: PicturePlace[]; hidden: string[]; least: number } | null = null;
  for (const far of [1, 1.5, 2.1, 2.8]) {
    const at = new Map(parts.map((p) => [p.key, p.way.map((v) => v * far) as Vec3])), show: PicturePlace[] = [
      ...parts.map((p) => ({ id: p.key, offset: at.get(p.key)! })),
      ...input.pegs.map(({ id, between: [a, b] }) => ({ id, offset: at.get(a)!.map((v, k) => (v + at.get(b)![k]!) / 2) as Vec3 })),
      ...input.discs.map((d) => ({ id: d.id, offset: at.get(d.part)! })),
    ], seen = [FRONT, BEHIND].map((way) => shares(pictures, { show, way, width: 200, height: 200 }, parts.map((p) => p.key)));
    const least = Math.min(...parts.map((_, i) => Math.max(seen[0]![i]!, seen[1]![i]!))), hidden = parts.filter((_, i) => seen[0]![i]! < 0.45).map((p) => p.key);
    if (!best || least > best.least + 0.05) best = { show, hidden, least };
    if (least >= 0.6) break;
  }
  return best!;
}

/** Two parts of one step only when both can be seen from one side; else each is a step of its own. */
function split(steps: readonly Joining[][], pictures: PartPictures, of: ReadonlyMap<string, SheetInput['parts'][number]>, whole: number): Joining[][] {
  const out: Joining[][] = [];
  for (const joins of steps) {
    if (joins.length > 1) {
      const { shown, news } = laidOut(joins, null, of, whole);
      if (sideOf(pictures, shown, news.map((n) => n.id), joins.map((j) => j.out)).least < 0.5) out.push(...joins.map((j) => [j]));
      else out.push(joins);
    } else out.push(joins);
  }
  return out;
}

/**
 * The parts of a step as they are drawn: what they go on faint, the new ones, with all that is on them, a little way off, and their loose pegs between.
 * The magnets of the step sit in their pockets on both sides; `waiting`: those in what stays.
 */
function laidOut(joins: readonly Joining[], input: SheetInput | null, of: ReadonlyMap<string, SheetInput['parts'][number]>, whole: number): { shown: PicturePlace[]; news: PicturePlace[]; pegsShown: PicturePlace[]; waiting: string[] } {
  const news: PicturePlace[] = [], pegsShown: PicturePlace[] = [], discs: PicturePlace[] = [], waiting: string[] = [];
  for (const j of joins) {
    const { size } = of.get(j.part)!, deep = Math.max(0, ...[j, ...j.also].flatMap((o) => o.holds).flatMap((h) => (h.kind === 'pegs' ? h.pegs.map((p) => p.lengthMm) : h.kind === 'pins' ? [h.lengthMm] : [])));
    // Clear of the hole and of its peg, and far enough to see that it is on its way.
    const by = 1.15 * deep + Math.max(0.09 * whole, 0.22 * Math.abs(dot(size, j.out.map(Math.abs) as Vec3)));
    for (const id of [j.part, ...j.along]) news.push({ id, offset: j.out.map((v) => v * by) as Vec3, line: LINE });
    if (input) for (const p of [j, ...j.also].flatMap((o) => pegsOf(input, o.part, o.onto))) pegsShown.push({ id: p.id, offset: j.out.map((v) => (v * by) / 2) as Vec3, line: LINE });
    if (input) for (const { part, onto } of [j, ...j.also]) for (const d of input.discs) if (d.between.includes(part) && d.between.includes(onto)) {
      const moves = d.part === part;
      discs.push({ id: d.id, ...(moves && { offset: j.out.map((v) => v * by) as Vec3 }) });
      if (!moves && !d.mark) waiting.push(d.id);
    }
  }
  return { shown: [...joins[0]!.base.map((id) => ({ id, faint: true })), ...news, ...pegsShown, ...discs], news, pegsShown, waiting };
}

/** Sides to look from: all around, from a little above, from higher up, and three from below. */
const SIDES: Vec3[] = [...[0.2, 0.75].flatMap((z) => [-20, 25, 65, -65, 110, -110, 155, 200].map((deg) => [deg, z] as const)), ...([[15, -0.45], [75, -0.45], [-75, -0.45]] as const)]
  .map(([deg, z]) => unit([Math.sin((deg * Math.PI) / 180), -Math.cos((deg * Math.PI) / 180), z]));
/** The side a step is best seen from: all of the new parts free, some of every peg, the place they go to turned to the eye, and rather from the front. */
function sideOf(pictures: PartPictures, shown: readonly PicturePlace[], news: readonly string[], outs: readonly Vec3[], pegs: readonly string[] = []): { way: Vec3; least: number } {
  let best = { way: FRONT, least: 0, score: -Infinity };
  const size = 140, frame = { show: shown.filter((s) => news.includes(s.id)), least: 0.5 };
  for (const way of [unit(FRONT), ...SIDES]) {
    const free = shares(pictures, { show: shown, way, width: size, height: size, frame }, [...news, ...pegs]), least = Math.min(...free.slice(0, news.length)), peg = Math.min(0.4, ...free.slice(news.length));
    const turned = outs.reduce((s, o) => s + 1 - Math.min(1, Math.abs(dot(way, o) - 0.4)), 0) / outs.length, score = 1.3 * least + peg + 0.7 * turned + 0.45 * dot(way, unit(FRONT)) - 0.25 * Math.max(0, -way[2]);
    if (score > best.score) best = { way, least, score };
  }
  return best;
}
const bestWay = (...a: Parameters<typeof sideOf>): Vec3 => sideOf(...a).way;

/* ------------------------------------------------------------------ numbers and names in the pictures */

interface Tag { number: number; name: string }
type Seen = ReturnType<PartPictures['take']>['seen'];

/** A number in a dot. Gives back how far it reaches to each side. */
function dotted(c: CanvasRenderingContext2D, x: number, y: number, n: number, size: number, colour: string): number {
  c.font = `700 ${size}px ${FONT}`;
  const half = Math.max(0.78 * size, c.measureText(String(n)).width / 2 + 0.4 * size), high = 0.78 * size;
  c.beginPath();
  c.roundRect(x - half, y - high, 2 * half, 2 * high, high);
  c.fillStyle = colour;
  c.fill();
  c.lineWidth = Math.max(1.5, size / 11);
  c.strokeStyle = '#fff';
  c.stroke();
  c.fillStyle = '#fff';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(String(n), x, y + 0.05 * size);
  return half;
}
function ruled(c: CanvasRenderingContext2D, a: readonly [number, number], b: readonly [number, number], colour: string, width: number): void {
  for (const [style, w] of [['#fff', width + 3], [colour, width]] as const) {
    c.beginPath();
    c.moveTo(...a);
    c.lineTo(...b);
    c.strokeStyle = style;
    c.lineWidth = w;
    c.lineCap = 'round';
    c.stroke();
  }
}

/** Text in at most two lines of a width, cut short with dots where it does not fit. */
export function wrapped(text: string, wide: number, measure: (s: string) => number): string[] {
  const words = text.trim().split(/\s+/), lines: string[] = [''];
  const short = (s: string): string => { let t = s; while (t.length > 1 && measure(`${t}…`) > wide) t = [...t].slice(0, -1).join(''); return `${t.trimEnd()}…`; };
  for (const [i, word] of words.entries()) {
    const now = lines.at(-1)!, more = now ? `${now} ${word}` : word;
    if (measure(more) <= wide) lines[lines.length - 1] = more;
    else if (now && lines.length < 2) lines.push(word);
    else { lines[lines.length - 1] = short([now, ...words.slice(i)].filter(Boolean).join(' ')); return lines; }
  }
  if (measure(lines.at(-1)!) > wide) lines[lines.length - 1] = short(lines.at(-1)!);
  return lines;
}
/** Heights for labels of one column, in the order given: each as near to where it wants to be as the others let it, none over another. */
export function spread(wanted: readonly number[], high: number, top: number, bottom: number): number[] {
  const at: number[] = [];
  wanted.forEach((y, i) => at.push(Math.max(y, i ? at[i - 1]! + high : top + high / 2)));
  for (let i = at.length - 1, most = bottom - high / 2; i >= 0; i--, most -= high) at[i] = Math.min(at[i]!, most);
  return at;
}

/** The parts apart, with the number and the name of each beside them and a line to it. */
function labelled(pictures: PartPictures, show: readonly PicturePlace[], way: Vec3, tags: readonly Tag[], share: number): HTMLCanvasElement {
  const wide = Math.max(700, Math.round(1000 * share)), size = 34, column = 222, high = 2.5 * size, rows = Math.ceil(tags.length / 2), tall = Math.max(Math.round(0.9 * wide), Math.ceil(rows * high) + 40);
  const { canvas, seen } = pictures.take({ show, way, width: wide, height: tall, margin: [column + 20, 30] }), c = canvas.getContext('2d')!, fine = seen.width / wide, at = innermost(seen);
  // Only parts that are seen: a sliver is not worth a line to it.
  const list = tags.flatMap((t, i) => { const a = at.get(i + 1); return a && a.area > 60 * fine * fine ? [{ ...t, x: a.x / fine, y: a.y / fine }] : []; }).sort((a, b) => a.x - b.x), half = Math.ceil(list.length / 2);
  for (const [k, group] of [list.slice(0, half), list.slice(half)].entries()) {
    group.sort((a, b) => a.y - b.y);
    const ys = spread(group.map((g) => g.y), high, 10, tall - 10);
    group.forEach((g, i) => {
      const y = ys[i]!, edge = k ? wide - column : column;
      ruled(c, [edge, y], [g.x, g.y], DARK, 2);
      c.beginPath();
      c.arc(g.x, g.y, 5, 0, 7);
      c.fillStyle = DARK;
      c.fill();
    });
    group.forEach((g, i) => {
      const y = ys[i]!, x = k ? wide - column + 34 : 34, half = dotted(c, x, y, g.number, 26, DARK);
      c.font = `600 ${size}px ${FONT}`;
      const lines = wrapped(g.name, column - 34 - half - 12, (s) => c.measureText(s).width);
      c.textAlign = 'left';
      c.fillStyle = DARK;
      c.strokeStyle = '#fff';
      c.lineWidth = 5;
      lines.forEach((l, n) => {
        const py = y + (n - (lines.length - 1) / 2) * size * 1.05;
        c.strokeText(l, x + half + 8, py);
        c.fillText(l, x + half + 8, py);
      });
    });
  }
  return canvas;
}

/** The arrows of a step, and the numbers of its parts: on a part where there is room, else beside it with a line. */
function mark(canvas: HTMLCanvasElement, seen: Seen, tags: readonly (Tag & { at: number; strong: boolean })[], arrows: readonly { from: Vec3; to: Vec3 }[], share: number): void {
  const c = canvas.getContext('2d')!, { width: w, height: h } = canvas, fine = seen.width / w, size = Math.max(22, Math.round(34 * share)), at = innermost(seen), taken: [number, number][] = [];
  const ends = arrows.map(({ from, to }) => [seen.at(from), seen.at(to)] as const);
  for (const [a, b] of ends) {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / long, (b[1] - a[1]) / long] as const, head = Math.min(18 * share + 6, 0.6 * long);
    if (long < 8) continue;
    ruled(c, a, [b[0] - u[0] * head * 0.6, b[1] - u[1] * head * 0.6], LINE, 5);
    c.beginPath();
    c.moveTo(b[0], b[1]);
    c.lineTo(b[0] - u[0] * head - u[1] * head * 0.6, b[1] - u[1] * head + u[0] * head * 0.6);
    c.lineTo(b[0] - u[0] * head + u[1] * head * 0.6, b[1] - u[1] * head - u[0] * head * 0.6);
    c.closePath();
    c.lineWidth = 3;
    c.strokeStyle = '#fff';
    c.stroke();
    c.fillStyle = LINE;
    c.fill();
    for (const f of [0, 0.5, 1]) taken.push([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])]);
  }
  for (const t of tags) {
    const p = at.get(t.at + 1);
    if (!p || t.at < 0) continue;
    const x = p.x / fine, y = p.y / fine, need = 1.15 * size, colour = t.strong ? LINE : PALE;
    const free = (X: number, Y: number): number => Math.min(9e9, ...taken.map(([a, b]) => Math.hypot(a - X, b - Y)));
    if (p.room / fine > 1.9 * need && free(x, y) > 1.6 * need) {
      dotted(c, x, y, t.number, size, colour);
      taken.push([x, y]);
      continue;
    }
    // Beside it: where it covers least, no new part, and as near as can be.
    let best: { X: number; Y: number; cost: number } | null = null;
    for (const r of [1.6, 2.2, 3, 4, 5.5, 7]) for (let k = 0; k < 16; k++) {
      const X = x + r * need * Math.cos((k * Math.PI) / 8), Y = y + r * need * Math.sin((k * Math.PI) / 8);
      if (X < need || Y < need || X > w - need || Y > h - need) continue;
      let over = 0, news = 0;
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
        const id = seen.ids[Math.round((Y + (j * need) / 2) * fine) * seen.width + Math.round((X + (i * need) / 2) * fine)] ?? 0;
        if (id) over++;
        if (tags.some((q) => q.strong && q.at + 1 === id)) news++;
      }
      const cost = r + 0.1 * over + 1.2 * news + (free(X, Y) < 2 * need ? 6 : 0);
      if (!best || cost < best.cost) best = { X, Y, cost };
    }
    if (!best) continue;
    ruled(c, [best.X, best.Y], [x, y], colour, 3);
    dotted(c, best.X, best.Y, t.number, size, colour);
    taken.push([best.X, best.Y]);
  }
}
