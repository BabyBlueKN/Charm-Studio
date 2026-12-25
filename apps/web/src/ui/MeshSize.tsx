import type { Vec3 } from '@charm-studio/core';
import { commands, meshSize, type MeshNode } from '@charm-studio/document';
import { docStore } from '../state/app';
import { useLinkedSides } from '../state/partSnap';
import { NumberField, sliderEnds } from './NumberField';

/** The size of a part opened as triangles (STL, OBJ, GLB, 3MF), along its own directions. */
export function MeshSize({ n, locked }: { n: MeshNode; locked: boolean }) {
  const linked = useLinkedSides((s) => s.on), size = meshSize(n);
  return (
    <>
      {(['X', 'Y', 'Z'] as const).map((label, a) => {
        const now = size[a]!;
        return (
          <NumberField key={label} label={label} value={Number(now.toFixed(2))} hideUnit min={0.01} step={1} slider={sliderEnds(1, undefined, now)} disabled={locked || !now} testId={`mesh-${label.toLowerCase()}`}
            onCommit={(v) => {
              try {
                const f = v / now;
                commands.resize(docStore, n.id, [0, 1, 2].map((d) => (linked || d === a ? f : 1)) as Vec3);
              } catch (e) {
                return e instanceof Error ? e.message : String(e);
              }
            }} />
        );
      })}
      <label className="check"><input type="checkbox" checked={linked} disabled={locked} data-testid="mesh-linked" onChange={(e) => useLinkedSides.setState({ on: e.target.checked })} /> Keep proportions</label>
    </>
  );
}
