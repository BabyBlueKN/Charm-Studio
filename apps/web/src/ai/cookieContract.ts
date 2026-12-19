/**
 * The assistant's make_cookie tool: a new cookie set (cutter and stamp) from a basic shape, a name,
 * or words on a shape. Shared by the chat helper (server) and the browser, so it imports nothing
 * that needs a DOM or a worker.
 */
export const COOKIE_TOOL = 'make_cookie';
/** Same ids as COOKIE_SHAPES in @charm-studio/contours and DESIGN_SHAPES (a unit test keeps them equal). */
export const COOKIE_SHAPE_IDS = ['circle', 'flutedCircle', 'square', 'roundedSquare', 'heart', 'star', 'egg', 'oval', 'hexagon', 'plaque', 'cloud', 'gingerbread'] as const;
export type CookieShapeId = typeof COOKIE_SHAPE_IDS[number];
export const COOKIE_SIZE_LIMITS = { minMm: 30, maxMm: 150 } as const;
export const COOKIE_TEXT_MAX = 24;

export interface CookieRequest { shape: CookieShapeId | null; text: string | null; sizeMm: number | null }

export const cookieInstructions = [
  'Makes a NEW cookie set (cookie cutter plus a matching stamp) and adds it to the project; it does not change existing parts.',
  'shape: a basic shape id, or null for a name cookie shaped by its letters. text: words or a name, or null.',
  'Shape and text together put the words on the shape\'s stamp ("a heart with Emma on it"). Text alone makes a name cookie.',
  `sizeMm: the cookie's longest side, ${COOKIE_SIZE_LIMITS.minMm} to ${COOKIE_SIZE_LIMITS.maxMm} mm, or null for the standard 65 mm.`,
  'For other pictures, tell the user to use Add, then Picture. Once a cookie exists, use edit_design to change its stamp.',
].join(' ');

export function cookieSchema() {
  return {
    type: 'object', additionalProperties: false, required: ['shape', 'text', 'sizeMm'],
    properties: {
      shape: { type: ['string', 'null'], enum: [...COOKIE_SHAPE_IDS, null] },
      text: { type: ['string', 'null'], maxLength: COOKIE_TEXT_MAX },
      sizeMm: { type: ['number', 'null'], minimum: COOKIE_SIZE_LIMITS.minMm, maximum: COOKIE_SIZE_LIMITS.maxMm },
    },
  };
}

/** Check a proposal. Throws on anything malformed. */
export function parseCookie(input: unknown): CookieRequest {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid cookie request');
  const o = input as Record<string, unknown>;
  if (Object.keys(o).some((k) => !['shape', 'text', 'sizeMm'].includes(k))) throw new Error('Invalid cookie request');
  const shape = o.shape == null ? null : (COOKIE_SHAPE_IDS as readonly unknown[]).includes(o.shape) ? o.shape as CookieShapeId : (() => { throw new Error(`Unknown shape ${String(o.shape)}`); })();
  const text = o.text == null ? null : typeof o.text === 'string' && o.text.trim() && o.text.length <= COOKIE_TEXT_MAX ? o.text.trim() : (() => { throw new Error(`Text must be 1 to ${COOKIE_TEXT_MAX} characters`); })();
  const sizeMm = o.sizeMm == null ? null : typeof o.sizeMm === 'number' && o.sizeMm >= COOKIE_SIZE_LIMITS.minMm && o.sizeMm <= COOKIE_SIZE_LIMITS.maxMm ? o.sizeMm : (() => { throw new Error(`Size must be ${COOKIE_SIZE_LIMITS.minMm} to ${COOKIE_SIZE_LIMITS.maxMm} mm`); })();
  if (!shape && !text) throw new Error('A cookie needs a shape or words');
  return { shape, text, sizeMm };
}
