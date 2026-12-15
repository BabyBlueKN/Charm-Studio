/** Detail level: a slider through preset levels plus one switch per view overlay. Only the view changes. */
import { X } from 'lucide-react';
import { DETAIL_ITEMS, DETAIL_LEVELS, detailLevelOf, nearestDetailLevel } from '@charm-studio/render';
import { useApp } from '../state/app';
import { setDetail } from '../state/actions';
import { useKeyLabels } from '../state/keyBindings';

export function DetailPanel() {
  const open = useApp((s) => s.detailOpen);
  const detail = useApp((s) => s.detail);
  const peek = useKeyLabels().key('peek');
  if (!open) return null;
  const level = detailLevelOf(detail);
  const position = level ?? nearestDetailLevel(detail);
  const name = level === null ? 'Custom' : DETAIL_LEVELS[level]!.name;
  const close = () => useApp.setState({ detailOpen: false });
  return (
    <section
      className="detail-panel"
      role="dialog"
      aria-labelledby="detail-title"
      data-testid="detail-panel"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          close();
        }
      }}
    >
      <div className="modal-head">
        <h3 id="detail-title">Detail level</h3>
        <button type="button" className="icon-btn tiny" aria-label="Close detail level" onClick={close}>
          <X size={14} />
        </button>
      </div>
      <p className="detail-level-name" data-testid="detail-level-name">{name}</p>
      <input
        type="range"
        className="detail-slider"
        min={0}
        max={DETAIL_LEVELS.length - 1}
        step={1}
        value={position}
        aria-label="Detail level"
        aria-valuetext={name}
        data-testid="detail-slider"
        onChange={(e) => setDetail({ ...DETAIL_LEVELS[Number(e.target.value)]!.flags })}
      />
      <div className="detail-items">
        {DETAIL_ITEMS.map((item) => (
          <label key={item.key} className="check" title={item.hint}>
            <input
              type="checkbox"
              checked={detail[item.key]}
              data-testid={`detail-${item.key}`}
              onChange={(e) => setDetail({ ...detail, [item.key]: e.target.checked })}
            />
            {item.label}
          </label>
        ))}
      </div>
      <p className="hint">This only changes what you see, never your design or the files you save.{peek && ` Hold ${peek} to show everything.`}</p>
    </section>
  );
}
