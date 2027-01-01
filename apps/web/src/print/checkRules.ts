/**
 * The one check before a file is saved (brief 72): eight questions about how the parts print, each with one answer. It measures nothing itself: what stands comes from `safe.ts`, what holds from `hold.ts`,
 * what starts in the air from `danger.ts`, what the slicer made of it from `looks.ts`. ONLY THE TIP IS PROVEN by prints, on which three parts failed; the rest are careful guesses.
 */
import { checkDefaults, hangDefaults } from '@charm-studio/defaults';
import type { ShownPlate } from '../printing/shownLayers';
import { listed, type HeldPart } from './HoldCheck';
import type { LookKind, LookRow } from './looks';
import { holdSaysIt, markOnly, stopsSave, type ShakyPart } from './standWords';

export type CheckId = 'stands' | 'held' | 'air' | 'thin' | 'first' | 'brim' | 'room' | 'cool';
/** `stop`: a print has failed of it. `look`: it may spoil the print or a place. `later`: only the sliced layers show it. */
export type Light = 'good' | 'look' | 'stop' | 'later';
/** What the button does. `lay`: finds the best side for these parts. `ours`: our own support. `cut`: back to the model, to cut the part. Bambu Studio's support is never offered: figures failed on it. `foot`: a brim and a joined foot. */
export type CheckFix = 'lay' | 'ours' | 'cut' | 'brim' | 'foot';
export interface CheckRow {
  key: string;
  line: string;
  /** The parts it is about, by their keys. */
  parts: readonly string[];
  fix?: CheckFix;
  /** A second way out, beside it. */
  also?: CheckFix;
  /** Of the sliced layers: `lookFixes.ts` knows what helps. */
  seen?: Seen;
}
/** `says`: what was found, in a few words. `rows`: what no other line beside the button names. */
export interface Answer { id: CheckId; light: Light; says: string; rows: readonly CheckRow[] }
/** `key`: of the plate. */
export interface Seen { row: LookRow; plate: ShownPlate; key: string }

export const NAMES: Readonly<Record<CheckId, string>> = {
  stands: 'Stands by itself', held: 'Holds on the plate', air: 'Starts in the air', thin: 'Thin places', first: 'First layer', brim: 'Brim', room: 'Room for the print head', cool: 'Time to cool',
};
export const CHECKS = Object.keys(NAMES) as readonly CheckId[];
/** Which question a finding in the sliced layers belongs to. What only marks the skin or wastes filament is no question of whether it prints. */
const OF: Readonly<Partial<Record<LookKind, CheckId>>> = { air: 'air', stem: 'air', rough: 'air', perch: 'air', floating: 'air', 'leans-out': 'air', sags: 'air', 'low-support': 'air', fused: 'air', falls: 'held', wobbles: 'held', tine: 'held', bare: 'first', joined: 'first', 'stuck-foot': 'first', ring: 'brim', loose: 'brim', 'empty-layer': 'thin', hot: 'cool' };

export interface Asked {
  parts: readonly HeldPart[];
  /** What cannot stand while it prints: named beside the button already. */
  risky: readonly ShakyPart[];
  /** Like one that moved in a print of this person: named there too. */
  moved: readonly string[];
  /** Parts with stripes or spots too thin for their color: named there too. */
  tiny: readonly string[];
  support: 'none' | 'own' | 'studio';
  /** What helps where no side is better: whether our own support reaches that part; it can be cut too. Without, neither can be done here. */
  ways?: { ours: (key: string) => boolean; /** It cannot be cut from here. */ cut?: false };
  /** Position for me found no better side for it as it lies. */
  laid: (key: string) => boolean;
  /** Parts are in each other's way, or the print head would hit one: said by the button, which waits until it is put right. */
  clash: boolean;
  /** No line beside this list names what may come off, nor what is only tall for its foot. */
  alone?: true;
  /** What the sliced layers show; null while there are none of these choices. `whole`: of every plate. */
  layers: { seen: readonly Seen[]; whole: boolean } | null;
}

const some = (n: number, one: string, more: string): string => `${n} ${n === 1 ? one : more}`;
const high = (v: number): string => (v < 1 ? 'less than 1 mm' : `${Math.round(v)} mm`);
type Named = Pick<HeldPart, 'key' | 'name'>;
const names = (of: readonly Named[]): string => listed(of.map((p) => p.name));
/** Something of it starts in the air and grows by itself: rounded ends join at once and are left out by `danger.ts`, unless they are wide. */
export const startsInAir = ({ stand }: Pick<HeldPart, 'stand'>): boolean => !!stand?.leg;
/** How tall a loose piece gets is what breaks it off: one of 5 mm on a thin post did, in a real print. */
const grows = ({ stand }: HeldPart): string => { const { aloneMm, of = 1 } = stand!.leg!; return aloneMm >= checkDefaults.growsMm ? ` ${of > 1 ? 'One' : 'It'} grows ${high(aloneMm)} by itself.` : ''; };
/** Enough of its skin hangs out over nothing to spoil it: no piece of it starts in the air, but its lines sag in loops, as on a figure that every one of these questions had called good. A ledge that stands out too far is said at any size. */
export const hangsOver = ({ stand }: Pick<HeldPart, 'stand'>): boolean => (stand?.hangs?.mm2 ?? 0) >= hangDefaults.saidMm2 || stand?.hangs?.ledgeMm !== undefined;
/** How high it begins: the ledge, where that is all there is to say. */
const hangsAt = ({ stand }: Pick<HeldPart, 'stand'>): number => { const { mm2, atMm, ledgeMm } = stand!.hangs!; return mm2 >= hangDefaults.saidMm2 ? atMm : ledgeMm!; };
/** So small a foot came off a plate where its brim did not touch it. */
export const tinyFoot = ({ hold }: Pick<HeldPart, 'hold'>): boolean => hold.areaMm2 <= checkDefaults.looseMm2;
const row = (key: string, of: readonly Named[], line: string, fix?: CheckFix): CheckRow[] => (of.length ? [{ key, parts: of.map((p) => p.key), line, ...(fix && { fix }) }] : []);

export function answersOf(a: Asked): Answer[] {
  const layers = (id: CheckId): CheckRow[] => a.layers?.seen.filter(({ row: r }) => OF[r.kind] === id && (r.grade > 1 || id === 'cool')).map((seen) => ({ key: `${seen.key} ${seen.row.key}`, line: `${seen.row.line}.`, parts: [], seen })) ?? [];
  /** `told`: how many are named elsewhere. */
  const answer = (id: CheckId, rows: readonly CheckRow[], good: string, bad: string | null, told = 0): Answer => { const light = rows.length || told ? 'look' : 'good'; return { id, light, says: light === 'good' ? good : bad ?? 'Seen in the layers', rows }; };

  /** What a joined foot would hold is said, with its button, under what may come off the plate. */
  const byFoot = (p: ShakyPart): boolean => !a.alone && holdSaysIt(p.risk, a.parts.find((q) => q.key === p.key)?.hold), risky = a.risky.filter((p) => !byFoot(p));
  const one = (of: readonly unknown[]): boolean => of.length === 1, falls = new Set(risky.map((p) => p.key)), weak = a.parts.filter((p) => !p.hold.fine && !falls.has(p.key)), loose = new Set([...weak.map((p) => p.key), ...a.moved]), stop = risky.some(stopsSave), tall = a.alone ? risky.filter(markOnly) : [];
  const stands = answer('stands', row('tall', tall, `${names(tall)} ${one(tall) ? 'is tall for its foot' : 'are tall for their feet'} and may fall over.`, 'foot'), a.parts.length > 1 ? `All ${a.parts.length} do` : 'It does', some(falls.size, 'part may fall over', 'parts may fall over'), falls.size);
  const air = a.parts.filter(startsInAir), studio = a.support === 'studio', bare = studio ? [] : air, slim = studio ? air.filter((p) => p.stand!.leg!.slim >= checkDefaults.slimLeg) : [], only = air.filter((p) => studio && !slim.includes(p));
  // One that is named already for a piece in the air is not named twice.
  const hang = studio ? [] : a.parts.filter((p) => hangsOver(p) && !air.includes(p));
  /** Another side for all of them first. Where none is better, one line for each part, as what helps is not the same. */
  const helped = (key: string, of: readonly HeldPart[], line: (of: readonly HeldPart[]) => string): CheckRow[] => {
    if (!a.ways || of.some((p) => !a.laid(p.key))) return row(key, of, line(of), of.some((p) => !a.laid(p.key)) ? 'lay' : undefined);
    return of.flatMap((p) => row(`${key} ${p.key}`, [p], line([p]), a.ways!.ours(p.key) ? 'ours' : a.ways!.cut === false ? undefined : 'cut').map((r) => (r.fix === 'ours' && a.ways!.cut !== false ? { ...r, also: 'cut' as const } : r)));
  };
  const small = a.parts.filter((p) => tinyFoot(p) && !p.hold.has.brimMm && !p.hold.has.foot), ringed = a.parts.filter((p) => p.hold.has.brimMm > 0).length;
  const cool = layers('cool');
  const held = answer('held', [...row('weak', a.alone ? weak : [], `${names(weak)} may come off the plate while printing.`, 'foot'), ...layers('held')], falls.size === a.parts.length ? 'Not before it stands' : falls.size ? 'The others hold' : a.parts.length > 1 ? 'All do' : 'It does', loose.size ? some(loose.size, 'part may come off', 'parts may come off') : null, loose.size);
  return [
    stop ? { ...stands, light: 'stop' } : stands,
    a.risky.some((p) => byFoot(p) && stopsSave(p)) ? { ...held, light: 'stop' } : held,
    answer('air', [
      ...helped('air', bare, (of) => `${!one(of) ? `Pieces of ${names(of)} begin in the air` : `${(of[0]!.stand!.leg!.of ?? 1) > 1 ? `${of[0]!.stand!.leg!.of} pieces of ${names(of)} begin` : `A piece of ${names(of)} begins`} in the air, ${high(of[0]!.stand!.leg!.atMm)} up`}${a.support === 'own' ? ', where our support does not reach' : ''}.${one(of) ? grows(of[0]!) : ''}`),
      ...helped('hang', hang, (of) => `The underside of ${names(of)} hangs over nothing${one(of) ? `, ${high(hangsAt(of[0]!))} up` : ''}${a.support === 'own' ? ', where our support does not reach' : ''}. It comes out in loops there.`),
      // Someone chose the slicer's support. Whether it reaches there is seen in the layers.
      ...helped('only', only, (of) => `Only Bambu Studio’s support holds ${names(of)}.`),
      ...helped('slim', slim, (of) => `${names(of)}: a thin piece stands on support alone for up to ${high(Math.max(0, ...of.map((p) => p.stand!.leg!.aloneMm)))}. It may be knocked over.`),
      ...layers('air'),
    ], 'Nothing does', studio && air.length ? `${some(air.length, 'part begins', 'parts begin')} on support` : bare.length ? some(bare.length, 'part does', 'parts do') : hang.length ? some(hang.length, 'part hangs over nothing', 'parts hang over nothing') : null),
    answer('thin', layers('thin'), 'None found', a.tiny.length ? some(a.tiny.length, 'part has thin stripes', 'parts have thin stripes') : null, a.tiny.length),
    answer('first', [...row('first', small, `${names(small)} ${one(small) ? 'stands' : 'stand'} on very little and ${one(small) ? 'has' : 'have'} no brim.`, 'brim'), ...layers('first')], 'Wide enough, or with a brim', small.length ? some(small.length, 'foot is small', 'feet are small') : null),
    // Each brim is drawn against its part, without a gap. Whether the slicer printed it so is seen in the layers.
    answer('brim', layers('brim'), ringed ? some(ringed, 'brim touches', 'brims touch') : 'No brim needed', null),
    a.clash ? { id: 'room', light: 'stop', says: 'Something is in the way', rows: [] } : answer('room', [], 'There is room', null),
    // How long each layer takes is only known of a plate that is sliced.
    a.layers?.whole || cool.length ? answer('cool', cool, 'All have time', some(cool.length, 'tip may stay soft', 'tips may stay soft')) : { id: 'cool', light: 'later', says: 'Shown by the layers', rows: [] },
  ];
}

/** What was found, in one line that stands without the name of its question. */
export const lineOf = ({ id, light, says }: Answer): string => (light === 'good' || light === 'later' ? NAMES[id] : id === 'held' && !says.startsWith('Seen') ? `${says} the plate` : ['stands', 'held', 'thin', 'first', 'room'].includes(id) && !says.startsWith('Seen') ? says : `${NAMES[id]}: ${says.toLowerCase()}`);

const RANK: Readonly<Record<Light, number>> = { stop: 0, look: 1, later: 2, good: 3 };
/** The worst first; those alike stay in their order. */
export const inOrder = (all: readonly Answer[]): Answer[] => [...all].sort((a, b) => RANK[a.light] - RANK[b.light] || CHECKS.indexOf(a.id) - CHECKS.indexOf(b.id));
export const lightOfAll = (all: readonly Answer[]): Exclude<Light, 'later'> => (all.some((a) => a.light === 'stop') ? 'stop' : all.some((a) => a.light === 'look') ? 'look' : 'good');
/** All of it in one line. */
export function allWords(all: readonly Answer[]): string {
  const bad = all.filter((a) => a.light === 'stop' || a.light === 'look').length, good = all.filter((a) => a.light === 'good').length;
  return bad ? `${bad} of ${all.length} checks need${bad === 1 ? 's' : ''} a look` : good < all.length ? `${good} of ${all.length} checks good so far` : `All ${all.length} checks good`;
}
