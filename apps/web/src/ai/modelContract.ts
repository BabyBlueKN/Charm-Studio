/**
 * The assistant's 3D Editor tool: name, instructions, JSON schema and a size check. Pure (no
 * workspace packages), so the chat helper can load it in Node. The browser checks every operation
 * again against the document (modelCommands.ts) before anything is drafted.
 */
export const MODEL_TOOL = 'edit_model';
export const MODEL_OPS = ['add_shape', 'add_text', 'set_size', 'scale', 'move', 'place', 'rotate', 'delete', 'duplicate', 'color', 'make_hole', 'make_solid', 'combine'] as const;
export type ModelOpName = (typeof MODEL_OPS)[number];
export const MODEL_MAX_OPS = 20;
export const MODEL_LIMIT_MM = 1000;

/** Each basic shape's size parameters (mm, sides is a count). Same keys as primitiveDefs in @charm-studio/document (a unit test keeps them equal). */
export const MODEL_SHAPES = {
  box: ['width', 'depth', 'height'],
  roundedBox: ['width', 'depth', 'height', 'radius'],
  cylinder: ['width', 'depth', 'height'],
  tube: ['diameter', 'wall', 'height'],
  sphere: ['width', 'depth', 'height'],
  cone: ['bottomDiameter', 'topDiameter', 'height'],
  pyramid: ['width', 'depth', 'height'],
  torus: ['majorRadius', 'minorRadius'],
  wedge: ['width', 'depth', 'height'],
  polygon: ['sides', 'diameter', 'height'],
  teardrop: ['diameter', 'length', 'tipAngle'],
} as const;
export type ModelShape = keyof typeof MODEL_SHAPES;

export interface ModelOp {
  op: ModelOpName;
  parts: string[];
  shape: ModelShape | null;
  size: Record<string, number> | null;
  xMm: number | null; yMm: number | null; zMm: number | null;
  rotateXDeg: number | null; rotateYDeg: number | null; rotateZDeg: number | null;
  factor: number | null;
  color: string | null;
  combine: 'union' | 'intersect' | 'subtract' | null;
  text: string | null;
  letterHeightMm: number | null;
  maxWidthMm: number | null;
  depthMm: number | null;
}

export const modelInstructions = [
  'Propose one edit_model call whose operations do exactly what was asked in the 3D workspace and nothing else. When the request says "this", "these" or "selected", use the selected parts.',
  'Millimetres and degrees. X right, Y back, Z up; the build plate is Z = 0. Parts are m1, m2, … as listed; parts added by earlier operations in the same call are new1, new2, … in order.',
  'A part\'s position is its origin: for basic shapes the centre of the bottom of the shape. boundsMm is the exact current box in the world; use it for where a part really is. A combined part lists its contents (holes included) with positions relative to its origin.',
  'Operations: add_shape(shape, size: only the keys of that shape, others keep their defaults; xMm/yMm/zMm position or null to place it beside the other parts on the plate; color or null).',
  'add_text(text, letterHeightMm capital height or null for 10, maxWidthMm or null: the letters are made smaller if needed so the whole text is at most this wide, depthMm thickness or null for 3, xMm/yMm/zMm: the centre of the letters, their bottom at zMm, or null) adds 3D letters lying flat. To fit text in a space, give maxWidthMm instead of guessing letter widths.',
  'set_size(one basic-shape part, size: the keys to change). scale(parts, factor) scales uniformly about the part (not text). move(parts, xMm/yMm/zMm as offsets, null = 0). place(one part, xMm/yMm/zMm absolute position, null keeps that axis).',
  'rotate(parts, rotateXDeg/rotateYDeg/rotateZDeg absolute angles, null keeps that axis). delete(parts). duplicate(parts, xMm/yMm/zMm offset of the copy or null for the default). color(parts, color "#rrggbb").',
  'make_hole(parts) turns parts into holes that cut whatever solid they are joined with; make_solid(parts) turns them back. combine(parts, combine: union joins them into one, intersect keeps only the overlap, subtract cuts the 2nd and later parts out of the first). Parts to combine must overlap to have an effect.',
  'Shapes and their size keys: ' + Object.entries(MODEL_SHAPES).map(([k, v]) => `${k}(${v.join(', ')})`).join('; ') + '. Cylinder and sphere width/depth are diameters. A teardrop lies along X with its point up (tipAngle 30 to 60 degrees from vertical): made a hole, it is a round hole lying on its side that prints without support.',
  'Unused fields are null, parts [] when not used. Locked parts cannot change.',
].join(' ');

export function modelSchema() {
  const num = { type: ['number', 'null'] };
  return {
    type: 'object', additionalProperties: false, required: ['operations'],
    properties: {
      operations: {
        type: 'array', minItems: 1, maxItems: MODEL_MAX_OPS,
        items: {
          type: 'object', additionalProperties: false,
          required: ['op', 'parts', 'shape', 'size', 'xMm', 'yMm', 'zMm', 'rotateXDeg', 'rotateYDeg', 'rotateZDeg', 'factor', 'color', 'combine', 'text', 'letterHeightMm', 'maxWidthMm', 'depthMm'],
          properties: {
            op: { type: 'string', enum: [...MODEL_OPS] },
            parts: { type: 'array', items: { type: 'string' } },
            shape: { type: ['string', 'null'], enum: [...Object.keys(MODEL_SHAPES), null] },
            size: { type: ['object', 'null'], additionalProperties: { type: 'number' } },
            xMm: num, yMm: num, zMm: num, rotateXDeg: num, rotateYDeg: num, rotateZDeg: num, factor: num,
            color: { type: ['string', 'null'] },
            combine: { type: ['string', 'null'], enum: ['union', 'intersect', 'subtract', null] },
            text: { type: ['string', 'null'] },
            letterHeightMm: num, maxWidthMm: num, depthMm: num,
          },
        },
      },
    },
  };
}

/** Size check used by the chat helper before passing a proposal on; the browser does the full check. */
export function looksLikeModelEdit(input: unknown): input is { operations: unknown[] } {
  if (!input || typeof input !== 'object' || Object.keys(input).length !== 1) return false;
  const ops = (input as { operations?: unknown }).operations;
  return Array.isArray(ops) && ops.length > 0 && ops.length <= MODEL_MAX_OPS && ops.every((o) => !!o && typeof o === 'object' && (MODEL_OPS as readonly unknown[]).includes((o as { op?: unknown }).op));
}
