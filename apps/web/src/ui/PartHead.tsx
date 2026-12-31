/**
 * The top of the properties: which part they are about. It stays in sight while the rest scrolls, and has
 * the colour of the chosen row in the list beside it, so the two read as one thing.
 */
import { aabb } from '@charm-studio/core';
import { useLengths } from '../state/units';
import { plainKind, plainPurpose } from './simpleParts';
import { CornerLeftUp } from 'lucide-react';
import { commands, type SceneNode } from '@charm-studio/document';
import * as A from '../state/actions';
import { docStore, toast, useApp } from '../state/app';
import { partPicture } from './PartPicture';

/** `small`: only its size, under the list that has its name. */
export function PartHead({ n, locked, small = false }: { n: SceneNode; locked: boolean; small?: boolean }) {
  const L = useLengths();
  const result = useApp((s) => s.resultsProject === s.project ? s.results.get(n.id) : undefined);
  const size = result?.bounds && !result.error ? aabb.size(result.bounds) : null;
  const kind = plainKind(n);
  const mode = n.kind === 'stamp' ? (n.settings.mode === 'emboss' ? 'Emboss' : 'Deboss') : '';
  const type = n.kind === 'cutter' ? 'Cutter' : kind;
  // "Part" says nothing that the list beside it does not.
  const suffix = type === 'Part' || n.name.toLowerCase().includes(type.toLowerCase()) ? '' : type;
  const help = plainPurpose(n) ?? kind;
  const nodes = useApp((s) => s.project.nodes);
  const picture = partPicture(n, nodes, 44);
  const group = n.parentId ? nodes[n.parentId] : undefined;
  const up = group && <button type="button" className="link-btn part-up" title="Choose the group this is in" data-testid="part-group" onClick={() => A.setSelection([group.id])}><CornerLeftUp size={13} aria-hidden /> In {group.name}</button>;
  // The list right above has its name and its picture.
  if (small) return <div className="part-line" role="group" aria-label="Size of the part" aria-description={help}>{up}<p data-testid={n.kind === 'stamp' ? 'stamp-info' : 'part-size'}>{size ? L.size(size, 2) : '\u00a0'}</p></div>;
  return (
    <header className="part-head">
      {picture && <div className="part-frame">{picture}</div>}
      <div className="part-title">
        <h2 aria-description={help}>
          <textarea rows={1} className="name-input" aria-label="Name" title={`${n.name}\nClick to change the name`} defaultValue={n.name} key={n.name} disabled={locked} data-testid="part-name"
            onBlur={(e) => {
              try {
                commands.rename(docStore, n.id, e.target.value.replace(/\s*\n\s*/g, ' '));
              } catch (x) {
                toast(x instanceof Error ? x.message : String(x), 'warning');
              }
            }}
            onKeyDown={(e) => {
              // The old name stays. The key goes on to the panel, which hands the keyboard back to the list.
              if (e.key === 'Escape') return void (e.currentTarget.value = n.name);
              e.stopPropagation();
              if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
            }} />
          {suffix && <span className="part-kind">{suffix}</span>}{mode && <span>({mode})</span>}
          {locked && <span className="tag">locked</span>}
        </h2>
        {size ? <p data-testid={n.kind === 'stamp' ? 'stamp-info' : 'part-size'}>{L.size(size, 2)}</p> : <p aria-hidden="true">&nbsp;</p>}
        {up}
      </div>
    </header>
  );
}
