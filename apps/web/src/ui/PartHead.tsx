/**
 * The top of the properties: which part they are about. It stays in sight while the rest scrolls, and has
 * the colour of the chosen row in the list beside it, so the two read as one thing.
 */
import type { ReactNode } from 'react';
import { CornerLeftUp } from 'lucide-react';
import { commands, type SceneNode } from '@charm-studio/document';
import * as A from '../state/actions';
import { docStore, toast, useApp } from '../state/app';
import { partPicture } from './PartPicture';

export function PartHead({ n, locked, kind, purpose }: { n: SceneNode; locked: boolean; kind: ReactNode; purpose?: string | null }) {
  const nodes = useApp((s) => s.project.nodes);
  const picture = partPicture(n, nodes, 44);
  const group = n.parentId ? nodes[n.parentId] : undefined;
  return (
    <header className="part-head">
      {picture && <div className="part-frame">{picture}</div>}
      <div className="part-title">
        <h2>{kind}</h2>
        <input className="name-input" aria-label="Name" title="Click to change the name" defaultValue={n.name} key={n.name} disabled={locked} data-testid="part-name"
          onBlur={(e) => {
            try {
              commands.rename(docStore, n.id, e.target.value);
            } catch (x) {
              toast(x instanceof Error ? x.message : String(x), 'warning');
            }
          }}
          onKeyDown={(e) => {
            // The old name stays. The key goes on to the panel, which hands the keyboard back to the list.
            if (e.key === 'Escape') return void (e.currentTarget.value = n.name);
            e.stopPropagation();
            if (e.key === 'Enter') e.currentTarget.blur();
          }} />
        {purpose && <p>{purpose}</p>}
        {group && <button type="button" className="link-btn part-up" title="Choose the group this is in" data-testid="part-group" onClick={() => A.setSelection([group.id])}><CornerLeftUp size={13} aria-hidden /> In {group.name}</button>}
      </div>
    </header>
  );
}
