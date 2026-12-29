/** The outer edge of a picture that is still worked on: the first that can be seen of the cookie, before its lines. */
import type { Region } from '@charm-studio/contours';
import { regionPath, viewBox } from './picturePaths';

/** Points of an edge that are drawn: enough for the size of the page. */
const POINTS = 1500;

export function EarlyOutline({ outline }: { outline: Region[] }) {
  const { box } = viewBox(outline.flatMap((g) => g.outer), 0.04);
  return (
    <svg className="early-outline" viewBox={box} role="img" aria-label="The outline of your picture" data-testid="import-outline">
      <path d={regionPath(outline, POINTS)} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
