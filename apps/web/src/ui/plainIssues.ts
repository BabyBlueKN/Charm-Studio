/**
 * What the picture and text checks found, in words a baker uses (docs/design/FRIENDLY_UI.md). The
 * engine's own messages stay available under "Details"; nothing a check reports is dropped.
 */
import type { Issue } from '@charm-studio/contours';

/** 'fixed': the app already solved it. 'look': worth a look. 'stop': the set cannot be made yet. */
export interface PlainNote { tone: 'fixed' | 'look' | 'stop'; text: string; fix?: 'remove-thin' | 'thicken' }

const THIN = /^(thin|thicken-conflict|nozzle)$/;

/** Said of the picture before a set is made, and again at the step Check. */
export const CLOSE_LINES = 'Some lines are very close together and may join when you press the dough. A larger cookie gives them more room.';
const WORDS: Record<string, PlainNote> = {
  'narrow-gap': { tone: 'look', text: CLOSE_LINES },
  noise: { tone: 'fixed', text: 'We cleaned up tiny dots and pinholes.' },
  'thin-removed': { tone: 'look', text: 'We left out the parts that are too thin to print. Check that the picture still looks right.' },
  'no-transparency': { tone: 'look', text: 'This picture has no see-through background, so check that the background is not part of the cookie.' },
  'no-background': { tone: 'look', text: 'We could not find a background, so the whole picture is used. A picture on a plain white background works best.' },
  'svg-text': { tone: 'look', text: 'Words in this file could not be read and are missing. You can add them later as text, or use a PNG of the drawing.' },
  'svg-image': { tone: 'look', text: 'A photo inside this file could not be read and is missing. Try a PNG or JPEG of the whole drawing instead.' },
  'svg-clip': { tone: 'look', text: 'Parts that were hidden in this drawing may show. If so, try a PNG of it instead.' },
  'svg-css': { tone: 'look', text: 'Some colors in this drawing could not be read. Check that nothing is missing.' },
  'svg-path': { tone: 'look', text: 'Part of this drawing is damaged and may be missing. If so, try a PNG of it instead.' },
  empty: { tone: 'stop', text: 'We could not find a drawing in this picture. Try one with clear, dark lines on a plain background.' },
  'text-missing-glyphs': { tone: 'look', text: 'This font does not have every letter you typed, so some are missing. Try another font.' },
  'text-curve-overlap': { tone: 'look', text: 'The text is too long for its curve, so the ends overlap. Use fewer letters or smaller ones.' },
  'text-curve-tight': { tone: 'look', text: 'The text is bent too tightly and letters run into each other. Use smaller letters.' },
  'text-bold-closed': { tone: 'look', text: 'The letters are so bold that some holes in them closed up. Make them less bold.' },
  'text-empty': { tone: 'stop', text: 'There are no letters to make yet. Type a name or a word.' },
  'thicken-lost': { tone: 'stop', text: 'Making the thin lines thicker did not work for this picture. Try a larger cookie or a simpler picture.' },
  'thicken-holes': { tone: 'stop', text: 'Making the thin lines thicker did not work for this picture. Try a larger cookie or a simpler picture.' },
};

/** Notes nobody needs to act on: only under Details. */
const DETAIL_ONLY = /^(repaired|touching|thicken-size|thicken-pockets|layered|single-colour|svg-(background|gradient|colour|stroke-scale|symbol|element|no-size|native-size))$/;

export interface PlainContext {
  /** Lines were made thicker. */
  thickened?: boolean;
  /** Parts are still too thin after that. */
  stillThin?: boolean;
  /** The parts that stay too thin can be left out with one click. */
  canRemoveThin?: boolean;
  of: 'picture' | 'text';
}

export function plainNotes(issues: readonly Issue[], c: PlainContext): PlainNote[] {
  const out: PlainNote[] = [];
  const add = (n: PlainNote) => { if (!out.some((x) => x.text === n.text)) out.push(n); };
  if (c.thickened) add({ tone: 'fixed', text: c.of === 'picture' ? 'Some lines were too thin to print. We made them thicker.' : 'Thin parts of the letters are now thicker.' });
  if (c.stillThin) {
    add({
      tone: 'look',
      text: 'A few small parts are still too thin to print well. They are circled in red. Try a larger cookie, or leave them out.',
      ...(c.canRemoveThin ? { fix: 'remove-thin' as const } : {}),
    });
  }
  for (const i of issues) {
    if (i.code === 'text-thin-strokes') { add({ tone: 'look', text: 'Some parts of these letters are very thin and may not print or press cleanly. Pick a bolder font, or make the thin parts thicker.', fix: 'thicken' }); continue; }
    if (THIN.test(i.code)) {
      // Said above, with the place marked. For letters there is nothing marked, so say it here.
      if (c.of === 'text') add({ tone: 'look', text: 'A few thin parts of the letters could not be made thicker. Larger letters or a bolder font will help.' });
      else if (!c.stillThin && !c.thickened) add({ tone: 'look', text: 'Some lines are thin and may not print well. A larger cookie will help.' });
      continue;
    }
    const known = WORDS[i.code];
    if (known) add(known);
    else if (i.severity === 'error') add({ tone: 'stop', text: 'This picture could not be turned into a clean shape. Try a larger cookie or a clearer picture.' });
    else if (i.severity === 'warning' && !DETAIL_ONLY.test(i.code)) add({ tone: 'look', text: 'One thing may not look exactly as drawn. Details says what.' });
  }
  // What is already solved is one short note, not one each.
  const fixed = out.filter((n) => n.tone === 'fixed');
  if (fixed.length > 1) out.splice(0, out.length, ...out.filter((n) => n.tone !== 'fixed'), { tone: 'fixed', text: fixed.map((n) => n.text).join(' ') });
  const order = { stop: 0, look: 1, fixed: 2 } as const;
  return out.sort((a, b) => order[a.tone] - order[b.tone]);
}

/** An error while reading or building, in plain words. Messages already written for people stay as they are. */
export function plainError(message: string): string {
  if (/cannot fit this size/i.test(message)) return 'This picture does not work at this size. Try a larger cookie, or a simpler picture.';
  if (/no artwork|no filled or stroked/i.test(message)) return WORDS.empty!.text;
  if (/limited to|could not be read as|Use a PNG/i.test(message)) return message;
  return 'Something went wrong with this one. Try a larger cookie or a different picture.';
}

/** The next size to offer when a cookie cannot be made at this one: about a tenth larger, in steps of 5 mm. Null when a size would not help. */
export function largerMm(message: string, s: { longestMm: number; keepAspect: boolean }): number | null {
  const next = Math.ceil((s.longestMm * 1.1) / 5 - 1e-9) * 5;
  return s.keepAspect && next <= LARGEST_OFFER_MM && /larger cookie/.test(plainError(message)) ? next : null;
}
/** The size slider ends here; a cookie this large does not fail for its size. */
const LARGEST_OFFER_MM = 150;
