import { useState } from 'react';
import { ImageDown } from 'lucide-react';
import { DEFAULT_PHOTOREAL, PHOTOREAL_BACKGROUNDS, type PhotorealBackground } from '@charm-studio/render';
import { useApp, viewportRef } from '../state/app';
import { saveViewImage } from '../state/actions';

const QUALITY = [[64, 'Quick'], [256, 'Good'], [1024, 'Best (slow)']] as const;

/** Photorealistic mode: progress, background, quality and image export. */
export function PhotorealPanel() {
  const { samples, total } = useApp((s) => s.photoreal);
  const [settings, setSettings] = useState(() => viewportRef.current?.photoreal.settings ?? DEFAULT_PHOTOREAL);
  const update = (s: Partial<typeof settings>) => {
    const next = { ...settings, ...s };
    setSettings(next);
    viewportRef.current?.setPhotoreal(next);
  };
  const done = total > 0 && samples >= total;
  return (
    <div className="photoreal-panel" data-testid="photoreal-panel" onPointerDown={(e) => e.stopPropagation()}>
      <div className="pr-progress" data-testid="photoreal-progress" aria-live="polite">
        <span>{done ? 'Picture ready' : 'Making the picture…'}</span>
        <span>{samples} / {total || settings.samples}</span>
      </div>
      <progress max={total || settings.samples} value={samples} aria-label="Picture progress" />
      <label>
        Background
        <select value={settings.background} onChange={(e) => update({ background: e.target.value as PhotorealBackground })} data-testid="photoreal-bg">
          {(Object.keys(PHOTOREAL_BACKGROUNDS) as PhotorealBackground[]).map((b) => (
            <option key={b} value={b}>{PHOTOREAL_BACKGROUNDS[b].label}</option>
          ))}
        </select>
      </label>
      <label>
        Quality
        <select value={settings.samples} onChange={(e) => update({ samples: Number(e.target.value) })} data-testid="photoreal-samples">
          {QUALITY.map(([n, label]) => <option key={n} value={n}>{label}</option>)}
        </select>
      </label>
      <button type="button" className="btn" onClick={saveViewImage} data-testid="photoreal-save" title="Save this picture to your computer (PNG)">
        <ImageDown size={16} /> Save picture
      </button>
    </div>
  );
}
