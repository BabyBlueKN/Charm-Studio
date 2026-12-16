/** What the Cut tool of the 3D Splitter shows about the chosen part: which way, where, and the cut itself. */
import { Scissors } from 'lucide-react';
import { commands, type Axis, type SceneNode } from '@charm-studio/document';
import * as A from '../state/actions';
import { docStore, toast, useApp } from '../state/app';
import { cutPlace, useSplit } from '../state/split';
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
  const { axis, at } = useSplit();
  const box = useApp((s) => (s.resultsProject === s.project ? s.results.get(n.id)?.bounds ?? null : null));
  const error = useApp((s) => s.results.get(n.id)?.error);
  const long = box ? box.max[axis] - box.min[axis] : 0;
  const cut = () => {
    if (!box) return;
    try {
      const made = commands.cutStraight(docStore, n.id, axis, cutPlace(box, axis, at), box);
      A.setSelection([made[0]!]);
      toast('Cut in two. Both parts are in the list.', 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'warning');
    }
  };
  if (n.parentId) return <p className="hint">This part is inside a group. Choose the group in the list to cut it.</p>;
  return (
    <Section kind="shape" icon={Scissors} title="Cut straight" id="split-cut">
      <p className="hint">The red line shows where the part is cut.</p>
      <div className="split-ways" role="radiogroup" aria-label="Which way to cut">
        {WAYS.map((w) => <button key={w.axis} type="button" role="radio" aria-checked={axis === w.axis} className={axis === w.axis ? 'on' : ''} data-testid={`cut-${'xyz'[w.axis]}`} onClick={() => useSplit.setState({ axis: w.axis })}>{w.label}</button>)}
      </div>
      {box && <NumberField label={WAYS.find((w) => w.axis === axis)!.from} value={Math.round(long * at * 100) / 100} min={0} max={Math.round(long * 100) / 100} step={0.5} slider={[0, Math.round(long * 100) / 100]} disabled={locked} testId="cut-at" onCommit={(v) => useSplit.setState({ at: v / long })} />}
      {box && <p className="hint">The pieces are {L.len(long * at, 1)} and {L.len(long * (1 - at), 1)}.</p>}
      <button type="button" className="btn btn-primary btn-main" disabled={!box || locked || !!error} data-testid="cut-go" onClick={cut}><Scissors aria-hidden /> Cut into two parts</button>
    </Section>
  );
}
