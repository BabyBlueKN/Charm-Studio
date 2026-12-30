/** The properties of a text on a model (docs/design/TEXT_ON_MODEL.md), and the texts of the chosen part to open one without the mouse. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ImageUp, Trash2, Type } from 'lucide-react';
import { slotFor } from '@charm-studio/catalog';
import { modelTextDefaults as D, textDefaults } from '@charm-studio/defaults';
import { commands, textsOf, type Ink, type TextSpec, type WantedText } from '@charm-studio/document';
import { TEXT_STOPS, type TextProblem } from '@charm-studio/mesh';
import { slotOf } from '../printing/printing';
import { libraryFile, libraryShapes, libraryUrl } from '../state/cookieLibrary';
import { docStore, toast, useApp } from '../state/app';
import { changeText, deleteText, finish, nozzleMm, openText, takeDrawing, useModelText, backToWords } from '../state/modelText';
import { useAppTab } from '../state/uiMode';
import { useLengths } from '../state/units';
import { fonts, type FontEntry } from '../text/fonts';
import { FilamentChoice } from './FilamentChoice';
import { HelpMark } from './HelpMark';
import { NumberField } from './NumberField';
import './textOnModel.css';

const PROBLEMS: Record<Exclude<TextProblem, 'thin' | 'edge' | 'between'>, string> = {
  'no-room': 'There is not enough room here: the surface ends or folds back under the text. Move it, or make it smaller.',
  sharp: 'The surface bends too sharply here. Move the text to a smoother place, or make it smaller.',
  through: 'The text would come out on the other side, or cut into something behind it. Make it less deep, or move it.',
  hits: 'The letters would run into something in front of them. Move the text, or make it lower.',
  tangled: 'The folds are too tight here for clean letters. Move the text a little, or make it smaller.',
  stretched: 'The surface is very round here, so the letters are a little out of shape. Smaller letters help.',
  fold: 'A letter hangs over a deep fold, so its side is uneven there. Move the text a little.',
  lost: 'A line or a gap in it is too fine to be made and is left out. Make it larger.',
  covered: 'Some letters come very close to something beside them. Move the text a little.',
};
const STOP = TEXT_STOPS;
const ARC = { none: 'Straight', up: 'Arc up', down: 'Arc down' } as const;
/** A filament is the same whatever shade the model gave it. */
const sameInk = (a: Ink, b: Ink): boolean => a.filamentId === b.filamentId && (a.filamentId !== null || a.hex === b.hex);
const arcOf = (t: TextSpec): keyof typeof ARC => (t.curve.mode === 'arc' ? t.curve.direction : 'none');

export function ModelTextPanel() {
  const L = useLengths(), draft = useModelText((s) => s.draft)!, nodeId = useModelText((s) => s.nodeId)!, saved = useModelText((s) => s.saved);
  const problems = useModelText((s) => s.problems), thin = useModelText((s) => s.thin), error = useModelText((s) => s.error), busy = useModelText((s) => s.busy || s.pending);
  const name = useApp((s) => s.project.nodes[nodeId]?.name ?? 'the part');
  const t = draft.text, spec = (patch: Partial<TextSpec>, key: string, live = false) => changeText({ text: { ...t, ...patch } }, { key, live });
  const [picking, setPicking] = useState(false), drawing = picking || draft.drawing !== undefined;
  const arc = arcOf(t), stop = problems.some((p) => STOP.includes(p));
  return (
    <section className="panel inspector simple" aria-label="Properties" data-testid="text-on-panel" aria-busy={busy}>
      <button type="button" className="btn btn-small simple-back" data-testid="text-on-done" onClick={finish}><ChevronLeft aria-hidden /> {name}</button>
      <h2 className="simple-title">Text on model <HelpMark name="How does text on a model work?">Drag the text to move it over the surface. The two round handles change its size and turn it. It follows the surface, and small folds are evened out under it. Click it later to change it. While there is text on a part, the part changes as an opened 3D model does. Without the text it is what it was before.</HelpMark></h2>
      <div className="segmented" role="group" aria-label="Words or a drawing">
        <button type="button" className={drawing ? '' : 'on'} aria-pressed={!drawing} data-testid="text-on-kind-words" onClick={() => { setPicking(false); backToWords(); }}>Words</button>
        <button type="button" className={drawing ? 'on' : ''} aria-pressed={drawing} data-testid="text-on-kind-drawing" onClick={() => setPicking(true)}>Drawing</button>
      </div>
      {drawing ? <Drawings now={draft.drawing} /> : <>
        <Words key={draft.id} content={t.content} fresh={!saved} onChange={(content) => spec({ content }, 'words')} />
        <Font text={t} onChange={(f) => spec({ fontId: f.id, fontName: f.name }, 'font')} />
      </>}
      <div className="segmented" role="group" aria-label="Raised or sunken">
        {([true, false] as const).map((r) => <button key={String(r)} type="button" className={draft.raised === r ? 'on' : ''} aria-pressed={draft.raised === r} data-testid={r ? 'text-on-raised' : 'text-on-sunken'}
          onClick={() => { if (draft.raised !== r) changeText({ raised: r, ...(draft.depthMm === D.depthMm[draft.raised ? 'raised' : 'sunken'] && { depthMm: D.depthMm[r ? 'raised' : 'sunken'] }) }, { key: 'raised' }); }}>{r ? 'Raised' : 'Sunken'}</button>)}
      </div>
      <NumberField label="Size" description={drawing ? 'The height of the drawing' : 'The height of a capital letter'} value={t.capHeightMm} min={D.limits.capHeightMm[0]} max={D.limits.capHeightMm[1]} step={0.5} slider={D.sliders.capHeightMm} testId="text-on-cap" onSlide={(v) => spec({ capHeightMm: v }, 'size', true)} onCommit={(v) => spec({ capHeightMm: v }, 'size')} />
      <NumberField label={draft.raised ? 'Height' : 'Depth'} description={draft.raised ? 'How far the letters stand out. Over folds they stand this far over the highest fold.' : 'How deep the letters go in. Over folds they go this deep under the lowest fold.'} value={draft.depthMm} min={D.limits.depthMm[0]} max={D.limits.depthMm[1]} step={0.1} slider={D.sliders.depthMm} testId="text-on-depth" onSlide={(v) => changeText({ depthMm: v }, { key: 'depth', live: true })} onCommit={(v) => changeText({ depthMm: v }, { key: 'depth' })} />
      <NumberField label="Turn" unit="deg" value={draft.turnDeg} min={-360} max={360} step={5} slider={D.sliders.turnDeg} testId="text-on-turn-field" onSlide={(v) => changeText({ turnDeg: v }, { key: 'turn', live: true })} onCommit={(v) => changeText({ turnDeg: v }, { key: 'turn' })} />
      {!drawing && <><NumberField label="Spacing" description="Extra room between the letters. Below 0 they move closer." value={t.letterSpacingMm} min={D.limits.spacingMm[0]} max={D.limits.spacingMm[1]} step={0.1} slider={D.sliders.spacingMm} testId="text-on-spacing" onCommit={(v) => spec({ letterSpacingMm: v }, 'spacing')} />
      <div className="segmented" role="group" aria-label="Shape of the line">
        {(Object.keys(ARC) as (keyof typeof ARC)[]).map((k) => <button key={k} type="button" className={arc === k ? 'on' : ''} aria-pressed={arc === k} data-testid={`text-on-arc-${k}`} onClick={() => spec({ curve: { ...t.curve, ...(k === 'none' ? { mode: 'none' as const } : { mode: 'arc' as const, by: 'angle' as const, direction: k, angleDeg: arc === 'none' ? (t.content.trim().includes('\n') ? D.arcManyLinesDeg : D.arcDeg) : t.curve.angleDeg }) } }, 'arc')}>{ARC[k]}</button>)}
      </div>
      {arc !== 'none' && <NumberField label="Bend" unit="deg" value={t.curve.angleDeg} min={D.limits.arcDeg[0]} max={D.limits.arcDeg[1]} step={5} slider={D.sliders.arcDeg} testId="text-on-bend" onCommit={(v) => spec({ curve: { ...t.curve, angleDeg: v } }, 'bend')} />}</>}
      <Colour draft={draft} nodeId={nodeId} />
      <p className="sr-only" role="status">{busy ? 'Making the text…' : 'The text is ready'}</p>
      {error && <div className="notice issue issue-error" role="alert" data-testid="text-on-error"><p>{error}</p></div>}
      {!error && problems.map((p) => (
        <div key={p} className={`notice issue ${STOP.includes(p) ? 'issue-error' : 'issue-warning'}`} role={STOP.includes(p) ? 'alert' : undefined} data-testid={`text-on-${p}`}>
          <p>{p === 'thin' ? `Less than ${L.len(D.leastWallMm)} would be left behind the text, and it would break. Make it less deep, or move it.` : p === 'edge' ? `Less than ${L.len(D.leastWallMm)} is left between a letter and an edge beside it. That thin rim may break. Move the text a little.` : p === 'between' ? `Less than ${L.len(D.leastWallMm)} is left between two letters, or inside one. Such a thin wall may break. Make the text larger, or put more space between the letters.` : PROBLEMS[p]}{STOP.includes(p) && saved ? ' Until then it stays as it was.' : ''}</p>
        </div>
      ))}
      {!error && !stop && thin && (
        <div className="notice issue issue-warning" data-testid="text-on-thin-lines">
          <p>Some lines are thinner than your {L.len(nozzleMm())} nozzle can print. {drawing ? 'A larger drawing helps.' : 'Larger letters or a bolder font help.'}</p>
          {!drawing && !t.thicken.enabled && <button type="button" className="btn btn-small" data-testid="text-on-thicken" onClick={() => spec({ thicken: { ...t.thicken, enabled: true, minStrokeMm: D.lineWidths * D.lineRatio * nozzleMm() } }, 'thicken')}>Make them thicker</button>}
        </div>
      )}
      <button type="button" className="btn" data-testid="text-on-delete" onClick={() => deleteText(nodeId, draft.id)}><Trash2 aria-hidden /> Delete {drawing ? 'drawing' : 'text'}</button>
    </section>
  );
}

/** The ready-made shapes, and a file of one's own. */
function Drawings({ now }: { now: string | undefined }) {
  const file = useRef<HTMLInputElement>(null);
  return (
    <>
      <div className="text-on-shapes" role="group" aria-label="Drawings" tabIndex={0}>
        {libraryShapes.map((s) => <button key={s.id} type="button" title={s.name} aria-label={s.name} aria-pressed={now === s.name} data-testid={`text-on-shape-${s.id}`} onClick={() => void takeDrawing(s.name, () => libraryFile(s.id))}><img src={libraryUrl(s.id)} alt="" loading="lazy" draggable={false} /></button>)}
      </div>
      <button type="button" className="btn btn-small" onClick={() => file.current?.click()}><ImageUp aria-hidden /> From a file</button>
      <input ref={file} type="file" hidden accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml" data-testid="text-on-file"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void takeDrawing(f.name.replace(/\.[^.]+$/, '') || 'Drawing', () => Promise.resolve(f)); }} />
    </>
  );
}

function Words({ content, fresh, onChange }: { content: string; fresh: boolean; onChange: (v: string) => void }) {
  const box = useRef<HTMLTextAreaElement>(null);
  // A new text: type straight away, over the word that is there.
  useEffect(() => { if (fresh) { box.current?.focus(); box.current?.select(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps -- only when it opens
  return (
    <label className="stack-field words-text">
      <span className="field-label">Words</span>
      <textarea ref={box} className="text-input" rows={Math.min(4, content.split('\n').length)} value={content} maxLength={textDefaults.limits.maxChars} spellCheck={false} data-testid="text-on-words"
        onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') e.currentTarget.blur(); }} />
    </label>
  );
}

function Font({ text, onChange }: { text: TextSpec; onChange: (f: FontEntry) => void }) {
  const [list, setList] = useState<FontEntry[]>([]);
  useEffect(() => { let live = true; void fonts().list().then((l) => { if (live) setList(l); }); return () => { live = false; }; }, []);
  return (
    <label className="field">
      <span className="field-label">Font</span>
      <select value={text.fontId} data-testid="text-on-font" onChange={(e) => { const f = list.find((x) => x.id === e.target.value); if (f) onChange(f); }}>
        {!list.some((f) => f.id === text.fontId) && <option value={text.fontId}>{text.fontName}</option>}
        {list.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
    </label>
  );
}

function Colour({ draft, nodeId }: { draft: WantedText; nodeId: string }) {
  const project = useApp((s) => s.project), [more, setMore] = useState(false);
  const slots = project.printing.filaments, now = draft.colour, body = slotOf(project, nodeId);
  const pick = (colour: WantedText['colour']) => changeText({ colour }, { key: 'colour' });
  // Without filaments in the design yet: black and white, to choose a filament for later.
  const list = useMemo(() => {
    const own = slots.map((f) => ({ name: `${f.name} ${f.colourName}`, ink: { hex: f.hex, filamentId: f.id as string | null } })), plain = [['Black', '#1a1a1a'], ['White', '#ffffff']].map(([name, hex]) => ({ name: name!, ink: { hex: hex!, filamentId: null as string | null } }));
    const all = own.length ? own : plain;
    return now && !all.some((c) => sameInk(c.ink, now)) ? [...all, { name: 'The colour it has', ink: now }] : all;
  }, [slots, now]);
  const chosen = slots.find((f) => f.id === now?.filamentId);
  return (
    <>
      <div className="segmented" role="group" aria-label="Colour of the text">
        <button type="button" className={now ? '' : 'on'} aria-pressed={!now} data-testid="text-on-same" onClick={() => { setMore(false); pick(null); }}>Colour of the part</button>
        <button type="button" className={now ? 'on' : ''} aria-pressed={!!now} data-testid="text-on-own" onClick={() => { if (!now) pick((list.find((c) => c.ink.hex !== (body?.hex ?? project.nodes[nodeId]?.color)) ?? list[0]!).ink); }}>Its own colour</button>
      </div>
      {now && (
        <>
          <div className="text-on-colours" role="group" aria-label="Filament of the text">
            {list.map((c) => { const on = sameInk(c.ink, now); return <button key={`${c.ink.filamentId} ${c.ink.hex}`} type="button" title={c.name} aria-label={c.name} aria-pressed={on} style={{ background: c.ink.hex }} onClick={() => pick(c.ink)} />; })}
          </div>
          <button type="button" className="btn btn-small" aria-expanded={more} data-testid="text-on-filament" onClick={() => setMore(!more)}>Another filament</button>
          {more && <FilamentChoice ids={[nodeId]} other={{ now: chosen ? { productId: chosen.productId, colourName: chosen.colourName } : null, pick: (f, c) => {
            const want = slotFor(f, c), had = docStore.project.printing.filaments.find((x) => x.productId === want.productId && x.colourName === want.colourName && !x.custom);
            try {
              if (!had && !docStore.project.printing.filaments.length) toast('Parts without a filament show this one too, until you choose one for them.', 'info');
              pick({ hex: want.hex, filamentId: had?.id ?? commands.addFilament(docStore, want) });
            } catch (e) { toast(e instanceof Error ? e.message : String(e), 'warning'); }
          } }} />}
        </>
      )}
    </>
  );
}

/** Below the properties of a part with texts: each opens its own panel, as a click on it in the view does. */
export function TextsOnPart() {
  const id = useApp((s) => (s.selection.length === 1 ? s.selection[0]! : null)), node = useApp((s) => (id ? s.project.nodes[id] : undefined)), list = textsOf(node), editor = useAppTab() === 'editor';
  if (!id || !list.length || !editor) return null;
  return (
    <section className="panel inspector simple" aria-label="Text on this part" data-testid="texts-on-part">
      <h2 className="simple-title">Text on it</h2>
      <div className="text-on-list">
        {list.map((t) => <button key={t.id} type="button" className="btn" disabled={node!.locked} aria-label={t.drawing === undefined ? `Change the text ${t.text.content}` : `Change the drawing ${t.drawing}`} onClick={() => openText(id, t.id)}>{t.drawing === undefined ? <Type aria-hidden /> : <ImageUp aria-hidden />} <span>{t.drawing ?? t.text.content}</span></button>)}
      </div>
    </section>
  );
}
