/**
 * The built-in cookie shape library: ready-made designs (outline plus detail lines) drawn new by
 * the image model in the house style and traced at build time (tools/library), shipped as SVG in
 * public/library. Picking one opens the picture import preview with that SVG (no tracing in the
 * browser); dragging one onto a stamp adds it as raised pieces.
 */
import { studioDefaults } from '@charm-studio/defaults';
import index from '../library/index.json';
import type { XY } from './artworkFrame';
import { shapeSvg } from './shapeLibrary';

export interface LibraryShape { id: string; name: string; group: string; tags: string[]; widthMm: number; heightMm: number }
export interface LibraryGroup { id: string; name: string }

export const libraryGroups: readonly LibraryGroup[] = index.groups;
export const libraryShapes: readonly LibraryShape[] = index.shapes;
/** The shapes the welcome screen shows first: a mix across the year and the groups, then the rest in list order. */
const FEATURED = ['bunny', 'pumpkin', 'christmas-tree', 'teddy-bear', 'butterfly', 'snowman', 'love-heart-arrow', 'dinosaur'];
export const featuredShapes: readonly LibraryShape[] = [
  ...FEATURED.flatMap((id) => libraryShapes.filter((s) => s.id === id)),
  ...libraryShapes.filter((s) => !FEATURED.includes(s.id)),
];
/** Drag data for a library shape: its id. */
export const ART_LIBRARY_MIME = 'application/x-charm-studio-library';

/** The id under which one of My shapes is dragged, carried and put on a stamp, just like a ready-made one. */
const MINE = 'my:';
export const mineId = (id: string): string => MINE + id;

export const libraryShape = (id: string): LibraryShape | undefined => libraryShapes.find((s) => s.id === id);
export const libraryUrl = (id: string): string => `${import.meta.env.BASE_URL}library/${encodeURIComponent(id)}.svg`;

/** Shapes in `group` (or all) whose name, group or tags contain every word of `query`. */
export function findShapes(query: string, group: string | null): LibraryShape[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const groupName = new Map(libraryGroups.map((g) => [g.id, g.name.toLowerCase()]));
  return libraryShapes.filter((s) => {
    if (group && s.group !== group) return false;
    const hay = [s.name.toLowerCase(), groupName.get(s.group) ?? '', ...s.tags].join(' ');
    return words.every((w) => hay.includes(w));
  });
}

/** The shape as an SVG file, as if the user had picked it from disk. */
export async function libraryFile(id: string): Promise<File> {
  if (id.startsWith(MINE)) {
    const { name, svg } = await shapeSvg(id.slice(MINE.length));
    return new File([svg], `${name}.svg`, { type: 'image/svg+xml' });
  }
  const s = libraryShape(id);
  if (!s) throw new Error('That shape is not in the library any more. Choose another one.');
  const r = await fetch(libraryUrl(id));
  if (!r.ok) throw new Error(`The ${s.name} shape did not load. Please try again.`);
  return new File([await r.blob()], `${s.name}.svg`, { type: 'image/svg+xml' });
}

/**
 * The closed loops of a shipped library SVG (straight `M`/`L` paths, as tools/library writes them),
 * centred, y up, at the size a shape has when it is dropped on a stamp. For the drop preview only.
 */
export function libraryLoops(svg: string): XY[][] {
  const box = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  if (!box) return [];
  const w = Number(box[1]), h = Number(box[2]), k = studioDefaults.addPiecePictureMm / Math.max(w, h);
  const loops: XY[][] = [];
  for (const d of svg.matchAll(/ d="([^"]+)"/g))
    for (const ring of d[1]!.split('M').slice(1))
      loops.push(ring.replace('Z', '').split('L').map((q): XY => { const [x, y] = q.trim().split(/[ ,]+/).map(Number) as [number, number]; return [(x - w / 2) * k, (h / 2 - y) * k]; }));
  return loops;
}

const loopCache = new Map<string, XY[][]>();
/** The preview loops already loaded for a shape, if any. */
export const loadedLoops = (id: string): XY[][] | undefined => loopCache.get(id);
/** Load a shape's preview loops (pointing at it starts this, so they are ready when a drag starts). */
export async function loadLoops(id: string): Promise<XY[][]> {
  const have = loopCache.get(id);
  if (have) return have;
  try {
    const mine = id.startsWith(MINE);
    const r = mine ? null : await fetch(libraryUrl(id));
    const loops = mine ? libraryLoops((await shapeSvg(id.slice(MINE.length))).svg) : r?.ok ? libraryLoops(await r.text()) : [];
    if (loops.length) loopCache.set(id, loops);
    return loops;
  } catch {
    return []; // Only the ghost is missing; the drop itself reports a load error.
  }
}
