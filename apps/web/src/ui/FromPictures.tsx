/** Under the line sliders: that they start at what the last pictures were left at, and one press back to the usual (W-72a). */
import type { CookieDesign, StampNode } from '@charm-studio/document';
import { setLines } from '../state/lineMarks';
import type { LineChange } from '../state/designOps';
import { useStarts } from '../state/pictureLines';
import { useLengths } from '../state/units';
import { HelpMark } from './HelpMark';
import { useLineView } from './lineControls';

const same = (a: number, b: number) => Math.abs(a - b) < 1e-3;

export function FromPictures({ stamp, ids, design, locked }: { stamp: StampNode; ids: readonly string[]; design: CookieDesign; locked: boolean }) {
  const start = useStarts((s) => s[stamp.id]), view = useLineView(stamp, ids, design), L = useLengths();
  if (!start || !view) return null;
  // One that was changed since is the person's own.
  const width = start.width && view.widthMm !== null && same(view.widthMm, start.width.start) ? start.width : null;
  const smooth = start.smooth && same(view.smooth * 100, start.smooth.start) ? start.smooth : null;
  if (!width && !smooth) return null;
  const back: LineChange = { ...(width && { widthMm: width.usual }), ...(smooth && { smooth: smooth.usual / 100 }) };
  const usual = [width && `Line thickness ${L.seen(width.usual)}`, smooth && `Smooth lines ${smooth.usual} %`].filter(Boolean).join(', ');
  return (
    <p className="from-pictures" data-testid="from-pictures">
      <span>From your last {start.from} pictures <HelpMark what="From your last pictures">{`These lines start the way you left them before. The usual start is: ${usual}. You can see and forget what the app learned in Settings, under What I learned.`}</HelpMark></span>
      <button type="button" className="link-btn" disabled={locked} data-testid="usual-lines" onClick={() => void setLines(back)}>Back to usual</button>
    </p>
  );
}
