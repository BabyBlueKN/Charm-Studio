/**
 * The assembly sheet as one HTML file: what each part is, and the steps to put them together, in plain words. It has no scripts and
 * loads nothing, so it opens on a phone or in any browser, also without a network, and prints on A4 and on US Letter.
 */
import type { Vec3 } from '@charm-studio/core';
import { magnetDefaults } from '@charm-studio/defaults';
import { MAGNET_MARKING, magnetName, type Magnet, type PegShape } from '@charm-studio/mesh';
import { lengths } from '../state/units';
import { places, type Hold, type Joining, type LoosePeg } from './assembly';
import { bitWords, cutLine, drillLine, pocketWords, printedOf } from './filamentPins';
import { sizeText } from './partSize';

export interface SheetFilament { name: string; hex: string }
export interface SheetPart {
  key: string;
  number: number;
  name: string;
  size: Vec3;
  /** How many loose pieces it is in: a part of one colour can be several. */
  pieces: number;
  pictures: { src: string; about: string }[];
  /** What it is printed in, most of it first; null when no filaments were chosen. */
  filaments: SheetFilament[] | null;
}
export interface SheetPicture { src: string; width: number; height: number; about: string }
/** The magnets of a figure: what to buy, and for each joint the two faces with the magnets in their pockets. `seen`: of each pocket, whether the pen mark is seen when the magnet is in. */
export interface SheetMagnets {
  buy: { magnet: Magnet; count: number; /** Round it in its pocket, on each side. */ roomMm: number; src: string }[];
  joints: { between: [string, string]; faces: { part: string; seen: boolean[]; picture: SheetPicture }[] }[];
  /** Joints with magnets that glue holds together all the same, in plain words. */
  glued: { between: [string, string]; text: string }[];
  /** Two parts that only touch and get no glue, as magnets hold them by way of others (`onlyTouch`). */
  dry: [string, string][];
}
export interface SheetContent {
  title: string;
  tallMm: number;
  whole: SheetPicture;
  apart: SheetPicture[];
  parts: SheetPart[];
  pegs: (LoosePeg & { count: number; steps: number[]; src: string })[];
  magnets?: SheetMagnets;
  /** What the pegs are printed in. */
  pegFilament: SheetFilament | null;
  first: { key: string; picture: SheetPicture };
  steps: { joins: Joining[]; picture: SheetPicture }[];
  /** Parts printed with a support or props of their own, or a brim, to take off first: in the order of the parts. */
  own?: { key: string; what: string }[];
  /** Some parts are painted in several filaments, so purge pieces may lie among them. */
  painted: boolean;
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Text as it is, whatever is in it: what a person typed never becomes a part of the page. */
export const escaped = (text: string): string => text.replace(/[&<>"']/g, (c) => ESCAPES[c]!);
const SHAPES: Record<PegShape, string> = { square: 'square', round: 'round', hex: 'six-sided', d: 'D-shaped', half: 'half round' };
const COUNTS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const many = (n: number): string => COUNTS[n] ?? String(n);
const mm = (v: number): string => (v >= 20 ? v.toFixed(0) : v.toFixed(1).replace(/\.0$/, ''));
const list = (a: readonly string[]): string => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0] ?? '');
const start = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1), lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

type Named = (key: string) => string;
/** What holds a part, as a sentence of its own. `name`: a part by its name and number, ready for the page. */
export function holdWords(h: Hold, part: string, onto: string, name: Named): string {
  const other = (on: string): string => (on === part ? onto : part);
  switch (h.kind) {
    case 'pegs': {
      const kinds = new Map<string, number>();
      const pins = h.pegs.filter((p) => p.filament), first = pins[0];
      if (first) return `${start(many(pins.length))} ${pins.length > 1 ? 'pieces' : 'piece'} of ${first.widthMm} mm filament, ${mm(first.lengthMm)} mm long, in the round ${pins.length > 1 ? 'holes' : 'hole'}.${first.turns ? ' One alone can turn: turn the part until its edges meet.' : ''}`;
      const round = h.pegs.filter((p) => p.drill), pin = round[0];
      if (pin?.pivot && !pin.turns) return 'One round pin, ' + mm(pin.widthMm) + ' mm wide and ' + mm(pin.lengthMm) + ' mm long. ' + (pin.blockedBy ? name(pin.blockedBy) + ' blocks the turn.' : 'The part cannot turn at this joint.');
      if (pin) return pin.pivot ? `One round pin that the part turns on, ${mm(pin.widthMm)} mm wide and ${mm(pin.lengthMm)} mm long, of two halves laid flat on flat. Glue it into ${name(pin.into ?? part)} only.` : `${start(many(round.length))} round ${round.length > 1 ? 'pins' : 'pin'}, ${mm(pin.widthMm)} mm wide and ${mm(pin.lengthMm)} mm long, ${round.length > 1 ? 'each of' : 'of'} two halves laid flat on flat.${pin.turns ? ' One alone can turn: turn the part until its edges meet.' : ''}`;
      for (const p of h.pegs) { const k = `${SHAPES[p.shape]} peg|${mm(p.widthMm)} mm wide and ${mm(p.lengthMm)} mm long`; kinds.set(k, (kinds.get(k) ?? 0) + 1); }
      const said = [...kinds].map(([k, n]) => { const [what, size] = k.split('|'); return `${many(n)} loose ${what}${n > 1 ? 's' : ''}, ${size}`; });
      return `${start(list(said))}.`;
    }
    case 'magnets': return `${start(many(h.count))} ${h.count > 1 ? 'magnets' : 'magnet'} in each part, ${magnetName(h.magnet)}.${h.turns ? ' The parts can turn on each other: turn the part until its edges meet.' : ''}`;
    case 'pins': return `The ${h.count > 1 ? `${many(h.count)} ${h.square ? 'square pegs' : 'round pins'}` : h.square ? 'square peg' : 'round pin'} on ${name(h.on)}, ${mm(h.widthMm)} mm wide and ${mm(h.lengthMm)} mm long, ${h.count > 1 ? 'go into the holes' : 'goes into the hole'} in ${name(other(h.on))}.${h.count > 1 || h.square ? '' : ' One pin can turn: turn the part until its edges meet.'}`;
    case 'plug': return `The ${h.count > 1 ? `${many(h.count)} raised sides` : 'raised side'} on ${name(h.on)} ${h.count > 1 ? 'go into the holes' : 'goes into the hole'} in ${name(other(h.on))}.`;
    case 'peg': return `The ${h.count > 1 ? `${many(h.count)} pegs` : 'peg'} on ${name(h.on)} ${h.count > 1 ? 'go into the holes' : 'goes into the hole'} in ${name(other(h.on))}.`;
    case 'bars': return `The ${h.count > 1 ? `${many(h.count)} raised rectangles` : 'raised rectangle'} on ${name(h.on)} ${h.count > 1 ? 'go into the slots' : 'goes into the slot'} in ${name(other(h.on))}.`;
    case 'seat': return `The back of ${name(h.on)} gets narrower. It goes into the hollow of the same shape in ${name(other(h.on))}.`;
    case 'recess': return `The end of ${name(h.on)} gets narrower and sits in a hollow in ${name(other(h.on))}.`;
    case 'flat': return 'Nothing but glue: two flat faces lie against each other. Line them up by eye.';
    case 'none': return 'Nothing but glue: there is no connector here. Line it up by eye.';
  }
}
/** Where the glue goes. `joints`: what holds each joint that closes. `stuck`: glue elsewhere keeps the parts from coming apart again. */
export function glueWords(joints: readonly (readonly Hold[])[], stuck = false): string {
  const loose = joints.filter((q) => q.some((h) => h.kind === 'magnets')), holds = joints.filter((q) => !loose.includes(q)).flat(), peg = loose.flat().some((h) => h.kind === 'pegs');
  if (loose.length && holds.length) return `None where the magnets are${peg ? ', and the peg beside a magnet into one part only' : ''}. At the other places: ${lower(glueWords([holds]))}`;
  if (loose.length) return `None on the faces: the magnets hold${stuck ? '' : ', and the parts come apart again'}. The magnets are glued into their pockets before.${peg ? ' Glue the peg into one part only.' : ''}`;
  const turning = joints.filter((q) => q.some((h) => h.kind === 'pegs' && h.pegs.some((p) => p.pivot && p.turns))), rest = joints.filter((q) => !turning.includes(q));
  if (turning.length) return `Where a part turns on its pin: only the pin, into that part. None on the faces, or the part cannot turn.${rest.length ? ` At the other places: ${lower(glueWords(rest))}` : ''}`;
  if (!places(holds)) return 'On the faces that touch. Hold the parts together until the glue grips.';
  if (holds.some((h) => h.kind === 'pegs')) return 'In the holes for the pegs, and on the faces that touch.';
  return holds.some((h) => h.kind === 'pins' || h.kind === 'plug' || h.kind === 'bars' || h.kind === 'peg') ? 'In the holes, and on the faces that touch.' : 'In the hollow.';
}

const STYLE = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
body { margin: 0 auto; padding: 16px; max-width: 900px; background: #fff; color: #1c2230; font: 16px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; overflow-wrap: anywhere; }
h1 { margin: 0; font-size: 28px; line-height: 1.2; }
h2 { margin: 28px 0 10px; font-size: 21px; }
h3 { margin: 0 0 6px; font-size: 17px; line-height: 1.3; }
p { margin: 0 0 6px; }
.sub { color: #4a5264; }
img { display: block; max-width: 100%; height: auto; }
figure { margin: 0; }
figcaption { margin: 4px 0 0; color: #4a5264; font-size: 14px; text-align: center; }
.views { display: grid; gap: 20px; justify-items: center; margin-top: 16px; }
.views img { width: 100%; }
.views figure { width: 100%; max-width: 760px; }
.views figure:first-child { max-width: 420px; }
.before { margin: 0; padding-left: 22px; }
.before li { margin-bottom: 6px; }
.parts { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 10px; margin: 0; padding: 0; list-style: none; }
.parts li { display: flex; gap: 12px; align-items: center; padding: 10px; border: 1px solid #cfd5df; border-radius: 10px; }
.shots { display: grid; flex: none; width: 112px; gap: 4px; }
.shots img { width: 112px; height: 112px; }
.says { flex: 1; min-width: 0; font-size: 15px; }
.steps { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 14px; }
.step { padding: 12px; border: 1px solid #cfd5df; border-radius: 10px; }
.step img { width: 100%; margin-bottom: 8px; }
.n { display: inline-block; min-width: 26px; padding: 0 6px; border-radius: 13px; background: #1c2230; color: #fff; font-size: 15px; font-weight: 700; line-height: 26px; text-align: center; }
.tick { float: right; width: 22px; height: 22px; margin: 0 0 4px 8px; }
.ink { display: flex; gap: 6px; align-items: baseline; }
.ink i { flex: none; width: 13px; height: 13px; border: 1px solid #6b7384; border-radius: 50%; transform: translateY(2px); }
.eye { padding: 12px 14px; border: 1px solid #cfd5df; border-radius: 10px; }
.eye ul { margin: 6px 0; padding-left: 22px; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.warn { padding: 12px 14px; border: 3px solid #b42318; border-radius: 10px; }
.warn p { margin: 0; }
.warn small { color: #4a5264; font-size: 13px; }
@media (max-width: 430px) { body { padding: 12px; } .parts, .steps { grid-template-columns: minmax(0, 1fr); } }
@page { margin: 12mm; }
@media print {
  body { max-width: none; padding: 0 1px; font-size: 10.5pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  h1 { font-size: 20pt; }
  h2 { margin: 7mm 0 3mm; font-size: 14pt; break-after: avoid; }
  h3 { font-size: 11.5pt; }
  .views { gap: 2mm; margin-top: 2mm; }
  .views figure { max-width: none; }
  .views img { display: block; width: auto; height: 74mm; margin: 0 auto; }
  .views figure:first-child img { height: 54mm; }
  .step > img { display: block; width: auto; height: 46mm; margin: 0 auto; }
  .parts, .steps { grid-template-columns: 1fr 1fr; gap: 3mm; }
  .says, figcaption { font-size: 9.5pt; }
  .sub { break-after: avoid; }
  .shots, .shots img { width: 23mm; }
  .shots img { height: 23mm; }
  .views figure, .parts li, .step, .eye, .before, .warn { break-inside: avoid; }
}`;

export function sheetHtml(c: SheetContent): string {
  const of = new Map(c.parts.map((p) => [p.key, p])), badge = (p: SheetPart): string => `<span class="n">${p.number}</span>`;
  const name: Named = (key) => { const p = of.get(key)!; return `<b>${escaped(p.name)}</b> (${p.number})`; };
  const picture = (p: SheetPicture): string => `<img src="${escaped(p.src)}" width="${p.width}" height="${p.height}" alt="${escaped(p.about)}">`;
  const figure = (p: SheetPicture): string => `<figure>${picture(p)}<figcaption>${escaped(p.about)}</figcaption></figure>`;
  const ink = (f: SheetFilament): string => `<span class="ink"><i style="background:${/^#[0-9a-f]{6}$/i.test(f.hex) ? f.hex : 'transparent'}"></i><span>${escaped(f.name)}</span></span>`;
  const tick = (what: string): string => `<input type="checkbox" class="tick" aria-label="${escaped(what)}">`;
  const pegs = printedOf(c.pegs).reduce((n, p) => n + p.count, 0), joins = c.steps.flatMap((s) => s.joins).filter((j) => !j.apart), held = joins.some((j) => places(j.holds)), alike = (a: readonly string[], b: readonly string[]): boolean => a.every((k) => b.includes(k)), loose = joins.filter((j) => !places(j.holds) && !c.magnets?.dry.some((two) => alike(two, [j.part, j.onto]))), narrow = joins.filter((j) => places(j.holds) && j.holds.every((h) => h.kind === 'recess')), turning = c.pegs.some((p) => p.shape === 'round' && !p.filament && !p.drill), drill = drillLine(c.pegs.flatMap((p) => Array.from({ length: p.count }, () => p))), cut = cutLine(c.pegs.flatMap((p) => Array.from({ length: p.count }, () => p)));

  const M = c.magnets, magnets = M?.buy.reduce((n, b) => n + b.count, 0) ?? 0, onlyMagnets = magnets > 0 && joins.every((j) => [j, ...j.also].every((o) => o.holds.some((h) => h.kind === 'magnets')));
  const before = [
    'Lay out all parts and tick them off in the list below.',
    ...(magnets ? ['Buy the magnets in the list. Glue them into the parts first, and let the glue set: see “Put the magnets in first”.'] : []),
    `Take off all supports, also inside the holes${magnets ? ' and the round pockets for the magnets' : ''}.${c.painted ? ' A block with bands of several colors is a purge piece. It is not a part: throw it away. If you chose a pot or a stand instead, keep that.' : ''}`,
    ...(c.own?.length ? [`Break off by hand what was printed to hold a part up: ${list(c.own.map((o) => `${name(o.key)}: ${escaped(o.what)}`))}. Then cut or sand what is left of it flat, so that the parts close.`] : []),
    ...(cut ? [`${cut} Cut the ends straight and glue half of each piece into one part.`] : []),
    ...(drill ? [`${drill} Turn the bit by hand, straight in, until the hole is clean. Lay the two halves of a pin flat on flat with a little glue between them. One half alone goes in as well, but it is looser. Too tight? Use the next larger bit${c.pegs.some((p) => p.pivot) ? ', but not for a pin that a part turns on' : ''}.`] : []),
    ...(pegs ? [`A loose peg goes half into one part and half into the other.${joins.some((j) => [j, ...j.also].some((o) => ['magnets', 'pegs'].every((k) => o.holds.some((h) => h.kind === k)))) ? ' Beside a magnet it is glued into one of them only, so that the parts come apart.' : ''}`] : []),
    ...(held ? [`Press each part in dry first, without glue. When it closes all the way${onlyMagnets ? ', it is right: no glue goes on the faces.' : `, take it out, put on a little glue, and press it in again.${magnets ? ' No glue goes on faces that magnets hold: each step says where.' : ''}`}`, 'Is it too tight? Sand it a little, and do not force it. The app worked out how the parts fit, and this has not been tested in print yet.'] : ['Try each part in its place without glue first.']),
  ];
  const partItem = (p: SheetPart): string => `<li data-part="${p.number}"><div class="shots">${p.pictures.map((s) => `<img src="${escaped(s.src)}" width="224" height="224" alt="${escaped(s.about)}">`).join('')}</div><div class="says">${tick(`Part ${p.number} is here`)}<h3>${badge(p)} ${escaped(p.name)}</h3>
<p>${sizeText(lengths(), p.size)}</p><p>How many: 1${p.pieces > 1 ? `, in ${many(p.pieces)} loose pieces` : ''}</p>${p.filaments?.length ? `<div>${p.filaments.map(ink).join('')}</div>` : ''}</div></li>`;
  const twins = (p: LoosePeg): boolean => c.pegs.some((q) => q !== p && q.drill && Math.abs(q.widthMm - p.widthMm) < 0.06 && Math.abs(q.lengthMm - p.lengthMm) < 0.06);
  const pegItem = (p: SheetContent['pegs'][number]): string => `<li data-peg><div class="shots"><img src="${escaped(p.src)}" width="224" height="224" alt="A loose ${p.drill ? 'pin' : 'peg'}"></div><div class="says">${tick(`These ${p.drill ? 'pins' : 'pegs'} are here`)}<h3>${p.drill ? `Round ${p.count > 1 ? 'pins' : 'pin'}, in halves` : `Loose ${SHAPES[p.shape]} ${p.count > 1 ? 'pegs' : 'peg'}`}</h3>
<p>${mm(p.widthMm)} mm wide, ${mm(p.lengthMm)} mm long</p><p>How many: ${p.drill ? `${2 * p.count} halves for ${p.count} ${p.count > 1 ? 'pins' : 'pin'}` : p.count}${p.sized ? `, and one spare${p.drill ? ' pin' : ''}` : ''}</p>${p.drill ? `<p>${bitWords(p.widthMm)}</p>${twins(p) ? `<p>With ${(p.roomMm ?? 0).toFixed(2)} mm of room on each side. Keep them apart from the others of this size.</p>` : ''}` : ''}${p.pivot ? '<p>Glue it into the part named in the step only.</p>' : ''}<p>For ${p.steps.length > 1 ? 'steps' : 'step'} ${list(p.steps.map((n) => String(n + 1)))}</p>${c.pegFilament ? ink(c.pegFilament) : ''}</div></li>`;
  const magnetItem = ({ magnet, count, roomMm, src }: SheetMagnets['buy'][number]): string => `<li data-magnet><div class="shots"><img src="${escaped(src)}" width="224" height="224" alt="A round magnet"></div><div class="says">${tick('These magnets are here')}<h3>Round magnets, ${magnetName(magnet)}</h3>
<p>${mm(magnet.diameterMm)} mm across, ${mm(magnet.thickMm)} mm thick</p><p>How many: ${count}</p><p>To buy: they are not printed.</p><p>${pocketWords(magnet, roomMm)}</p></div></li>`;
  const marks = (seen: readonly boolean[]): string => (seen.length === 1 ? `mark ${seen[0] ? 'seen' : 'hidden'}` : seen.every((s) => s === seen[0]) ? `both marks ${seen[0] ? 'seen' : 'hidden'}` : 'one mark seen, one hidden');
  const { warning } = magnetDefaults, magnetPart = !M || !magnets ? '' : `<h2>Put the magnets in first</h2>
<div class="warn" data-warning><p><b>${escaped(warning.title)}.</b> ${escaped(warning.text)}</p><p><small>${escaped(warning.source)}: ${escaped(warning.url)}</small></p></div>
<ol class="before" style="margin-top:12px">${MAGNET_MARKING.map((m) => `<li>${escaped(m)}</li>`).join('')}</ol>
<p class="sub">In the pictures a red dot is the pen mark. No dot: the mark faces into the part.</p>
${M.glued.length ? `<div class="eye" data-glued><p><b>These parts have magnets but will not come apart:</b></p><ul>${M.glued.map((g) => `<li>${escaped(g.text)}</li>`).join('')}</ul></div>` : ''}
<div class="steps" style="margin-top:12px">${M.joints.map((j) => `<section class="step" data-magnets>${tick('These magnets are in')}<h3>${escaped(of.get(j.between[0])!.name)} and ${escaped(of.get(j.between[1])!.name)}</h3><div class="pair">${j.faces.map((f) => `<figure>${picture(f.picture)}<figcaption>${name(f.part)}: ${marks(f.seen)}</figcaption></figure>`).join('')}</div></section>`).join('\n')}
</div>
`;
  const step = (s: SheetContent['steps'][number], i: number): string => {
    const [lone] = s.joins;
    if (lone?.apart) return `<section class="step" data-step="${i}" data-apart>${picture(s.picture)}<h3>${i}. ${escaped(of.get(lone.part)!.name)}</h3>
<p>Nothing to do here: ${list([lone.part, ...lone.along].map(name))} ${lone.along.length ? 'do' : 'does'} not touch the rest, as a part between them was deleted.</p></section>`;
    // Parts that are put together by themselves first, and only then go on the rest.
    const known = new Set([c.first.key, ...c.steps.slice(0, i - 2).flatMap((q) => q.joins.flatMap((j) => [j.onto, j.part]))]), aside = !known.has(s.joins[0]!.onto) && !s.joins.some((j) => known.has(j.part)), along = s.joins.flatMap((j) => j.along);
    const [a] = s.joins, onto = a!.onto, both = s.joins.length > 1;
    // Faces that touch here and get no glue, and a part that nothing holds yet: the magnets of a later step do.
    const dry = (M?.dry ?? []).filter(([x, y]) => s.joins.some((j) => { const on = [j.part, ...j.along]; return (on.includes(x) && j.base.includes(y)) || (on.includes(y) && j.base.includes(x)); }));
    const later = (j: Joining): boolean => !places(j.holds) && dry.some((two) => alike(two, [j.part, j.onto])), stuck = !!M?.glued.some((g) => s.joins.some((j) => [j, ...j.also].some((o) => alike(g.between, [o.part, o.onto]))));
    const held = s.joins.flatMap((j) => [...(later(j) ? [] : [j.holds]), ...j.also.map((o) => o.holds)]), glue = held.some((q) => !q.some((h) => h.kind === 'magnets'));
    // Two that are held alike are told once, for each of them.
    const each = s.joins.map((j) => later(j) ? 'Nothing yet: the magnets of a later step hold it.' : j.holds.map((h) => holdWords(h, j.part, onto, (key) => (key === j.part ? 'each' : name(key)))).join(' ')), same = both && each.every((w) => w === each[0]);
    const says = same ? `${a!.holds[0]!.kind === 'pegs' ? 'For each, ' : ''}${a!.holds[0]!.kind === 'pegs' ? lower(each[0]!) : each[0]!}` : s.joins.map((j) => { const w = later(j) ? 'Nothing yet: the magnets of a later step hold it.' : j.holds.map((h) => holdWords(h, j.part, j.onto, name)).join(' '); return both ? `${name(j.part)}: ${lower(w)}` : w; }).join(' ');
    const also = s.joins.flatMap((j) => j.also.map((o) => `${name(o.part)} and ${name(o.onto)} are joined at the same time: ${o.holds.map((h) => lower(holdWords(h, o.part, o.onto, name))).join(' ')}`));
    const free = s.joins.every((j) => !places(j.holds));
    return `<section class="step" data-step="${i}">${picture(s.picture)}${tick(`Step ${i} is done`)}<h3>${i}. ${s.joins.map((j) => escaped(of.get(j.part)!.name)).join(' and ')}</h3>
<p>${aside ? 'Set aside what you have for now. ' : ''}Put ${list(s.joins.map((j) => name(j.part)))}${along.length ? `, with ${list(along.map(name))} already on it,` : ''} on ${list([...new Set([onto, ...s.joins.flatMap((j) => j.also.map((o) => o.onto))])].map(name))}${s.joins.every((j) => j.at) ? `, as the ${both || also.length ? 'arrows show' : 'arrow shows'}` : ''}.${s.joins.some((j) => !j.sure) ? ' The app could not tell exactly where it touches: look at the picture of the whole figure.' : ''}</p>
<p><b>Held by:</b> ${says}${also.length ? ` ${also.join(' ')}` : ''}</p>
<p><b>Glue:</b> ${held.length ? `${glueWords(held, stuck)}${free ? '' : ' Press it in dry first.'}` : 'None.'}${glue && dry.length ? ` Put none between ${dry.map(([x, y]) => `${name(x)} and ${name(y)}`).join(', or between ')}, which only touch: with glue there they would not come apart again.` : ''}</p></section>`;
  };
  const eye = loose.length ? `<p>These parts have no connector. Line them up by eye with the picture of the whole figure, and hold them until the glue grips:</p><ul>${loose.map((j) => `<li>${name(j.part)} on ${name(j.onto)}</li>`).join('')}</ul>` : '<p>Every part has something that shows its place.</p>';
  const notes = `${narrow.length ? `<p>${list(narrow.map((j) => name(j.part)))} ${narrow.length > 1 ? 'sit in a hollow' : 'sits in a hollow'} without a peg. Check that the edges meet all around before the glue grips.</p>` : ''}${turning ? '<p>A round peg can turn in its hole. Turn the part until its edges meet before the glue grips.</p>' : ''}`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>${escaped(c.title)}: how to put it together</title>
<style>${STYLE}</style>
</head>
<body>
<h1>${escaped(c.title)}</h1>
<p class="sub">How to put it together: ${list([`${c.parts.length} parts`, ...(pegs ? [`${pegs} loose ${pegs > 1 ? 'pegs' : 'peg'}`] : []), ...(magnets ? [`${magnets} magnets to buy`] : [])])}. ${mm(c.tallMm)} mm high when it is done.</p>
<div class="views">${[c.whole, ...c.apart].map(figure).join('\n')}</div>
<h2>Before you start</h2>
<ol class="before">${before.map((b) => `<li>${b}</li>`).join('')}</ol>
<h2>The parts</h2>
<p class="sub">Sizes are width × depth × height, the way the part sits in the figure. In all pictures the cut faces are gray${pegs ? ' and the loose pegs yellow' : ''}${magnets ? ', the magnets darker gray' : ''}, whatever you print them in.</p>
<ul class="parts">
${[...c.parts.map(partItem), ...printedOf(c.pegs).map(pegItem), ...(M?.buy ?? []).map(magnetItem)].join('\n')}
</ul>
${magnetPart}<h2>Put it together</h2>
<div class="steps">
<section class="step" data-step="1">${picture(c.first.picture)}${tick('Step 1 is done')}<h3>1. Start with ${escaped(of.get(c.first.key)!.name)}</h3><p>Put ${name(c.first.key)} in front of you. The next steps show what goes on it.</p></section>
${c.steps.map((s, i) => step(s, i + 2)).join('\n')}
</div>
<h2>Parts to line up by eye</h2>
<div class="eye">${eye}${notes}</div>
</body>
</html>
`;
}
