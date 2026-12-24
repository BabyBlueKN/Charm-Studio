/** What the Cut tool of the 3D Splitter shows about the chosen part: which way, where, and the cut itself. */
import { Scissors } from 'lucide-react';
import type { Axis, SceneNode } from '@charm-studio/document';
import * as A from '../state/actions';
import { useApp } from '../state/app';
import { useSplit } from '../state/split';
import { useLengths } from '../state/units';
import { NumberField } from './NumberField';
import { Section } from './Section';

const WAYS: { axis: Axis; label: string; from: string }[] = [
  { axis: 0, label: 'Left and right', from: 'From the left' },
  { axis: 1, label: 'Front and back', from: 'From the front' },
  { axis: 2, label: 'Top and bottom', from: 'From the bottom' },
];

export function CutPanel({ n, locked }: { n: SceneNode; locked: boolean }) {
  const L = useLengths();
  const { axis, at, trying, giveUp } = useSplit();
  const box = useApp((s) => (s.resultsProject === s.project ? s.results.get(n.id)?.bounds ?? null : null));
  const error = useApp((s) => s.results.get(n.id)?.error);
  const long = box ? box.max[axis] - box.min[axis] : 0;
  if (n.parentId) return <p className="hint">This part is inside a group. Choose the group in the list to cut it.</p>;
  return (
    <Section kind="shape" icon={Scissors} title="Cut straight" id="split-cut">
      <p className="hint">The red line shows where the part is cut.</p>
      <div className="split-ways" role="radiogroup" aria-label="Which way to cut">
        {WAYS.map((w) => <button key={w.axis} type="button" role="radio" aria-checked={axis === w.axis} className={axis === w.axis ? 'on' : ''} data-testid={`cut-${'xyz'[w.axis]}`} onClick={() => useSplit.setState({ axis: w.axis })}>{w.label}</button>)}
      </div>
      {box && <NumberField label={WAYS.find((w) => w.axis === axis)!.from} value={Math.round(long * at * 100) / 100} min={0} max={Math.round(long * 100) / 100} step={0.5} slider={[0, Math.round(long * 100) / 100]} disabled={locked} testId="cut-at" onCommit={(v) => useSplit.setState({ at: v / long })} />}
      {box && <p className="hint">The pieces are {L.len(long * at, 1)} and {L.len(long * (1 - at), 1)}.</p>}
      <button type="button" className="btn btn-primary btn-main" disabled={!box || locked || !!error} aria-busy={trying} data-testid="cut-go" onClick={() => void A.cutInTwo(n.id, axis, at)}><Scissors aria-hidden /> {trying ? 'Cutting…' : 'Cut into two parts'}</button>
      {giveUp && <button type="button" className="btn" data-testid="cut-stop" onClick={giveUp}>Cancel</button>}
    </Section>
  );
}
