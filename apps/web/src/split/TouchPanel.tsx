/** Touch up colours (CX-66), beside the model: a click or a brush gives a place the colour around it. */
import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { Bandage, Brush, MousePointerClick, MoveRight, PaintBucket, Search, Undo2 } from 'lucide-react';
import { splitterDefaults } from '@charm-studio/defaults';
import type { SmallPicture } from '@charm-studio/mesh';
import type { PartsView } from '@charm-studio/render';
import { HelpMark } from '../ui/HelpMark';
import { NumberField } from '../ui/NumberField';
import { KeptLine } from './KeptLine';
import { useModel } from './model';
import { modelBefore, showBefore, useReady } from './ready';
import { Either } from './ToolFrame';
import { findStrays, healStray, leaveStray, leaveTouch, openTouch, putAllBack, setTouch, showStray, useTouch, type StrayPatch } from './touch';
import { Tap } from '../ui/Tap';

let back = false;
/** The button in Prepare that opens it; the keyboard comes back to it. */
export function TouchStart() {
  const busy = useModel((s) => !!s.busy), button = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (back && (!document.activeElement || document.activeElement === document.body)) button.current?.focus(); back = false; }, []);
  return <div className="simple-line"><button type="button" className="btn btn-main" ref={button} disabled={busy} data-testid="touch-start" onClick={openTouch}><Bandage aria-hidden /> Touch up colours</button><HelpMark what="Touch up colours">For a wrong colour on the model, such as a yellow patch on brown hair. Click it, and it takes the colour around it. The shape stays.</HelpMark></div>;
}

/** A small picture that the worker drew. */
function Picture({ of }: { of: SmallPicture }) {
  const at = useRef<HTMLCanvasElement>(null);
  useEffect(() => { at.current?.getContext('2d')?.putImageData(new ImageData(of.data, of.width, of.height), 0, 0); }, [of]);
  return <canvas ref={at} width={of.width} height={of.height} aria-hidden />;
}
/** What a kind of place is called, and what its buttons do. */
const SAYS = {
  part: { show: (n: number) => `Show part ${n}, which would be one colour: before and after`, after: 'One colour', go: 'Make it one colour', name: (n: number) => `Make part ${n} one colour`, leave: (n: number) => `Leave place ${n} as it is` },
  small: { show: (n: number) => `Show small spot ${n}: before and after`, after: 'Without it', go: 'Clean it away', name: (n: number) => `Clean small spot ${n} away`, leave: (n: number) => `Keep small spot ${n}` },
  shadow: { show: (n: number) => `Show dark line ${n}: before and after`, after: 'Without it', go: 'It is shadow', name: (n: number) => `Dark line ${n} is shadow: clean it away`, leave: (n: number) => `Leave dark line ${n} as it is` },
  taken: { show: (n: number) => `Show shadow ${n}: now, and put back`, after: 'Put back', go: 'Put it back', name: (n: number) => `Put shadow ${n} back`, leave: () => '' },
};
/** One place: what it is, what puts it right, and leaving it. `i`: its place in the whole list, `n`: the number it is called by. */
function Place({ s, i, n, onDone }: { s: StrayPatch; i: number; n: number; onDone: () => void }) {
  const { waiting, shown } = useTouch(), on = shown?.at === s.at, says = SAYS[s.is ?? 'part'];
  return (
    <li className={s.part && 'stray-part'}>
      {s.part ? <button type="button" className={on ? 'btn stray-show on' : 'btn stray-show'} aria-pressed={on} aria-label={says.show(n)} data-testid="stray-show" onClick={() => showStray(i)}><figure><Picture of={s.part.before} /><figcaption>Now</figcaption></figure><MoveRight aria-hidden /><figure><Picture of={s.part.after} /><figcaption>{says.after}</figcaption></figure></button> : <button type="button" className={on ? 'btn stray-show on' : 'btn stray-show'} aria-pressed={on} aria-label={`Show place ${n}`} data-testid="stray-show" onClick={() => showStray(i)}><i style={{ background: s.hex }} aria-hidden /><MoveRight aria-hidden /><i style={{ background: s.to }} aria-hidden /> Place {n}</button>}
      <button type="button" className="btn" disabled={waiting > 0} aria-label={s.part ? says.name(n) : `Fix place ${n}`} data-testid="stray-fix" onClick={() => { onDone(); healStray(i); }}>{s.is === 'taken' ? <Undo2 aria-hidden /> : <Bandage aria-hidden />} {s.part ? says.go : 'Fix'}</button>
      {s.is !== 'taken' && <button type="button" className="btn" disabled={waiting > 0} title="Leave it as it is" aria-label={says.leave(n)} data-testid="stray-leave" onClick={() => { onDone(); leaveStray(i); }}>{s.is === 'small' ? 'Keep' : 'Leave'}</button>}
    </li>
  );
}
/** Places whose colour looks wrong: named worst first, looked at one by one, and each put right only when it is asked for. */
function Strays() {
  const says = useRef<HTMLParagraphElement>(null), looked = useRef(false), { strays, finding, waiting, since } = useTouch(), done = (): void => { looked.current = true; };
  const help = <HelpMark name="What are wrong places?">Small patches and streaks that have the colour of something else, such as yellow on brown hair or a dress that runs onto the arm. The worst come first. Click one to see it on the model. The two dots show its colour now and the colour Fix gives it. This is a guess: a painted detail can be named too, and a wrong place can be missed. So nothing changes until you press Fix, and Undo takes it back. Fix changes just the skin that is lit up. A small part with patches of other colours on it, such as a shoe, is shown twice: as it is, and all in the colour it mostly has. Leave keeps a place as it is and takes it off the list, also when the model is opened again. If you leave a small part, the single patches on it are left too.</HelpMark>;
  // The button goes when the list comes, and a line when it is fixed: the keyboard goes on from what was found.
  useEffect(() => { if (strays && looked.current && (!document.activeElement || document.activeElement === document.body)) says.current?.focus(); if (strays && !waiting) looked.current = false; }, [strays, waiting]);
  if (!strays) return <div className="simple-line"><button type="button" className="btn btn-main" disabled={finding || waiting > 0} data-testid="stray-find" onClick={() => { looked.current = true; void findStrays(); }}><Search aria-hidden /> {finding ? 'Looking…' : 'Find wrong colours'}</button>{help}</div>;
  const all = strays.map((s, i) => ({ s, i })), wrong = all.filter(({ s }) => !s.is), small = all.filter(({ s }) => s.is === 'small'), dark = all.filter(({ s }) => s.is === 'shadow'), taken = all.filter(({ s }) => s.is === 'taken'), n = wrong.length, list = (of: typeof all) => <ul>{of.map(({ s, i }, k) => <Place key={s.at.join()} s={s} i={i} n={k + 1} onDone={done} />)}</ul>;
  return (
    <div className="strays" role="group" aria-label="Places whose colour looks wrong" data-testid="strays">
      <p className="hint" role="status" tabIndex={-1} ref={says} data-testid="stray-says">{n ? `${n} ${n === 1 ? 'place looks' : 'places look'} wrong` : 'No colour looks wrong.'} {help}</p>
      {n > 0 && list(wrong)}
      {small.length > 0 && <div role="group" aria-label="Small spots that were kept" data-testid="stray-small"><h4>{small.length === 1 ? '1 small spot' : `${small.length} small spots`} <HelpMark name="What are small spots?">Spots of less than half a square mm, or thinner than a printed line, the largest first. They can be meant, as a button, an eye or a thin stripe, or be a mistake in the colours of the model. The program cannot tell, so it keeps them. If one is wrong, clean it away: it takes the colour around it, and Undo brings it back. Pairs, such as two eyes, are not listed. When some are done, Look again shows the next ones.</HelpMark></h4>{list(small)}</div>}
      {dark.length > 0 && <div role="group" aria-label="Dark lines in folds" data-testid="stray-dark"><h4>{dark.length === 1 ? '1 dark line in a fold' : `${dark.length} dark lines in folds`} <HelpMark name="Is it shadow or paint?">AI models have light and shade painted on. A dark line in a fold can be such a shadow, or it can be meant, as a belt, a seam or a button. The program cannot tell, so it changes nothing here. If it is shadow, it takes the colour around it.</HelpMark></h4>{list(dark)}</div>}
      {taken.length > 0 && <div role="group" aria-label="Shadows cleaned away" data-testid="stray-taken"><h4>{taken.length === 1 ? '1 shadow cleaned away' : `${taken.length} shadows cleaned away`} <HelpMark name="What was cleaned away?">Soft dark lines in folds, which Fix colours gave the colour around them. If one was meant, put it back. Undo takes that back again.</HelpMark></h4>
        {taken.length > 1 && <button type="button" className="btn btn-main" disabled={waiting > 0} data-testid="stray-all-back" onClick={() => { done(); putAllBack(); }}><Undo2 aria-hidden /> Put all back</button>}{list(taken)}</div>}
      {since && <button type="button" className="btn btn-main" disabled={finding || waiting > 0} data-testid="stray-again" onClick={() => { looked.current = true; void findStrays(); }}><Search aria-hidden /> Look again</button>}
    </div>
  );
}

/** The colours of the model to choose from, the first being the one it finds by itself. */
function Colours({ value, name, onPick, auto, testId }: { value: number | null; name: string; onPick: (triangle: number | null) => void; auto: ReactNode; testId: string }) {
  const colours = useTouch((t) => t.colours), row = useRef<HTMLDivElement>(null), all = [null, ...(colours ?? [])];
  const pick = (i: number): void => { onPick(all[i]?.triangle ?? null); row.current?.querySelectorAll('button')[i]?.focus(); };
  return (
    <div className="touch-colours" role="radiogroup" aria-label={name} ref={row} onKeyDown={(e) => {
      const at = all.findIndex((c) => (c?.triangle ?? null) === value), step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      pick((at + step + all.length) % all.length);
    }}>
      {all.map((c, i) => { const on = (c?.triangle ?? null) === value; return c
        ? <button key={c.triangle} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} aria-label={`Colour ${i} of the model, ${c.hex}`} title="Give it this colour" className={on ? 'touch-colour on' : 'touch-colour'} data-testid={`${testId}-colour`} onClick={() => pick(i)}><i style={{ background: c.hex }} /></button>
        : <button key="round" type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} className={on ? 'btn touch-round on' : 'btn touch-round'} data-testid={`${testId}-round`} onClick={() => pick(0)}>{auto}</button>; })}
    </div>
  );
}

export function TouchPanel() {
  const t = useTouch(), s = useModel(), was = useReady((r) => r.was), before = modelBefore(s), { brushRangeMm: [min, max], brushStepMm } = splitterDefaults.heal, { depthsMm, usual } = splitterDefaults.fill, two = t.way === 'fill' && t.turns;
  return (
    <>
      <Either label="How to choose the place" value={t.way} testId="touch-way" onChoose={(way) => setTouch({ way })} of={[{ value: 'click', name: 'Patch', title: 'Click a wrong patch', icon: <MousePointerClick aria-hidden /> }, { value: 'brush', name: 'Brush', title: 'Brush over the wrong colour', icon: <Brush aria-hidden /> }, { value: 'fill', name: 'Stripe', title: 'Fill a stripe or plate up to its grooves', icon: <PaintBucket aria-hidden /> }]} />
      {t.way === 'brush' && <NumberField label="Brush size" value={t.brushMm} min={min} max={max} step={brushStepMm} slider={[min, max]} testId="touch-size" onSlide={(brushMm) => setTouch({ brushMm })} onCommit={(brushMm) => setTouch({ brushMm })} />}
      {t.way === 'brush' && <label className="check"><input type="checkbox" checked={t.stays} data-testid="touch-stays" onChange={(e) => setTouch({ stays: e.target.checked })} /> Stay inside the lines</label>}
      {t.way === 'fill' && (
        <label className="touch-area"><span>Area</span><small aria-hidden>Smaller</small>
          <input type="range" className="cut-slider" min={0} max={depthsMm.length - 1} step={1} value={t.size} aria-label="How large the area is" aria-valuetext={t.size === usual ? 'As usual' : t.size < usual ? 'Smaller' : `Larger, ${t.size - usual}`} data-testid="touch-area" onChange={(e) => setTouch({ size: Number(e.target.value) })} />
          <small aria-hidden>Larger</small></label>
      )}
      {t.way === 'fill' && <label className="check"><input type="checkbox" checked={t.turns} data-testid="touch-turns" onChange={(e) => setTouch({ turns: e.target.checked })} /> All stripes, two colours by turns</label>}
      {two && <span className="touch-which"><Tap>The stripe you click</Tap></span>}
      <Colours value={t.to} name={two ? 'The stripe you click' : 'New colour'} onPick={(to) => setTouch({ to })} auto={t.way === 'fill' ? <><PaintBucket aria-hidden /> Its main colour</> : <><Bandage aria-hidden /> Colour around it</>} testId="touch" />
      {two && <><span className="touch-which">The stripe beside it</span><Colours value={t.second} name="The stripe beside it" onPick={(second) => setTouch({ second })} auto={<><PaintBucket aria-hidden /> Its main colour</>} testId="touch-second" /></>}
      <p className="hint" role="status" data-testid="touch-says"><Tap>
        {t.problem ?? (t.waiting ? (t.leaving ? `Changing the colour, ${t.waiting} to go. Then this closes.` : 'Changing the colour…') : t.looking ? 'Looking for the grooves…' : t.way === 'brush' ? 'Brush over the wrong colour.' : two ? 'Choose both colours, then click one stripe.' : t.way === 'fill' ? 'Choose a colour, then click a stripe.' : 'Click the wrong colour.')}{' '}
        <HelpMark name="How do I use it?">{t.way === 'brush' ? 'Drag over the wrong colour. Stay inside the lines keeps it on the ribbon, strand or fold you brush along, however wide the brush is. To turn the model, drag beside it, with the right mouse button, or with two fingers. By keyboard: turn it with the arrow keys and press Enter.' : t.way === 'fill' ? 'A click fills one stripe, fold or plate, up to the grooves around it, whatever is painted there. What it would fill lights up. For a sleeve with stripes all around, turn on All stripes, two colours by turns: one click then does them all. If that is too much or too little, move the slider; the brush does the rest. By keyboard: turn the model with the arrow keys until the place is in the middle and press Enter.' : 'What a click takes lights up. Its smudged edge goes with it. By keyboard: turn the model with the arrow keys until the place is in the middle and press Enter.'} Undo takes back one place at a time.</HelpMark>
      </Tap></p>
      <KeptLine />
      {t.way === 'click' && <Strays />}
      {before && (
        <div className="ready-both" role="group" aria-label="Before and after">
          <button type="button" aria-pressed={was} className={was ? 'btn on' : 'btn'} data-testid="touch-before" onClick={() => showBefore(true)}>Before</button>
          <button type="button" aria-pressed={!was} className={was ? 'btn' : 'btn on'} data-testid="touch-after" onClick={() => showBefore(false)}>After</button>
        </div>
      )}
      <button type="button" className="btn btn-primary btn-main" data-testid="touch-done" onClick={() => { back = true; leaveTouch(); }}>{t.leaving ? 'Leave the rest' : 'Done'}</button>
    </>
  );
}

/** What the tool needs of the 3D view: clicks, what lights up under the pointer, or the brush. */
export function useTouchView(view: RefObject<PartsView | null>): void {
  const { open, way, brushMm, hover, waiting, to, colours, shown } = useTouch(), part = useModel((s) => s.now.parts[0]?.key), clicks = open && way !== 'brush', brushes = open && way === 'brush', colour = colours?.find((c) => c.triangle === to)?.hex;
  useEffect(() => {
    if (!clicks) return;
    const v = view.current;
    v?.setChoosing(true);
    v?.setHovering(true);
    return () => { v?.setChoosing(false); v?.setHovering(false); v?.setLit(null, null, []); };
  }, [clicks, view]);
  useEffect(() => { if (clicks) view.current?.setLit(hover?.part ?? (shown && part) ?? null, hover?.shape ?? shown?.shape ?? null, []); }, [clicks, hover, shown, part, view]);
  const place = shown?.at;
  useEffect(() => { const s = useTouch.getState().shown, key = useModel.getState().now.parts[0]?.key; if (place && s && key) view.current?.showSpot(key, s.at, s.way, Math.sqrt(s.mm2 / Math.PI)); }, [place, view]);
  useEffect(() => {
    if (!brushes) return;
    const v = view.current;
    if (v) v.brushMost = splitterDefaults.heal.strokeMost;
    return () => v?.setBrush(null);
  }, [brushes, view]);
  useEffect(() => { if (brushes) view.current?.setBrush(brushMm, colour); }, [brushes, brushMm, colour, view]);
  // The stroke stays to be seen until the model has its new colour.
  useEffect(() => { if (!waiting) view.current?.endBrush(); }, [waiting, view]);
}
