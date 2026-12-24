/**
 * The assistant's design-edit tool: name, instructions and JSON schema. Pure (no workspace
 * packages), so the preview server and the MCP adapter can load it in Node.
 */
export const designToolName = 'edit_design';
export const DESIGN_OPS = ['delete', 'set_height', 'move', 'place', 'duplicate', 'mirror', 'make_solid', 'make_outline', 'merge', 'subtract', 'intersect', 'cut_line', 'resize_design', 'add_shape', 'add_saved_shape', 'thicken_thin', 'remove_thin', 'add_text', 'join_lines', 'close_line', 'split_line', 'ungroup', 'group'] as const;
export type DesignOpName = (typeof DESIGN_OPS)[number];
/** Same ids as COOKIE_SHAPES in @charm-studio/contours (a unit test keeps them equal). */
export const DESIGN_SHAPES = ['circle', 'flutedCircle', 'square', 'roundedSquare', 'heart', 'star', 'egg', 'oval', 'hexagon', 'plaque', 'cloud', 'gingerbread'] as const;
export const DESIGN_MAX_OPS = 20;

export interface DesignOp {
  op: DesignOpName;
  pieces: string[];
  dxMm: number | null;
  dyMm: number | null;
  centerXMm: number | null;
  centerYMm: number | null;
  widthMm: number | null;
  heightMm: number | null;
  rotateDeg: number | null;
  raisedMm: number | null;
  longestMm: number | null;
  shape: (typeof DESIGN_SHAPES)[number] | null;
  axis: 'horizontal' | 'vertical' | null;
  x1Mm: number | null;
  y1Mm: number | null;
  x2Mm: number | null;
  y2Mm: number | null;
  side: 'forward' | 'backward' | null;
  savedShape: string | null;
  text: string | null;
}

export const designInstructions = [
  'You edit a cookie stamp design made of artwork pieces. The selection JSON lists every piece (ref p1, p2, …) with its centre, size, holes, raised height and whether the user selected it, plus the design size and the manufacturing standard.',
  'Coordinates are millimetres on the readable impression, X right, Y up, origin at the design centre.',
  'Propose one edit_design call whose operations do exactly what was asked and nothing else: never change pieces the request does not concern. When the request says "this", "these" or "selected", use the selected pieces.',
  'Apply the standard: raised parts at least minFeatureWidthMm wide, gaps at least minGapMm, heights as given. Prefer standard defaults over asking. If a request conflicts with the standard, propose the closest compliant edit and say so in your reply.',
  'Identify pieces from their size, position, holes and neighbours (a ring with one hole is a hollow shape; pieces inside another piece\'s bounds belong to it). If the request is truly ambiguous, ask instead of guessing. Never claim the edit was applied.',
  'Operations: delete(pieces); set_height(pieces, raisedMm); move(pieces, dxMm, dyMm); place(pieces, centerXMm/centerYMm/widthMm/heightMm/rotateDeg of the group\'s bounds, others null; widthMm or heightMm scales uniformly); duplicate(pieces, dxMm, dyMm offset of the copy; pieces copied together with their group stay one group); make_solid(pieces) fills their holes; merge(pieces) unites overlapping shapes into one (line pieces are accepted here and in subtract and intersect, and become shapes that can no longer be edited as lines); subtract(pieces: first is the target, the rest are cut out of it and used up); intersect(pieces: keeps only where the first overlaps the rest); make_outline(pieces, widthMm wall or null for the standard rim width) keeps only a band inside each piece\'s edge (solid to outline, the outer size stays); resize_design(longestMm) scales the whole design; add_shape(shape, centerXMm, centerYMm, widthMm, raisedMm or null for the default); add_saved_shape(savedShape: a name from savedShapes, centerXMm, centerYMm, widthMm or null to keep its saved size, raisedMm or null); mirror(pieces, axis: horizontal flips left-right, vertical flips top-bottom, about the group\'s centre); cut_line(one line piece, x1Mm/y1Mm and x2Mm/y2Mm: two points on or near its path; the part of the line between them is removed and the rest kept; on a closed line side forward or backward picks which part goes, else null). thicken_thin(pieces, or [] for every piece) grows parts thinner than minFeatureWidthMm to that width without closing gaps below minGapMm (lines get exactly that width); remove_thin(pieces or []) leaves out only the parts too thin to print. Use these for requests to fix printability or apply the standard. add_text(text, centerXMm, centerYMm, heightMm = capital-letter height or null for the default 5 mm, raisedMm or null) adds lettering as editable pieces; letters are thickened to minFeatureWidthMm, so keep heightMm at 3 mm or more for small text. join_lines(two or more open line pieces) connects their nearest ends into one line, bridging any gap with a straight segment; close_line(open line pieces) closes each line into a loop. split_line(one line piece, x1Mm/y1Mm: a point on or near its path) splits an open line into two there, or opens a closed line there. Use these to repair gaps in drawn lines. ungroup(pieces) takes a group apart, or, when they are no group, takes each shape apart where its lines cross or meet: every line, ring, dot and filled area becomes a piece of its own (a line drawing is often one shape until then) and the stamp stays the same; the new pieces have refs only after the edit is applied, so propose changes to them in a later edit. group(two or more pieces) makes them one that is chosen and moved together; the untouched pieces of an ungroup become the shape they came from again. Line pieces list their centre-line path. Unused fields are null, pieces [] when not used.',
].join(' ');

export function designSchema() {
  const num = { type: ['number', 'null'] };
  return {
    type: 'object', additionalProperties: false, required: ['operations'],
    properties: {
      operations: {
        type: 'array', minItems: 1, maxItems: DESIGN_MAX_OPS,
        items: {
          type: 'object', additionalProperties: false,
          required: ['op', 'pieces', 'dxMm', 'dyMm', 'centerXMm', 'centerYMm', 'widthMm', 'heightMm', 'rotateDeg', 'raisedMm', 'longestMm', 'shape', 'axis', 'x1Mm', 'y1Mm', 'x2Mm', 'y2Mm', 'side', 'savedShape', 'text'],
          properties: {
            op: { type: 'string', enum: [...DESIGN_OPS] },
            pieces: { type: 'array', items: { type: 'string' } },
            dxMm: num, dyMm: num, centerXMm: num, centerYMm: num, widthMm: num, heightMm: num, rotateDeg: num, raisedMm: num, longestMm: num,
            shape: { type: ['string', 'null'], enum: [...DESIGN_SHAPES, null] },
            axis: { type: ['string', 'null'], enum: ['horizontal', 'vertical', null] },
            x1Mm: num, y1Mm: num, x2Mm: num, y2Mm: num,
            side: { type: ['string', 'null'], enum: ['forward', 'backward', null] },
            savedShape: { type: ['string', 'null'] },
            text: { type: ['string', 'null'] },
          },
        },
      },
    },
  };
}

/** Size check used by the servers before passing a proposal on; the browser does the full check. */
export function looksLikeDesignEdit(input: unknown): input is { operations: unknown[] } {
  return !!input && typeof input === 'object' && Object.keys(input).length === 1 && Array.isArray((input as { operations?: unknown }).operations) &&
    (input as { operations: unknown[] }).operations.length > 0 && (input as { operations: unknown[] }).operations.length <= DESIGN_MAX_OPS;
}
