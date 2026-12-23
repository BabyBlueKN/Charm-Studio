/** The colours of chosen and pointed-at pieces in the 3D view, for every colour a stamp can have. No page or 3D code, so it is tested alone. */
import { colourGap } from '@charm-studio/render';

/** The colours of the theme: the chosen colour of the 2D view, a quiet one for the rest of the stamp, and a light and a dark line. */
export interface PieceTheme { chosen: string; rest: string; pale: string }
export interface PieceLook {
  chosen: string;
  /** The piece under the pointer: half way from the stamp to the chosen colour. */
  hover: string;
  line: string;
  /** The rest of the stamp is laid over with `rest` while pieces are chosen, because its own colour is too near the chosen one. */
  quiet: boolean;
}

/** Colours nearer to each other than this (CIE76) are not told apart at a glance on a shaded part. */
const TOO_NEAR = 62;
/** From here on a blend half way shows beside both. Pale is only for less: next to a chosen piece it would be the louder one. */
const BLEND = 50;

export function blend(a: string, b: string, t: number): string {
  const of = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const [p, q] = [of(a), of(b)];
  return '#' + p.map((v, i) => Math.round(v + (q[i]! - v) * t).toString(16).padStart(2, '0')).join('');
}

/** `part`: the colour the stamp is drawn in, null for several. `among`: pieces of it are chosen now. */
export function pieceLook(theme: PieceTheme, part: string | null, among: boolean): PieceLook {
  const plain = part && /^#[0-9a-f]{6}$/i.test(part) ? part : null;
  const quiet = !plain || colourGap(plain, theme.chosen) < TOO_NEAR;
  const ground = quiet && among ? theme.rest : plain;
  // On a stamp in nearly the chosen colour a blend would not show; pale does.
  const hover = !ground || colourGap(ground, theme.chosen) < BLEND ? theme.pale : blend(ground, theme.chosen, 0.5);
  const dark = colourGap(ground ?? '#ffffff', '#000000') < 50;
  return { chosen: theme.chosen, hover, line: dark ? '#ffffff' : '#12267a', quiet };
}
