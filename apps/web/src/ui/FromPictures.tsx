/** Under the line sliders (W-72a): what the last pictures were left at is offered, for this picture or always; once it is used, that is said, with one press back to the usual. */
import { useState } from 'react';
import type { StampNode } from '@charm-studio/document';
import { setLines } from '../state/lineMarks';
import type { LineChange, LineView } from '../state/designOps';
import { takeOffer, useOffers, useStarts, type Start } from '../state/pictureLines';
import { useLengths } from '../state/units';
import { useFit } from './useFit';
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

/** What is offered for lines that still have the usual values; null for nothing. */
export function useOffer(stamp: StampNode, view: LineView | null): Start | null {
  const offer = useOffers((s) => s[stamp.id]);
  if (!offer || !view) return null;
  const width = offer.width && view.widthMm !== null && same(view.widthMm, offer.width.usual) ? offer.width : undefined;
  const smooth = offer.smooth && same(view.smooth * 100, offer.smooth.usual) ? offer.smooth : undefined;
  return width || smooth ? { from: offer.from, ...(width && { width }), ...(smooth && { smooth }) } : null;
}

export function LinesOffer({ stampId, offer, more, disabled }: { stampId: string; offer: Start; more: string | null; disabled: boolean }) {
  const { from, width, smooth } = offer, L = useLengths(), [busy, setBusy] = useState(false);
  const say = (word: string) => [width && L.seen(width.start), smooth && `${word}${smooth.start} %`].filter(Boolean).join(', '), what = say('smooth '), [line, step] = useFit<HTMLParagraphElement>(2, what);
  const take = (always: boolean) => { setBusy(true); void takeOffer(stampId, offer, always).finally(() => setBusy(false)); };
  const names = [width && `Line thickness ${L.seen(width.start)}`, smooth && `Smooth lines ${smooth.start} %`].filter(Boolean).join(' and ');
  return (
    <p ref={line} className="from-pictures" data-testid="lines-offer">
      <span>{/* What is offered is always there to read. */}{step < 1 ? `Suggested: ${what}` : step < 2 ? `${what}?` : `${say('')}?`} <HelpMark what="Suggested lines">{`From your last ${from} pictures the app offers: ${names}. Nothing changes until you press Use. Always also uses what you usually choose for every next picture, photo or drawing, without asking. ${more ? `${more} ` : ''}You can change that in Settings, under What I learned.`}</HelpMark></span>
      <span className="offer-ways">
        <button type="button" className="link-btn" disabled={disabled || busy} aria-label={`Use ${names}`} data-testid="use-lines" onClick={() => take(false)}>Use</button>
        <button type="button" className="link-btn" disabled={disabled || busy} aria-label={`Always use ${names}`} data-testid="always-lines" onClick={() => take(true)}>Always</button>
      </span>
    </p>
  );
}

export function FromPictures({ start: { from, width, smooth }, more, disabled }: { start: Start; /** What else there is to say about these lines. */ more: string | null; disabled: boolean }) {
  const L = useLengths(), [line, step] = useFit<HTMLParagraphElement>(2, String(from));
  const back: LineChange = { ...(width && { widthMm: width.usual }), ...(smooth && { smooth: smooth.usual / 100 }) };
  const usual = [width && `Line thickness ${L.seen(width.usual)}`, smooth && `Smooth lines ${smooth.usual} %`].filter(Boolean).join(', ');
  return (
    <p ref={line} className="from-pictures" data-testid="from-pictures">
      <span>{step < 1 ? `From your last ${from} pictures` : `From ${from} pictures`} <HelpMark what="From your last pictures">{`These lines are nearer to the ones you chose before. Without that they are: ${usual}. ${more ? `${more} ` : ''}You can see and forget what the app learned in Settings, under What I learned.`}</HelpMark></span>
      <button type="button" className="link-btn" disabled={disabled} data-testid="usual-lines" onClick={() => void setLines(back)}>{step < 2 ? 'Back to usual' : 'Usual'}</button>
    </p>
  );
}
