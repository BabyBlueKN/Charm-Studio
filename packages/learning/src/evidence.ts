/**
 * Evidence from outside the app (W-72, docs/design/LEARNING.md): what a print, a sliced file or a figure made by hand showed. A plain text
 * file, one fact as JSON on each line:
 *
 *   {"about":"print-minutes","situation":{"case":"fig-a","printer":"n2s","colours":"more","estimate":1},"usual":42,"turnedOut":51,"from":"slice","source":"where it was read"}
 *
 * `usual` is what the fixed rule says, `turnedOut` what was measured. `case` in a situation names the model or print a fact is from: facts of one
 * case are never used to test a guess about the same case. Only facts count: what somebody guessed, or what is not known, is left out and said.
 * Only the kinds in `KINDS` are taken, each with its own fields: never a choice of the person, such as the lines of a picture, which only the app can note.
 * `source` is needed, so that every fact can be looked up, but it is not kept: it can hold names of files.
 */
import { cleanDecision, SOURCES, type Decision, type Source, type Value } from './record';

/** What one fact counts: a real print most, a sliced file next, a decision in the app least. */
export const sourceWeight = { print: 4, slice: 2, 'hand-made': 2, app: 1 } as const;
export const weightOfSource = (d: Pick<Decision, 'from'>): number => sourceWeight[d.from ?? 'app'];

/** The most of a file that is read, characters. */
export const EVIDENCE_MAX = 2_000_000;
export type Refusal = 'not-a-line' | 'no-source' | 'not-measured' | 'not-known' | 'not-a-code' | 'no-case' | 'not-a-kind';
export interface Evidence { facts: Decision[]; /** Lines that were left out, counted from 1. */ refused: { line: number; why: Refusal }[] }

/** A short code of a text: the same text always gives the same one. */
export function codeOf(text: string): string {
  let a = 0x811c9dc5, b = 0x1000193;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ text.charCodeAt(i), 0x85ebca6b) ^ (b >>> 13);
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

type Fits = (v: Value) => boolean;
const number = (least: number, most: number): Fits => (v) => typeof v === 'number' && v >= least && v <= most, word: Fits = (v) => typeof v === 'string', oneOf = (...l: readonly string[]): Fits => (v) => typeof v === 'string' && l.includes(v);
interface Kind { from: readonly Source[]; /** What it can be, for the rule and for what turned out. */ value: Fits; /** What it has to say of the situation, beside `case`. */ needs: Readonly<Record<string, Fits>>; may: Readonly<Record<string, Fits>>; /** Whether it makes sense as a whole. */ whole?: (d: Decision) => boolean }
const PRINT = { printer: word, material: word, layerMm: number(0.01, 2), nozzle: number(0.1, 2) }, PART = oneOf('one-piece', 'apart'), MM = number(0, 10_000);
/** An estimate is never this many times off: then something else was measured. */
const OFF = 20;
const measured: Kind = { from: ['print', 'slice'], value: number(0.001, 1_000_000), needs: { printer: word, colours: oneOf('one', 'two', 'more'), estimate: number(1, 1000) }, may: { plate: number(0, 1000), size: word }, whole: ({ usual, kept }) => Number(kept) <= OFF * Number(usual) && Number(usual) <= OFF * Number(kept) };
const KINDS: Readonly<Record<string, Kind>> = {
  'print-minutes': measured, 'print-grams': measured,
  'held-on-plate': { from: ['print'], value: oneOf('held', 'came-loose'), needs: {}, may: { ...PRINT, brim: oneOf('yes', 'no'), foot: oneOf('yes', 'no'), lever: number(0, 1000), grip: MM, gripLeast: MM, gripMost: MM, heightMm: MM } },
  'print-surface': { from: ['print'], value: oneOf('smooth', 'over-support', 'on-top', 'on-the-sides', 'underneath'), needs: {}, may: { ...PRINT, side: word, way: word, support: word, supportGapMm: MM, heightMm: MM } },
  'connector-fit': { from: ['print'], value: oneOf('fits', 'too-tight', 'too-loose'), needs: {}, may: { ...PRINT, gapMm: MM, sizeMm: MM, connector: word, lying: oneOf('yes', 'no') } },
  'stood-still': { from: ['print'], value: oneOf('firm', 'off-support', 'shifted'), needs: {}, may: { ...PRINT, support: word, way: word, lever: number(0, 1000), heightMm: number(0, 1000) } },
  'part-measures': { from: ['print'], value: oneOf('firm', 'off-support', 'shifted', 'came-loose'), needs: { lever: number(0, 1000) }, may: { heightMm: number(0, 1000), airPlaces: MM, airMm2: number(0, 1_000_000), legSlim: number(0, 1000), beside: number(0, 1), passes: number(0, 1_000_000) } },
  'support-removal': { from: ['print'], value: oneOf('easy', 'hard'), needs: {}, may: { ...PRINT, support: word, way: word } },
  'parts-together': { from: ['hand-made', 'print'], value: PART, needs: { a: word, b: word }, may: {}, whole: ({ situation: { a, b } }) => a !== b },
};
/** With only the fields its kind has, or why not. */
function ofKind(d: Decision): Decision | Refusal {
  const kind = Object.hasOwn(KINDS, d.about) ? KINDS[d.about]! : null, s = d.situation;
  if (!kind) return 'not-a-kind';
  if (typeof s.case !== 'string') return 'no-case';
  if (!d.from || !kind.from.includes(d.from)) return 'not-measured';
  const fields = { ...kind.needs, ...kind.may };
  if (!kind.value(d.usual) || !kind.value(d.kept) || !Object.keys(kind.needs).every((k) => s[k] !== undefined) || !Object.entries(s).every(([k, v]) => !fields[k] || fields[k](v)) || kind.whole?.(d) === false) return 'not-a-code';
  const situation = Object.fromEntries(Object.entries(s).filter(([k]) => k === 'case' || fields[k]));
  // The parts of a pair in one order, whichever was said first.
  if (typeof s.a === 'string' && typeof s.b === 'string' && s.a > s.b) Object.assign(situation, { a: s.b, b: s.a });
  return { ...d, situation };
}

const plain = (v: unknown): unknown => (typeof v === 'boolean' ? (v ? 'yes' : 'no') : v);
const unknown = (v: unknown): boolean => v === undefined || v === null || v === '' || v === 'not-known' || v === 'not known';

/** `when`, `app`: what is noted with each. The same line read again is the same entry. */
export function readEvidence(text: string, when: number, app: string): Evidence {
  const facts = new Map<string, Decision>(), refused: Evidence['refused'] = [];
  text.slice(0, EVIDENCE_MAX).split(/\r?\n/).forEach((row, i) => {
    if (!row.trim()) return;
    const no = (why: Refusal): void => { refused.push({ line: i + 1, why }); };
    let raw: Record<string, unknown>;
    try { raw = JSON.parse(row.replace(/^\uFEFF/, '')) as Record<string, unknown>; } catch { return no('not-a-line'); }
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw) || typeof raw.situation !== 'object' || raw.situation === null) return no('not-a-line');
    const { from } = raw;
    if (!SOURCES.includes(from as Source)) return no('not-measured');
    if (typeof raw.source !== 'string' || !raw.source.trim()) return no('no-source');
    if (unknown(raw.turnedOut) || unknown(raw.usual)) return no('not-known');
    const situation = Object.fromEntries(Object.entries(raw.situation).filter(([, v]) => !unknown(v)).map(([k, v]) => [k, plain(v)])) as Record<string, Value>;
    const usual = plain(raw.usual) as Value, clean = cleanDecision({ about: raw.about, of: 'x', when, app, situation, usual, proposed: usual, kept: plain(raw.turnedOut), from });
    if (!clean) return no('not-a-code');
    const d = ofKind(clean);
    if (typeof d === 'string') return no(d);
    const of = `e-${codeOf(JSON.stringify([d.about, d.situation, d.usual, d.kept, d.from ?? '', raw.source]))}`;
    facts.set(`${d.about}|${of}`, { ...d, of });
  });
  return { facts: [...facts.values()], refused };
}
