/**
 * "Make it yours": the choices of the Cookie Cutter page on the computer, in a few tabs, with the same
 * parts of the page, ranges and commands. Every one has its usual value, so all of it can be skipped.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Eraser, Image as ImageIcon, PaintBucket, Puzzle, Ruler, Sparkles, Trash2, Type, Undo2, type LucideIcon } from 'lucide-react';
import { pointInRing, type Region } from '@charm-studio/contours';
import { handleTypes, isGluedMount, studioDefaults, takesPlateHandle, type HandleTypeId } from '@charm-studio/defaults';
import { commands, setPartsOf, sharedHandleOf, type StampNode } from '@charm-studio/document';
import { docStore, toast, useApp } from '../state/app';
import { addArtwork, artworkCentre, movePieces, removePieces, scalePieces } from '../state/artwork';
import { applyLook, builtins, readLooks } from '../state/presets';
import { HandleSize, HandleThumb, sizeNote } from '../ui/HandleChoice';
import { HelpMark } from '../ui/HelpMark';
import { HANDLE_OWN, handleNote, HANDLES_WHERE, holeNote } from '../ui/handleWords';
import type { EditTool } from '../ui/importEdits';
import { LockChoices } from '../ui/LockChoices';
import { NumberField } from '../ui/NumberField';
import { changeSetParts, partsValue } from '../ui/setPartsChange';
import { CutterHeight, Depth, FlipPicture, StampThickness, StampType } from '../ui/SimpleInspector';
import { pictureDepth } from '../ui/simpleParts';
import { boundsOfRegions, COOKIE_SIZES } from '../ui/StartParts';
import { TextFields } from '../ui/TextFields';
import { ShapePicker } from '../ui/TextParts';
import { PhoneDough } from '../ui/Dough';
import { FileButton, fromPicture, PICTURES } from './Choose';
import { near } from './cookie';
import { Fold } from './Fold';
import type { Word } from './Stage';
import type { Work } from './work';

export type Tab = 'size' | 'style' | 'parts' | 'words' | 'picture';
const TABS: readonly { id: Tab; name: string; Icon: LucideIcon }[] = [
  { id: 'size', name: 'Size', Icon: Ruler }, { id: 'style', name: 'Style', Icon: Sparkles }, { id: 'parts', name: 'Parts', Icon: Puzzle }, { id: 'words', name: 'Words', Icon: Type }, { id: 'picture', name: 'Picture', Icon: ImageIcon },
];

/** `ready`: the cookie is in the design. Until then only its size can be chosen. */
export function Tabs({ tab, onTab, picture, ready, children }: { tab: Tab; onTab: (t: Tab) => void; picture: boolean; ready: boolean; children: ReactNode }) {
  const id = useId(), tabs = TABS.filter((t) => picture || t.id !== 'picture');
  return <>
    <div className="phone-tabs" role="tablist" aria-label="Make it yours" onKeyDown={(e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      const live = tabs.filter((t) => ready || t.id === 'size'), next = live[(live.findIndex((t) => t.id === tab) + step + live.length) % live.length]!;
      onTab(next.id);
      document.getElementById(`${id}-${next.id}`)?.focus();
    }}>
      {tabs.map(({ id: t, name, Icon }) => <button key={t} id={`${id}-${t}`} type="button" role="tab" aria-selected={t === tab} aria-controls={`${id}-panel`} tabIndex={t === tab ? 0 : -1} disabled={!ready && t !== 'size'} onClick={() => onTab(t)}><Icon aria-hidden />{name}</button>)}
    </div>
    <div className="phone-panel" key={tab} id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${tab}`} tabIndex={0}>{children}</div>
  </>;
}

const [min, max] = studioDefaults.shapeLongestRangeMm;
export function SizeTab({ work }: { work: Work }) {
  const { mm } = work, set = (v: number) => work.ask({ mm: v });
  return <>
    <div className="phone-cards phone-sizes" role="group" aria-label="Cookie size">
      {COOKIE_SIZES.map((s) => <button key={s.id} type="button" aria-pressed={near(mm, s.mm)} disabled={mm === null} onClick={() => set(s.mm)}>
        <svg viewBox="-20 -20 40 40" aria-hidden><circle r={s.mm / 4.4} /></svg>{s.label}<small>{s.mm} mm</small>
      </button>)}
    </div>
    <NumberField label="Exact size" description="The longest side of the cookie stamp" value={mm} min={min} max={max} slider={[min, max]} disabled={mm === null} testId="phone-size" onCommit={set} />
    {work.n && !work.fresh && mm !== null && <PhoneDough key={work.n.id} stamp={work.n} mm={mm} busy={work.busy} resize={set} range={[min, max]} />}
  </>;
}

interface Of { n: StampNode }
/** What went wrong is said where every message of the app is. */
const act = (work: () => unknown) => {
  try {
    const wrong = work();
    if (typeof wrong === 'string') toast(wrong, 'error', 6000);
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e), 'error', 6000);
  }
};

export function StyleTab({ n }: Of) {
  const project = useApp((s) => s.project), cutter = project.nodes[setPartsOf(project, n.id).cutterIds[0] ?? ''], [looks] = useState(() => [...builtins, ...readLooks()]);
  const depth = pictureDepth(n);
  return <>
    <h3 id="phone-looks">Look</h3>
    <div className="phone-cards" role="group" aria-labelledby="phone-looks" data-testid="phone-looks">
      {looks.map((l) => <button key={l.name} type="button" aria-pressed={depth.min === depth.max && depth.max === l.depth} onClick={() => act(() => applyLook(docStore, n.id, l))}>
        <svg viewBox="-20 -20 40 40" aria-hidden>{l.name === 'Words' ? <text y={8} textAnchor="middle">Aa</text> : <path d="M0 12C-8 6-13 1-12-5C-11-11-3-12 0-6C3-12 11-11 12-5C13 1 8 6 0 12Z" strokeWidth={(l.width ?? 1) * 2.4} />}</svg>
        {l.name.replace(/ \(.*\)$/, '').replace(' and simple', '')}<small>{l.depth} mm</small>
      </button>)}
    </div>
    <StampType n={n} locked={false} />
    <Depth stamp={n} locked={false} />
    <FlipPicture n={n} locked={false} />
    <Fold tone="more" title="More">
      <StampThickness n={n} locked={false} />
      {cutter?.kind === 'cutter' && <CutterHeight n={cutter} locked={false} />}
    </Fold>
  </>;
}

type Made = 'both' | 'cutter' | 'stamp';
/** As on the computer: with a cutter alone, the stamp stays hidden, because the cutter follows it. Hidden parts are never in a file. One step to undo. */
export const makeOnly = (n: StampNode, what: Made): string | undefined => docStore.oneStep(() => {
  const { cutterIds, handleIds } = setPartsOf(docStore.project, n.id), shown = what !== 'cutter', cutter = what !== 'stamp';
  if (n.visible !== shown) commands.setVisible(docStore, [n.id, ...handleIds], shown);
  return cutterIds.length > 0 !== cutter ? changeSetParts(n, { cutter }) : undefined;
});
export function PartsTab({ n }: Of) {
  const project = useApp((s) => s.project), value = partsValue(project, n);
  const change = (want: Parameters<typeof changeSetParts>[1]) => act(() => changeSetParts(n, want));
  const now: Made = !value.cutter ? 'stamp' : n.visible ? 'both' : 'cutter', type: HandleTypeId = !value.hole ? 'flat' : value.lock ? 'twist' : 'pin';
  const note = type === 'pin' ? null : sizeNote(value.sizeMm), standard = n.settings.standard;
  return <>
    <div className="phone-cards" role="group" aria-label="What to make">
      {([['both', 'Cutter and stamp'], ['cutter', 'Only a cutter'], ['stamp', 'Only a stamp']] as const).map(([id, name]) => <button key={id} type="button" aria-pressed={id === now} onClick={() => act(() => makeOnly(n, id))}>
        <svg viewBox="-20 -20 40 40" aria-hidden>{id !== 'stamp' && <circle className="pc-cutter" r={16} />}{id !== 'cutter' && <circle className="pc-stamp" r={id === 'both' ? 11 : 14} />}</svg>{name}
      </button>)}
    </div>
    {now !== 'cutter' && <>
      <h3 id="phone-handle">Handle</h3>
      <div className="phone-cards" role="radiogroup" aria-labelledby="phone-handle">
        {handleTypes.map((h) => <button key={h.id} type="button" role="radio" aria-checked={h.id === type} onClick={() => { if (h.id !== type) change(h.hole ? { hole: true, lock: h.id === 'twist' } : { hole: false }); }}><HandleThumb type={h.id} />{h.name.replace(/ handle$/, '')}</button>)}
      </div>
      {type !== 'pin' && <HandleSize value={value.sizeMm} testId="phone-handle-size" onChange={(sizeMm) => change({ sizeMm })} />}
      {note && <p>{note}</p>}
      <label className="check"><input type="checkbox" checked={value.handle} data-testid="phone-with-handle" onChange={(e) => change({ handle: e.target.checked })} />Make a handle too</label>
      <LockChoices value={value} prefix="set" onChange={change} />
      <Fold title="How the parts go together">
        <p>{holeNote(value.hole, isGluedMount(standard))}</p>
        <p>{handleNote(standard)}</p>
        {!value.handle && !sharedHandleOf(project, n.id) && <p>{!value.hole || takesPlateHandle(standard) ? `${HANDLES_WHERE} That page is on the computer.` : HANDLE_OWN}</p>}
        <p>{value.duoLock ? 'Two small locks hold the stamp and the cutter together. Their parts are made on a computer, on the Handles page under Locks. Not yet tested in print.' : 'Without the lock, the stamp sits loose in the cutter.'}</p>
      </Fold>
    </>}
  </>;
}

const inside = (rs: readonly Region[], p: [number, number]) => rs.some((g) => pointInRing(p, g.outer) && !g.holes.some((h) => pointInRing(p, h)));
/** Where new words cover the least of the picture and stay on the cookie; low on the cookie when there is a choice. */
export function freeSpot(n: Pick<StampNode, 'artwork'>, widthMm: number, heightMm: number): [number, number] | null {
  const b = boundsOfRegions(n.artwork.silhouette);
  if (!b) return null;
  let best: { at: [number, number]; score: number } | null = null;
  for (let i = 0; i <= 16; i++) for (let k = 0; k <= 16; k++) {
    const x = b.x0 + ((b.x1 - b.x0) * i) / 16, y = b.y0 + ((b.y1 - b.y0) * k) / 16;
    const spots = [-0.5, -0.33, -0.17, 0, 0.17, 0.33, 0.5].flatMap((u) => [-0.5, -0.25, 0, 0.25, 0.5].map((v): [number, number] => [x + u * widthMm, y + v * heightMm]));
    if (!spots.every((p) => inside(n.artwork.silhouette, p))) continue;
    const covered = spots.filter((p) => inside(n.artwork.detail, p)).length;
    const score = covered + k / 2 + Math.abs(i - 8) / 8;
    if (!best || score < best.score) best = { at: [x, y], score };
  }
  return best?.at ?? null;
}

export function WordsTab({ n, words, chosen, choose }: Of & { words: readonly Word[]; chosen: string | null; choose: (key: string | null) => void }) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), leave = useRef<() => void>(() => undefined);
  // Going on without a tap on Add: the words still count, as in a box for words everywhere else.
  useEffect(() => () => leave.current(), []);
  if (n.artwork.text) return <>
    <TextFields n={n} locked={false} more={false} />
    <h3>Cookie shape</h3>
    <ShapePicker value={n.settings.backing.shape} testId="phone-shape" onChange={(shape) => act(() => commands.setStampSettings(docStore, n.id, { backing: { ...n.settings.backing, shape } }))} />
  </>;
  const add = async () => {
    const said = text.trim(), cap = studioDefaults.addPieceTextCapMm;
    if (!said) return;
    setBusy(true);
    try {
      if (await addArtwork(n.id, { kind: 'text', text: said }, freeSpot(n, said.length * cap * 0.7, cap * 1.3) ?? artworkCentre(n))) setText('');
    } finally {
      setBusy(false);
    }
  };
  leave.current = () => { if (!busy) void add(); };
  const w = words.find((x) => x.key === chosen) ?? words.at(-1), across = w ? w.box.max[0] - w.box.min[0] : 0;
  return <>
    <form className="phone-add" onSubmit={(e) => { e.preventDefault(); if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); void add(); }}>
      <input value={text} aria-label="Words on the cookie" placeholder="A name or a word" maxLength={40} enterKeyHint="done" autoComplete="off" spellCheck={false} data-testid="phone-words" onChange={(e) => setText(e.target.value)} />
      <button type="submit" disabled={!text.trim() || busy}>{busy ? 'Adding…' : 'Add'}</button>
    </form>
    {words.length > 1 && <div className="phone-picks" role="group" aria-label="Words on this cookie">{words.map((x) => <button key={x.key} type="button" aria-pressed={x === w} onClick={() => choose(x.key)}>{x.name}</button>)}</div>}
    {w ? <>
      <p>Drag “{w.name}” on the cookie to move it.</p>
      <NumberField key={w.key} label="Width of the words" value={Math.round(across * 10) / 10} min={1} step={0.5} slider={[5, Math.max(20, Math.round(across * 2))]} testId="phone-words-width"
        onCommit={(v) => { if (!scalePieces(n.id, w.ids, v / across, [(w.box.min[0] + w.box.max[0]) / 2, (w.box.min[1] + w.box.max[1]) / 2])) return 'This size does not fit.'; }} />
      <div className="phone-move" role="group" aria-label={`Move “${w.name}”`}>
        {([['Left', ArrowLeft, -1, 0], ['Up', ArrowUp, 0, 1], ['Down', ArrowDown, 0, -1], ['Right', ArrowRight, 1, 0]] as const).map(([name, Icon, x, y]) => <button key={name} type="button" aria-label={`${name} 1 mm`} onClick={() => movePieces(n.id, w.ids, x, y)}><Icon aria-hidden /></button>)}
        <button type="button" className="phone-remove" onClick={() => { removePieces(n.id, w.ids); choose(null); }}><Trash2 aria-hidden />Remove</button>
      </div>
    </> : <p>You can move it on the cookie afterwards.</p>}
  </>;
}

export function PictureTab({ work, tool, setTool, hint }: { work: Work; tool: EditTool | null; setTool: (t: EditTool | null) => void; hint: string | null }) {
  const { reading, made } = work, png = made?.traced?.kind === 'png';
  const set = (change: Partial<NonNullable<Work['reading']>>) => reading && work.ask({ reading: { ...reading, ...change } });
  const other = <FileButton accept={PICTURES} testId="phone-other-picture" onFile={(f) => work.ask({ from: fromPicture(f) })}><ImageIcon aria-hidden />Use another picture</FileButton>;
  if (!reading || !made?.traced) return <>
    <p className="phone-line">Choose the picture again to change it <HelpMark name="Why again?">The design keeps only the lines of the picture, not the picture itself. Size, style and parts stay as they are.</HelpMark></p>
    {other}
  </>;
  const pick = (t: EditTool) => setTool(tool === t ? null : t);
  return <>
    {png && <>
      <div className="phone-cards phone-tools" role="group" aria-label="Change the picture">
        <button type="button" aria-pressed={tool === 'remove'} onClick={() => pick('remove')}><Eraser aria-hidden />Take out</button>
        <button type="button" aria-pressed={tool === 'add'} onClick={() => pick('add')}><PaintBucket aria-hidden />Fill in</button>
        <button type="button" disabled={!reading.edits.length} onClick={() => set({ edits: reading.edits.slice(0, -1) })}><Undo2 aria-hidden />Last one back</button>
      </div>
      <p role="status">{hint ?? (tool === 'remove' ? 'Tap a line on the picture, or draw around an area.' : tool === 'add' ? 'Tap inside a gap on the picture, or draw around an area.' : '')}</p>
    </>}
    <NumberField label="Thicker lines" description="Extra width around every line" value={reading.extraOutlineMm} min={0} max={10} step={0.1} slider={[0, 2]} testId="phone-thicker" onCommit={(v) => { set({ extraOutlineMm: v }); }} />
    {png && <NumberField label="Smoothing" value={Math.round(reading.smoothing * 100)} unit="%" min={0} max={100} step={5} slider={[0, 100]} testId="phone-smoothing" onCommit={(v) => { set({ smoothing: v / 100 }); }} />}
    <label className="check"><input type="checkbox" checked={reading.removeThin} data-testid="phone-remove-thin" onChange={(e) => set({ removeThin: e.target.checked })} />Leave out what is too thin to print</label>
    {other}
  </>;
}
