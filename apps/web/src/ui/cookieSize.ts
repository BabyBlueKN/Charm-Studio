/** The size of the cookie as the stamp comes out, and changing it: for the Size card and for the dough helper. */
import { useState } from 'react';
import { commands, type StampNode } from '@charm-studio/document';
import { docStore, useApp } from '../state/app';
import { editDesign, resizeDesign } from '../state/design';
import { letterScale, scaleText } from '../state/setScale';
import { makeSize, sizedByLetters, sizeNow } from '../state/setSizes';
import { editText, useTextEdit, wordsOf } from '../state/textEdit';
import { fmt } from './expr';
import { artworkLongest } from './simpleParts';

export interface CookieSizeNow {
  mm: number;
  /** Not built yet, so the size is not known. */
  measuring: boolean;
  /** What the size follows instead of a typed number. */
  fixed: 'words' | 'shape' | null;
  /** Says why, when it cannot be done. */
  resize: (mm: number) => string | void;
}

/**
 * The stamp adds a little around the picture; that part stays the same when the size changes, so
 * the typed size is the size you get.
 */
export function useCookieSize(stamp: StampNode): CookieSizeNow {
  const info = useApp((s) => (s.resultsProject === s.project ? s.results.get(stamp.id)?.info : undefined));
  const own = artworkLongest(stamp);
  // The last built size, kept while the next one is being built so the number never blinks.
  const [built, setBuilt] = useState<{ around: number; w: number; d: number } | null>(null);
  if (info?.widthMm !== undefined && info.depthMm !== undefined && (built?.w !== info.widthMm || built.d !== info.depthMm || Math.abs(built.around - (Math.max(info.widthMm, info.depthMm) - own)) > 1e-9)) {
    setBuilt({ w: info.widthMm, d: info.depthMm, around: Math.max(info.widthMm, info.depthMm) - own });
  }
  // Before the first build the part around the picture is not known: a number shown or typed now would be wrong.
  const measuring = useApp((s) => s.resultsProject !== s.project) && !built;
  const around = built?.around ?? 0;
  // Words get their size from the letters, and a stamp with a shape of its own from that shape.
  const fixed = stamp.artwork.text && !stamp.artwork.design ? 'words' : stamp.settings.backing.shape !== 'auto' && !stamp.artwork.design ? 'shape' : null;
  const resize = (v: number): string | void => {
    const k = (v - around) / own;
    if (!(k > 0) || !Number.isFinite(k)) return 'Type a bigger size';
    if (!stamp.artwork.design) {
      try {
        return void commands.resize(docStore, stamp.id, [k, k, 1]);
      } catch (e) {
        return e instanceof Error ? e.message : String(e);
      }
    }
    const r = editDesign(stamp, `Cookie size ${fmt(v)} mm`, (d) => resizeDesign(d, v - around));
    return r.ok ? undefined : r.message;
  };
  return { mm: Math.round((own + around) * 100) / 100, measuring, fixed, resize };
}

/** Whether the letters can be made larger or smaller to reach a cookie size: not when the stamp has a typed size of its own. */
export const lettersSetSize = (n: StampNode): boolean => !!sizedByLetters(n) && n.settings.backing.sizing !== 'manual';

/** Makes the letters as high as the cookie size asks for, in one step. Says why, when it cannot be done. */
export async function resizeWords(n: StampNode, targetMm: number): Promise<string | void> {
  const text = sizedByLetters(n);
  if (!text) return;
  try {
    const now = await sizeNow(n), first = targetMm / now.stamp;
    const made = await makeSize(n, text.capHeightMm * first, { now, thickenLetters: false, live: () => wordsOf(docStore.project.nodes[n.id]) === text });
    if (!made) return 'The words were changed meanwhile. Try again.';
    const k = letterScale(targetMm, now.stamp, first, made.size.stamp);
    if (!(k > 0) || !Number.isFinite(k)) return 'The letters cannot be made that small.';
    const to = scaleText(text, k);
    await editText(n.id, { ...to, capHeightMm: Math.round(to.capHeightMm * 100) / 100 });
    return useTextEdit.getState().error[n.id] || undefined;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
