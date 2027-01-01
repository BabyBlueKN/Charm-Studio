/** What is said while a 3D model goes from the 3D Editor to the 3D Splitter or back, and the question before a split would have to be made again (`state/sharedModel.ts`). */
import { useEffect, useRef } from 'react';
import { useShared } from '../state/sharedModel';
import './sharedModel.css';

export function SharedModel() {
  const { busy, ask } = useShared(), dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (ask) dialog.current?.showModal(); }, [ask]);
  return (
    <>
      {busy && <div className="shared-busy" role="status" data-testid="shared-busy"><span className="spinner" aria-hidden />{busy}</div>}
      {ask && (
        <dialog ref={dialog} className="shared-ask" aria-labelledby="shared-ask-title" data-testid="shared-ask" onCancel={(e) => { e.preventDefault(); ask.answer(false); }}>
          <h2 id="shared-ask-title">The shape was changed in Edit</h2>
          <p>{ask.parts > 1 ? `“${ask.name}” is split into ${ask.parts} parts here. The changed shape comes in one piece: the cuts and connectors are gone from it, and it has to be split again.` : ask.cut ? `“${ask.name}” was worked on here. That has to be done again on the changed shape.` : `“${ask.name}” was changed here too.`}{ask.hidden > 0 && ` ${ask.hidden === 1 ? 'The hidden part comes along and shows here again.' : `The ${ask.hidden} hidden parts come along and show here again.`}`} Undo brings back what you have now, and it stays in Your 3D models.</p>
          <footer>
            <button type="button" className="btn" data-testid="shared-keep" onClick={() => ask.answer(false)}>{ask.parts > 1 ? 'Keep my split' : 'Keep this one'}</button>
            <button type="button" className="btn btn-primary" data-testid="shared-use" onClick={() => ask.answer(true)}>Use the changed shape</button>
          </footer>
        </dialog>
      )}
    </>
  );
}
