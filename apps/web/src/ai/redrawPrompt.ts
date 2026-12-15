/**
 * The instruction for redrawing a photographed cookie as cookie-cutter line art with ChatGPT's image
 * model (run through Codex on the user's own ChatGPT sign-in; no API key). The user's words say which
 * item and what to change; the house style (docs/ARTWORK_STYLE.md, the `## Rules` list) and the
 * printable minimums from the standard at the chosen size fix everything else, so every redraw
 * follows the same rules instead of the model's own taste.
 */
export const redrawLimits = { request: 600, imageBytes: 12 * 1024 * 1024, rules: 8000 } as const;
export const redrawOutput = 'redraw.png';
/** The model's estimate of the clockwise rotation (degrees) that stands the drawing upright. */
export const redrawAngleFile = 'angle.txt';
export const redrawLineFactor = 1.6;

export interface RedrawSpec {
  /** The user's words: which item, and any changes. */
  request: string;
  /** Final size of the item's longest side (mm). */
  longestMm: number;
  /** Minimum raised line width and gap from the standard (contourDefaults). */
  minLineMm: number;
  minGapMm: number;
}

/** The reported angle, or 0 when it is missing or not a sane number. */
export function parseAngle(text: string | null | undefined): number {
  const v = Number(/^\s*(-?\d+(?:\.\d+)?)\s*(?:°|deg(?:rees)?)?\s*$/i.exec(text ?? '')?.[1]);
  return Number.isFinite(v) && Math.abs(v) <= 90 ? Math.round(v * 10) / 10 : 0;
}

/** Valid spec or null: the server checks what the browser sends. */
export function checkSpec(s: Partial<RedrawSpec>): RedrawSpec | null {
  const n = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
  if (typeof s.request !== 'string' || !s.request.trim() || s.request.length > redrawLimits.request) return null;
  if (!n(s.longestMm, 10, 400) || !n(s.minLineMm, 0.1, 5) || !n(s.minGapMm, 0.1, 5)) return null;
  return { request: s.request, longestMm: s.longestMm!, minLineMm: s.minLineMm!, minGapMm: s.minGapMm! };
}

/** The bullets under "## Rules" in the house-style file. */
export function styleRules(markdown: string): string[] {
  const body = /^## Rules\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(markdown)?.[1] ?? '';
  return body.split('\n').map((l) => /^\s*[-*]\s+(.*\S)\s*$/.exec(l)?.[1]).filter((l): l is string => !!l).slice(0, 60);
}

const fmt = (v: number) => String(Math.round(v * 100) / 100);

export function redrawPrompt(spec: RedrawSpec, rules: string[]): string {
  const ask = spec.request.trim().replace(/\s+/g, ' ').slice(0, redrawLimits.request);
  // Sizes as a share of the item's longest side, so they hold whatever resolution the model picks.
  const per = (mm: number) => `${fmt(mm)} mm (1/${Math.max(1, Math.round(spec.longestMm / mm))} of the item's longest side)`;
  // Interp (lead, 2026-12-15): aim lines at 1.6× the minimum (0.8 mm today), the width of the redraw the
  // owner approved, so tracing loss never takes a line below the minimum. Not a standard value.
  const line = spec.minLineMm * redrawLineFactor;
  return [
    'Use your image generation tool. The attached image is a photo of one or more decorated cookies or baked goods.',
    `The user's request (which item, and any changes): "${ask}".`,
    'If the request does not say which item and the photo shows several, choose the most prominent complete one.',
    '',
    `Redraw that one item as cookie-cutter line art for a cookie whose longest side will be ${fmt(spec.longestMm)} mm.`,
    'Follow every rule below exactly. These are the owner\'s standard; do not add your own style.',
    ...rules.map((r) => '- ' + r),
    '',
    'Printable sizes at that final size (hard limits):',
    `- Draw every line about ${per(line)} wide, evenly. Never thinner than ${per(spec.minLineMm)}.`,
    `- Keep separate lines and shapes at least ${per(spec.minGapMm)} apart, including inside small enclosed areas.`,
    '- Square image, high resolution, the item filling about 90% of the height.',
    '',
    'Orientation: after drawing, estimate how many degrees the drawing must be rotated clockwise (negative for counter-clockwise) so the whole item stands upright as designed: base level, body vertical. Judge by the body, not by the head.',
    `Save the generated image in the current folder as ${redrawOutput}, and write that angle alone as a number (for example -12) to ${redrawAngleFile}. Do not create or change any other file. Print only the path.`,
  ].join('\n');
}
