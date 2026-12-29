/** The printers at home, on the Print page (W-85): how each is and how long it still takes; opened, what is in every slot. Nothing is there when no printer is set up on the computer. */
import { useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Camera } from './Camera';
import { LINK_HELP, minutesWords, stateWords, useLivePrinters, type Printer } from './printers';
import { rollName, slotName } from './place';
import './printers.css';

/** For the dot beside it: at work, waiting for somebody, or not to be heard. */
const mood = ({ link, status }: Printer): string => (link === 'connecting' ? 'wait' : link !== 'on' ? 'bad' : status?.fault || status?.phase === 'paused' || status?.phase === 'failed' ? 'look' : status?.phase === 'printing' || status?.phase === 'preparing' ? 'busy' : 'good');

export function MyPrinters() {
  const { list, lost } = useLivePrinters(), id = useId(), mark = useRef<HTMLButtonElement>(null), box = useRef<HTMLDivElement>(null), [open, setOpen] = useState(false);
  if (!list.length) return null;
  const place = (): void => {
    const at = mark.current!.getBoundingClientRect(), wide = box.current!.getBoundingClientRect().width, room = document.documentElement.clientWidth;
    // Below it, or above where there is more room, but never over the tabs: on the page without a print it stands low.
    const below = document.documentElement.clientHeight - at.bottom, above = at.top - (document.querySelector('.print-tab')?.getBoundingClientRect().top ?? 0), up = above > below;
    Object.assign(box.current!.style, {
      left: `${Math.max(8, Math.min(at.right - wide, room - wide - 8))}px`, maxHeight: `${Math.round((up ? above : below) - 14)}px`,
      top: up ? 'auto' : `${at.bottom + 6}px`, bottom: up ? `${below + at.height + 6}px` : 'auto',
    });
  };
  return (
    <div className="my-printers" data-testid="my-printers" onKeyDown={(e) => {
      if (e.key !== 'Escape' || !open) return;
      // Only the list closes: the shortcuts of the app would take the key for themselves.
      e.preventDefault();
      e.stopPropagation();
      box.current!.hidePopover();
    }}>
      <button ref={mark} type="button" className="btn my-printers-open" popoverTarget={id} aria-haspopup="dialog" data-testid="my-printers-open">
        <span className="my-printers-lines">
          {list.map((p) => <span key={p.id} data-testid="printer-line"><i className="printer-dot" data-mood={mood(p)} aria-hidden /><strong>{p.name}</strong><span>{!lost && p.link === 'on' && p.status?.fault && <b>Problem. </b>}{lost ? 'Computer not reachable' : stateWords(p)}</span></span>)}
        </span>
        <ChevronDown aria-hidden />
      </button>
      <div ref={box} id={id} popover="auto" role="dialog" aria-label="My printers" tabIndex={0} className="printers-box" data-testid="printers-box" onToggle={(e) => { setOpen(e.newState === 'open'); if (e.newState === 'open') place(); }}>
        {list.map((p) => <One key={p.id} printer={p} lost={lost} open={open} />)}
      </div>
    </div>
  );
}

function One({ printer: p, lost, open }: { printer: Printer; lost: boolean; open: boolean }) {
  const id = useId(), s = p.link === 'on' ? p.status : undefined, rolls = p.link === 'on' ? p.rolls ?? [] : [], busy = s && s.percent !== null, help = LINK_HELP[p.link];
  return (
    <section aria-labelledby={id} data-testid="printer-one">
      <h2 id={id}>{p.name}{p.name !== p.model && <span> {p.model}</span>}</h2>
      <p>{lost ? 'The computer with Charm Studio does not answer. Trying again.' : stateWords(p)}</p>
      {!lost && help && <p className="printer-help">{help}</p>}
      {s?.job && <p className="printer-job" title={s.job}>{s.job}</p>}
      {busy && <progress max={100} value={s.percent!} aria-label={`${p.name}: how far the print is`} />}
      {busy && s.layer !== null && s.layers !== null && <p className="printer-small">Layer {s.layer} of {s.layers}{s.minutesLeft ? `, ready in ${minutesWords(s.minutesLeft)}` : ''}</p>}
      {s?.fault && <p className="printer-fault" data-testid="printer-fault">The printer reports a problem{s.faultCode && ` (${s.faultCode})`}. Look at its screen.</p>}
      {open && !lost && p.link === 'on' && p.camera && <Camera id={p.id} name={p.name} />}
      {rolls.length > 0 && (
        <ul aria-label={`What is in ${p.name}`}>
          {rolls.map((r) => (
            <li key={`${r.ams} ${r.slot}`} data-testid="printer-roll" data-filled={r.filled}>
              <i style={{ background: r.hex ?? 'transparent' }} aria-hidden /><strong>{slotName(r, rolls)}</strong><span>{rollName(r)}{r.left !== null && `, ${r.left} % left`}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
