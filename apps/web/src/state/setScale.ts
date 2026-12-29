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

/** The letter height (times the one now) for a finished size: what the stamp adds around the letters does not grow with them. */
export function letterScale(targetMm: number, nowMm: number, tried: number, triedMm: number): number {
  return Math.abs(triedMm - nowMm) < 1e-6 ? tried : 1 + ((targetMm - nowMm) * (tried - 1)) / (triedMm - nowMm);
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

/** A size within this is said as the size itself (mm). */
const SAID = 6e-4;

/**
 * Try sizes until the finished stamp is the size asked for. The first tries can take seconds; the
 * last ones only move finished lines, so they go on until the page can say the very size that was
 * asked for. Where the edge moves in steps, the nearest one is taken after a few tries, when nobody
 * could measure the difference on a cookie.
 */
export async function reachSize<T extends { size: { stamp: number } }>(targetMm: number, make: (mm: number) => Promise<T | null>): Promise<T | null> {
  let mm = targetMm;
  let best: { made: T; off: number } | null = null;
  for (let i = 0; i < 5 && mm > 0; i++) {
    const made = await make(mm);
    if (!made) return null;
    const off = made.size.stamp - targetMm;
    if (!best || Math.abs(off) < Math.abs(best.off)) best = { made, off };
    if (Math.abs(off) <= SAID) return made;
    mm -= off;
  }
  if (best && Math.abs(best.off) < 0.1) return best.made;
  throw new Error('Cannot fit this size with the current artwork and backing. Try a larger size or change the artwork.');
}
