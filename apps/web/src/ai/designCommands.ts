/**
 * Structured design edits for the assistant (cookie directive §6): the model proposes operations on
 * the stamp's artwork pieces, which run through the same pure operations as the manual editor
 * (state/designOps.ts). The result is previewed in the kernel and applied as one undo step.
 *
 * Pieces are named p1, p2, … in the order the pieces panel lists them, so a proposal never has to
 * copy internal ids. Coordinates are artwork millimetres on the readable impression, X right, Y up.
 */
import { cookieShape, cookieShapeBox, designArtwork, COOKIE_SHAPES, type CookieShape } from '@charm-studio/contours';
import { contourDefaults, studioDefaults } from '@charm-studio/defaults';
import { DESIGN_MAX_OPS, DESIGN_OPS as OPS, DESIGN_SHAPES, type DesignOp, type DesignOpName } from './designContract';
import { commands, DocumentStore, type CookieDesign, type Project, type StampNode } from '@charm-studio/document';
import { addPieces, deletePieces, designBounds, duplicatePieces, fillPieceHoles, piecesBounds, placePieces, resizeDesign, setPieceHeight } from '../state/designOps';

const MAX_OPS = DESIGN_MAX_OPS;
const SHAPES = DESIGN_SHAPES as readonly CookieShape[];

const r2 = (v: number) => Math.round(v * 100) / 100;

/** What the model sees: every piece, the selection, the design size and the standard. */
export function designContext(p: Project, stampId: string, selected: readonly string[] = []) {
  const n = p.nodes[stampId];
  if (!n || n.kind !== 'stamp' || !n.artwork.design) throw new Error('Select a stamp whose pieces are editable');
  const d = n.artwork.design;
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
    };
  });
  const b = designBounds(d);
  return {
    kind: 'design' as const,
    stamp: n.name,
    mode: n.settings.mode,
    designSize: b ? [r2(b.max[0] - b.min[0]), r2(b.max[1] - b.min[1])] : null,
    standard: { name: n.settings.standard, minFeatureWidthMm: contourDefaults.minFeatureWidthMm, minGapMm: contourDefaults.minGapMm, defaultRaisedMm: n.settings.detailMm, newShapeMm: studioDefaults.addPieceShapeMm },
    pieces,
  };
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
      shape: o.shape === null || o.shape === undefined ? null : SHAPES.includes(o.shape as CookieShape) ? (o.shape as CookieShape) : (() => { throw new Error(`Unknown shape ${String(o.shape)}`); })(),
    };
    const needsPieces = !['resize_design', 'add_shape'].includes(op.op);
    if (needsPieces && !ids.length) throw new Error(`${op.op} needs pieces`);
    if (op.op === 'set_height' && !(op.raisedMm! > 0)) throw new Error('set_height needs raisedMm above 0');
    if ((op.op === 'move' || op.op === 'duplicate') && op.dxMm === null && op.dyMm === null) throw new Error(`${op.op} needs dxMm or dyMm`);
    if (op.op === 'resize_design' && !(op.longestMm! > 0)) throw new Error('resize_design needs longestMm above 0');
    if (op.op === 'add_shape' && (!op.shape || op.centerXMm === null || op.centerYMm === null || !(op.widthMm! > 0))) throw new Error('add_shape needs shape, centre and widthMm');
    if (op.widthMm !== null && !(op.widthMm > 0)) throw new Error('widthMm must be above 0');
    if (op.heightMm !== null && !(op.heightMm > 0)) throw new Error('heightMm must be above 0');
    return op;
  });
}

const f = (v: number) => String(Math.round(v * 100) / 100);

/** Apply parsed operations to a copy of the design. Returns the new design and one line per operation. */
export function applyDesignOps(design: CookieDesign, ops: readonly (DesignOp & { ids: string[] })[], defaultRaisedMm: number): { design: CookieDesign; lines: string[] } {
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
export function draftDesignEdit(store: DocumentStore, revision: number, stampId: string, input: unknown) {
  const check = () => {
    if (store.revision !== revision) throw new Error('Design changed. Request a new edit.');
  };
  check();
  const n = store.project.nodes[stampId] as StampNode | undefined;
  if (!n || n.kind !== 'stamp' || !n.artwork.design) throw new Error('Select a stamp whose pieces are editable');
  const ops = parseDesignOps(n.artwork.design, input);
  const { design, lines } = applyDesignOps(n.artwork.design, ops, n.settings.detailMm);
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
