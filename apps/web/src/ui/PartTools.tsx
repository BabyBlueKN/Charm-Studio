import { useEffect, useState } from 'react';
import { commands, isEffectivelyLocked, regionCenter, REGION_EDIT_POINT_LIMIT, profilePointCount, type CutterNode, type StampNode } from '@charm-studio/document';
import { create } from 'zustand';
import { Sparkles } from 'lucide-react';
import { Assistant } from '../ai/Assistant';
import { docStore, useApp } from '../state/app';
import { NumberField } from './NumberField';

const useRegion = create<{ id?: string; index?: number; blocked?: boolean }>(() => ({}));

export function AssistantButton() {
  const node = useApp((s) => s.selection.length === 1 && !isEffectivelyLocked(s.project, s.selection[0]!) ? s.project.nodes[s.selection[0]!] : undefined);
  const selected = useRegion();
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && document.querySelector('#design-assistant:popover-open')) event.stopPropagation();
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, []);
  if (!node || (node.kind !== 'stamp' && node.kind !== 'cutter')) return null;
  const region = selected.id === node.id ? selected : undefined;
  return <>
    <button type="button" className="tb-btn" popoverTarget="design-assistant" disabled={region?.blocked}
      title="Charm design assistant" aria-label="Charm design assistant" data-testid="open-assistant"><Sparkles aria-hidden /></button>
    <div id="design-assistant" popover="auto" key={node.id} onToggle={(e) => {
      const panel = e.currentTarget.querySelector('details');
      if (panel) panel.open = e.currentTarget.matches(':popover-open');
    }}>
      {!region?.blocked && <Assistant key={region?.index ?? 'part'} id={node.id} region={region?.index} />}
    </div>
  </>;
}

export function PartTools({ node }: { node: StampNode | CutterNode }) {
  const [open, setOpen] = useState(false);
  const [selection, choose] = useState<number>();
  const detail = node.kind === 'stamp' && !node.artwork.text ? node.artwork.detail : undefined;
  const silhouette = node.kind === 'stamp' ? node.artwork.silhouette : undefined;
  const [drawing, setDrawing] = useState<{ source: NonNullable<typeof detail>; outline: string; paths: string[]; viewBox: string }>();
  useEffect(() => {
    if (!open || !detail) return;
    const worker = new Worker(new URL('../contours/regionView.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => { setDrawing({ ...e.data, source: detail }); worker.terminate(); };
    worker.postMessage({ regions: detail, silhouette });
    return () => worker.terminate();
  }, [detail, silhouette, open]);
  const region = selection === undefined ? undefined : detail?.[selection];
  const editable = !!region && profilePointCount([region]) <= REGION_EDIT_POINT_LIMIT;
  useEffect(() => {
    useRegion.setState({ id: node.id, index: region ? selection : undefined, blocked: !!region && !editable });
    return () => useRegion.setState({}, true);
  }, [node.id, selection, region, editable]);
  const [centerX, centerY] = region && editable ? regionCenter(region) : [0, 0];
  const move = (x: number, y: number) => {
    try { commands.moveStampRegion(docStore, node.id, selection!, x, y); }
    catch (e) { return String(e); }
  };

  return <>
    {detail && <details className="disclosure" data-kind="picture" onToggle={(e) => { setOpen(e.currentTarget.open); if (!e.currentTarget.open) choose(undefined); }}>
      <summary>Artwork regions · {detail.length}</summary>
      <p className="hint">Select a shape in the readable impression. Positive X moves right and positive Y moves up. The dashed original silhouette stays fixed. Overlapping details can merge.</p>
      {open && drawing && drawing.source === detail && <svg className="region-map" width="100%" height="180" viewBox={drawing.viewBox} aria-label="Readable artwork">
        {drawing.paths.map((path, i) => <path key={i} fillRule="evenodd" d={path} className={`region-piece${i === selection ? ' on' : ''}`} onClick={() => choose(i)} />)}
        <path d={drawing.outline} stroke="currentColor" fill="none" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" pointerEvents="none" />
      </svg>}
      <select style={{ maxWidth: '100%' }} value={selection ?? ''} aria-label="Artwork region" onChange={(e) => choose(e.target.value ? Number(e.target.value) : undefined)}>
        <option value="">Whole stamp</option>
        {open && detail.map((_, i) => <option value={i} key={i}>Region {i+1}</option>)}
      </select>
      {editable ? <>
        <NumberField label="Centre X" value={centerX} step={0.1} onCommit={(x) => move(x, centerY)} testId="region-x" />
        <NumberField label="Centre Y" value={centerY} step={0.1} onCommit={(y) => move(centerX, y)} testId="region-y" />
      </> : region && <p>Regions over {REGION_EDIT_POINT_LIMIT.toLocaleString()} vertices are read-only.</p>}
    </details>}
  </>;
}
