import { commands, DocumentStore, type DesignEntity, type StampNode } from '@charm-studio/document';
import { designArtwork } from '@charm-studio/contours';
import { setPieceHeight } from './designOps';

export interface Look {
  name: string;
  depth: number;
  line?: number;
  shape?: number;
  words?: number;
  width?: number;
  margin?: number;
}

// Optional artistic choices in mm. Leave the current margin and direction alone.
export const builtins: readonly Look[] = [
  { name: 'Fine lines', depth: 1.5, width: 0.6 },
  { name: 'Bold and simple (for small hands)', depth: 3, width: 1.5 },
  { name: 'Words', depth: 2, width: 0.9 },
];

const key = 'charm-studio:picture-looks:v1';
const numberIn = (x: unknown, min: number, max: number) => typeof x === 'number' && x >= min && x <= max;
function valid(p: Look) {
  return typeof p?.name === 'string' && p.name.trim() === p.name && p.name.length > 0 && p.name.length <= 60
    && numberIn(p.depth, 0.1, 30)
    && [p.line, p.shape, p.words].every(x => x === undefined || numberIn(x, 0.1, 30))
    && (p.width === undefined || numberIn(p.width, Number.MIN_VALUE, 10000))
    && (p.margin === undefined || numberIn(p.margin, 0, 50))
    && Object.keys(p).every(k => ['name', 'depth', 'line', 'shape', 'words', 'width', 'margin'].includes(k));
}

function checked(list: Look[]) {
  const names = new Set(builtins.map(p => p.name.toLowerCase()));
  return list.filter(p => {
    if (!valid(p) || names.has(p.name.toLowerCase())) return false;
    names.add(p.name.toLowerCase());
    return true;
  });
}

export function readLooks(): Look[] {
  try {
    const list = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(list) ? checked(list) : [];
  } catch { return []; }
}

export function writeLooks(list: Look[]) {
  if (list.some(p => !valid(p))) throw new Error('Check the name and picture sizes.');
  if (checked(list).length !== list.length) throw new Error('That name is taken. Choose another name.');
  try { localStorage.setItem(key, JSON.stringify(list)); }
  catch { throw new Error('This browser could not save your presets. Check your storage settings.'); }
}

const kind = (e: DesignEntity) => e.kind === 'stroke' ? 'line' : e.text || e.source?.origin === 'text' ? 'words' : 'shape';

// One transferable value per kind, independent of piece IDs. First wins a tie.
function common(values: number[]) {
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: number | undefined, count = 0;
  for (const [v, n] of counts) if (n > count) { best = v; count = n; }
  return best;
}

export function captureLook(n: StampNode, name: string): Look {
  const d = n.artwork.design;
  const heights = new Map(d?.treatments.map(t => [t.id, t.heightMm]));
  const pieces = d?.entities.filter(e => !e.excluded) ?? [];
  const height = (e: DesignEntity) => heights.get(e.treatmentId)!;
  const look: Look = {
    name, depth: common(pieces.map(height)) ?? common(n.artwork.detailHeights ?? []) ?? n.settings.detailMm,
    margin: n.settings.backingClearanceMm,
  };
  for (const k of ['line', 'words', 'shape'] as const) {
    const value = common(pieces.filter(e => kind(e) === k).map(height));
    if (value !== undefined) look[k] = value;
  }
  const width = common(pieces.flatMap(e => e.kind === 'stroke' ? [e.widthMm] : []));
  if (width !== undefined) look.width = width;
  return look;
}

export function applyLook(store: DocumentStore, id: string, look: Look) {
  if (!valid(look)) throw new Error('Check the preset settings.');
  // Stage both existing commands against the same snapshot so locks and validation
  // run before a single change reaches history or the build queue.
  const stage = new DocumentStore(store.project);
  const n = stage.project.nodes[id];
  if (n?.kind !== 'stamp') throw new Error('Choose a stamp first.');
  const d = structuredClone(n.artwork.design);
  const depth = d ? look.depth : (n.artwork.text ? look.words : look.shape) ?? look.depth;
  commands.setStampSettings(stage, id, {
    // Mirroring belongs to each stamp's picture (words must read right on the cookie): a look never changes it.
    detailMm: depth,
    backingClearanceMm: look.margin ?? n.settings.backingClearanceMm,
  });
  if (d) {
    for (const k of ['line', 'words', 'shape'] as const) {
      const pieces = d.entities.filter(e => !e.locked && !e.excluded && kind(e) === k);
      if (pieces.length) setPieceHeight(d, pieces.map(e => e.id), look[k] ?? depth);
      for (const e of pieces) if (e.kind === 'stroke' && look.width !== undefined) e.widthMm = look.width;
    }
    const generated = designArtwork(d);
    const problem = generated.issues.find(i => i.severity === 'error') ?? commands.setStampDesign(stage, id, d, { generated })[0];
    if (problem) throw new Error(problem.message);
  }
  const next = stage.project.nodes[id] as StampNode;
  store.transact('Apply ' + look.name, draft => {
    const target = draft.nodes[id];
    if (target?.kind !== 'stamp') return;
    target.settings = next.settings;
    if (d) target.artwork = next.artwork;
    else if (target.artwork.detailHeights) target.artwork.detailHeights.fill(depth);
  });
}
