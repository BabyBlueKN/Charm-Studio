/** What follows the size when a cookie is made in another size (W-33), and what stays. */
import type { StampSettings, TextSpec } from '@charm-studio/document';

const round = (v: number) => Number(v.toPrecision(12));

/** The text settings for letters `k` times as high. Angles, line spacing and the printing limits stay. */
export function scaleText(t: TextSpec, k: number): TextSpec {
  const c = t.curve;
  return {
    ...t, capHeightMm: round(t.capHeightMm * k), letterSpacingMm: round(t.letterSpacingMm * k), boldMm: round(t.boldMm * k),
    curve: { ...c, radiusMm: round(c.radiusMm * k), rxMm: round(c.rxMm * k), ryMm: round(c.ryMm * k) },
  };
}

/** The settings that follow the size. The handle itself, the walls and the clearances keep theirs. */
export function scaleSettings(s: StampSettings, k: number): Partial<StampSettings> {
  const out: Partial<StampSettings> = {};
  const b = s.backing;
  if (b.sizing === 'manual') out.backing = { ...b, widthMm: round(b.widthMm * k), heightMm: round(b.heightMm * k) };
  const m = s.recess.manual;
  if (m) out.recess = { ...s.recess, manual: { ...m, x: round(m.x * k), y: round(m.y * k) } };
  return out;
}

/**
 * Try sizes until the finished stamp is the size asked for. Every try can take seconds, and thickened
 * lines move the edge in tiny steps, so a hundredth of a millimetre is close enough, and after a few
 * tries the nearest one is taken when nobody could measure the difference on a cookie.
 */
export async function reachSize<T extends { size: { stamp: number } }>(targetMm: number, make: (mm: number) => Promise<T | null>): Promise<T | null> {
  let mm = targetMm;
  let best: { made: T; off: number } | null = null;
  for (let i = 0; i < 5 && mm > 0; i++) {
    const made = await make(mm);
    if (!made) return null;
    const off = made.size.stamp - targetMm;
    if (!best || Math.abs(off) < Math.abs(best.off)) best = { made, off };
    if (Math.abs(off) < 0.01) return made;
    mm -= off;
  }
  if (best && Math.abs(best.off) < 0.1) return best.made;
  throw new Error('Cannot fit this size with the current artwork and backing. Try a larger size or change the artwork.');
}
