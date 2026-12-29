/**
 * The tab Printers (owner, 2026-12-29; W-85): every printer at home, how far it is, its temperatures, its camera and what is in it. It belongs
 * to no design. It only shows: nothing here can start, stop or change a print. The tab is there only when printers were added on the computer.
 */
import { useEffect, useId } from 'react';
import { ChevronLeft } from 'lucide-react';
import { dialogFocus, trapTab } from '../ui/dialogFocus';
import { Camera } from './Camera';
import { usePrintersOnPhone } from './open';
import { rollName, slotName } from './place';
import { heatWords, LINK_HELP, minutesWords, moodOf, stateOnly, tempsOf, useLivePrinters, usePrinters, type Printer } from './printers';
import './printers.css';

export function PrintersTab({ inert }: { inert: boolean }) {
  return <section className="printers-page" aria-label="Printers" data-testid="printers" tabIndex={0} inert={inert}><Printers /></section>;
}

/** Over the page of the phone, until it is closed. */
export function PhonePrinters() {
  const close = (): void => usePrintersOnPhone.setState({ on: false }), there = usePrinters((s) => s.added);
  // A no from the server: not for this person any more.
  useEffect(() => { if (!there) close(); }, [there]);
  return (
    <section ref={dialogFocus} tabIndex={-1} className="phone-printers" role="dialog" aria-modal="true" aria-labelledby="printers-title" data-testid="printers" onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } else trapTab(e, e.currentTarget); }}>
      <header><button type="button" aria-label="Back" data-testid="printers-close" onClick={close}><ChevronLeft aria-hidden /></button><h2 id="printers-title">Printers</h2></header>
      <div className="printers-page" role="group" aria-label="My printers" tabIndex={0}><Printers /></div>
    </section>
  );
}

function Printers() {
  const { list, lost } = useLivePrinters();
  return (
    <>
      {(lost || !list.length) && <p className="printers-wait" role="status" data-testid="printers-wait">{lost ? 'The computer with Charm Studio does not answer. Trying again.' : 'Asking your printers…'}</p>}
      <div className="printers-grid">{list.map((p) => <One key={p.id} printer={p} lost={lost} />)}</div>
    </>
  );
}

function One({ printer: p, lost }: { printer: Printer; lost: boolean }) {
  const id = useId(), on = p.link === 'on' && !lost, s = on ? p.status : undefined, rolls = on ? p.rolls ?? [] : [], busy = s && s.percent !== null, help = LINK_HELP[p.link], temps = on ? tempsOf(p) : [];
  return (
    <article className="printer-one" aria-labelledby={id} data-testid="printer-one">
      <h2 id={id}>{p.name}{p.name !== p.model && <span> {p.model}</span>}</h2>
      <div className="printer-now">
        <p data-testid="printer-state"><i className="printer-dot" data-mood={lost ? 'wait' : moodOf(p)} aria-hidden />{lost ? 'Not known now' : stateOnly(p)}</p>
        {busy && <strong data-testid="printer-percent">{s.percent} %</strong>}
      </div>
      {!lost && help && <p className="printer-help">{help}</p>}
      {busy && <progress max={100} value={s.percent!} aria-label={`${p.name}: how far the print is`} />}
      {busy && (!!s.minutesLeft || (s.layer !== null && s.layers !== null)) && (
        <p className="printer-far" data-testid="printer-far">{!!s.minutesLeft && <span>{minutesWords(s.minutesLeft)} left</span>}{s.layer !== null && s.layers !== null && <span>Layer {s.layer} of {s.layers}</span>}</p>
      )}
      {s?.job && <p className="printer-job" title={s.job}>{s.job}</p>}
      {s?.fault && <p className="printer-fault" data-testid="printer-fault">The printer reports a problem{s.faultCode && ` (${s.faultCode})`}. Look at its screen.</p>}
      {on && p.camera && <Camera id={p.id} name={p.name} />}
      {temps.length > 0 && <dl className="printer-temps" data-testid="printer-temps">{temps.map((t) => <div key={t.name}><dt>{t.name}</dt><dd>{heatWords(t)}</dd></div>)}</dl>}
      {rolls.length > 0 && (
        <ul aria-label={`What is in ${p.name}`}>
          {rolls.map((r) => (
            <li key={`${r.ams} ${r.slot}`} data-testid="printer-roll" data-filled={r.filled}>
              <i style={{ background: r.hex ?? 'transparent' }} aria-hidden /><strong>{slotName(r, rolls)}</strong><span>{rollName(r)}{r.left !== null && `, ${r.left} % left`}</span>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
