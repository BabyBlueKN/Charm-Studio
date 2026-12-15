/**
 * The built-in cookie shape library: ready-made designs (outline plus detail lines) drawn new by
 * the image model in the house style and traced at build time (tools/library), shipped as SVG in
 * public/library. Picking one opens the picture import preview with that SVG (no tracing in the
 * browser); dragging one onto a stamp adds it as raised pieces.
 */
import index from '../library/index.json';

export interface LibraryShape { id: string; name: string; group: string; tags: string[]; widthMm: number; heightMm: number }
export interface LibraryGroup { id: string; name: string }

export const libraryGroups: readonly LibraryGroup[] = index.groups;
export const libraryShapes: readonly LibraryShape[] = index.shapes;
/** Drag data for a library shape: its id. */
export const ART_LIBRARY_MIME = 'application/x-charm-studio-library';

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
  const s = libraryShape(id);
  if (!s) throw new Error('That library shape is not available.');
  const r = await fetch(libraryUrl(id));
  if (!r.ok) throw new Error(`The ${s.name} shape could not be loaded.`);
  return new File([await r.blob()], `${s.name}.svg`, { type: 'image/svg+xml' });
}
