/**
 * Inspect & Repair (offline). Lists problems in the relief draft with a proposed fix for each.
 * Restorable fixes (exclude) start checked; hole filling erases artwork, so it starts unchecked and
 * needs its own confirmation. Checked fixes are applied as one revisioned, undoable edit. Findings
 * fixed by a reviewed command (Reinforce, Clean outlines, text editing, design decisions) only
 * select their features. Any change to the design discards the list.
 */
import { useEffect, useRef, useState } from 'react';
import type { ReliefArtwork, ReliefPreview } from '@charm-studio/document';
import { commitRelief, type ArtworkSelection } from '../editor/artworkTree';
import { applyRepairs, inspectDraft, type Finding } from '../editor/inspect';
import { docStore, toast } from '../state/app';

interface Held { findings: Finding[]; base: { projectId: string; revision: number }; draft: ReliefArtwork; checked: Set<string>; confirmed: Set<string>; withPreview: boolean }

export function InspectRepair({ draft, preview, minCrownMm, select }: { draft: ReliefArtwork; preview?: ReliefPreview; minCrownMm: number; select: (s: ArtworkSelection) => void }) {
  const [held, setHeld] = useState<Held>();
  const ref = useRef<Held | undefined>(undefined);
  const hold = (h: Held | undefined) => { ref.current = h; setHeld(h); };
  useEffect(() => docStore.subscribe(() => {
    if (ref.current && docStore.revision !== ref.current.base.revision) hold(undefined);
  }), []);

  const inspect = () => {
    try {
      const findings = inspectDraft(draft, { minCrownMm, preview });
      hold({ findings, base: { projectId: docStore.project.id, revision: docStore.revision }, draft, withPreview: !!preview,
        checked: new Set(findings.filter((f) => f.suggested).map((f) => f.id)), confirmed: new Set() });
    } catch (err) { toast(err instanceof Error ? err.message : String(err), 'error'); }
  };
  const toggle = (set: 'checked' | 'confirmed', id: string, on: boolean) => {
    if (!held) return;
    const next = new Set(held[set]);
    if (on) next.add(id); else next.delete(id);
    hold({ ...held, [set]: next });
  };
  const fixable = held?.findings.filter((f) => f.action !== 'select') ?? [];
  const accepted = fixable.filter((f) => held!.checked.has(f.id));
  const unconfirmed = accepted.filter((f) => f.destructive && !held!.confirmed.has(f.id));
  const apply = () => {
    if (!held || !accepted.length || unconfirmed.length) return;
    try {
      const next = applyRepairs(held.draft, accepted);
      const reply = commitRelief(docStore, held.base, next);
      if (reply.issues.length) { toast(reply.issues.map((i) => i.message).join(' '), 'error'); return; }
      const ex = accepted.filter((f) => f.action === 'exclude').reduce((t, f) => t + f.entityIds.length, 0);
      const fill = accepted.filter((f) => f.action === 'fillHoles').length;
      toast(`Applied ${accepted.length} repair${accepted.length === 1 ? '' : 's'}: ${ex} feature${ex === 1 ? '' : 's'} excluded, ${fill} cavit${fill === 1 ? 'y' : 'ies'} filled. One Undo reverts them.`, 'success', 6000);
    } catch (err) { toast(err instanceof Error ? err.message : String(err), 'error'); }
  };

  return (
    <details className="inspect-repair" data-testid="inspect-repair">
      <summary>Inspect &amp; repair</summary>
      <p className="hint">Offline checks of this draft{preview ? ' and its latest geometry check' : ''}. Nothing changes until you apply.</p>
      <button type="button" onClick={inspect}>Inspect design</button>
      {held && (held.findings.length === 0
        ? <p className="hint" role="status">No problems found by these checks{held.withPreview ? '' : ' (run the geometry check for wall and solid findings)'}. This does not prove the stamp will print or release.</p>
        : <>
          <p className="hint" role="status">{held.findings.length} finding{held.findings.length === 1 ? '' : 's'}{held.withPreview ? '' : '; wall and solid findings need the geometry check'}.</p>
          <ul className="inspect-findings">
            {held.findings.map((f) => <li key={f.id} data-kind={f.kind}>
              {f.action === 'select'
                ? <span>{f.message} <em>{f.next}.</em></span>
                : <label><input type="checkbox" checked={held.checked.has(f.id)} onChange={(e) => toggle('checked', f.id, e.target.checked)} />
                  {' '}{f.action === 'exclude' ? 'Exclude' : 'Fill holes'}: {f.message}</label>}
              {f.action === 'fillHoles' && held.checked.has(f.id) && <label className="row"><input type="checkbox" checked={held.confirmed.has(f.id)}
                onChange={(e) => toggle('confirmed', f.id, e.target.checked)} /> I accept erasing the inner artwork</label>}
              {' '}<button type="button" className="link" onClick={() => select({ keys: f.entityIds, anchor: f.entityIds[0] ?? null })}>Select</button>
            </li>)}
          </ul>
          {fixable.length > 0 && <button type="button" disabled={!accepted.length || unconfirmed.length > 0} onClick={apply}
            title={unconfirmed.length ? 'Confirm each hole filling first' : undefined}>Apply {accepted.length} repair{accepted.length === 1 ? '' : 's'}</button>}
        </>)}
    </details>
  );
}
