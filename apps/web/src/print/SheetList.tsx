/** The files whose parts are printed together, each part with how many of it, its plate, and whether it is held there. */
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { Brush, Plus } from 'lucide-react';
import { sheetDefaults } from '@charm-studio/defaults';
import type { PartHow, SheetPartSaid } from '../export/sheetParts';
import { EDITOR_NAME } from '../state/uiMode';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Group } from './parts';
import { BROUGHT_KEYS, withoutKeys } from '@charm-studio/printopt';
import { broughtWords, howWords, lastHow, WALLS } from './partHow';
import { SheetDesigns } from './SheetDesigns';
import { asMade, addFiles, choiceOf, choose, loseFile, namesIn, openSheet, setDesigned, setHeight, setHow, setSize, setThinTops, turnAway, turnPart, type Sheet, useSheet, type SheetFile } from './sheet';

/** A part that is dragged from the list to a plate. */
export const PART_MIME = 'application/x-charm-studio-print-part';
export const FILE_TYPES = '.3mf,.stl,.obj,.glb,.wcad,.json,.mtl,.png,.jpg,.jpeg,.webp';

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
/** Held here until it answers: nothing else on the page knows it. */
let asking: HTMLInputElement | null = null;
/** To the list of several files, and right on to the window that chooses them while there are none. */
export function startSheet(): void {
  openSheet(true);
  if (useSheet.getState().files.length) return;
  asking = Object.assign(document.createElement('input'), { type: 'file', multiple: true, accept: FILE_TYPES });
  asking.onchange = () => { const list = [...(asking?.files ?? [])]; asking = null; if (list.length) void addFiles(list); };
  asking.click();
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
  return <label className="sheet-number">{!quiet && <span>{label}</span>}<input type="number" {...(quiet && { 'aria-label': label })} min={0} max={most} step="any" disabled={disabled} value={text ?? (value > 0 ? mm(value) : '')} data-testid={testId} onChange={(e) => setText(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') done(); }} />{unit && <span>{unit}</span>}</label>;
}

/** One size for all of a slicer's file. Its parts lie apart on the plates, so how tall they are together only a person can say. */
function FileSize({ file: { id, name, maker }, disabled }: { file: SheetFile; disabled: boolean }) {
  const { size, tallMm = 0 } = maker!;
  return (
    <div className="sheet-line sheet-size">
      <NumberField label="Size" disabled={disabled} value={size * 100} most={sheetDefaults.sizes[1] * 100} unit="%" testId="sheet-size" onSet={(v) => void setSize(id, v / 100)} />
      <details className="sheet-how" data-testid="sheet-by-height">
        <summary>Set by height</summary>
        <div className="sheet-line" role="group" aria-label={`Height of ${name}, put together`}>
          <NumberField label="As designed" disabled={disabled} value={tallMm} most={1000} unit="mm" testId="sheet-designed" onSet={(v) => setDesigned(id, v)} />
          <NumberField label="Yours" disabled={disabled || !tallMm} value={tallMm * size} most={1000} unit="mm" testId="sheet-yours" onSet={(v) => void setSize(id, v / tallMm)} />
        </div>
      </details>
    </div>
  );
}

/** How one part prints: support right at it, the rest under More. */
function HowRow({ p, how, tall, disabled, onPaint, more }: { /** Rows that come first under More. */ more: ReactNode; p: SheetPartSaid; how: PartHow | undefined; tall: boolean; disabled: boolean; onPaint: () => void }) {
  const last = lastHow(p, how), brought = broughtWords(how?.own);
  const others = <button type="button" className="link-btn" disabled={disabled} data-testid="sheet-brought-off" onClick={() => { const own = withoutKeys(how!.own!, BROUGHT_KEYS); setHow(p.id, { own: Object.keys(own).length ? own : undefined }); }}>Print as the others</button>;
  return (
    <>
      <label className="sheet-number"><span>Support</span><select value={how?.support ?? ''} disabled={disabled} data-testid="sheet-support" onChange={(e) => setHow(p.id, { support: e.target.value === 'none' ? 'none' : undefined })}><option value="">As for all</option><option value="none">None</option></select></label>
      <button type="button" className="btn sheet-paint" disabled={disabled} data-testid="sheet-paint" onClick={onPaint}><Brush aria-hidden /> {p.support ? 'Change painted support' : 'Paint support'}</button>
      {tall && <p className="print-hint" data-testid="sheet-tall">Tall for its foot. <button type="button" className="link-btn" disabled={disabled} data-testid="sheet-tall-foot" onClick={() => setHow(p.id, { foot: true })}>Add a joined foot</button></p>}
      {p.away && <p className="print-hint" data-testid="sheet-turned-away">Turned so that it stands. <button type="button" className="link-btn" disabled={disabled} data-testid="sheet-as-before" onClick={() => void turnAway(p.id, false)}>Lay it as before</button></p>}
      {p.support?.turned && <p className="sheet-guess" role="status" data-testid="sheet-turned">It lies another way since its support was painted. Look at it once more.</p>}
      {brought && (p.file ? <details className="sheet-how" data-testid="sheet-brought"><summary>From its designer</summary><p className="print-hint">{brought} {others}</p></details> : <p className="print-hint" data-testid="sheet-brought">From its design. {brought} {others}</p>)}
      {last && <p className="print-hint" data-testid="sheet-last">Last time: {howWords(last)}. <button type="button" className="link-btn" disabled={disabled} data-testid="sheet-last-use" onClick={() => setHow(p.id, { support: undefined, walls: undefined, smooth: undefined, seam: undefined, foot: undefined, own: undefined, ...last })}>Use it again</button></p>}
      <details className="sheet-how" data-testid="sheet-how">
        <summary>More</summary>
        {more}
        <label className="sheet-number"><span>Walls</span><select value={how?.walls ?? ''} disabled={disabled} data-testid="sheet-walls" onChange={(e) => setHow(p.id, { walls: e.target.value ? Number(e.target.value) : undefined })}><option value="">As for all</option>{WALLS.map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <label className="check"><input type="checkbox" checked={!!how?.smooth} disabled={disabled} data-testid="sheet-smooth" onChange={(e) => setHow(p.id, { smooth: e.target.checked ? true : undefined })} /> Smooth flat tops</label>
        <label className="check"><input type="checkbox" checked={!!how?.foot} disabled={disabled} data-testid="sheet-foot" onChange={(e) => setHow(p.id, { foot: e.target.checked ? true : undefined })} /> Brim and joined foot</label>
        {p.hides && <label className="check"><input type="checkbox" checked={!!how?.seam} disabled={disabled} data-testid="sheet-seam" onChange={(e) => setHow(p.id, { seam: e.target.checked ? true : undefined })} /> Seam on hidden faces</label>}
        <HelpMark name="What do these do?">{helpLines('Walls: more lines round each layer make a part stronger.', 'Smooth flat tops: the hot nozzle goes over them once more. It takes longer.', 'Brim and joined foot: a thin sheet round all places where it stands, for a tall part. Peel or cut it off after printing.', ...(p.hides ? ['Seam on hidden faces: each layer leaves a small mark where it starts. It goes where nobody sees it, on layers that have such a place.'] : []), 'What a part had last time is offered again by its name and size. Of two alike, the last one in the list counts.')}</HelpMark>
      </details>
    </>
  );
}
export interface PlaceOf { /** Its plate, from 0; null: on several, or not known yet. */ plate: number | null; /** What that plate is called. */ name: string | null; held: boolean }
export function SheetList({ sheet, plates, placeOf, open, onOpen, onPlate, onHold, onArrange, placed, sides, plateNames, disabled, onSend, onPaint, tall, prints, more }: {
  /** Layers and filling of the part that is open. */ prints: ReactNode; more: ReactNode;
  sheet: Sheet; /** How many plates there are. */ plates: number; placeOf: (id: string) => PlaceOf; open: string | null; onOpen: (id: string | null) => void;
  onPlate: (id: string, plate: number) => void; onHold: (id: string, on: boolean) => void; /** Arranges all again that is not held. */ onArrange: () => void; /** Something was put by hand. */ placed: boolean;
  /** The two printers that share the parts. */ sides: readonly string[] | null; /** What the plates are called, where there are several files. */ plateNames: readonly string[] | null; disabled: boolean; onSend: (id: string, to: 0 | 1) => void; /** Paints its support. */ onPaint: (id: string) => void; /** Those that are tall for their foot. */ tall: ReadonlySet<string>;
}) {
  const { files, choices, reading, problems } = sheet, all = files.flatMap((f) => f.parts), out = all.filter((p) => choiceOf(choices, p.id).done).length, on = useRef<HTMLDivElement>(null);
  // One that was clicked on its plate may be far down in the list.
  useEffect(() => { if (open !== null) on.current?.closest('li')?.scrollIntoView({ block: 'nearest' }); }, [open]);
  const row = (f: SheetFile, p: SheetPartSaid, name: string): ReactNode => {
    const { copies, done } = choiceOf(choices, p.id), at = placeOf(p.id), here = open === p.id, hand = !p.painted && !done, how = howWords(sheet.hows[p.id] ?? {});
    return (
      <li key={p.id} className={here ? 'on' : ''} data-testid="sheet-part">
        <div className="sheet-line" draggable={hand} onDragStart={(e) => { e.dataTransfer.setData(PART_MIME, p.id); e.dataTransfer.effectAllowed = 'move'; }}>
          <input type="checkbox" checked={!done} aria-label={`Print ${name}`} disabled={disabled} data-testid="sheet-print" onChange={(e) => choose(p.id, { done: !e.target.checked })} />
          <span className="print-dots" aria-hidden>{p.hexes.slice(0, 4).map((h) => <i key={h} style={{ background: h }} />)}</span>
          <button type="button" className="sheet-name" aria-expanded={here} data-testid="sheet-name" onClick={() => onOpen(here ? null : p.id)}>{name}</button>
          <span className="sheet-at">{done ? 'not printed' : [copies > 1 && `${copies} ×`, at.name && (sides ? at.name : at.name.toLowerCase()), at.held && 'held', how && 'own settings', p.support && 'painted support', tall.has(p.id) && 'tall for its foot'].filter(Boolean).join(', ')}</span>
        </div>
        {here && !done && (
          <div className="sheet-more" ref={on} data-testid="sheet-more">
            <NumberField label="Copies" value={copies} most={sheetDefaults.mostCopies} testId="sheet-copies" onSet={(v) => choose(p.id, { copies: v })} />
            {sides && <label className="sheet-number"><span>Printer</span><select value={sides.findIndex((s) => at.name?.startsWith(`${s},`))} disabled={at.held} {...(at.held && { 'aria-describedby': 'sheet-printer-why' })} data-testid="sheet-printer" onChange={(e) => onSend(p.id, Number(e.target.value) as 0 | 1)}>{at.name === null && <option value={-1}>Both</option>}{sides.map((s, k) => <option key={s} value={k}>{s}</option>)}</select></label>}
            {sides && at.held && <p className="print-hint" id="sheet-printer-why" data-testid="sheet-printer-why">Held on this printer. Untick “Hold it here” to choose another.</p>}
            {hand && <label className="sheet-number"><span>Plate</span><select value={at.plate ?? ''} data-testid="sheet-plate" onChange={(e) => onPlate(p.id, Number(e.target.value))}>{at.plate === null && <option value="">…</option>}{Array.from({ length: plates }, (_, k) => <option key={k} value={k}>{plateNames?.[k] ?? k + 1}</option>)}<option value={plates}>New plate</option></select></label>}
            {hand && <label className="check"><input type="checkbox" checked={at.held} data-testid="sheet-hold" onChange={(e) => onHold(p.id, e.target.checked)} /> Hold it here</label>}
            {p.flat !== null && <label className="check"><input type="checkbox" checked={p.flat} disabled={disabled} data-testid="sheet-flat" onChange={(e) => void turnPart(p.id, e.target.checked)} /> Best way up</label>}
            {prints && <div className="sheet-prints" data-testid="sheet-prints">{prints}</div>}
            <HowRow more={more} p={p} how={sheet.hows[p.id]} tall={tall.has(p.id)} disabled={disabled} onPaint={() => onPaint(p.id)} />
            <p className="print-hint">{p.sizeMm.map(mm).join(' × ')} mm{p.plate ? `, plate ${p.plate} in its file` : ''}.{p.many ? ` It has many colors and prints in its main one. Cut it by color in ${EDITOR_NAME} to print more of them.` : p.painted ? ' It prints in several colors, so it gets its place by itself.' : ''}</p>
          </div>
        )}
      </li>
    );
  };
  return (
    <Group title={`Parts to print: ${all.length - out}${out ? ` of ${all.length}` : ''}`} testId="sheet-list" help={<HelpMark name="How do I arrange the parts?" testId="sheet-help">{helpLines(
      'Add several files at once, or drop them on this page. “My designs” adds what you saved here, without opening it. Untick a part that is not to be printed, or is printed already.',
      'Drag a part on the plate to move it, or drag its name to another plate. “All plates” shows them beside each other, to drag parts between them. The others stay where they are.',
      'Hold keeps a part in its place when you arrange the rest again.',
      'Layer height, filling, support and walls can be chosen for one part: click it on the plate, or click its name.',
      'All parts of one color on a plate are one object. The lowest is printed first, the tallest last.',
      '“Size” makes all parts of a 3MF file larger or smaller by the same ratio, so they still fit together. “Set by height” works it out from how tall the finished figure is as designed.',
      '“Smoother rounded tops” prints thin layers only near the top of parts such as a head, where steps show. Parts of the same color get thin layers at that height too.',
      '“Print as its designer set it” keeps the layers, walls, filling, brims and support that are saved in a 3MF file, for each part. Speeds come from the printer you choose.',
      'Print cookie cutters and stamps from their own page, with their tested settings.',
    )}</HelpMark>}>
      <div className="sheet-tools"><AddFiles>Add files</AddFiles><SheetDesigns disabled={disabled} />{placed && <button type="button" className="btn" data-testid="sheet-arrange" onClick={onArrange}>Arrange again</button>}</div>
      <p className="print-hint" role="status" hidden={!reading}>{reading && `Reading ${reading}…`}</p>
      {problems.map((t) => <p key={t} className="sheet-problem" role="alert" data-testid="sheet-problem">{t}</p>)}
      {files.map((f) => (
        <section key={f.id} className="sheet-file" aria-label={f.name} data-testid="sheet-file">
          <div className="sheet-head"><strong title={f.name}>{f.name}</strong>{f.heightMm > 0 && <NumberField label={`Height of ${f.name}`} disabled={disabled} quiet value={f.heightMm} most={1000} unit="mm high" testId="sheet-height" onSet={(v) => void setHeight(f.id, v)} />}<button type="button" className="link-btn" aria-label={`Remove ${f.name}`} disabled={disabled} onClick={() => loseFile(f.id)}>Remove</button></div>
          {f.maker && <FileSize file={f} disabled={disabled} />}
          {f.maker && <label className="check"><input type="checkbox" checked={f.maker.on} disabled={disabled} data-testid="sheet-as-made" onChange={(e) => asMade(f.id, e.target.checked)} /> Print as its designer set it</label>}
          {f.parts.some((p) => p.roundTop !== undefined) && <label className="check"><input type="checkbox" checked={!!f.thinTops} disabled={disabled} data-testid="sheet-thin-tops" onChange={(e) => setThinTops(f.id, e.target.checked)} /> Smoother rounded tops <span className="print-hint">takes longer</span></label>}
          {f.maker?.notTaken && <p className="print-hint" data-testid="sheet-not-taken">{f.maker.notTaken}</p>}
          {f.left && <p className="print-hint" data-testid="sheet-left">{f.left}</p>}
          {f.guess && <p className="sheet-guess" data-testid="sheet-guess">The file does not say its size. Check the height.</p>}
          <ul>{namesIn(f).map((name, i) => row(f, f.parts[i]!, name))}</ul>
        </section>
      ))}
    </Group>
  );
}
