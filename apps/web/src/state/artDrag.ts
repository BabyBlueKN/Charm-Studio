/**
 * The artwork being dragged from the app's own palettes, so a view can draw it before it is dropped
 * (browsers hide a drag's data until the drop). `outlines` are closed loops in artwork mm, centred
 * on (0, 0), at the size the piece will have; empty when only known after the drop (a typed text, a
 * picture), in which case a view marks the point alone. Files dragged in from outside have no entry.
 */
import { cookieShape, cookieShapeBox, type CookieShape } from '@charm-studio/contours';
import { studioDefaults } from '@charm-studio/defaults';
import type { PrimitiveKind } from '@charm-studio/document';
import type { XY } from './artworkFrame';

export interface ArtDrag { label: string; outlines: XY[][]; /** A basic 3D shape instead of stamp artwork. */ primitive?: PrimitiveKind }

let current: ArtDrag | null = null;

export const artDrag = (): ArtDrag | null => current;
export function setArtDrag(d: ArtDrag | null): void { current = d; }

/** The drag of a palette shape at the size it is added with. */
export function shapeDrag(shape: CookieShape, label: string): ArtDrag {
  return { label, outlines: cookieShape(shape, ...cookieShapeBox(shape, studioDefaults.addPieceShapeMm)).flatMap((g) => [g.outer, ...g.holes].map((r) => r.map(([x, y]): XY => [x, y]))) };
}
