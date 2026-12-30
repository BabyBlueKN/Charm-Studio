/** The page What I learned in plain words (W-72): a sentence for each kind of thing that was learned from prints, sliced files and cuts, and one for each entry it goes by. */
import { byCase, COLOUR, EASY, SMOOTH, habits, HELD, learnFactor, leverOf, PARTS, RULE_CAME, type Decision, type Value } from '@charm-studio/learning';
import type { LearnedLine } from './learning';
import { holdDefaults } from '@charm-studio/defaults';
import { FIT, holdLimitFor, MEASURED, STOOD, SUPPORT, SURFACE } from './learnedUse';

const count = (n: number, one: string, more = `${one}s`): string => `${n} ${n === 1 ? one : more}`;
const words = (code: Value): string => String(code).replace(/-/g, ' ');
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const list = (l: readonly string[]): string => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
const COLOURS: Record<string, string> = { one: 'one colour', two: 'two colours', more: 'three or more colours' };
const FROM = { print: 'A real print', slice: 'A sliced file', 'hand-made': 'Cut by hand', app: 'In the app' } as const;
export const fromWords = (d: Pick<Decision, 'from'>): string => FROM[d.from ?? 'app'];
const ROUGH: Record<string, string> = { 'over-support': 'where it lay on support', 'on-top': 'on top', 'on-the-sides': 'on the sides', underneath: 'underneath' };

function estimates(all: readonly Decision[], about: 'print-minutes' | 'print-grams', title: string, less: string, more: string): LearnedLine[] {
  const mine = all.filter((d) => d.about === about);
  if (!mine.length) return [];
  // The newest way of working it out; what is known of an older one says nothing about it.
  const estimate = Math.max(...mine.map((d) => Number(d.situation.estimate ?? 0))), now = mine.filter((d) => Number(d.situation.estimate ?? 0) === estimate), groups = new Map(now.map((d) => [`${d.situation.printer}|${d.situation.colours}`, d.situation]));
  const said = [...groups.values()].flatMap((s) => { const f = learnFactor(now, about, s); return f.learned && Math.abs(f.factor - 1) >= 0.02 ? [{ text: `${Math.round(100 * Math.abs(f.factor - 1))} % ${f.factor > 1 ? more : less} with ${COLOURS[String(s.colours)] ?? 'those colours'}`, printer: String(s.printer ?? '') }] : []; });
  const printers = [...new Set(said.map((s) => s.printer))], text = said.length ? printers.map((p) => `${p ? `${p.toUpperCase().replace(/-/g, ' ')}: ` : ''}${list(said.filter((s) => s.printer === p).map((s) => s.text))} than the app works out.`).join(' ') : byCase(now).length < 3 ? 'Not enough to go by yet.' : 'What the app works out is as near as what was learned, so it stays.';
  return [{ about, title, text: `${text} From ${count(byCase(now).length, 'model')}.`, from: now.length }];
}

/** Where prints that came loose made the warning stricter: the printer, with or without a brim. */
function strictPlaces(loose: readonly Decision[], all: readonly Decision[]): string[] {
  const at = loose.flatMap(({ situation: { printer, material, brim } }) => (typeof printer === 'string' && (brim === 'yes' || brim === 'no') ? [{ printer, brim, ...(typeof material === 'string' && { material }) } as const] : []));
  return [...new Set(at.flatMap((s) => (holdLimitFor(s, s.brim === 'yes' ? holdDefaults.lever.footFrom : holdDefaults.lever.brimFrom, all).learned ? [`${words(s.printer).replace(/^bambu lab /, '').toUpperCase()} ${s.brim === 'yes' ? 'with' : 'without'} a brim`] : [])))];
}

/** Sentences for what is not from pictures. */
export function usedLines(all: readonly Decision[]): LearnedLine[] {
  const of = (about: string): Decision[] => all.filter((d) => d.about === about), held = of(HELD), surface = of(SURFACE), fit = of(FIT), parts = of(PARTS), colours = of(COLOUR);
  const out: LearnedLine[] = [];
  if (held.length) {
    const loose = held.filter((d) => d.kept === 'came-loose'), blind = loose.filter((d) => leverOf(d.situation) === null).length, stricter = strictPlaces(loose, all);
    out.push({ about: HELD, title: 'Holding on the plate', from: held.length, text: `${cap(loose.length ? count(loose.length, 'print') : 'no print')} came loose, ${held.length - loose.length} held. ${!loose.length ? 'The usual warning stays.' : blind === loose.length ? 'How it stood on the plate is not known, so the usual warning stays.' : stricter.length ? `The warning comes earlier now: ${list(stricter)}.` : 'Not enough to change the warning.'}` });
  }
  if (surface.length) {
    const rough = surface.filter((d) => d.kept !== 'smooth'), where = [...new Set(rough.map((d) => ROUGH[String(d.kept)] ?? words(d.kept)))];
    out.push({ about: SURFACE, title: 'Smooth or rough', from: surface.length, text: rough.length ? `Rough ${list(where)}: ${rough.length} of ${count(surface.length, 'answer')}. Nothing is changed by it yet.` : `${cap(count(surface.length, 'print'))} came out smooth.` });
  }
  if (fit.length) {
    const n = (k: string): number => fit.filter((d) => d.kept === k).length;
    out.push({ about: FIT, title: 'How parts fit', from: fit.length, text: `Too tight ${n('too-tight')}, too loose ${n('too-loose')}, fits ${n('fits')}. When two prints or more agree, another gap is offered beside the connector.` });
  }
  const still = of(STOOD), off = still.filter((d) => d.kept === 'off-support').length, shifted = still.filter((d) => d.kept === 'shifted').length;
  if (still.length) out.push({ about: STOOD, title: 'Standing still while it prints', from: still.length, text: `Came loose from its support ${off}, shifted near the top ${shifted}, stood still ${still.length - off - shifted}. Print says so for a part like it.` });
  const measured = of(MEASURED);
  if (measured.length) out.push({ about: MEASURED, title: 'Measures of printed parts', from: measured.length, text: `Kept of ${count(measured.length, 'part')}, to see later what makes one fall over. Nothing is changed by it yet.` });
  const taken = of(SUPPORT);
  if (taken.length) {
    const hard = taken.filter((d) => d.kept === 'hard').length;
    out.push({ about: SUPPORT, title: 'Support after a print', from: taken.length, text: `Hard to remove ${hard}, fine ${taken.length - hard}. Print says so beside the same support.` });
  }
  const easy = of(EASY), smooth = of(SMOOTH);
  // Two entries, so that each can be forgotten.
  for (const [about, title, l] of [[EASY, 'How support comes off', easy], [SMOOTH, 'Skin over support', smooth]] as const) if (l.length) out.push({ about, title, from: l.length, text: `${cap(count(l.length, 'sample'))} rated from 1 to 5. Print says beside the thin ribs whether they did better.` });
  const samples = of(RULE_CAME);
  if (samples.length) out.push({ about: RULE_CAME, title: 'Limits of the check', from: samples.length, text: `${cap(count(samples.length, 'sample'))} rated, ${samples.filter((d) => d.kept === 'failed').length} failed. A tip that fell makes the check stricter, never looser.` });
  out.push(...estimates(all, 'print-grams', 'Filament a print takes', 'less', 'more'), ...estimates(all, 'print-minutes', 'Time a print takes', 'shorter', 'longer'));
  if (parts.length) {
    const h = habits(parts), good = h.filter((x) => x.learned), says = good.slice(0, 3).map((x) => `${cap(words(x.a))} and ${words(x.b)} ${x.choice === 'apart' ? 'are cut apart' : 'stay in one piece'} (${x.agree} of ${x.figures})`);
    out.push({ about: PARTS, title: 'Where figures are cut', from: parts.length, text: `${says.length ? `${says.join('. ')}.` : 'Not enough to go by yet.'} From ${count(byCase(parts).length, 'figure')}.` });
  }
  if (colours.length) out.push({ about: COLOUR, title: 'Filaments for colours', from: colours.length, text: `${cap(count(colours.length, 'choice'))} on ${count(byCase(colours).length, 'model')}.` });
  return out;
}

const TITLE: Record<string, string> = { 'picture-line-width': 'Lines of a picture', 'picture-line-smooth': 'Smooth lines of a picture', [HELD]: 'On the plate', [SURFACE]: 'Surface', [FIT]: 'Fit', [SUPPORT]: 'Support', [STOOD]: 'While printing', [MEASURED]: 'Measures of a part', [EASY]: 'Support came off', [SMOOTH]: 'Skin over support', [RULE_CAME]: 'Limits of the check', 'print-grams': 'Filament', 'print-minutes': 'Time', [PARTS]: 'Cut', [COLOUR]: 'Colour' };
const num = (v: Value): string => (typeof v === 'number' ? String(Number(v.toFixed(v < 10 ? 1 : 0))) : words(v));
/** One entry, short enough for one line. `size` writes a length in the unit of the app. */
export function entryWords(d: Decision, size: (mm: number) => string): string {
  const k = d.kept, s = d.situation, what = (): string => {
    switch (d.about) {
      case 'picture-line-width': return typeof k === 'number' ? `${size(Number(k.toFixed(2)))} chosen` : words(k);
      case 'picture-line-smooth': return `${num(k)} % chosen`;
      case HELD: return k === 'came-loose' ? 'came loose' : 'held';
      case SURFACE: return k === 'smooth' ? 'smooth' : `rough ${ROUGH[String(k)] ?? words(k)}`;
      case MEASURED: case STOOD: return k === 'came-loose' ? 'came off the plate' : k === 'off-support' ? 'came loose from its support' : k === 'shifted' ? 'shifted near the top' : 'stood still';
      case SUPPORT: return k === 'hard' ? 'hard to remove' : 'came off well';
      case 'print-grams': return `${num(k)} g, worked out ${num(d.usual)} g`;
      case 'print-minutes': return `${num(k)} min, worked out ${num(d.usual)} min`;
      case EASY: case SMOOTH: return `sample ${num(s.sample ?? 0)}, ${num(k)} of 5`;
      case RULE_CAME: return `sample ${num(s.sample ?? 0)}, ${words(k)}`;
      case PARTS: return `${words(s.a ?? '')} and ${words(s.b ?? '')} ${k === 'apart' ? 'apart' : 'in one piece'}`;
      case COLOUR: return 'a filament chosen for a colour';
      default: return words(k);
    }
  };
  return `${TITLE[d.about] ?? cap(words(d.about))}: ${what()}`;
}
