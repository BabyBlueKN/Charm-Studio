/** Under the line sliders: that they start at what the last pictures were left at, and one press back to the usual (W-72a). */
import type { StampNode } from '@charm-studio/document';
import { setLines } from '../state/lineMarks';
import type { LineChange, LineView } from '../state/designOps';
import { useStarts, type Start } from '../state/pictureLines';
import { useLengths } from '../state/units';
import { HelpMark } from './HelpMark';

const same = (a: number, b: number) => Math.abs(a - b) < 1e-3;

/** The learned values that these lines still have; null for none. One that was changed since is the person's own. */
export function useFromPictures(stamp: StampNode, view: LineView | null): Start | null {
  const start = useStarts((s) => s[stamp.id]);
  if (!start || !view) return null;
  const width = start.width && view.widthMm !== null && same(view.widthMm, start.width.start) ? start.width : undefined;
  const smooth = start.smooth && same(view.smooth * 100, start.smooth.start) ? start.smooth : undefined;
  return width || smooth ? { from: start.from, ...(width && { width }), ...(smooth && { smooth }) } : null;
}

export function FromPictures({ start: { from, width, smooth }, more, disabled }: { start: Start; /** What else there is to say about these lines. */ more: string | null; disabled: boolean }) {
  const L = useLengths();
  const back: LineChange = { ...(width && { widthMm: width.usual }), ...(smooth && { smooth: smooth.usual / 100 }) };
  const usual = [width && `Line thickness ${L.seen(width.usual)}`, smooth && `Smooth lines ${smooth.usual} %`].filter(Boolean).join(', ');
  return (
    <p className="from-pictures" data-testid="from-pictures">
      <span>From your last {from} pictures <HelpMark what="From your last pictures">{`These lines start nearer to the ones you chose before. The usual start is: ${usual}. ${more ? `${more} ` : ''}You can see and forget what the app learned in Settings, under What I learned.`}</HelpMark></span>
      <button type="button" className="link-btn" disabled={disabled} data-testid="usual-lines" onClick={() => void setLines(back)}>Back to usual</button>
    </p>
  );
}
