/**
 * Magnets between the parts of a split figure (CX-47): what a joint got, in plain words, and what follows from all of them together. Pure,
 * so it is tested without a browser. The pockets themselves are made in packages/mesh, beside the model's worker.
 */
import { madeWithCut } from './clean';
import { magnetDefaults } from '@charm-studio/defaults';
import { magnetName, magnetsToBuy, type Peg, type Magnet, type MagnetJoint, type NoPeg } from '@charm-studio/mesh';
import type { PartShape } from '@charm-studio/render';
import { partedBy, type BuiltIn, type PartThen } from './assembly';
import { isEye, isHand, isMagnet, isOlder, jointKey, knownNumbers, type CutStep, type JointChoice, type MagnetChoice, type OlderJoints, type PegChoice } from './recipe';

/** A joint that magnets were chosen for, by the names of its parts; also when none fit (`hold` null, with `why` and `text`). */
export interface JointMagnets extends Omit<MagnetJoint, 'parts' | 'centre' | 'peg'> {
  between: [string, string];
  /** The part each pocket is in, in the order of the pairs. */
  parts: [string, string][];
  at: MagnetJoint['centre'];
  /** How hard its magnets pull together, about, in newton: worked out, not measured. */
  pull: number;
  /** The thinnest wall round a pocket, and the part it is in, where it is too thin to print well. */
  thin?: { key: string; mm: number; thinBefore?: true };
  /** One of the two sits in the other by its own taper, and keeps it. */
  seat: boolean;
}
/** A magnet in its part, or the pen mark on one: only shown, never saved. */
export interface ShownMagnet { id: string; between: [string, string]; part: string; shape: PartShape; mark: boolean }
/** What of a peg joint is told here. */
export interface PegsHere { between: [string, string]; pegs: number; /** Pins or a taper of one of the two. */ built?: BuiltIn; /** One that a part turns on is glued into that part only. */ loose?: readonly { pivot?: true }[]; why: NoPeg | null }

const magnetsOf = (m: Pick<JointMagnets, 'pairs'>): string => (m.pairs.length === 2 ? 'Two magnets' : 'One magnet');
export interface Instead { line: string; says: string; many: string }
/** What holds a joint that found no room for its magnets: in its line of the list, as a sentence in its panel, and for several joints at once. `why`: why it has no peg either. */
export function insteadOf(pegs: number, why: NoPeg | null): Instead {
  if (pegs) return { line: 'it has a glued peg instead', says: 'So this joint has a glued peg instead.', many: 'So these joints have a glued peg instead.' };
  if (why === 'seated') return { line: 'it slides in already', says: 'It slides in already, and is glued.', many: 'They slide in already, and are glued.' };
  if (why === 'held') return { line: 'other parts hold it already', says: 'Other parts hold these two already.', many: 'Other parts hold these already.' };
  return { line: 'only glue holds it', says: 'There is no peg here either, so only glue holds these two.', many: 'There is no peg there either, so only glue holds them.' };
}
/** The line of a joint in the list. `pegs`: how many glued pegs it has, and `why` it has none. */
export function magnetLine(m: JointMagnets, pegs: number, why: NoPeg | null): string {
  if (m.moved) return m.text;
  const name = magnetName(m.magnet);
  if (!m.hold) return `No room for a ${name} magnet: ${insteadOf(pegs, why).line}`;
  return `${magnetsOf(m)} in each part, ${name}${m.hold === 'peg' ? ', and a peg' : m.hold === 'pin' ? ', and a round pin' : m.hold === 'one' && !m.seat ? ': the parts can turn' : ''}${m.thin ? '. The wall round it is thin' : ''}`;
}
/** One line where too little wall is left round a magnet. `hollow`: that part is hollow, and its wall can be made thicker. Null: thick enough. */
export function wallWords({ thin }: Pick<JointMagnets, 'thin'>, name: (key: string) => string, hollow: (key: string) => boolean): string | null {
  return thin ? `${thin.mm < 0.05 ? 'No wall is' : `Only ${thin.mm.toFixed(1)} mm of wall is`} left at one place round the magnet in ${name(thin.key)}; it needs ${magnetDefaults.wallMm} mm to print well. Try ${hollow(thin.key) && !thin.thinBefore ? 'a thicker wall under Hollow' : 'a smaller magnet'}.` : null;
}
/** What holds the two parts, for the panel of the joint. */
export function magnetHolds(m: JointMagnets): string {
  if (!m.hold) return m.text;
  if (m.hold === 'two') return 'Two magnets in each part. They keep the parts from turning.';
  if (m.seat && m.hold === 'one') return 'One magnet in each part. The seat it sits in keeps it in place.';
  return `One magnet in each part. ${m.text}${m.hold === 'peg' || m.hold === 'pin' ? ` Glue the ${m.hold} into one part only.` : ''}`;
}
/** The estimate of the hold, as a weight: people know that better than newtons. */
export function pullWords(newton: number): string {
  const grams = (newton / 9.81) * 1000, step = 10 ** Math.max(0, Math.floor(Math.log10(grams || 1)) - 1), g = Math.round(grams / step) * step;
  return `Pulled straight off they hold about ${g >= 1000 ? `${+(g / 1000).toFixed(1)} kg` : `${g} g`}, sideways far less. Worked out, not measured.`;
}
export const FIT_WORDS = { 0: 'no room', 1: 'one fits', 2: 'two fit' } as const;

/** What to buy, one line for each size. */
export const buyLines = (magnets: readonly JointMagnets[]): string[] => magnetsToBuy(magnets).map(({ magnet, count }) => `${count} round magnets of ${magnetName(magnet)} (${+magnet.diameterMm.toFixed(2)} mm across, ${+magnet.thickMm.toFixed(2)} mm thick)`);
export const hasMagnets = (magnets: readonly JointMagnets[] | undefined): boolean => !!magnets?.some((m) => m.pairs.length);
/** Said when these parts are saved. Empty when no magnet goes into them. */
export const saveNote = (magnets: readonly JointMagnets[] | undefined, parts: readonly string[]): string => (hasMagnets(magnets?.filter((m) => m.between.some((k) => parts.includes(k)))) ? ` The magnets are not in it: “Magnets to buy” lists them. ${magnetDefaults.warning.short}` : '');

/** Two parts that magnets join, and the parts through which glue holds them all the same: one after the other from the first to the second. */
export interface GluedThrough { between: [string, string]; through: string[] }
type Pair = readonly [string, string];
const magnetPairs = (magnets: readonly JointMagnets[]): Pair[] => magnets.filter((m) => m.pairs.length).map((m) => m.between);
/** The joints that glue holds: with pegs, or with a connector of the parts' own. Not those with magnets: a peg beside one is glued into one part only. `joints`: the largest first. */
function gluedPairs(joints: readonly PegsHere[], magnets: readonly JointMagnets[], cuts: readonly CutStep[], then: ReadonlyMap<string, PartThen>): Pair[] {
  const loose = new Set(magnetPairs(magnets).map((two) => jointKey(...two))), seen = new Set<number>();
  return joints.flatMap(({ between: [a, b], pegs, built, loose: pieces }): Pair[] => {
    // A connector of its own is where the two sides of its cut meet in most.
    const by = partedBy(a, b, cuts), own = !!by && !seen.has(by.step) && [by.a, by.b].some((k) => madeWithCut(then.get(k)?.clean).length > 0);
    if (own) seen.add(by.step);
    return !loose.has(jointKey(a, b)) && ((pegs && !pieces?.some((p) => p.pivot)) || built || own) ? [[a, b]] : [];
  });
}
/** The parts between two along these joints, the fewest there can be; null when no way leads from the one to the other. */
function between(a: string, b: string, pairs: readonly Pair[]): string[] | null {
  const next = new Map<string, Set<string>>(), from = new Map<string, string | null>([[a, null]]), open = [a];
  for (const [p, q] of pairs) for (const [x, y] of [[p, q], [q, p]] as const) next.set(x, (next.get(x) ?? new Set()).add(y));
  for (let k = open.shift(); k !== undefined && !from.has(b); k = open.shift()) for (const o of next.get(k) ?? []) if (!from.has(o)) { from.set(o, k); open.push(o); }
  if (!from.has(b)) return null;
  const through: string[] = [];
  for (let k = from.get(b)!; k !== a; k = from.get(k)!) through.unshift(k);
  return through;
}
/** Joints with magnets whose two parts cannot come apart, because pegs that are glued, or the parts' own connectors, hold them through other parts. */
export function gluedThrough(joints: readonly PegsHere[], magnets: readonly JointMagnets[], cuts: readonly CutStep[], then: ReadonlyMap<string, PartThen>): GluedThrough[] {
  const glued = gluedPairs(joints, magnets, cuts, then);
  return magnetPairs(magnets).flatMap(([a, b]): GluedThrough[] => { const through = between(a, b, glued); return through ? [{ between: [a, b], through }] : []; });
}
/**
 * Two parts that only touch, with nothing of their own between them, while magnets hold them by way of other parts: a shell on a body
 * whose head comes off lies against that head. Glue on that face would keep the head from coming off, so the assembly sheet says to put none.
 */
export function onlyTouch(joints: readonly PegsHere[], magnets: readonly JointMagnets[], cuts: readonly CutStep[], then: ReadonlyMap<string, PartThen>): [string, string][] {
  const glued = gluedPairs(joints, magnets, cuts, then), held = [...glued, ...magnetPairs(magnets)], own = new Set(held.map((two) => jointKey(...two)));
  return held.length === glued.length ? [] : joints.filter(({ between: two }) => !own.has(jointKey(...two)) && between(...two, held) && !between(...two, glued)).map((j) => j.between);
}
export const listed = (names: readonly string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`);
export const gluedWords = ({ between: [a, b], through }: GluedThrough, name: (key: string) => string): string => `${name(a)} and ${name(b)} will not come apart: ${listed(through.map(name))} ${through.length === 1 ? 'is' : 'are'} glued between them.`;
/** The glued joints that hold two parts together: where to choose magnets, or none, as well. */
export const gluedJoints = ({ between: [a, b], through }: GluedThrough): string[] => [a, ...through].map((k, i) => jointKey(k, through[i] ?? b));

/* ------------------------------------------------------------------ choosing */

/** The pegs as they are chosen with these joints changed (null: automatic), and what those joints were before, to take it back. */
export function withJoints(pegs: PegChoice, change: Readonly<Record<string, JointChoice | null>>, layouts: { peg: number; magnet: number }, cuts: readonly CutStep[] = []): { pegs: PegChoice; was: Record<string, JointChoice | null> } {
  const joints = { ...pegs.joints }, was: Record<string, JointChoice | null> = {};
  for (const [key, to] of Object.entries(change)) {
    was[key] = joints[key] ?? null;
    if (to) joints[key] = isHand(to) ? knownNumbers(to) : to;
    else delete joints[key];
  }
  const { joints: _, magnets, older: had, ...rest } = pegs, some = Object.values(joints).some(isMagnet);
  // One joint chosen anew leaves the others as they are.
  // A layout 16 recipe may itself contain joints made before layout 16.
  const at: OlderJoints | undefined = pegs.on && (pegs.layout ?? 1) < layouts.peg && cuts.length
    ? { layout: pegs.layout ?? 1, cuts: [...new Set(cuts.map((c) => c.part))], ...(had && { older: had }) } : had;
  const but = at && [...new Set([...(at.but ?? []).filter((k) => change[k] !== null), ...Object.keys(change).filter((k) => change[k] && isOlder(at, ...(k.split('|') as [string, string])))])];
  const older = at && { ...(at.older && { older: at.older }), ...(at.layout !== undefined && { layout: at.layout }), cuts: at.cuts, ...(but!.length > 0 && { but: but! }) };
  return {
    pegs: { ...rest, ...(Object.keys(joints).length > 0 && { joints }), layout: layouts.peg, ...(older && { older }), ...((some || magnets) && { magnets: { layout: layouts.magnet, roomMm: magnets?.roomMm ?? magnetDefaults.roomMm } }) },
    was,
  };
}
/**
 * What was chosen for the joints, after a step that put new parts in the place of others (`pieces`: the new ones, by the part they came
 * from): these go on with what was chosen for it, or magnets would turn into glued pegs unsaid when a part is cut again or made smooth.
 * Two of them that do not meet have no joint, and what is kept for them does nothing. `before`: the parts there were. What was chosen for the
 * parts of a step that was taken back is let go.
 */
export function goOn(pegs: PegChoice, pieces: ReadonlyMap<string, readonly string[]>, before: ReadonlySet<string>, placed: ReadonlyMap<string, readonly Peg[]> = new Map(), magnets: readonly JointMagnets[] = [], failed = false): PegChoice {
  const automatic = Object.fromEntries([...placed].filter(([, list]) => list.length).map(([key]) => [key, {}]));
  if (!pegs.joints && !Object.keys(automatic).length) return pegs;
  const two = (key: string): [string, string] => key.split('|') as [string, string], from = (k: string): readonly string[] => pieces.get(k) ?? [k];
  const kept = Object.entries({ ...automatic, ...pegs.joints } as Record<string, JointChoice>).filter(([key]) => !two(key).some((k) => [...pieces.keys()].some((p) => k.startsWith(`${p}.`)))), joints = Object.fromEntries(kept.filter(([key]) => pegs.joints?.[key])), { joints: _, ...rest } = pegs;
  for (const [key, choice] of kept) {
    const [a, b] = two(key);
    if (!before.has(a) || !before.has(b) || !(pieces.has(a) || pieces.has(b))) continue;
    // Only a new split inherits positions. Older recipes already contain the
    // individual choices and never need to infer ancestry from equal counts.
    const split = from(a).length > 1 || from(b).length > 1;
    let inherited = choice;
    if (failed && split && !isEye(choice)) {
      const { shared: _, ...rest } = choice;
      if (isMagnet(rest)) delete rest.sharedPairs;
      // A shared joint keeps positions instead of a count. Recover the nearest
      // explicit choice if we have to lay it out again without those positions.
      if (choice.shared && isHand(rest) && rest.count === undefined) {
        const descends = (child: string, parent: string): boolean => child === parent || child.startsWith(parent + '.');
        const ancestors = kept.filter(([k]) => {
          const [x, y] = two(k);
          return (descends(a, x) && descends(b, y)) || (descends(a, y) && descends(b, x));
        }).sort(([x], [y]) => y.length - x.length);
        for (const [, parent] of ancestors) {
          if (isHand(parent) && parent.mode === rest.mode && parent.count !== undefined) {
            rest.count = parent.count;
            break;
          }
        }
      }
      inherited = rest;
    } else if (split && isMagnet(choice)) {
      const sharedPairs = magnets.find((m) => jointKey(...m.between) === key)?.pairs;
      if (sharedPairs) inherited = { ...choice, sharedPairs, shared: placed.get(key) ?? [] };
    } else if (split && isHand(choice) && choice.mode !== 'off' && choice.mode !== 'pin' && choice.mode !== 'taper') {
      const shared = placed.get(key) ?? choice.shared;
      if (shared && (shared.length || choice.shared)) {
        const { count: _, ...settings } = choice;
        inherited = { ...settings, shared };
      }
    }
    // An automatic joint without places to keep stays without a choice: an empty one would take the connector chosen for all from it.
    if (Object.keys(inherited).length) for (const x of from(a)) for (const y of from(b)) joints[jointKey(x, y)] = inherited;
  }
  return { ...rest, ...(Object.keys(joints).length > 0 && { joints }) };
}
/** A magnet for a joint, as it is kept. In a seat one is enough, unless more is asked for: the seat keeps the part from turning. */
export const magnetFor = (magnet: Magnet, seat: boolean, hold?: MagnetChoice['hold']): MagnetChoice => ({ mode: 'magnet', magnet: { diameterMm: magnet.diameterMm, thickMm: magnet.thickMm }, ...((hold ?? (seat ? 'one' : undefined)) && { hold: hold ?? 'one' }) });
export const sameMagnet = (a: Magnet, b: Magnet): boolean => Math.abs(a.diameterMm - b.diameterMm) < 1e-6 && Math.abs(a.thickMm - b.thickMm) < 1e-6;

/** Which joints "Magnets in all joints" is for: those with a peg or magnets, or where no peg could be made. Not where other parts hold already, nor where the user took the peg away. */
export function forAll(joints: readonly PegsHere[], chosen: Readonly<Record<string, JointChoice>> | undefined, seats: boolean): { ask: PegsHere[]; seated: number; held: number; none: number } {
  const ask: PegsHere[] = [];
  let seated = 0, held = 0, none = 0;
  for (const j of joints) {
    const o = chosen?.[jointKey(...j.between)];
    if (isMagnet(o)) ask.push(j);
    // An eye chosen as a ball stays one.
    else if (isEye(o)) seated++;
    else if (o?.mode === 'off') none++;
    else if (j.pegs || j.built) ask.push(j);
    else if (j.why === 'seated') { if (seats) ask.push(j); else seated++; }
    else if (j.why === 'held') held++;
    else ask.push(j);
  }
  return { ask, seated, held, none };
}
/** What "Magnets in all joints" did: how many got which size, and what is `told` of single joints: that their parts can turn, or that they got none, why, and what holds them instead. */
export function allWords(got: readonly { magnet: Magnet }[], told: readonly { name: string; text: string; instead?: Instead }[], rest: { seated: number; held: number; none: number }): string[] {
  const sizes = new Map<string, number>(), joints = (n: number): string => `${n} ${n === 1 ? 'joint' : 'joints'}`;
  for (const { magnet } of got) sizes.set(magnetName(magnet), (sizes.get(magnetName(magnet)) ?? 0) + 1);
  // The same reason is told once, with all joints it holds for: six claws need no six paragraphs.
  const why = new Map<string, { names: string[]; text: string; instead: Instead | undefined }>();
  for (const { name, text, instead } of told) {
    const same = `${text} ${instead?.line}`;
    why.set(same, { names: [...(why.get(same)?.names ?? []), name], text, instead });
  }
  return [
    got.length ? `Magnets in ${joints(got.length)}: ${listed([...sizes].map(([size, n]) => (sizes.size === 1 ? size : `${n} with ${size}`)))}.` : 'No joint took a magnet.',
    ...[...why.values()].map(({ names, text, instead }) => [`${names.join('; ')}: ${text}`, ...(instead ? [names.length > 1 ? instead.many : instead.says] : [])].join(' ')),
    ...(rest.held ? [`${joints(rest.held)} ${rest.held === 1 ? 'needs' : 'need'} none: other parts hold there already.`] : []),
    ...(rest.seated ? [`${joints(rest.seated)} ${rest.seated === 1 ? 'slides' : 'slide'} in already.`] : []),
    ...(rest.none ? [`${joints(rest.none)} you set to none ${rest.none === 1 ? 'stays' : 'stay'} so.`] : []),
  ];
}
