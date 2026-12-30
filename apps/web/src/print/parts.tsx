/** The pieces the choices of the Print page are made of. */
import { HelpMark } from '../ui/HelpMark';
import { useId, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { NeedLine } from '../inventory/NeedLine';
import { FilamentChoice } from '../ui/FilamentChoice';
import { shortSpool } from './words';
import { Tap } from '../ui/Tap';
import type { Spool } from '@charm-studio/catalog';

export function Group({ title, help, children, testId }: { title: string; /** What there is to know about it, behind "?". */ help?: ReactNode; children: ReactNode; testId?: string }) {
  const id = useId();
  return <section className="print-group" aria-labelledby={id} data-testid={testId}>{help ? <div className="print-title"><h2 id={id}>{title}</h2>{help}</div> : <h2 id={id}>{title}</h2>}{children}</section>;
}

/** One of a few, each with what it means. `wide`: below the others, over the whole width. */
export function Cards<T extends string>({ label, value, options, disabled, testId, onChoose }: { label: string; value: T; options: readonly { id: T; name: string; text: string; wide?: boolean; /** What it takes, as far as that is known. */ note?: string | undefined }[]; disabled?: boolean; testId: string; onChoose: (id: T) => void }) {
  return (
    <div className="print-cards" role="radiogroup" aria-label={label} data-testid={testId}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={o.id === value} tabIndex={o.id === value ? 0 : -1} disabled={disabled} className={`print-card${o.id === value ? ' on' : ''}${o.wide ? ' wide' : ''}`} data-testid={`${testId}-${o.id}`} onClick={() => onChoose(o.id)}>
          <strong>{o.name}</strong><span>{o.text}</span>{o.note && <span className="print-card-note" data-testid={`${testId}-${o.id}-note`}>{o.note.split(', ').map((t, i) => <span key={i}>{i > 0 && ', '}<span>{t}</span></span>)}</span>}
        </button>
      ))}
    </div>
  );
}

/** One of a few that need only their names, side by side. Null: none is chosen yet. */
export function Segments<T extends string>({ label, value, options, disabled, testId, onChoose }: { label: string; value: T | null; options: readonly { id: T; name: string }[]; disabled?: boolean; testId: string; onChoose: (id: T) => void }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label} data-testid={testId}>
      {options.map((o, i) => <button key={o.id} type="button" role="radio" aria-checked={o.id === value} tabIndex={o.id === value || (value === null && !i) ? 0 : -1} disabled={disabled} className={o.id === value ? 'on' : ''} data-testid={`${testId}-${o.id}`} onClick={() => onChoose(o.id)}>{o.name}</button>)}
    </div>
  );
}

/** A choice from a list, in one row. One that cannot be chosen is told as it is. */
export function Pick<T extends string>({ label, note, help, value, options, disabled, testId, onChoose }: { label: string; /** Said beside it, quietly. */ note?: string; /** What it is, behind "?". */ help?: ReactNode; value: T; options: readonly { id: T; name: string }[]; disabled?: boolean; testId: string; onChoose: (id: T) => void }) {
  const id = useId();
  return (
    <div className="print-row">
      <span><label htmlFor={id}>{label}</label>{note && <small className="print-row-note"><Tap>{note}</Tap></small>}{help && <HelpMark what={label}>{help}</HelpMark>}</span>
      <select id={id} value={value} disabled={disabled} data-testid={testId} onChange={(e) => onChoose(e.target.value as T)}>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </div>
  );
}
export const Fact = ({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) => <p className="print-row" data-testid={testId}><span>{label}</span><strong>{children}</strong></p>;

export interface ColourLine {
  key: string;
  /** What has this colour. */
  where: string;
  /** Its colour in the model, where that is known. */
  hex: string | null;
  /** The colours of the model it stands for, when they are several. */
  dots?: readonly string[];
  now: { name: string; colour: string; hex: string; productId: string | null } | null;
  /** Whether it is at home; null: no list of filaments at home. */
  have: boolean | null;
  /** The nearest one at home, when it is missing. */
  near: { spool: Spool; words: string } | null;
}
/** One row for each colour: what it is on, and its filament, which opens the list to choose another. */
export function ColourRow({ line, open, disabled, onOpen, onPick, onNear = onPick, below, children, inOne }: { line: ColourLine; /** One of several that share a filament, which is said over them. */ inOne?: boolean; open: boolean; disabled?: boolean; onOpen: () => void; onPick: (s: { productId: string; colour: string }) => void; /** The nearest one at home is taken. */ onNear?: (s: { productId: string; colour: string }) => void; /** Under the row, always. */ below?: ReactNode; children?: ReactNode }) {
  const { now, have, near } = line, id = useId();
  return (
    <li className="print-colour" data-testid="print-colour">
      <div className="print-row">
        <span className="print-where">{!line.dots && line.hex && <i style={{ background: line.hex }} aria-hidden />}<span>{line.where}{line.dots && <span className="print-dots" aria-hidden>{line.dots.map((h) => <i key={h} style={{ background: h }} />)}</span>}</span></span>
        <button type="button" className="btn" disabled={disabled} aria-expanded={open} aria-controls={id} aria-label={`${line.where}: ${now ? `${now.name} ${now.colour}` : 'no filament chosen'}. Change it`} data-testid="print-filament" onClick={onOpen}>
          <i style={{ background: now?.hex ?? 'transparent' }} aria-hidden /><span>{now ? shortSpool(now.name, now.colour) : 'Choose'}</span><ChevronDown aria-hidden />
        </button>
      </div>
      {have === false && (
        <p className="print-missing" data-testid="print-missing">
          <strong>Not at home.</strong>{near && <> Nearest: {shortSpool(near.spool.product, near.spool.colour)}, {near.words}. <button type="button" className="link-btn" disabled={disabled} data-testid="print-use-near" onClick={() => onNear({ productId: near.spool.productId, colour: near.spool.colour })}>Use it</button></>}
        </p>
      )}
      {!inOne && <NeedLine now={now} disabled={disabled} onPick={onNear} />}
      {open && (
        <div className="print-pick inspector" id={id}>
          {children}
          <FilamentChoice ids={[]} disabled={!!disabled} other={{ now: now && { productId: now.productId, colourName: now.colour }, pick: (f, c) => onPick({ productId: f.id, colour: c.name }) }} />
        </div>
      )}
      {below}
    </li>
  );
}
/** One row for a filament, with all it is used for: what is chosen there goes for all of it, and opened, each can get a filament of its own. */
export function ColourGroup({ line, says, open, disabled, onOpen, onPick, onNear, children }: { line: ColourLine; /** What is in it: "3 shades". */ says: string; open: boolean; disabled?: boolean; onOpen: () => void; onPick: (s: { productId: string; colour: string }) => void; onNear?: (s: { productId: string; colour: string }) => void; children: ReactNode }) {
  const [parts, setParts] = useState(false), id = useId();
  return (
    <ColourRow line={line} open={open} disabled={!!disabled} onOpen={onOpen} onPick={onPick} {...(onNear && { onNear })} below={
      <div className="print-shades">
        <button type="button" className="link-btn" aria-expanded={parts} aria-controls={id} data-testid="print-shades" onClick={() => setParts(!parts)}>{says} with it. {parts ? 'Close' : 'Give one its own'}</button>
        {parts && <ul id={id} className="print-colour-list" aria-label={`${line.where}, one by one`}>{children}</ul>}
      </div>
    } />
  );
}
