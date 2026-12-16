/**
 * A plate of handles (owner, 2026-12-16): many at once print quicker than one with every set. Two
 * kinds, for a stamp with the hole and for a flat stamp. They are made as a design of their own; the
 * open one stays in My designs.
 */
import { useState } from 'react';
import { Stamp, X } from 'lucide-react';
import { fixedHandleSpec, flatHandle, handlePlateDefaults, twistLock } from '@charm-studio/defaults';
import { commands } from '@charm-studio/document';
import { docStore, kernel, toast, useApp } from '../state/app';
import * as A from '../state/actions';
import { useLengths } from '../state/units';
import { useSimple } from '../state/uiMode';
import { dialogFocus } from './dialogFocus';
import { MainButton } from './MainButton';
import { NumberField } from './NumberField';

/** The handle from the side, standing on a piece of stamp cut through the middle. */
function HandleOnStamp({ flat }: { flat: boolean }) {
  const t = fixedHandleSpec(flat ? flatHandle.revision : twistLock.revision);
  const r = t.diameter / 2, back = flat ? 2 : 4, deep = twistLock.depth, above = t.height + flatHandle.base;
  return (
    <svg className="handle-pic" viewBox={`-15 ${-above - 2} 30 ${above + 8}`} aria-hidden>
      <path className="handle-pic-stamp" d={flat ? `M-14 0H14V${back}H-14Z` : `M-14 0H${-r}V${deep}H${r}V0H14V${back}H-14Z`} />
      {!flat && <rect className="handle-pic-part" x={-6.5} y={0} width={13} height={2.12} />}
      <path className="handle-pic-part" fillRule="evenodd" d={`M${-r} 0V-.4Q-3.4 -2.4 -3.2 -6Q-3.4 -8.6 -6.6 -10V${-above + 2}Q-6.6 ${-above} -4.6 ${-above}H4.6Q6.6 ${-above} 6.6 ${-above + 2}V-10Q3.4 -8.6 3.2 -6Q3.4 -2.4 ${r} -.4V0ZM-2 -10.5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0Z`} />
    </svg>
  );
}

const KINDS = [
  { flat: false, title: 'For a stamp with a hole', text: 'Twists into the stamp and is glued in.' },
  { flat: true, title: 'For a flat stamp', text: 'Flat underneath, glued onto the back. Same height.' },
] as const;

export function HandlesPage() {
  const open = useApp((s) => s.handlesOpen);
  return open ? <Handles /> : null;
}

function Handles() {
  const L = useLengths();
  const simple = useSimple();
  const keepsOther = useApp((s) => s.project.rootIds.length > 0);
  const [flat, setFlat] = useState(false);
  const [count, setCount] = useState<number>(handlePlateDefaults.count);
  const [busy, setBusy] = useState(false);
  const close = () => useApp.setState({ handlesOpen: false });
  const make = async () => {
    setBusy(true);
    try {
      if (docStore.project.rootIds.length) {
        const epoch = docStore.loadEpoch;
        await A.newProject();
        // The question about unsaved work was answered with "stay".
        if (docStore.loadEpoch === epoch) return;
      }
      commands.addHandles(docStore, { count, flat, projectName: `${count} ${flat ? 'flat ' : ''}handle${count === 1 ? '' : 's'}` });
      close();
      A.setSelection([]);
      await kernel.whenIdle();
      A.fitAll();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="modal-backdrop page">
      <div ref={dialogFocus} tabIndex={-1} aria-modal="false" className={`modal modal-wide${simple ? ' simple' : ''}`} role="dialog" aria-label="Make handles" data-testid="handles-page" onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') close(); }}>
        <div className="modal-head">
          <h2><Stamp size={18} /> Make handles</h2>
          <button type="button" className="icon-btn" aria-label="Close" title="Close" onClick={close}><X size={18} /></button>
        </div>
        <div className="handles-body">
          <h3 className="start-step">Which stamps are they for?</h3>
          <div className="handles-kinds" role="radiogroup" aria-label="Kind of handle">
            {KINDS.map((k) => (
              <button key={k.title} type="button" role="radio" aria-checked={flat === k.flat} className={flat === k.flat ? 'on' : ''} title={k.flat ? flatHandle.revision : twistLock.revision} onClick={() => setFlat(k.flat)} data-testid={k.flat ? 'handles-flat' : 'handles-hole'}>
                <HandleOnStamp flat={k.flat} />
                <b>{k.title}</b>
                <span>{k.text}</span>
              </button>
            ))}
          </div>
          <h3 className="start-step">How many?</h3>
          <div className="handles-count">
            <div className="segmented" role="group" aria-label="How many handles">
              {handlePlateDefaults.choices.map((c) => <button key={c} type="button" aria-pressed={count === c} className={count === c ? 'on' : ''} onClick={() => setCount(c)} data-testid={`handles-${c}`}>{c}</button>)}
            </div>
            <NumberField label="Another number" value={count} unit="" min={1} max={handlePlateDefaults.maxCount} step={1} testId="handles-count" onCommit={(v) => setCount(Math.round(v))} />
          </div>
          <p className="hint">Each stamp needs its own handle, because the handle is glued. A handle stands {L.len(twistLock.height + flatHandle.base, 1)} above the stamp.</p>
        </div>
        <div className="modal-actions">
          <p className="you-get" data-testid="you-get">
            <span>You get {count === 1 ? 'one handle' : `${count} handles`}, ready to save for printing.</span>
            {keepsOther && <small>They open as a new design. The one you have open stays in My designs.</small>}
          </p>
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <MainButton ready={!busy} waiting={busy} onPress={() => void make()} testId="handles-make">{count === 1 ? 'Make the handle' : `Make ${count} handles`}</MainButton>
        </div>
      </div>
    </div>
  );
}
