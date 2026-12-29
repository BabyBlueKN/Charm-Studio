/** The colours of the parts after a cut, on the screen: the check box beside the cuts, and in the list what each part shows. */
import { useState } from 'react';
import { Droplet } from 'lucide-react';
import { helpLines, HelpMark } from '../ui/HelpMark';
import { cleanPlace, cleanShapes, placesLeft, setCleanColours, setOneColour, stopClean, useClean } from './cleanParts';
import { inOneColour } from './partColour';
import { partNamed, selectPart, useModel, viewOfModel } from './model';

export function CleanColoursBox() {
  const coloured = useModel((s) => !!s.info?.coloured), on = useModel((s) => s.tidyColours.on), busy = useModel((s) => !!s.busy), several = useModel((s) => s.now.parts.length > 1), failed = useClean((c) => c.failed);
  if (!coloured) return null;
  return (
    <>
      <label className="check clean-colors">
        <input type="checkbox" checked={on} disabled={busy} data-testid="clean-colors" onChange={(e) => setCleanColours(e.target.checked)} /> Clean up colors after cutting{' '}
        <HelpMark name="What does cleaning up colors do?">{helpLines('Streaks that a part leaves behind take the color around them, and a part of one color gets that color all over.', 'Only the colors change, never the shape. You can switch it on and off at any time, also after cutting.', several && 'To make one part a single color, press the drop beside it in the list.', 'A larger place in the color of another part is kept and named: it can be an earring, or hair that the cut left behind. Click its name to see it, and “Clean this spot” when it does not belong there.')}</HelpMark>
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

const FEW = 4;
/** What the parts keep in the colour of another one: an earring, or a lash or hair the cut left. Each is named, shown on the model by a click on its name, and cleaned by its own button. */
function LeftOn() {
  const s = useModel(), { about, of } = useClean(), [all, setAll] = useState(false), left = placesLeft(s, about, of), shown = all ? left : left.slice(0, FEW);
  if (!left.length) return null;
  const show = (key: string, { at, way, areaMm2 }: (typeof left)[number]['place']): void => {
    selectPart(key);
    viewOfModel.view?.showSpot(key, at, way, Math.sqrt(areaMm2 / Math.PI));
  };
  return (
    <div className="left-on" data-testid="left-on">
      <p className="hint">Kept, in the color of another part:</p>
      <ul>
        {shown.map(({ key, place }) => {
          const name = partNamed(s, s.now.parts.find((p) => p.key === key)!);
          return (
            <li key={`${key} ${place.at.join()}`} data-testid="left-place">
              <b style={{ background: place.hex }} aria-hidden="true" />
              <button type="button" className="link-btn" title="Show this place on the model" onClick={() => show(key, place)}>{name}</button>
              <button type="button" className="btn" disabled={!!s.busy} title="This place takes the color around it" aria-label={`Clean this spot on ${name}`} data-testid="clean-spot" onClick={() => cleanPlace(place)}>Clean this spot</button>
            </li>
          );
        })}
      </ul>
      {left.length > FEW && <button type="button" className="link-btn" aria-expanded={all} data-testid="left-all" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${left.length}`}</button>}
    </div>
  );
}

const MOST = 5;
/** Small dots in the colours of a part, and what the cut left on it. */
export function PartDots({ of }: { of: string }) {
  const known = useClean((c) => c.about?.[of]), here = useModel((s) => useClean.getState().of === s.now), clean = useModel((s) => s.tidyColours.on), one = useModel((s) => inOneColour(s.tidyColours, of));
  if (!known || !here || !(clean || one) || !known.colours.length) return null;
  const list = one ? known.colours.slice(0, 1) : known.colours.slice(0, MOST), more = one ? 0 : known.colours.length - list.length, left = one ? 0 : known.left.length;
  const words = `${one || known.colours.length === 1 ? 'One color' : `${known.colours.length} colors`}${left ? `. ${left === 1 ? 'A place' : `${left} places`} in the color of another part` : ''}`;
  return <em className="part-dots" role="img" aria-label={words} title={words} data-more={more > 0 ? `+${more}` : undefined} data-testid="part-dots">{list.map((c, i) => <b key={i} style={{ background: c.hex }} />)}</em>;
}

/** One click: the part in its main colour all over, and back. Only where there is a choice. */
export function OneColour({ of, name }: { of: string; name: string }) {
  const known = useClean((c) => c.about?.[of]), here = useModel((s) => useClean.getState().of === s.now), one = useModel((s) => inOneColour(s.tidyColours, of)), coloured = useModel((s) => !!s.info?.coloured), clean = useModel((s) => s.tidyColours.on), busy = useModel((s) => !!s.busy);
  if (!coloured || (!one && clean && !(known && here && known.colours.length > 1))) return null;
  return <button type="button" className={`icon-btn${one ? ' on' : ''}`} aria-pressed={one} disabled={busy} title={one ? 'Give it back its own colors' : 'One color'} aria-label={`One color for ${name}`} data-testid="one-color" onClick={() => setOneColour(of, !one)}><Droplet size={16} /></button>;
}
export { cleanShapes };
