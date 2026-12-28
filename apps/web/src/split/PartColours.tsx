/** The colours of the parts after a cut, on the screen: the check box beside the cuts, and in the list what each part shows. */
import { Droplet } from 'lucide-react';
import { helpLines, HelpMark } from '../ui/HelpMark';
import { cleanShapes, setCleanColours, setOneColour, stopClean, useClean } from './cleanParts';
import { inOneColour } from './partColour';
import { partNamed, selectPart, useModel } from './model';

export function CleanColoursBox() {
  const coloured = useModel((s) => !!s.info?.coloured), on = useModel((s) => s.tidyColours.on), busy = useModel((s) => !!s.busy), several = useModel((s) => s.now.parts.length > 1), failed = useClean((c) => c.failed);
  if (!coloured) return null;
  return (
    <>
      <label className="check clean-colors">
        <input type="checkbox" checked={on} disabled={busy} data-testid="clean-colors" onChange={(e) => setCleanColours(e.target.checked)} /> Clean up colors after cutting{' '}
        <HelpMark name="What does cleaning up colors do?">{helpLines('Streaks that a part leaves behind take the color around them, and a part of one color gets that color all over.', 'Only the colors change, never the shape. You can switch it on and off at any time, also after cutting.', several && 'To make one part a single color, press the drop beside it in the list.', 'What stands out of a part is not painted over: it can be an earring, or a lash that the cut left behind. Then correct the cut, or press the drop.')}</HelpMark>
      </label>
      <LeftOn />
      {failed && several && <p className="hint" role="alert">The colors could not be cleaned up. The parts show as they were cut.</p>}
    </>
  );
}

/** Over the model while the colours are being cleaned: it takes some seconds on a large figure. */
export function CleanWorking() {
  return <span className="model-busy" data-testid="clean-working"><span className="spinner" aria-hidden="true" /> Cleaning colors… <button type="button" className="btn" data-testid="clean-stop" title="Show the parts as they were cut" onClick={stopClean}>Stop</button></span>;
}

/** What stands out of a part in the colour of the one beside it: an earring, or a lash the cut left. No paint, so it stays, and is named here for the cut to be corrected. */
function LeftOn() {
  const s = useModel(), { about, of } = useClean(), on = s.tidyColours.on && of === s.now && about ? s.now.parts.filter((p) => about[p.key]?.left.length && !inOneColour(s.tidyColours, p.key)) : [];
  if (!on.length) return null;
  return <p className="hint" data-testid="left-on">Kept, as it stands out in the color of a part beside it: {on.map((p, i) => <span key={p.key}>{i > 0 && ', '}<button type="button" className="link-btn" onClick={() => selectPart(p.key)}>{partNamed(s, p)}</button></span>)}.</p>;
}

const MOST = 5;
/** Small dots in the colours of a part, and what the cut left on it. */
export function PartDots({ of }: { of: string }) {
  const known = useClean((c) => c.about?.[of]), here = useModel((s) => useClean.getState().of === s.now), clean = useModel((s) => s.tidyColours.on), one = useModel((s) => inOneColour(s.tidyColours, of));
  if (!known || !here || !(clean || one) || !known.colours.length) return null;
  const list = one ? known.colours.slice(0, 1) : known.colours.slice(0, MOST), more = one ? 0 : known.colours.length - list.length, left = one ? 0 : known.left.length;
  const words = `${one || known.colours.length === 1 ? 'One color' : `${known.colours.length} colors`}${left ? `. ${left === 1 ? 'A piece' : `${left} pieces`} of another part ${left === 1 ? 'is' : 'are'} still on it` : ''}`;
  return <em className="part-dots" title={words} data-testid="part-dots">{list.map((c, i) => <b key={i} style={{ background: c.hex }} />)}{more > 0 && <>+{more}</>}<span className="sr-only">{words}</span></em>;
}

/** One click: the part in its main colour all over, and back. Only where there is a choice. */
export function OneColour({ of, name }: { of: string; name: string }) {
  const known = useClean((c) => c.about?.[of]), here = useModel((s) => useClean.getState().of === s.now), one = useModel((s) => inOneColour(s.tidyColours, of)), coloured = useModel((s) => !!s.info?.coloured), clean = useModel((s) => s.tidyColours.on), busy = useModel((s) => !!s.busy);
  if (!coloured || (!one && clean && !(known && here && known.colours.length > 1))) return null;
  return <button type="button" className={`icon-btn${one ? ' on' : ''}`} aria-pressed={one} disabled={busy} title={one ? 'Give it back its own colors' : 'One color'} aria-label={`One color for ${name}`} data-testid="one-color" onClick={() => setOneColour(of, !one)}><Droplet size={16} /></button>;
}
export { cleanShapes };
