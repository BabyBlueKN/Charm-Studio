/** All plates beside each other from above, with what each takes. A part is dragged from one to another, or moved with the arrow keys (W-83 e). */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type DOMAttributes, type KeyboardEvent } from 'react';
import { allPlatesDefaults } from '@charm-studio/defaults';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { useFinger } from '../ui/Tap';
import { costGrams, costTime } from './costs';
import { acrossAll, plateFromAbove, spotOf, type PlatePart, type PlateTakes, type PlatesShown, type PrintPlate, type Spot } from './plates';
import type { ByHand } from './PrintTab';

/** A part that is dragged from a picture: its id on the plates. */
export const PICTURE_MIME = 'application/x-charm-studio-plate-part';

export const takesWords = (t: PlateTakes): string => `${costTime(t)}, ${costGrams(t).replace('≈ ', '')}`;

/** Parts from above, as wide as their spot. */
function FromAbove({ parts, spot, pxPerMm }: { parts: readonly Pick<PlatePart, 'shape' | 'tint' | 'at'>[]; spot: Spot; pxPerMm: number }) {
  const canvas = useRef<HTMLCanvasElement>(null), { x, y, w, d } = spot;
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const { w: across, h, pixels } = plateFromAbove(parts.map((p) => ({ ...p, at: [p.at[0] - x, p.at[1] - y, p.at[2]] })), w, d, Math.max(1, Math.round(w * pxPerMm)));
    c.width = across;
    c.height = h;
    c.getContext('2d')?.putImageData(new ImageData(pixels, across, h), 0, 0);
  }, [parts, x, y, w, d, pxPerMm]);
  return <canvas ref={canvas} aria-hidden />;
}

/** What takes a part that is dropped there. */
type Taking = Pick<DOMAttributes<HTMLElement>, 'onDragOver' | 'onDragLeave' | 'onDrop'>;
function PlateCard({ shown, plate, index, last, mm, takes, hand, onto, taking, onOpen, onMove }: { shown: PlatesShown; plate: PrintPlate; index: number; /** How many plates there are. */ last: number; /** How much of a plate each picture shows. */ mm: number; takes: PlateTakes | null; hand: ByHand; onto: boolean; taking: Taking; onOpen: () => void; onMove: (part: PlatePart, to: number) => void }) {
  const { widthMm, depthMm } = plate.size ?? shown, whole = useMemo((): Spot => ({ x: 0, y: 0, w: mm, d: mm }), [mm]), pxPerMm = allPlatesDefaults.picturePx / mm, colours = plate.colours ?? [];
  // The smaller one is on top, so that one in the opening of another can be reached.
  const spots = useMemo(() => plate.parts.map((part) => ({ part, one: [part], spot: spotOf(part) })).sort((a, b) => b.spot.w * b.spot.d - a.spot.w * a.spot.d), [plate.parts]);
  const beside = useMemo(() => [...plate.feet ?? [], ...plate.pieces ?? [], ...plate.posts ?? []], [plate.feet, plate.pieces, plate.posts]);
  /** Where a spot is in the picture, in hundredths of it. */
  const at = ({ x, y, w, d }: Spot): Record<'left' | 'top' | 'width' | 'height', string> => { const of = (v: number): string => `${(100 * v) / mm}%`; return { left: of(mm / 2 + x - w / 2), top: of(mm / 2 - y - d / 2), width: of(w), height: of(d) }; };
  const keys = (e: KeyboardEvent, part: PlatePart): void => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); hand.choose(part.id); return; }
    const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const to = index + by;
    // Alone on the last plate: a new one would be the same.
    if (!hand.disabled && hand.movable(part.id) && to >= 0 && (to < last || plate.parts.length > 1)) onMove(part, to);
  };
  return (
    <li className={`all-plate${onto ? ' onto' : ''}`} data-testid="all-plate" {...taking}>
      <div className="all-plate-picture">
        {mm > Math.min(widthMm, depthMm) && <span className="all-plate-edge" style={at({ x: 0, y: 0, w: widthMm, d: depthMm })} />}
        {beside.length > 0 && <FromAbove parts={beside} spot={whole} pxPerMm={pxPerMm} />}
        {spots.map(({ part, one, spot }) => {
          const free = hand.movable(part.id);
          return (
            <span key={part.id} role="button" tabIndex={0} aria-pressed={hand.picked(part.id)} aria-label={`${part.name}, on ${plate.name}`} aria-describedby={free ? 'all-plates-keys' : 'all-plates-own'} title={part.name} draggable={free && !hand.disabled} data-part={part.id} data-free={free} data-testid="plate-part" className="plate-part" style={at(spot)}
              onClick={() => hand.choose(part.id)} onKeyDown={(e) => keys(e, part)} onDragStart={(e) => { e.dataTransfer.setData(PICTURE_MIME, part.id); e.dataTransfer.effectAllowed = 'move'; }}>
              <FromAbove parts={one} spot={spot} pxPerMm={pxPerMm} />
            </span>
          );
        })}
      </div>
      <div className="all-plate-said">
        <button type="button" className="link-btn" title={`Show ${plate.name} alone`} data-testid="all-plate-open" onClick={onOpen}>{plate.name}</button>
        <span className="print-dots" role="img" aria-label={`${colours.length} ${colours.length === 1 ? 'colour' : 'colours'}`}>{colours.map((h, k) => <i key={k} style={{ background: h }} />)}</span>
        {hand.held(index) && <span className="all-plate-held">held</span>}
        <span className="all-plate-takes" data-testid="all-plate-takes">{takes ? takesWords(takes) : '…'}</span>
      </div>
    </li>
  );
}

/** `takes`: of each plate; null while it is not known. */
export function AllPlates({ shown, takes, hand, onto, taking, onOpen }: { shown: PlatesShown; takes: readonly (PlateTakes | null)[]; hand: ByHand; /** The plate a part is held over. */ onto: number | null; /** For each plate, and for a new one after them. */ taking: (plate: number) => Taking; onOpen: (key: string) => void }) {
  const finger = useFinger(), { plates } = shown, last = plates.length, mm = useMemo(() => acrossAll(shown, allPlatesDefaults), [shown]), [said, setSaid] = useState('');
  const host = useRef<HTMLDivElement>(null), follow = useRef<string | null>(null);
  const move = (part: PlatePart, to: number): void => { follow.current = part.id; setSaid(`${part.name} goes to ${plates[to]?.name ?? 'a new plate'}.`); hand.to(part.id, to); };
  // It is drawn anew on its other plate: the keys stay with it.
  // The plates may be drawn more than once until that is done, so this holds until the person goes on to something else.
  useLayoutEffect(() => {
    const id = follow.current, at = document.activeElement;
    if (id === null) return;
    if (at && at !== document.body && !(at instanceof HTMLElement && at.dataset.part === id)) follow.current = null;
    else [...host.current?.querySelectorAll<HTMLElement>('.plate-part') ?? []].find((e) => e.dataset.part === id)?.focus({ preventScroll: true });
  }, [shown]);
  return (
    <div className="all-plates" ref={host} data-testid="all-plates" data-busy={hand.disabled}>
      <div className="all-plates-top"><p id="all-plates-keys">{finger ? 'Hold a part, then drag it to another plate.' : 'Drag a part to another plate.'}</p>
        <HelpMark name="How do I move parts here?" testId="all-plates-help">{helpLines(...hand.help ?? ['Drag a part from one picture to another, or to “New plate”. The others stay where they are.', 'With the keyboard: Tab goes to a part, the arrow keys move it to the plate before or after.', 'Click a part to choose it in the list, where its other settings are.', 'A part in several colours gets its place by itself.', 'All pictures have the same scale. ≈ is an estimate made here, not by the slicer.'])}</HelpMark></div>
      <span id="all-plates-own" hidden>It prints in several colours, so it gets its place by itself.</span>
      <p className="sr-only" role="status">{said}</p>
      <ul>
        {plates.map((p, k) => <PlateCard key={p.key} shown={shown} plate={p} index={k} last={last} mm={mm} takes={takes[k] ?? null} hand={hand} onto={onto === k} taking={taking(k)} onOpen={() => onOpen(p.key)} onMove={move} />)}
        <li className={`all-plate all-plate-new${onto === last ? ' onto' : ''}`} data-testid="all-plate-new" {...taking(last)}>New plate</li>
      </ul>
    </div>
  );
}
