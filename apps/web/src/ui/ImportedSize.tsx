import { commands, type ImportedNode } from '@charm-studio/document';
import type { NodeResult } from '@charm-studio/kernel/browser';
import { docStore } from '../state/app';
import { NumberField, sliderEnds } from './NumberField';

const SIDES = [['Width', 'widthMm'], ['Depth', 'depthMm'], ['Height', 'heightMm']] as const;

/** The size of a part opened from a STEP file: one factor for all sides, so that round stays exactly round. */
export function ImportedSize({ n, result, locked }: { n: ImportedNode; result: NodeResult | undefined; locked: boolean }) {
  const info = result?.info;
  return (
    <>
      {info && SIDES.map(([label, key]) => {
        const now = info[key]!;
        return (
          <NumberField key={key} label={label} value={now} unit="mm" min={0.01} step={1} slider={sliderEnds(1, undefined, now)} disabled={locked} testId={`imported-${label.toLowerCase()}`}
            onCommit={(v) => {
              try {
                commands.resize(docStore, n.id, [v / now, v / now, v / now]);
              } catch (e) {
                return e instanceof Error ? e.message : String(e);
              }
            }} />
        );
      })}
      <p className="hint">The part keeps its proportions: the three sides change together.</p>
      <p className="hint" data-testid="imported-from">Exact shape from {n.source.fileName}{n.source.unit && n.source.unit !== 'millimetres' ? `, drawn in ${n.source.unit.replace('metre', 'meter')}` : ''}.</p>
    </>
  );
}
