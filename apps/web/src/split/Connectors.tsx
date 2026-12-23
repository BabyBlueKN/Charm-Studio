/** The connector between two parts (CX-57): three small pictures and None, the same wherever one is chosen, and the four sliders of a taper. */
import { useEffect } from 'react';
import { RotateCcw } from 'lucide-react';
import { splitterDefaults } from '@charm-studio/defaults';
import type { TaperShape } from '@charm-studio/mesh';
import { NumberField } from '../ui/NumberField';
import { showTaper, useModel } from './model';
import { TAPER_RANGE, type JoinKind } from './recipe';

export const JOIN_NAMES: Record<JoinKind, string> = { peg: 'Peg', pin: 'Round pin', taper: 'Taper', none: 'None' };
const ABOUT: Record<JoinKind, string> = {
  peg: 'A square peg that is part of one piece, with a hole in the other.',
  pin: 'Round pins that are part of one piece, with holes in the other. Two, where there is room, so that the parts cannot turn.',
  taper: 'The shape of the cut itself, a little smaller and narrower toward its end, slides into the other part.',
  none: 'Two flat faces, held by glue alone.',
};
/** Two parts, one above the other a little apart, cut through, with what goes between them. */
const PICTURES: Record<JoinKind, { above: string; below: string; peg?: string }> = {
  peg: { above: 'M4 2h40v10H4z', below: 'M4 25h14v8h12v-8h14v13H4z', peg: 'M19 12h10v10H19z' },
  pin: { above: 'M4 2h40v11h-7v6l-2 2h-3l-2-2v-6H18v6l-2 2h-3l-2-2v-6H4z', below: 'M4 25h6v7h9v-7h10v7h9v-7h6v13H4z' },
  taper: { above: 'M4 2h40v10h-5l-3 9H12l-3-9H4z', below: 'M4 25h4l3 8h26l3-8h4v13H4z' },
  none: { above: 'M4 4h40v13H4z', below: 'M4 23h40v13H4z' },
};
const KINDS: readonly JoinKind[] = ['peg', 'pin', 'taper', 'none'];

/** `value`: null when there is not one for all of them. */
export function ConnectorPictures({ value, disabled, label, testId, onChoose }: { value: JoinKind | null; disabled: boolean; label: string; testId: string; onChoose: (kind: JoinKind) => void }) {
  return (
    <div className="connector-pictures" role="radiogroup" aria-label={label} data-testid={testId}>
      {KINDS.map((k) => {
        const p = PICTURES[k];
        return (
          <button key={k} type="button" role="radio" aria-checked={value === k} className={value === k ? 'on' : ''} title={ABOUT[k]} disabled={disabled} data-testid={`${testId}-${k}`} onClick={() => { if (value !== k) onChoose(k); }}>
            <svg viewBox="0 0 48 40" width="48" height="40" aria-hidden="true"><path className="above" d={p.above} /><path className="below" d={p.below} />{p.peg && <path className="peg" d={p.peg} />}</svg>
            <span>{JOIN_NAMES[k]}</span>
          </button>
        );
      })}
    </div>
  );
}

const percent = 100;
/** The four numbers of a taper. The cut face and the plug on it are shown through the model and follow them; letting go keeps the numbers. `of`: the joint, or the number in the plan. */
export function TaperSliders({ of, shape, start, disabled, testId, onKeep }: { of: string | number; shape: TaperShape; start: TaperShape; disabled: boolean; testId: string; onKeep: (shape: TaperShape) => void }) {
  const known = JSON.stringify(shape), made = useModel((s) => s.joined);
  // Shown as long as the sliders are: from the first look, and again when the parts were worked out anew.
  useEffect(() => { void showTaper(of, shape); }, [of, known, made]); // eslint-disable-line react-hooks/exhaustive-deps -- by its numbers
  useEffect(() => () => void showTaper(null), []);
  const rows = [
    { key: 'heightMm', label: 'Height', unit: 'mm', step: 0.5, by: 1, about: 'How far it goes into the other part.' },
    { key: 'taperDeg', label: 'Taper', unit: 'deg', step: 1, by: 1, about: 'How much its sides lean in.' },
    { key: 'coverShare', label: 'Size', unit: '%', step: 1, by: percent, about: 'How much of the cut face it covers.' },
    { key: 'gapMm', label: 'Gap', unit: 'mm', step: 0.05, by: 1, about: 'Room around it, on each side.' },
  ] as const;
  return (
    <div className="taper-sliders" data-testid={testId}>
      {rows.map(({ key, label, unit, step, by, about }) => {
        const ends = [TAPER_RANGE[key][0] * by, TAPER_RANGE[key][1] * by] as const, put = (v: number): TaperShape => ({ ...shape, [key]: v / by }), round = (v: number): number => Math.round(v * 100) / 100;
        return (
          <div className="taper-row" key={key}>
            <NumberField label={label} description={about} value={round(shape[key] * by)} unit={unit} min={ends[0]} max={ends[1]} step={step} slider={ends} disabled={disabled} testId={`${testId}-${key}`} onSlide={(v) => void showTaper(of, put(v))} onCommit={(v) => onKeep(put(v))} />
            <button type="button" className="icon-btn" title={`${label} as it started`} aria-label={`Set ${label} back to how it started`} disabled={disabled || Math.abs(shape[key] - start[key]) < 1e-6} data-testid={`${testId}-${key}-reset`} onClick={() => onKeep({ ...shape, [key]: start[key] })}><RotateCcw size={16} /></button>
          </div>
        );
      })}
      <p className="hint">The cut face and the taper are shown through the model. The fit has not been print-tested yet: {splitterDefaults.pegs.gapMm} mm is a start.</p>
    </div>
  );
}
