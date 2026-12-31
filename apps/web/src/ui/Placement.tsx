/**
 * Where a part sits and how big it measures: Position (with Move by), Rotation and the measured size.
 * Shared by the full properties panel and Cookie Cutter's panel, where they are folded at the bottom.
 */
import { useState } from 'react';
import { aabb, type Vec3 } from '@charm-studio/core';
import { commands, type SceneNode } from '@charm-studio/document';
import type { NodeResult } from '@charm-studio/kernel/browser';
import { docStore, toast, useApp } from '../state/app';
import * as A from '../state/actions';
import { NumberField } from './NumberField';
import { fmt } from './expr';
import { Section } from './Section';
import { useLengths } from '../state/units';

const tryCommit = (fn: () => void): string | void => {
  try {
    fn();
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
};
const act = (fn: () => void) => () => {
  const err = tryCommit(fn);
  if (err) toast(err, 'warning');
};

/**
 * `fold`: a cookie set's part, whose placement has its own memory of what is folded. `one`: of the sections with this name one is open at a time, and these start folded.
 * `plain`: the panel of the Cookie Cutter, with everyday words. Two decimals are shown; the position itself keeps all of them.
 */
export function PlacementSections({ n, result, locked, fold, plain = false, one }: { one?: string | undefined; n: SceneNode; result: NodeResult | undefined; locked: boolean; fold: boolean; plain?: boolean }) {
  const L = useLengths();
  const kernelStatus = useApp((s) => s.kernelStatus);
  const t = n.transform;
  const setPos = (axis: number) => (v: number) =>
    tryCommit(() => {
      const p: Vec3 = [...t.position];
      p[axis] = v;
      commands.setTransform(docStore, n.id, { position: p });
    });
  const setRot = (axis: number) => (v: number) =>
    tryCommit(() => {
      const r: Vec3 = [...t.rotation];
      r[axis] = v;
      commands.setTransform(docStore, n.id, { rotation: r });
    });
  const size = result?.bounds ? aabb.size(result.bounds) : null, folded = fold || !!one, group = one ? { one } : {}, two = (v: number): number => Math.round(v * 100) / 100;
  return (
    <>
      <Section {...group} kind="position" title={`Position${n.parentId ? ' (in group)' : ''}, ${L.unit}`} id={fold ? 'part-position' : 'Position'} defaultOpen={!folded} hint={folded ? t.position.map((v) => L.num(v, 2)).join(', ') : undefined}>
        <div className="xyz axes in-row">
          {[0, 1, 2].map((a) => (
            <NumberField key={a} label={'XYZ'[a]!} value={two(t.position[a]!)} hideUnit disabled={locked} testId={`pos-${'xyz'[a]}`} step={1} onCommit={setPos(a)} />
          ))}
        </div>
        {!n.parentId && <MoveBy disabled={locked} />}
      </Section>
      <Section {...group} kind="turn" title={plain ? 'Turn' : 'Rotation'} id={fold ? 'part-rotation' : 'Rotation'} defaultOpen={!folded} hint={one && `${t.rotation.map((v) => fmt(v, 1)).join(', ')}°`}>
        <div className="xyz axes">
          {[0, 1, 2].map((a) => (
            <NumberField key={a} label={'XYZ'[a]!} value={t.rotation[a]!} unit="deg" disabled={locked} step={15} slider={[-180, 180]} testId={`rot-${'xyz'[a]}`} onCommit={setRot(a)} />
          ))}
        </div>
        <div className="mirror-flags">
          <span>Mirrored</span>
          {[0, 1, 2].map((a) => (
            <label key={a} className="check">
              <input
                type="checkbox"
                checked={t.mirror[a]}
                disabled={locked}
                onChange={(e) => {
                  const m: [boolean, boolean, boolean] = [...t.mirror];
                  m[a] = e.target.checked;
                  act(() => commands.setTransform(docStore, n.id, { mirror: m }))();
                }}
              />
              {'XYZ'[a]}
            </label>
          ))}
        </div>
      </Section>

      <Section {...group} kind="size" title={plain ? 'Measured size' : 'Measured'}
        help={plain ? undefined : n.kind === 'mesh' ? 'Measured on the triangles of the opened file, as they are.' : 'Measured on the exact shape that is saved and printed, not on the picture on screen.'} id={fold ? 'part-measured' : 'Measured (exact B-rep)'} defaultOpen={!folded}>
        {size ? (
          <>
            <p className="readout" data-testid="measured-size">{L.size(size)}</p>
            <p className="readout">Lowest point {L.len(result!.bounds!.min[2])}{result?.volume != null && ` · Volume ${fmt(result.volume / 1000, 3)} cm³`}</p>
          </>
        ) : (
          <p className="readout">{kernelStatus === 'error' ? 'Exact geometry unavailable (kernel error)' : 'Computing…'}</p>
        )}
      </Section>
    </>
  );
}

/** Type how far to move the selected parts (W-39). Each Move is one undo step; the distances stay for the next one. */
function MoveBy({ disabled }: { disabled: boolean }) {
  const [d, setD] = useState<Vec3>([0, 0, 0]);
  const L = useLengths();
  return (
    <div className="move-by" data-testid="move-by">
      <span className="hint">Move by</span>
      <div className="xyz axes in-row">
        {[0, 1, 2].map((a) => (
          <NumberField key={a} label={'XYZ'[a]!} value={d[a]!} hideUnit disabled={disabled} testId={`move-by-${'xyz'[a]}`} step={1}
            onCommit={(v) => setD((old) => { const next: Vec3 = [...old]; next[a] = v; return next; })} />
        ))}
      </div>
      <button type="button" className="btn" disabled={disabled || d.every((v) => v === 0)} data-testid="move-by-go"
        title={`Move by ${L.num(d[0])}, ${L.num(d[1])}, ${L.len(d[2])}`} onClick={() => A.moveBy(d)}>Move</button>
    </div>
  );
}
