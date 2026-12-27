/**
 * Evidence from outside the app (W-72, docs/design/LEARNING.md): what a print, a sliced file or a figure made by hand showed. A plain text
 * file, one fact as JSON on each line:
 *
 *   {"about":"print-minutes","situation":{"case":"fig-a","printer":"n2s","colours":3},"usual":42,"turnedOut":51,"from":"slice","source":"where it was read"}
 *
 * `usual` is what the fixed rule says, `turnedOut` what was measured. `case` in a situation names the model or print a fact is from: facts of one
 * case are never used to test a guess about the same case. Only facts count: what somebody guessed, or what is not known, is left out and said.
 * `source` is needed, so that every fact can be looked up, but it is not kept: it can hold names of files.
 */
import { cleanDecision, SOURCES, type Decision, type Source, type Value } from './record';

/** What one fact counts: a real print most, a sliced file next, a decision in the app least. */
export const sourceWeight = { print: 4, slice: 2, 'hand-made': 2, app: 1 } as const;
export const weightOfSource = (d: Pick<Decision, 'from'>): number => sourceWeight[d.from ?? 'app'];

/** The most of a file that is read, characters. */
export const EVIDENCE_MAX = 2_000_000;
export type Refusal = 'not-a-line' | 'no-source' | 'not-measured' | 'not-known' | 'not-a-code';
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
    const from = raw.from === 'used in the app' ? undefined : raw.from;
    if (from !== undefined && !SOURCES.includes(from as Source)) return no('not-measured');
    if (raw.from === undefined) return no('not-measured');
    if (typeof raw.source !== 'string' || !raw.source.trim()) return no('no-source');
    if (unknown(raw.turnedOut) || unknown(raw.usual)) return no('not-known');
    const situation = Object.fromEntries(Object.entries(raw.situation).filter(([, v]) => !unknown(v)).map(([k, v]) => [k, plain(v)])) as Record<string, Value>;
    const usual = plain(raw.usual) as Value, d = cleanDecision({ about: raw.about, of: 'x', when, app, situation, usual, proposed: usual, kept: plain(raw.turnedOut), ...(from !== undefined && { from }) });
    if (!d) return no('not-a-code');
    const of = `e-${codeOf(JSON.stringify([d.about, d.situation, d.usual, d.kept, d.from ?? '', raw.source]))}`;
    facts.set(`${d.about}|${of}`, { ...d, of });
  });
  return { facts: [...facts.values()], refused };
}
