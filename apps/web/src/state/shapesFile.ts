/**
 * My shapes to one file and back, for another computer, and the card (picture) of a shape. Pure, so it
 * runs in a worker and in tests. A file is untrusted: every shape in it is read field by field, as a
 * project file is, its picture is drawn here from what was read, and nothing in it is run or loaded.
 */
import { fitBacking, type Region } from '@charm-studio/contours';
import { readSavedCookie, serializeProject, validateProfile, type Project, type StampNode } from '@charm-studio/document';
import { SHAPE_NAME_MAX, SHAPES_MAX, type NewShape, type ShapeCard } from '@charm-studio/persistence';
import { regionPath, viewBox } from '../ui/picturePaths';

export const SHAPES_FILE_FORMAT = 'charm-studio-shapes';
export const SHAPES_FILE_VERSION = 1;
export const SHAPES_FILE_MAX_BYTES = 128 * 1024 * 1024;

/** With the day it is where the person is. */
export const shapesFileName = (now: Date): string => `my-cookie-shapes-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}.json`;

/** A name as it is kept: one line, no more than fits; empty when nothing is left. */
export const cleanName = (name: string): string => name.replace(/[\s\p{Cc}]+/gu, ' ').trim().slice(0, SHAPE_NAME_MAX).replace(/[\uD800-\uDBFF]$/, '').trim();

function picture(outline: readonly Region[], detail: readonly Region[]): ShapeCard['picture'] {
  return { outline: regionPath(outline.map((g) => ({ outer: g.outer, holes: [] })) as Region[]), detail: regionPath(detail as Region[]), ...viewBox([...outline, ...detail].flatMap((g) => g.outer), 0.04) };
}

/** The cookie's edge: round the drawing, or the heart, circle… the stamp was given. */
function edge({ artwork, settings }: StampNode): Region[] {
  if (settings.backing.shape === 'auto') return artwork.silhouette;
  try {
    return fitBacking(artwork.silhouette, settings.backing).backing;
  } catch {
    return artwork.silhouette; // only the picture is plainer
  }
}

export const stampOf = (cookie: Project): StampNode => Object.values(cookie.nodes).find((n): n is StampNode => n.kind === 'stamp')!;

export function cookieShapeOf(cookie: Project, name: string, now: Date): NewShape {
  const stamp = stampOf(cookie);
  // Without the line breaks of a project file: every coordinate would be a line.
  return { name, kind: 'cookie', savedAt: now.toISOString(), picture: picture(edge(stamp), stamp.artwork.detail), text: JSON.stringify(JSON.parse(serializeProject(cookie))) };
}

export function piecesShapeOf(regions: readonly Region[], name: string, now: Date): NewShape {
  const only = regions.map(({ outer, holes }) => ({ outer, holes }));
  return { name, kind: 'pieces', savedAt: now.toISOString(), picture: picture(only, only), text: JSON.stringify(only) };
}

/** The file with these shapes. The drawings are JSON already and go in as they are. */
export function shapesFileText(shapes: readonly Pick<NewShape, 'name' | 'kind' | 'text'>[], now: Date): string {
  const head = JSON.stringify({ format: SHAPES_FILE_FORMAT, version: SHAPES_FILE_VERSION, savedAt: now.toISOString() });
  return `${head.slice(0, -1)},"shapes":[\n${shapes.map((s) => `{"name":${JSON.stringify(s.name)},"kind":"${s.kind}","drawing":${s.text}}`).join(',\n')}\n]}\n`;
}

const fields = (x: unknown): Record<string, unknown> | null => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : null);

/** The shapes in a file, and how many of them could not be read. Throws in plain words when it is no such file. */
export function readShapesFile(text: string, now: Date): { shapes: NewShape[]; skipped: number } {
  if (text.length > SHAPES_FILE_MAX_BYTES) throw new Error('This file is too big to be a file of cookie shapes.');
  const wrong = 'This is not a file of cookie shapes. Choose a file that was made with “Save all to a file” in My shapes.';
  let file: Record<string, unknown> | null;
  try {
    file = fields(JSON.parse(text.replace(/^\uFEFF/, '')));
  } catch {
    throw new Error(wrong);
  }
  if (file?.format !== SHAPES_FILE_FORMAT || !Array.isArray(file.shapes) || !Number.isInteger(file.version) || (file.version as number) < 1) throw new Error(wrong);
  if ((file.version as number) > SHAPES_FILE_VERSION) throw new Error('This file was made by a newer version of the app. Update the app on this computer first.');
  if (file.shapes.length > SHAPES_MAX) throw new Error(`This file has too many shapes in it. The most is ${SHAPES_MAX}.`);
  if (!file.shapes.length) throw new Error('There are no shapes in this file.');
  const shapes: NewShape[] = [];
  for (const raw of file.shapes) {
    try {
      shapes.push(readShape(fields(raw), now));
    } catch { /* counted below: the good ones still come in */ }
  }
  if (!shapes.length) throw new Error('The shapes in this file are damaged, so none could be read.');
  return { shapes, skipped: file.shapes.length - shapes.length };
}

/** One shape of a file, read field by field. Throws when it is none. */
export function readShape(s: Record<string, unknown> | null, now: Date): NewShape {
  const name = typeof s?.name === 'string' && s.name.length <= 1000 ? cleanName(s.name) : '';
  if (!s || !name) throw new Error('no name');
  if (s.kind === 'cookie') return cookieShapeOf(readSavedCookie(JSON.stringify(s.drawing)), name, now);
  if (s.kind !== 'pieces') throw new Error('unknown kind');
  const err = validateProfile(s.drawing, 1);
  if (err) throw new Error(err);
  return piecesShapeOf(s.drawing as Region[], name, now);
}
