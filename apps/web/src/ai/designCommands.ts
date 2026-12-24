/**
 * Structured design edits for the assistant (cookie directive §6): the model proposes operations on
 * the stamp's artwork pieces, which run through the same pure operations as the manual editor
 * (state/designOps.ts). The result is previewed in the kernel and applied as one undo step.
 *
 * Pieces are named p1, p2, … in the order the pieces panel lists them, so a proposal never has to
 * copy internal ids. Coordinates are artwork millimetres on the readable impression, X right, Y up.
 */
import { breakLines, cookieShape, cookieShapeBox, designArtwork, COOKIE_SHAPES, type CookieShape } from '@charm-studio/contours';
import { contourDefaults, studioDefaults, textDefaults } from '@charm-studio/defaults';
import { DESIGN_MAX_OPS, DESIGN_OPS as OPS, DESIGN_SHAPES, type DesignOp, type DesignOpName } from './designContract';
import { commands, DocumentStore, type CookieDesign, type Project, type StampNode } from '@charm-studio/document';
import type { Region } from '@charm-studio/contours';
import { designOf } from '../state/designOf';
import { mayBreak, putTogether, takeApart, wasTaken } from '../state/lineGroups';
import { addPieces, closeLines, combinePieces, cutLine, joinLines, splitLine, removeThinFromPieces, thickenThinPieces, asRegions, deletePieces, designBounds, duplicatePieces, fillPieceHoles, mirrorPieces, outlinePieces, piecesBounds, placePieces, resizeDesign, setPieceHeight, shapeKey, ungroupPieces } from '../state/designOps';

const MAX_OPS = DESIGN_MAX_OPS;
const SHAPES = DESIGN_SHAPES as readonly CookieShape[];

const r2 = (v: number) => Math.round(v * 100) / 100;

/** A shape from the user's library, as the assistant may add it. */
export interface LibraryShape { name: string; regions: Region[] }

/** What the model sees: every piece, the selection, the design size, the standard and the saved shape names. */
export function designContext(p: Project, stampId: string, selected: readonly string[] = [], library: readonly LibraryShape[] = []) {
  const n = p.nodes[stampId];
  if (!n || n.kind !== 'stamp') throw new Error('Select a stamp');
  // A picture stamp is offered the pieces it would split into; applying an edit splits it.
  const d = designOf(n);
  const height = new Map(d.treatments.map((t) => [t.id, t.heightMm]));
  const pieces = d.entities.map((e, i) => {
    const b = piecesBounds(d, [e.id])!;
    return {
      ref: `p${i + 1}`,
      kind: e.kind === 'stroke' ? 'line' : 'shape',
      center: [r2((b.min[0] + b.max[0]) / 2), r2((b.min[1] + b.max[1]) / 2)],
      size: [r2(b.max[0] - b.min[0]), r2(b.max[1] - b.min[1])],
      holes: e.kind === 'stroke' ? 0 : e.holes.length,
      raisedMm: height.get(e.treatmentId) ?? null,
      ...(selected.includes(e.id) ? { selected: true } : {}),
      ...(e.locked ? { locked: true } : {}),
      ...(e.excluded ? { hidden: true } : {}),
      ...(e.name ? { name: e.name } : {}),
      ...(e.kind === 'stroke' ? { widthMm: r2(e.widthMm), closed: e.path.closed, path: samplePath(e.path.points.map((q) => q.at)) } : {}),
    };
  });
  const b = designBounds(d);
  return {
    kind: 'design' as const,
    stamp: n.name,
    ...(n.artwork.design ? {} : { splitOnApply: true }),
    mode: n.settings.mode,
    designSize: b ? [r2(b.max[0] - b.min[0]), r2(b.max[1] - b.min[1])] : null,
    standard: { name: n.settings.standard, minFeatureWidthMm: contourDefaults.minFeatureWidthMm, minGapMm: contourDefaults.minGapMm, defaultRaisedMm: n.settings.detailMm, newShapeMm: studioDefaults.addPieceShapeMm },
    pieces,
    ...(library.length ? { savedShapes: library.slice(0, 40).map((s) => s.name) } : {}),
  };
}

/** A line's centre line as at most 32 points (evenly picked), rounded to 0.01 mm. */
function samplePath(pts: readonly (readonly [number, number])[]): [number, number][] {
  const n = pts.length, keep = Math.min(n, 32);
  return Array.from({ length: keep }, (_, k) => {
    const p = pts[keep === 1 ? 0 : Math.round((k * (n - 1)) / (keep - 1))]!;
    return [r2(p[0]), r2(p[1])];
  });
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export { designInstructions, designSchema, designToolName } from './designContract';
export type { DesignOp } from './designContract';

/** Check a proposal's shape and turn piece refs into ids. Throws on anything malformed. */
export function parseDesignOps(d: CookieDesign, input: unknown): (DesignOp & { ids: string[] })[] {
  if (!input || typeof input !== 'object' || !('operations' in input) || Object.keys(input).length !== 1) throw new Error('Invalid design edit');
  const ops = (input as { operations: unknown }).operations;
  if (!Array.isArray(ops) || !ops.length || ops.length > MAX_OPS) throw new Error('Invalid design edit');
  return ops.map((raw) => {
    if (!raw || typeof raw !== 'object') throw new Error('Invalid design operation');
    const o = raw as Record<string, unknown>;
    if (!OPS.includes(o.op as DesignOpName)) throw new Error(`Unknown operation ${String(o.op)}`);
    const pieces = Array.isArray(o.pieces) ? o.pieces : [];
    const ids = pieces.map((ref) => {
      const m = typeof ref === 'string' ? /^p(\d+)$/.exec(ref.trim()) : null;
      const e = m ? d.entities[Number(m[1]) - 1] : undefined;
      if (!e) throw new Error(`No piece ${String(ref)}`);
      if (e.locked) throw new Error(`Piece ${String(ref)} is locked`);
      return e.id;
    });
    const num = (k: string) => (o[k] === null || o[k] === undefined ? null : finite(o[k]) ? (o[k] as number) : (() => { throw new Error(`${k} must be a number`); })());
    const op: DesignOp & { ids: string[] } = {
      op: o.op as DesignOpName, pieces: pieces as string[], ids,
      dxMm: num('dxMm'), dyMm: num('dyMm'), centerXMm: num('centerXMm'), centerYMm: num('centerYMm'), widthMm: num('widthMm'), heightMm: num('heightMm'),
      rotateDeg: num('rotateDeg'), raisedMm: num('raisedMm'), longestMm: num('longestMm'),
      x1Mm: num('x1Mm'), y1Mm: num('y1Mm'), x2Mm: num('x2Mm'), y2Mm: num('y2Mm'),
      axis: o.axis === 'horizontal' || o.axis === 'vertical' ? o.axis : o.axis === null || o.axis === undefined ? null : (() => { throw new Error('axis must be horizontal or vertical'); })(),
      text: o.text === null || o.text === undefined ? null : typeof o.text === 'string' ? o.text : (() => { throw new Error('text must be a string'); })(),
      savedShape: o.savedShape === null || o.savedShape === undefined ? null : typeof o.savedShape === 'string' ? o.savedShape : (() => { throw new Error('savedShape must be a name'); })(),
      side: o.side === 'forward' || o.side === 'backward' ? o.side : o.side === null || o.side === undefined ? null : (() => { throw new Error('side must be forward or backward'); })(),
      shape: o.shape === null || o.shape === undefined ? null : SHAPES.includes(o.shape as CookieShape) ? (o.shape as CookieShape) : (() => { throw new Error(`Unknown shape ${String(o.shape)}`); })(),
    };
    const needsPieces = !['resize_design', 'add_shape', 'add_saved_shape', 'thicken_thin', 'remove_thin', 'add_text'].includes(op.op);
    if (op.op === 'add_text') {
      if (!op.text?.trim() || op.text.length > textDefaults.limits.maxChars || op.centerXMm === null || op.centerYMm === null) throw new Error('add_text needs text and a centre');
      if (op.heightMm !== null && !(op.heightMm >= 1 && op.heightMm <= 200)) throw new Error('add_text: letter height must be 1 to 200 mm');
    }
    if (op.op === 'add_saved_shape' && (!op.savedShape || op.centerXMm === null || op.centerYMm === null)) throw new Error('add_saved_shape needs savedShape and a centre');
    if (needsPieces && !ids.length) throw new Error(`${op.op} needs pieces`);
    if (op.op === 'set_height' && !(op.raisedMm! > 0)) throw new Error('set_height needs raisedMm above 0');
    if ((op.op === 'move' || op.op === 'duplicate') && op.dxMm === null && op.dyMm === null) throw new Error(`${op.op} needs dxMm or dyMm`);
    if (op.op === 'resize_design' && !(op.longestMm! > 0)) throw new Error('resize_design needs longestMm above 0');
    if (op.op === 'add_shape' && (!op.shape || op.centerXMm === null || op.centerYMm === null || !(op.widthMm! > 0))) throw new Error('add_shape needs shape, centre and widthMm');
    if (op.op === 'mirror' && !op.axis) throw new Error('mirror needs axis');
    if ((op.op === 'merge' || op.op === 'subtract' || op.op === 'intersect' || op.op === 'group') && ids.length < 2) throw new Error(`${op.op} needs at least two pieces`);
    if (op.op === 'cut_line') {
      if (ids.length !== 1) throw new Error('cut_line needs exactly one line piece');
      if (d.entities.find((e) => e.id === ids[0])!.kind !== 'stroke') throw new Error(`cut_line: ${op.pieces[0]} is not a line piece`);
      if (op.x1Mm === null || op.y1Mm === null || op.x2Mm === null || op.y2Mm === null) throw new Error('cut_line needs two points');
    }
    if (op.op === 'split_line') {
      if (ids.length !== 1 || d.entities.find((e) => e.id === ids[0])!.kind !== 'stroke') throw new Error('split_line needs exactly one line piece');
      if (op.x1Mm === null || op.y1Mm === null) throw new Error('split_line needs a point (x1Mm, y1Mm)');
    }
    if (op.op === 'join_lines' || op.op === 'close_line') {
      if (op.op === 'join_lines' && ids.length < 2) throw new Error('join_lines needs at least two line pieces');
      for (const [k, id] of ids.entries()) {
        const e = d.entities.find((x) => x.id === id)!;
        if (e.kind !== 'stroke' || e.path.closed) throw new Error(`${op.op}: ${op.pieces[k]} is not an open line piece`);
      }
    }
    if (op.widthMm !== null && !(op.widthMm > 0)) throw new Error('widthMm must be above 0');
    if (op.heightMm !== null && !(op.heightMm > 0)) throw new Error('heightMm must be above 0');
    return op;
  });
}

const f = (v: number) => String(Math.round(v * 100) / 100);

/** Apply parsed operations to a copy of the design. Returns the new design and one line per operation. */
export function applyDesignOps(design: CookieDesign, ops: readonly (DesignOp & { ids: string[] })[], defaultRaisedMm: number, library: readonly LibraryShape[] = [], texts: ReadonlyMap<string, Region[]> = new Map(), found: ReadonlyMap<string, Region[] | null> = new Map()): { design: CookieDesign; lines: string[] } {
  const d = structuredClone(design);
  const lines: string[] = [];
  const refs = (o: DesignOp) => o.pieces.join(', ');
  for (const o of ops) {
    // Ids stay valid across operations: deleted pieces are checked here, not silently skipped.
    const live = o.ids.filter((id) => d.entities.some((e) => e.id === id));
    if (live.length !== o.ids.length) throw new Error(`${o.op}: a piece was already deleted by an earlier operation`);
    switch (o.op) {
      case 'delete':
        deletePieces(d, live);
        lines.push(`Delete ${refs(o)}`);
        break;
      case 'set_height':
        setPieceHeight(d, live, o.raisedMm!);
        lines.push(`Raise ${refs(o)} to ${f(o.raisedMm!)} mm`);
        break;
      case 'move': {
        const b = piecesBounds(d, live)!;
        placePieces(d, live, { cx: (b.min[0] + b.max[0]) / 2 + (o.dxMm ?? 0), cy: (b.min[1] + b.max[1]) / 2 + (o.dyMm ?? 0) });
        lines.push(`Move ${refs(o)} by ${f(o.dxMm ?? 0)}, ${f(o.dyMm ?? 0)} mm`);
        break;
      }
      case 'place': {
        const p = { ...(o.centerXMm !== null ? { cx: o.centerXMm } : {}), ...(o.centerYMm !== null ? { cy: o.centerYMm } : {}), ...(o.widthMm !== null ? { width: o.widthMm } : o.heightMm !== null ? { height: o.heightMm } : {}), ...(o.rotateDeg !== null ? { rotateDeg: o.rotateDeg } : {}) };
        if (!Object.keys(p).length) throw new Error('place needs a centre, size or rotation');
        placePieces(d, live, p);
        lines.push(`Place ${refs(o)}: ${Object.entries(p).map(([k, v]) => `${k} ${f(v)}`).join(', ')}`);
        break;
      }
      case 'duplicate':
        duplicatePieces(d, live, o.dxMm ?? 0, o.dyMm ?? 0);
        lines.push(`Duplicate ${refs(o)}, offset ${f(o.dxMm ?? 0)}, ${f(o.dyMm ?? 0)} mm`);
        break;
      case 'mirror':
        mirrorPieces(d, live, o.axis!);
        lines.push(`Mirror ${refs(o)} ${o.axis === 'horizontal' ? 'left to right' : 'top to bottom'}`);
        break;
      case 'merge':
      case 'subtract':
      case 'intersect': {
        const made = combinePieces(d, live, o.op === 'merge' ? 'union' : o.op);
        const [first, ...rest] = o.pieces;
        lines.push(o.op === 'merge' ? `Merge ${refs(o)} into one piece` : o.op === 'subtract' ? `Cut ${rest.join(', ')} out of ${first}` : `Keep only where ${first} overlaps ${rest.join(', ')}`);
        if (made.length > 1) lines[lines.length - 1] += ` (${made.length} pieces)`;
        break;
      }
      case 'make_outline': {
        const r = outlinePieces(d, live, o.widthMm ?? studioDefaults.borderWidthMm);
        if (!r.made.length) throw new Error(`make_outline: ${refs(o)} are too narrow for a ${f(o.widthMm ?? studioDefaults.borderWidthMm)} mm outline`);
        lines.push(`Make ${refs(o)} an outline ${f(o.widthMm ?? studioDefaults.borderWidthMm)} mm wide${r.skipped ? ` (${r.skipped} too narrow, left solid)` : ''}`);
        break;
      }
      case 'cut_line': {
        const rest = cutLine(d, live[0]!, [o.x1Mm!, o.y1Mm!], [o.x2Mm!, o.y2Mm!], o.side ?? 'forward');
        lines.push(`Cut ${refs(o)} between ${f(o.x1Mm!)}, ${f(o.y1Mm!)} and ${f(o.x2Mm!)}, ${f(o.y2Mm!)} (${rest.length} part${rest.length === 1 ? '' : 's'} left)`);
        break;
      }
      case 'split_line': {
        const parts = splitLine(d, live[0]!, [o.x1Mm!, o.y1Mm!]);
        lines.push(`Split ${refs(o)} at ${f(o.x1Mm!)}, ${f(o.y1Mm!)}${parts.length > 1 ? ' into two lines' : ' (opened there)'}`);
        break;
      }
      case 'ungroup': {
        const chosen = d.entities.filter((e) => live.includes(e.id));
        if (chosen.some((e) => e.groupId) && !chosen.some((e) => wasTaken(e.id))) {
          ungroupPieces(d, live);
          lines.push(`Ungroup ${refs(o)}`);
          break;
        }
        const parts = new Map<string, Region[]>();
        for (const e of chosen.filter(mayBreak)) {
          const g = asRegions(e), key = shapeKey(g);
          // Looked up beforehand in a worker; a shape an earlier operation changed is done here.
          const all = found.has(key) ? found.get(key)! : g.length === 1 ? breakLines(g[0]!) : null;
          if (all && all.length > 1) parts.set(e.id, all);
        }
        if (!parts.size) throw new Error(`ungroup: no lines cross or meet in ${refs(o)}`);
        lines.push(`Ungroup ${refs(o)} into ${takeApart(d, live, parts).length} pieces`);
        break;
      }
      case 'group':
        putTogether(d, live);
        lines.push(`Group ${refs(o)}`);
        break;
      case 'join_lines': {
        if (!joinLines(d, live)) throw new Error('join_lines needs at least two open line pieces');
        lines.push(`Join ${refs(o)} into one line`);
        break;
      }
      case 'close_line': {
        if (!closeLines(d, live)) throw new Error(`close_line: ${refs(o)} cannot be closed`);
        lines.push(`Close ${refs(o)}`);
        break;
      }
      case 'make_solid': {
        const n = fillPieceHoles(d, live);
        if (!n) throw new Error(`make_solid: ${refs(o)} have no holes`);
        lines.push(`Make ${refs(o)} solid (${n} hole${n === 1 ? '' : 's'} filled)`);
        break;
      }
      case 'resize_design':
        resizeDesign(d, o.longestMm!);
        lines.push(`Resize the design to ${f(o.longestMm!)} mm on its longest side`);
        break;
      case 'thicken_thin': {
        const r = thickenThinPieces(d, live.length ? live : undefined);
        if (!r.changed.length) throw new Error('thicken_thin: nothing is thinner than the minimum, or nothing can grow without closing a gap');
        lines.push(`Thicken ${r.changed.length} thin piece${r.changed.length === 1 ? '' : 's'} to the minimum width${r.stillThin.length ? ` (${r.stillThin.length} still thin where a gap would close)` : ''}`);
        break;
      }
      case 'remove_thin': {
        const r = removeThinFromPieces(d, live.length ? live : undefined);
        if (!r.removedMm2) throw new Error('remove_thin: there are no parts too thin to print');
        lines.push(`Leave out ${f(r.removedMm2)} mm² too thin to print`);
        break;
      }
      case 'add_saved_shape': {
        const s = library.find((x) => x.name === o.savedShape);
        if (!s) throw new Error(`No saved shape named "${o.savedShape}"`);
        addPieces(d, s.regions, { name: s.name, origin: 'shape', heightMm: o.raisedMm ?? defaultRaisedMm, centre: [o.centerXMm!, o.centerYMm!], ...(o.widthMm ? { longestMm: o.widthMm } : {}) });
        lines.push(`Add your shape "${s.name}" at ${f(o.centerXMm!)}, ${f(o.centerYMm!)}${o.widthMm ? `, ${f(o.widthMm)} mm` : ''}`);
        break;
      }
      case 'add_text': {
        const cap = o.heightMm ?? studioDefaults.addPieceTextCapMm;
        const regions = texts.get(textKey(o.text!, cap));
        if (!regions) throw new Error('add_text: the lettering was not made');
        addPieces(d, regions, { name: `"${o.text!.trim()}"`, origin: 'text', heightMm: o.raisedMm ?? defaultRaisedMm, centre: [o.centerXMm!, o.centerYMm!] });
        lines.push(`Add the text "${o.text!.trim()}" (${f(cap)} mm letters) at ${f(o.centerXMm!)}, ${f(o.centerYMm!)}${o.raisedMm ? `, ${f(o.raisedMm)} mm high` : ''}`);
        break;
      }
      case 'add_shape': {
        const shape = o.shape!;
        const [w, h] = cookieShapeBox(shape, o.widthMm!);
        addPieces(d, cookieShape(shape, w, h), { name: COOKIE_SHAPES.find((s) => s.id === shape)!.label.toLowerCase(), origin: 'shape', heightMm: o.raisedMm ?? defaultRaisedMm, centre: [o.centerXMm!, o.centerYMm!], longestMm: o.widthMm! });
        lines.push(`Add a ${shape} ${f(o.widthMm!)} mm wide at ${f(o.centerXMm!)}, ${f(o.centerYMm!)}${o.raisedMm ? `, ${f(o.raisedMm)} mm high` : ''}`);
        break;
      }
    }
  }
  return { design: d, lines };
}

/**
 * Check a proposal and build it on a copy of the project. `commit` applies it to the real document
 * as one undo step, only if nothing changed meanwhile.
 */
export const textKey = (text: string, capMm: number) => `${capMm}|${text.trim()}`;

/** Makes lettering outlines at a capital height (the text worker in the app). */
export type MakeText = (text: string, capMm: number) => Promise<Region[]>;

/** Finds the lines in a shape (the worker of Ungroup in the app); null when there is nothing to take apart. */
export type FindLines = (shape: Region) => Promise<Region[] | null>;

export async function draftDesignEdit(store: DocumentStore, revision: number, stampId: string, input: unknown, library: readonly LibraryShape[] = [], makeText?: MakeText, findLines?: FindLines) {
  const check = () => {
    if (store.revision !== revision) throw new Error('Design changed. Request a new edit.');
  };
  check();
  const n = store.project.nodes[stampId] as StampNode | undefined;
  if (!n || n.kind !== 'stamp') throw new Error('Select a stamp');
  const base = designOf(n);
  const ops = parseDesignOps(base, input);
  // Lettering comes from the text worker first; the edit itself stays one synchronous step.
  const texts = new Map<string, Region[]>();
  for (const o of ops) if (o.op === 'add_text') {
    if (!makeText) throw new Error('add_text is not available here');
    const cap = o.heightMm ?? studioDefaults.addPieceTextCapMm, key = textKey(o.text!, cap);
    if (!texts.has(key)) texts.set(key, await makeText(o.text!.trim(), cap));
  }
  const found = new Map<string, Region[] | null>();
  if (findLines) for (const e of base.entities) if (mayBreak(e) && ops.some((o) => o.op === 'ungroup' && o.ids.includes(e.id))) {
    const g = asRegions(e);
    if (g.length === 1) found.set(shapeKey(g), await findLines(g[0]!));
  }
  check();
  const { design, lines } = applyDesignOps(base, ops, n.settings.detailMm, library, texts, found);
  const gen = designArtwork(design);
  const errors = gen.issues.filter((i) => i.severity === 'error');
  if (errors.length) throw new Error(errors.map((e) => e.message).join(' '));
  const apply = (target: DocumentStore) => {
    const issues = commands.setStampDesign(target, stampId, design, { label: `Assistant: ${lines[0]}${lines.length > 1 ? ` (+${lines.length - 1})` : ''}`, generated: { detail: gen.detail, silhouette: gen.silhouette, detailHeights: gen.detailHeights } });
    if (issues.length) throw new Error(issues.map((i) => i.message).join(' '));
  };
  const draft = new DocumentStore(store.project);
  apply(draft);
  return { project: draft.project, lines, ops, commit: () => { check(); apply(store); } };
}
