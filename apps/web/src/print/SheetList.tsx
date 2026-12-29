/** The files whose parts are printed together, each part with how many of it, its plate, and whether it is held there. */
import { useRef, useState, type DragEvent, type ReactNode } from 'react';
import { Brush, Plus } from 'lucide-react';
import type { Bare } from '@charm-studio/bambu3mf';
import { sheetDefaults } from '@charm-studio/defaults';
import type { PartHow, SheetPartSaid } from '../export/sheetParts';
import { toast } from '../state/app';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { bareWhy } from './bareWords';
import { Group } from './parts';
import { howWords, lastHow, WALLS } from './partHow';
import { addFiles, choiceOf, choose, loseFile, setHeight, setHow, turnAway, turnPart, type Sheet, type SheetFile } from './sheet';

/** A part that is dragged from the list to a plate. */
export const PART_MIME = 'application/x-charm-studio-print-part';
export const FILE_TYPES = '.3mf,.stl,.obj,.glb,.mtl,.png,.jpg,.jpeg,.webp';

/** Opens the window to choose files, several at once. */
export function AddFiles({ children, primary, disabled }: { children: ReactNode; primary?: boolean; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={`btn${primary ? ' btn-primary' : ''}`} disabled={disabled} data-testid="sheet-add" onClick={() => input.current?.click()}><Plus aria-hidden /> {children}</button>
      <input ref={input} type="file" multiple hidden accept={FILE_TYPES} data-testid="sheet-input" onChange={(e) => { const list = [...(e.target.files ?? [])]; e.target.value = ''; if (list.length) void addFiles(list); }} />
    </>
  );
}
/** Takes files that are dropped anywhere on it. */
export function useFileDrop(): [boolean, Pick<React.DOMAttributes<HTMLElement>, 'onDragOver' | 'onDragLeave' | 'onDrop'>] {
  const [over, setOver] = useState(false), has = (e: DragEvent): boolean => [...e.dataTransfer.types].includes('Files');
  return [over, {
    onDragOver: (e) => { if (has(e)) { e.preventDefault(); setOver(true); } },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); },
    onDrop: (e) => { if (!has(e)) return; e.preventDefault(); setOver(false); const list = [...e.dataTransfer.files]; if (list.length) void addFiles(list); },
  }];
}

const mm = (v: number): string => (v >= 100 ? String(Math.round(v)) : String(Math.round(v * 10) / 10));
/** A number that counts when one leaves the field or presses Enter. */
function NumberField({ label, quiet, disabled, value, most, unit, testId, onSet }: { label: string; /** Only for those who hear the page. */ quiet?: boolean; disabled?: boolean; value: number; most: number; unit?: string; testId: string; onSet: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null), done = (): void => { const v = Number(text); if (text !== null && v > 0 && v <= most && v !== value) onSet(v); setText(null); };
  return <label className="sheet-number">{!quiet && <span>{label}</span>}<input type="number" {...(quiet && { 'aria-label': label })} min={0} max={most} step="any" disabled={disabled} value={text ?? mm(value)} data-testid={testId} onChange={(e) => setText(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') done(); }} />{unit && <span>{unit}</span>}</label>;
}

/** How one part prints: support right at it, the rest under More. */
function HowRow({ p, how, bare, disabled, onPaint }: { p: SheetPartSaid; how: PartHow | undefined; bare: Bare | undefined; disabled: boolean; onPaint: () => void }) {
  const last = lastHow(p, how), [turning, setTurning] = useState(false), off = disabled || turning;
  const turn = (on: boolean): void => { setTurning(true); void turnAway(p.id, on).catch(() => false).then((done) => { setTurning(false); if (!done) toast('No other way up is clearly better. Allow support here, or paint it where you want it.', 'info'); }); };
  return (
    <>
      {bare && (
        <div className="sheet-bare" role="status" data-testid="sheet-bare">
          <p>{bareWhy(bare)}</p>
          <button type="button" className="btn" disabled={off} data-testid="sheet-away" onClick={() => turn(true)}>{turning ? 'Looking…' : 'Turn the part'}</button>
          <button type="button" className="btn" disabled={off} data-testid="sheet-allow" onClick={() => setHow(p.id, { support: 'all' })}>Allow support here</button>
        </div>
      )}
      {p.away && <p className="print-hint" data-testid="sheet-turned-away">Turned so that less of it hangs where it shows. <button type="button" className="link-btn" disabled={off} data-testid="sheet-as-before" onClick={() => turn(false)}>Lay it as before</button></p>}
      <label className="sheet-number"><span>Support</span><select value={how?.support ?? ''} disabled={disabled} data-testid="sheet-support" onChange={(e) => setHow(p.id, { support: (e.target.value || undefined) as PartHow['support'] })}><option value="">As for all</option>{p.hides && <option value="all">Also where it shows</option>}<option value="none">None</option></select></label>
      <button type="button" className="btn sheet-paint" disabled={disabled} data-testid="sheet-paint" onClick={onPaint}><Brush aria-hidden /> {p.support ? 'Change painted support' : 'Paint support'}</button>
      {p.support?.turned && <p className="sheet-guess" role="status" data-testid="sheet-turned">It lies another way since its support was painted. Look at it once more.</p>}
      {last && <p className="print-hint" data-testid="sheet-last">Last time: {howWords(last)}. <button type="button" className="link-btn" disabled={disabled} data-testid="sheet-last-use" onClick={() => setHow(p.id, { support: undefined, walls: undefined, smooth: undefined, seam: undefined, ...last })}>Use it again</button></p>}
      <details className="sheet-how" data-testid="sheet-how">
        <summary>More</summary>
        <label className="sheet-number"><span>Walls</span><select value={how?.walls ?? ''} disabled={disabled} data-testid="sheet-walls" onChange={(e) => setHow(p.id, { walls: e.target.value ? Number(e.target.value) : undefined })}><option value="">As for all</option>{WALLS.map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <label className="check"><input type="checkbox" checked={!!how?.smooth} disabled={disabled} data-testid="sheet-smooth" onChange={(e) => setHow(p.id, { smooth: e.target.checked ? true : undefined })} /> Smooth flat tops</label>
        {p.hides && <label className="check"><input type="checkbox" checked={!!how?.seam} disabled={disabled} data-testid="sheet-seam" onChange={(e) => setHow(p.id, { seam: e.target.checked ? true : undefined })} /> Seam on hidden faces</label>}
        <HelpMark name="What do these do?">{helpLines('Walls: more lines round each layer make a part stronger.', 'Smooth flat tops: the hot nozzle goes over them once more. It takes longer.', ...(p.hides ? ['Seam on hidden faces: each layer leaves a small mark where it starts. It goes where nobody sees it, on layers that have such a place.'] : []), 'What a part had last time is offered again by its name and size. Of two alike, the last one in the list counts.')}</HelpMark>
      </details>
    </>
  );
}
export interface PlaceOf { /** Its plate, from 0; null: on several, or not known yet. */ plate: number | null; /** What that plate is called. */ name: string | null; held: boolean }
export function SheetList({ sheet, bares, plates, placeOf, open, onOpen, onPlate, onHold, onArrange, placed, sides, plateNames, disabled, onSend, onPaint }: {
  sheet: Sheet; /** Of which parts something shows, hangs and gets no support. */ bares: ReadonlyMap<string, Bare>; /** How many plates there are. */ plates: number; placeOf: (id: string) => PlaceOf; open: string | null; onOpen: (id: string | null) => void;
  onPlate: (id: string, plate: number) => void; onHold: (id: string, on: boolean) => void; /** Arranges all again that is not held. */ onArrange: () => void; /** Something was put by hand. */ placed: boolean;
  /** The two printers that share the parts. */ sides: readonly string[] | null; /** What the plates are called, where there are several files. */ plateNames: readonly string[] | null; disabled: boolean; onSend: (id: string, to: 0 | 1) => void; /** Paints its support. */ onPaint: (id: string) => void;
}) {
  const { files, choices, reading, problems } = sheet, all = files.flatMap((f) => f.parts), out = all.filter((p) => choiceOf(choices, p.id).done).length;
  const row = (f: SheetFile, p: SheetPartSaid): ReactNode => {
    const { copies, done } = choiceOf(choices, p.id), at = placeOf(p.id), here = open === p.id, hand = !p.painted && !done, how = howWords(sheet.hows[p.id] ?? {});
    return (
      <li key={p.id} className={here ? 'on' : ''} data-testid="sheet-part">
        <div className="sheet-line" draggable={hand} onDragStart={(e) => { e.dataTransfer.setData(PART_MIME, p.id); e.dataTransfer.effectAllowed = 'move'; }}>
          <input type="checkbox" checked={!done} aria-label={`Print ${p.name}`} disabled={disabled} data-testid="sheet-print" onChange={(e) => choose(p.id, { done: !e.target.checked })} />
          <span className="print-dots" aria-hidden>{p.hexes.slice(0, 4).map((h) => <i key={h} style={{ background: h }} />)}</span>
          <button type="button" className="sheet-name" aria-expanded={here} data-testid="sheet-name" onClick={() => onOpen(here ? null : p.id)}>{p.name}</button>
          <span className="sheet-at">{done ? 'printed already' : [copies > 1 && `${copies} ×`, at.name && (sides ? at.name : at.name.toLowerCase()), at.held && 'held', bares.has(p.id) && 'no support where it shows', how && 'own settings', p.support && 'painted support'].filter(Boolean).join(', ')}</span>
        </div>
        {here && !done && (
          <div className="sheet-more" data-testid="sheet-more">
            <NumberField label="Copies" value={copies} most={sheetDefaults.mostCopies} testId="sheet-copies" onSet={(v) => choose(p.id, { copies: v })} />
            {sides && <label className="sheet-number"><span>Printer</span><select value={sides.findIndex((s) => at.name?.startsWith(`${s},`))} disabled={at.held} {...(at.held && { 'aria-describedby': 'sheet-printer-why' })} data-testid="sheet-printer" onChange={(e) => onSend(p.id, Number(e.target.value) as 0 | 1)}>{at.name === null && <option value={-1}>Both</option>}{sides.map((s, k) => <option key={s} value={k}>{s}</option>)}</select></label>}
            {sides && at.held && <p className="print-hint" id="sheet-printer-why" data-testid="sheet-printer-why">Held on this printer. Untick “Hold it here” to choose another.</p>}
            {hand && <label className="sheet-number"><span>Plate</span><select value={at.plate ?? ''} data-testid="sheet-plate" onChange={(e) => onPlate(p.id, Number(e.target.value))}>{at.plate === null && <option value="">…</option>}{Array.from({ length: plates }, (_, k) => <option key={k} value={k}>{plateNames?.[k] ?? k + 1}</option>)}<option value={plates}>New plate</option></select></label>}
            {hand && <label className="check"><input type="checkbox" checked={at.held} data-testid="sheet-hold" onChange={(e) => onHold(p.id, e.target.checked)} /> Hold it here</label>}
            {p.flat !== null && <label className="check"><input type="checkbox" checked={p.flat} disabled={disabled} data-testid="sheet-flat" onChange={(e) => void turnPart(p.id, e.target.checked)} /> Best way up</label>}
            <HowRow p={p} how={sheet.hows[p.id]} bare={bares.get(p.id)} disabled={disabled} onPaint={() => onPaint(p.id)} />
            <p className="print-hint">{p.sizeMm.map(mm).join(' × ')} mm{p.plate ? `, plate ${p.plate} in its file` : ''}.{p.many ? ' It has many colours and prints in its main one. Cut it by colour in 3D Splitter to print more of them.' : p.painted ? ' It prints in several colours, so it gets its place by itself.' : ''}</p>
          </div>
        )}
      </li>
    );
  };
  return (
    <Group title={`Parts to print: ${all.length - out}${out ? ` of ${all.length}` : ''}`} testId="sheet-list" help={<HelpMark name="How do I arrange the parts?" testId="sheet-help">{helpLines(
      'Add several files at once, or drop them on this page. Untick a part that is printed already.',
      'Drag a part on the plate to move it, or drag its name to another plate. The others stay where they are.',
      'Hold keeps a part in its place when you arrange the rest again.',
      'Support, walls and smooth tops can be chosen for one part: click its name.',
      'Parts from a split get support only on faces that are hidden later. Where a face that shows would need some, the part says so.',
      'All parts of one colour on a plate are one object. The lowest is printed first, the tallest last.',
      'Print settings and support that was painted in Bambu Studio are not taken over from a file. Print cookie cutters and stamps from their own page, with their tested settings.',
    )}</HelpMark>}>
      <div className="sheet-tools"><AddFiles>Add files</AddFiles>{placed && <button type="button" className="btn" data-testid="sheet-arrange" onClick={onArrange}>Arrange again</button>}</div>
      <p className="print-hint" role="status" hidden={!reading}>{reading && `Reading ${reading}…`}</p>
      {problems.map((t) => <p key={t} className="sheet-problem" role="alert" data-testid="sheet-problem">{t}</p>)}
      {files.map((f) => (
        <section key={f.id} className="sheet-file" aria-label={f.name} data-testid="sheet-file">
          <div className="sheet-head"><strong title={f.name}>{f.name}</strong>{f.heightMm > 0 && <NumberField label={`Height of ${f.name}`} disabled={disabled} quiet value={f.heightMm} most={1000} unit="mm high" testId="sheet-height" onSet={(v) => void setHeight(f.id, v)} />}<button type="button" className="link-btn" aria-label={`Remove ${f.name}`} disabled={disabled} onClick={() => loseFile(f.id)}>Remove</button></div>
          {f.guess && <p className="sheet-guess" data-testid="sheet-guess">The file does not say its size. Check the height.</p>}
          <ul>{f.parts.map((p) => row(f, p))}</ul>
        </section>
      ))}
    </Group>
  );
}
