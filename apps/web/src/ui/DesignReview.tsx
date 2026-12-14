import { useEffect, useRef } from 'react';
import { useReview } from '../state/review';
import { fmt } from './expr';

export function DesignReview() {
  const pending = useReview(s => s.pending);
  const dialog = useRef<HTMLDialogElement>(null);
  const finish = pending?.finish;
  useEffect(() => {
    const el = dialog.current;
    if (!el || !finish) return;
    el.showModal();
    return () => el.close();
  }, [finish]);
  if (!pending) return null;
  const { proofs, loading, error } = pending;
  const matched = proofs.every(p => p.registered);
  return <dialog ref={dialog} className="modal modal-wide" aria-label="Review cookie design"
    style={{ margin: 'auto', overflow: 'auto', maxHeight: '88vh', color: 'inherit' }}
    onCancel={e => { e.preventDefault(); pending.finish(false); }}>
    <h2>Review cookie design</h2>
    <p>{pending.parts.join(' · ')}</p>
    {loading && <p role="status">Building contact sections…</p>}
    {error && <p role="alert">{error}</p>}
    {proofs.map((p,i) => <section key={i}>
      <h3>{p.name} · {p.standard} · {fmt(p.longestMm)} mm</h3>
      <p>Check the {p.mode === 'deboss' ? 'raised crowns' : 'engraving floors'} and one asymmetric detail.</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        {['Working face','Impression'].map((label,index) => <figure key={label} style={{ margin: 0 }}>
          <svg viewBox={p.viewBox} width="185" height="170" role="img" aria-label={label}
            style={{ transform: index ? 'scale(-1,-1)' : 'scaleY(-1)' }}>
            <path fill={index ? '#edc790' : '#bce1ec'} d={p.backing} fillRule="evenodd" />
            <path fill={index ? '#734428' : '#174863'} d={p.face} fillRule="evenodd" />
          </svg>
          <figcaption>{label}</figcaption>
        </figure>)}
        {p.cutters.map((c,j) => <figure key={j} style={{ margin: 0 }}>
          <svg viewBox={c.viewBox} width="185" height="170" role="img" aria-label="Cutter" style={{ transform: 'scaleY(-1)' }}>
            <path fill="#cf803d" d={c.section} fillRule="evenodd" />
          </svg>
          <figcaption>{c.name} · {c.standard}</figcaption>
        </figure>)}
      </div>
      {p.cutters.map((c,j) => <p key={j}>Bore {fmt(c.boreMm)} mm · Outer {fmt(c.longestMm)} mm · Height {fmt(c.heightMm)} mm · Clearance {fmt(c.clearanceMm)} mm</p>)}
      {p.warnings.map((w,j) => <p key={j}>{w}</p>)}
    </section>)}
    {!matched && <p role="alert">Mirror check failed. Review the source and working face before export.</p>}
    <p>Confirm the listed parts and dimensions in the scene. Sections show local CAD geometry before placement. Export transforms, toolpaths and physical fit remain unverified.</p>
    <div className="modal-actions">
      <button className="btn" onClick={() => pending.finish(false)}>Back to design</button>
      <button className="btn btn-primary" data-testid="approve-design" disabled={loading || !!error || !matched}
        onClick={() => pending.finish(true)}>Approve design and export</button>
    </div>
  </dialog>;
}
