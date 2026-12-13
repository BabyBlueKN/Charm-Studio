import { useState } from 'react';
import { ImageDown } from 'lucide-react';
import { DEFAULT_PHOTOREAL, PHOTOREAL_BACKGROUNDS, type PhotorealBackground } from '@charm-studio/render';
import { useApp, viewportRef } from '../state/app';
import { saveViewImage } from '../state/actions';

const SAMPLE_CHOICES = [64, 256, 1024];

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
        <span>{done ? 'Render complete' : 'Rendering…'}</span>
        <span>{samples} / {total || settings.samples} samples</span>
      </div>
      <progress max={total || settings.samples} value={samples} aria-label="Render progress" />
      <label>
        Background
        <select value={settings.background} onChange={(e) => update({ background: e.target.value as PhotorealBackground })} data-testid="photoreal-bg">
          {(Object.keys(PHOTOREAL_BACKGROUNDS) as PhotorealBackground[]).map((b) => (
            <option key={b} value={b}>{PHOTOREAL_BACKGROUNDS[b].label}</option>
          ))}
        </select>
      </label>
      <label>
        Samples
        <select value={settings.samples} onChange={(e) => update({ samples: Number(e.target.value) })} data-testid="photoreal-samples">
          {SAMPLE_CHOICES.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <button type="button" className="btn" onClick={saveViewImage} data-testid="photoreal-save" title="Save the image as PNG">
        <ImageDown size={16} /> Save image
      </button>
    </div>
  );
}
