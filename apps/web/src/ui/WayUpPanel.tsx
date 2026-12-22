import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { commands, hasFixedPrintPart, topLevelSelection, type PartSupport, type Project } from '@charm-studio/document';
import { splitterDefaults } from '@charm-studio/defaults';
import type { Vec3 } from '@charm-studio/core';
import { bestWayUpSelection } from '../state/actions';
import { docStore, useApp } from '../state/app';
import { PrintExtras } from './PrintExtras';
import { PrintCheckSection } from './PrintCheck';

const usePanel = create(() => ({ open: false }));
export const openWayUp = () => usePanel.setState({ open: true });
const close = () => usePanel.setState({ open: false });
const goals = { least: 'Least support', none: 'No support', strong: 'Strongest' };
const presets: Record<string, { force: Vec3; line: string }> = {
  Hook: { force: [0, 0, -1], line: 'From the top to the hanging tip (down)' },
  Bracket: { force: [1, 0, -1], line: 'From the wall out and down to the shelf' },
  Handle: { force: [1, 0, 0], line: 'From the grip straight out to the right' },
  'Stands on it': { force: [0, 0, 1], line: 'From the foot straight up to the top' },
};

export function WayUpPanel() {
  const open = usePanel(s => s.open);
  const project = useApp(s => s.project);
  const selection = useApp(s => s.selection);
  if (!open) return null;
  const ids = topLevelSelection(project, selection);
  const node = project.nodes[ids[0]!];
  if (!node || ids.length !== 1 || hasFixedPrintPart(project, node.id)) return null;
  return createPortal(<Panel key={node.id} project={project} id={node.id} />, document.body);
}

function Panel({ project, id }: { project: Project; id: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<keyof typeof goals>('least');
  const [preset, setPreset] = useState('Hook');
  const node = project.nodes[id]!;
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  // At the right, so the part and its print check map stay in view beside it.
  return <dialog ref={dialog} aria-label="Get ready to print" onCancel={close}
    style={{ background: 'var(--panel)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 14, width: 440, padding: 18, marginInline: 'auto 16px' }}>
    <div className="modal-head"><h2>Get ready to print</h2><button className="btn" onClick={close}>Close</button></div>
    <PrintCheckSection project={project} id={id} />
    <p>What matters most for {node.name}?</p>
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {(Object.keys(goals) as (keyof typeof goals)[]).map(k =>
        <button key={k} className="btn" aria-pressed={mode === k} onClick={() => setMode(k)}>{goals[k]}</button>)}
    </div>
    {mode === 'strong' && <p><label>How is it used? <select value={preset} onChange={e => setPreset(e.target.value)}>
      {Object.keys(presets).map(name => <option key={name}>{name}</option>)}
    </select></label><br />{presets[preset]!.line}, as drawn. Layers along the force make it stronger this way up.</p>}
    <Results key={mode + preset} mode={mode} preset={preset} id={id} project={project} />
    <label>Supports in the 3MF <select value={node.support ?? 'off'} onChange={e => commands.setSupport(docStore, id, e.target.value as PartSupport)}>
      <option value="off">Off</option><option value="normal">Normal</option><option value="tree">Tree</option>
    </select></label>
    <PrintExtras node={node} />
    <p className="hint">Estimates only. Check supports in Bambu Studio. Shapes only skips print settings.</p>
  </dialog>;
}

function Results({ mode, preset, id, project }: { mode: keyof typeof goals; preset: string; id: string; project: Project }) {
  const [answer, setAnswer] = useState<{ project: Project; result?: Awaited<ReturnType<typeof bestWayUpSelection>>; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    void bestWayUpSelection(id, mode === 'strong' ? { force: presets[preset]!.force } : mode, controller.signal)
      .then(result => setAnswer({ project, result }))
      .catch((error: Error) => setAnswer({ project, error: error.message }));
    return () => controller.abort();
  }, [mode, preset, id, project]);
  if (answer?.project !== project) return <p role="status">Checking ways up...</p>;
  if (!answer.result) return <p role="alert">{answer.error ?? 'Could not check this part. Try again.'}</p>;
  const { picks, choose, unavailable } = answer.result;
  return <div style={{ display: 'grid', gap: 6, marginBlock: 14 }}>
    {unavailable && <span>No position without support found. Here is the best one.</span>}
    {mode === 'none' && !unavailable && <span>Less than {splitterDefaults.wayUp.leastMm3} mm³ of estimated support.</span>}
    {picks.map((p, i) => <button key={i} data-testid={'way-pick-' + i} className="btn"
      style={{ height: 'auto', whiteSpace: 'normal', textAlign: 'left', justifyContent: 'start' }}
      onClick={() => { choose(i); close(); }}>
      <img width="90" height="72" src={p.image} alt="" />
      <span><strong>{Math.round(p.supportMm3)} mm³ support</strong>{mode === 'strong' && <> · {Math.round(p.angle)}° to layers</>}<br />
        {p.heightMm.toFixed(1)} mm high · {Math.round(p.contactMm2)} mm² on plate
        {p.contactMm2 === 0 && <><br />No flat base. It may tip.</>}
        {p.shutInMm3 > 0 && <><br />Support may be trapped inside.</>}</span>
    </button>)}
  </div>;
}
