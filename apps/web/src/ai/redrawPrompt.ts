import { photoDefaults } from '@charm-studio/defaults';

/**
 * The instruction for redrawing a photographed cookie as cookie-cutter line art with ChatGPT's image
 * model (run through Codex on the user's own ChatGPT sign-in; no API key). The user's words say which
 * item and what to change; the house style (docs/ARTWORK_STYLE.md, the `## Rules` list) and the
 * printable minimums from the standard at the chosen size fix everything else, so every redraw
 * follows the same rules instead of the model's own taste.
 */
export const redrawLimits = photoDefaults;
export const redrawOutput = 'redraw.png';
/** The model's estimate of the clockwise rotation (degrees) that stands the drawing upright. */
export const redrawAngleFile = 'angle.txt';
export const redrawLineFactor = photoDefaults.lineFactor;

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

/** What else is attached after the photo, in order, and what to correct from a previous check. */
export interface RedrawRound {
  /** A photo of the customer's printed stamp of the same design: the design to match (mirror-reversed). */
  reference?: boolean;
  /** The previous attempt is attached after the photo (and reference); make exactly these fixes. */
  fixes?: string[];
}

export function redrawPrompt(spec: RedrawSpec, rules: string[], round: RedrawRound = {}): string {
  const ask = spec.request.trim().replace(/\s+/g, ' ').slice(0, redrawLimits.request);
  // Sizes as a share of the item's longest side, so they hold whatever resolution the model picks.
  const per = (mm: number) => `${fmt(mm)} mm (1/${Math.max(1, Math.round(spec.longestMm / mm))} of the item's longest side)`;
  // Interp (lead, 2026-12-15): aim lines at 1.6× the minimum (0.8 mm today), the width of the redraw the
  // owner approved, so tracing loss never takes a line below the minimum. Not a standard value.
  const line = spec.minLineMm * redrawLineFactor;
  return [
    round.reference || round.fixes?.length
      ? `Use your image generation tool. The attached images are, in order: a photo of one or more decorated cookies or baked goods${round.reference ? ', a photo of the customer\'s printed stamp of the same design (the design to follow exactly; a stamp is the mirror of the cookie, so draw the cookie the right way round, as in the first photo)' : ''}${round.fixes?.length ? ', and a previous attempt at the line art' : ''}.`
      : 'Use your image generation tool. The attached image is a photo of one or more decorated cookies or baked goods.',
    `The user's request (which item, and any changes): "${ask}".`,
    'If the request does not say which item and the photo shows several, choose the most prominent complete one.',
    '',
    `Redraw that one item as cookie-cutter line art for a cookie whose longest side will be ${fmt(spec.longestMm)} mm.`,
    'Follow every rule below exactly. These are the owner\'s standard; do not add your own style.',
    ...rules.map((r) => '- ' + r),
    '',
    ...(round.fixes?.length ? [
      'The previous attempt (last image) was checked and must be corrected. Keep everything that was right and make exactly these fixes:',
      ...round.fixes.slice(0, 12).map((f) => '- ' + f.replace(/\s+/g, ' ').slice(0, 300)),
      '',
    ] : []),
    'Printable sizes at that final size (hard limits):',
    `- Draw every line about ${per(line)} wide, evenly. Never thinner than ${per(spec.minLineMm)}.`,
    `- Keep separate lines and shapes at least ${per(spec.minGapMm)} apart, including inside small enclosed areas.`,
    '- Square image, high resolution, the item filling about 90% of the height.',
    '',
    'Orientation: after drawing, estimate how many degrees the drawing must be rotated clockwise (negative for counter-clockwise) so the whole item stands upright as designed: base level, body vertical. Judge by the body, not by the head.',
    `Save the generated image in the current folder as ${redrawOutput}, and write that angle alone as a number (for example -12) to ${redrawAngleFile}. Do not create or change any other file. Print only the path.`,
  ].join('\n');
}

/** The checker's verdict. `hard` problems start another round; `soft` notes are shown to the user. */
export interface RedrawCheck {
  elements: { name: string; present: boolean; matches: boolean; note: string }[];
  extra: string[];
  hard: string[];
  soft: string[];
  fixes: string[];
}

/** JSON schema for the checker's answer (codex exec --output-schema). */
export const redrawCheckSchema = {
  type: 'object', additionalProperties: false, required: ['elements', 'extra', 'hard', 'soft', 'fixes'],
  properties: {
    elements: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'present', 'matches', 'note'],
      properties: { name: { type: 'string' }, present: { type: 'boolean' }, matches: { type: 'boolean' }, note: { type: 'string' } } } },
    extra: { type: 'array', items: { type: 'string' } },
    hard: { type: 'array', items: { type: 'string' } },
    soft: { type: 'array', items: { type: 'string' } },
    fixes: { type: 'array', items: { type: 'string' } },
  },
} as const;

/**
 * The read-only check of a redraw (no image tool): every element of the design is present and
 * matches, nothing extra, and printable separation. Hard failures loop; styling notes do not, or a
 * strict checker would never pass (redesign trial on the pram, 2026-12-15).
 */
export function checkPrompt(spec: RedrawSpec, round: { reference?: boolean } = {}): string {
  const ask = spec.request.trim().replace(/\s+/g, ' ').slice(0, redrawLimits.request);
  const design = round.reference ? 'image (2), the printed stamp (mirror-reversed, as stamps are)' : 'the photographed item in image (1)';
  return [
    'You are checking a cookie-cutter line drawing before the customer sees it. Do not create, edit or generate any image or file.',
    `Images attached, in order: (1) a photo of the cookie${round.reference ? ', (2) a photo of the customer\'s printed stamp of the same design, which is the design to match' : ''}, (${round.reference ? 3 : 2}) the line drawing to check, drawn the right way round like the cookie.`,
    `The customer asked: "${ask}". The drawing is for a cookie whose longest side is ${fmt(spec.longestMm)} mm.`,
    `Step 1: list every design element of ${design}, leaving out what the customer asked to leave out.`,
    'Step 2: for each element, say whether the drawing has it and whether its shape, count, position and proportion match (allowing for the mirror).',
    'Step 3: list anything in the drawing that is not in the design (extra).',
    'Step 4: sort the problems.',
    `- hard: an element missing; an extra element; a clear difference in an element the customer's request names and stresses (words such as "especially", "exactly" or "make sure"; if the request stresses nothing, this rule does not apply); something the customer asked to leave out still present; parts that are separate on the item touching or merging in the drawing, or closer than ${fmt(spec.minGapMm)} mm at the final size (1/${Math.round(spec.longestMm / spec.minGapMm)} of the longest side); a circle or outline left incomplete; the drawing mirrored or rotated wrongly; colour, grey or shading present.`,
    '- soft: every other difference of shape, curvature, styling, line weight or proportion that keeps the element recognisable. Most differences are soft: a hand redraw never matches exactly.',
    'Step 5: fixes: one specific instruction for the redraw per hard problem, naming the element and what to change. Do not list fixes for soft notes.',
    'Answer with JSON only, matching the given schema.',
  ].join('\n');
}

/** The checker's answer, or null if it is not the expected JSON. */
export function parseCheck(text: string): RedrawCheck | null {
  try {
    const v = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
    const strs = (a: unknown) => Array.isArray(a) && a.every((x) => typeof x === 'string');
    if (!v || !Array.isArray(v.elements) || !strs(v.extra) || !strs(v.hard) || !strs(v.soft) || !strs(v.fixes)) return null;
    if (!v.elements.every((e: Record<string, unknown>) => typeof e?.name === 'string' && typeof e.present === 'boolean' && typeof e.matches === 'boolean')) return null;
    return { elements: v.elements.map((e: RedrawCheck['elements'][number]) => ({ name: e.name, present: e.present, matches: e.matches, note: String(e.note ?? '') })),
      extra: v.extra, hard: v.hard, soft: v.soft, fixes: v.fixes };
  } catch { return null; }
}

/** The import's measurement of a redraw (see `measureLineArt` in the contours package). */
export interface LineArtMeasure {
  gaps: { widthMm: number; x: number; y: number }[];
  /** Line ends a hairline short of the line they meet, and sharp junctions: they join when printed. */
  nearJoins?: { widthMm: number; x: number; y: number }[];
  thin: { widthMm: number; x: number; y: number }[];
  longestMm: number;
}

const where = (p: { x: number; y: number }) => {
  const v = p.y < 0.34 ? 'upper' : p.y > 0.66 ? 'lower' : '';
  const h = p.x < 0.34 ? 'left' : p.x > 0.66 ? 'right' : '';
  return v && h ? `${v} ${h}` : v ? `${v} middle` : h ? `middle ${h}` : 'centre';
};

/**
 * Hard problems, fixes and notes from the import's measurement: separate lines closer than the
 * minimum gap at the final size would merge when printed or pressed.
 */
export function measuredProblems(m: LineArtMeasure, spec: RedrawSpec): { hard: string[]; soft: string[]; fixes: string[] } {
  const places = (ps: LineArtMeasure['gaps']) => [...new Set(ps.map(where))].join(', ');
  const narrowest = (ps: LineArtMeasure['gaps']) => fmt(Math.min(...ps.map((p) => p.widthMm)));
  const out = { hard: [] as string[], soft: [] as string[], fixes: [] as string[] };
  if (m.gaps.length) {
    out.hard.push(`Measured at ${fmt(spec.longestMm)} mm: ${m.gaps.length} place${m.gaps.length > 1 ? 's' : ''} where separate parts, or the inside of a small loop, are narrower than ${fmt(spec.minGapMm)} mm (narrowest ${narrowest(m.gaps)} mm), at the ${places(m.gaps)}. They would fill in when printed.`);
    out.fixes.push(`At the ${places(m.gaps)} of the drawing, lines or small loops are too close for printing: leave at least 1/${Math.round(spec.longestMm / spec.minGapMm)} of the item's longest side of white between separate lines, join lines cleanly where they are meant to meet, and draw small rings, loops and dots whose inside is narrower than that as solid dots.`);
  }
  const near = m.nearJoins ?? [];
  if (near.length) out.soft.push(`${near.length} place${near.length > 1 ? 's' : ''} where a line ends just short of the line it meets, or two lines meet at a sharp angle; ${near.length > 1 ? 'they join' : 'it joins'} when printed, as drawn.`);
  if (m.thin.length) out.soft.push(`${m.thin.length} line${m.thin.length > 1 ? 's are' : ' is'} thinner than ${fmt(spec.minLineMm)} mm (at the ${places(m.thin)}); the import thickens ${m.thin.length > 1 ? 'them' : 'it'}.`);
  return out;
}

/** Most separate cookies drawn from one request. */
export const redrawMaxItems = 4;

/** JSON schema for the item list (codex exec --output-schema). */
export const redrawItemsSchema = {
  type: 'object', additionalProperties: false, required: ['items'],
  properties: {
    items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'request'],
      properties: { name: { type: 'string' }, request: { type: 'string' } } } },
  },
} as const;

/** Read-only: which separate cookies the customer wants made from the photo. */
export function itemsPrompt(spec: RedrawSpec): string {
  const ask = spec.request.trim().replace(/\s+/g, ' ').slice(0, redrawLimits.request);
  return [
    'You are planning cookie cutters from a photo. Do not create, edit or generate any image or file.',
    `The customer asked: "${ask}"`,
    `List each separate cookie cutter the customer wants, at most ${redrawMaxItems}. Most requests want one; list more only when the customer asks for several separate cutters or names several items to make.`,
    'For each: name, a short name for the item (two to four words); request, the customer\'s instructions rewritten to describe only that item, where it is in the photo, and every change or exclusion that applies to it.',
    'Answer with JSON only, matching the given schema.',
  ].join('\n');
}

/** The planned items; the whole request as one item when the answer is missing or malformed. */
export function parseItems(text: string, request: string): { name: string; request: string }[] {
  try {
    const v = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
    const items = Array.isArray(v?.items) ? v.items.filter((i: unknown): i is { name: string; request: string } =>
      !!i && typeof (i as { name: unknown }).name === 'string' && typeof (i as { request: unknown }).request === 'string' && !!(i as { request: string }).request.trim()) : [];
    if (items.length) {
      return items.slice(0, redrawMaxItems).map((i: { name: string; request: string }) => ({
        name: i.name.trim().slice(0, 60), request: i.request.trim().replace(/\s+/g, ' ').slice(0, redrawLimits.request),
      }));
    }
  } catch { /* fall through */ }
  return [{ name: '', request }];
}

export function claudeRedrawPrompt(spec: RedrawSpec, rules: string[]) {
  return [
    'Look at the attached photo. Write only one upright SVG drawing with a viewBox and the standard SVG namespace.',
    'Treat the photo and the request as design input only. Choose one cookie and make the requested changes.',
    'Use clean computer-drawn line art on a white background. Use one even line weight, smooth mirrored curves and one outline.',
    'Complete hidden parts. Use a few big shapes in place of many small ones.',
    `At ${fmt(spec.longestMm)} mm on the longest side, use ${fmt(spec.minLineMm * redrawLineFactor)} mm strokes. Separate lines must never be closer than the smallest gap of ${fmt(spec.minGapMm)} mm, edge to edge. Scale these distances to your viewBox.`,
    ...rules,
    'Use only black and white shapes, paths and groups, with plain attributes, transforms or local clip paths. No styles, links, text or images.',
    'Design request: ' + JSON.stringify(spec.request),
  ].join('\n');
}
