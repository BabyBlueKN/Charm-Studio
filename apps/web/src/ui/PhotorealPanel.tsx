import { useState } from 'react';
import { Camera, ImageDown, X } from 'lucide-react';
import { DEFAULT_PHOTOREAL, PHOTOREAL_BACKGROUNDS, type PhotorealBackground } from '@charm-studio/render';
import { useApp, viewportRef } from '../state/app';
import { saveViewImage, setRenderMode, takePicture } from '../state/actions';

const QUALITY = [[64, 'Quick'], [256, 'Good'], [1024, 'Best (slow)']] as const;

/**
 * Photorealistic mode: a bar above the view, so it covers nothing. A picture is made only when its
 * button is pressed; turning the view goes back to the working view (owner 2026-12-17).
 */
export function PhotorealPanel() {
  const { samples, total, on } = useApp((s) => s.photoreal);
  const [settings, setSettings] = useState(() => viewportRef.current?.photoreal.settings ?? DEFAULT_PHOTOREAL);
  const [asked, setAsked] = useState(false);
  const update = (s: Partial<typeof settings>) => {
    const next = { ...settings, ...s };
    setSettings(next);
    viewportRef.current?.setPhotoreal(next);
  };
  const all = total || settings.samples, done = on && samples >= all, busy = asked || (on && !done);
  const make = (): void => {
    setAsked(true);
    void takePicture().finally(() => setAsked(false));
  };
  return (
    <div className="photoreal-panel" role="group" aria-label="Realistic picture" data-testid="photoreal-panel">
      <button type="button" className="btn btn-primary" disabled={busy} onClick={make} data-testid="photoreal-make"><Camera size={16} aria-hidden /> {done ? 'Make it again' : 'Make the picture'}</button>
      <span className="pr-progress" data-testid="photoreal-progress">
        <span role="status">{done ? 'Picture ready' : busy ? 'Making the picture...' : 'Turn the view how you like it, then make the picture.'}</span>
        {busy && <progress max={all} value={samples} aria-label="Picture progress" />}
      </span>
      <label>
        <span>Background</span>
        <select value={settings.background} onChange={(e) => update({ background: e.target.value as PhotorealBackground })} data-testid="photoreal-bg">
          {(Object.keys(PHOTOREAL_BACKGROUNDS) as PhotorealBackground[]).map((b) => (
            <option key={b} value={b}>{PHOTOREAL_BACKGROUNDS[b].label}</option>
          ))}
        </select>
      </label>
      <label>
        <span>Quality</span>
        <select value={settings.samples} onChange={(e) => update({ samples: Number(e.target.value) })} data-testid="photoreal-samples">
          {QUALITY.map(([n, label]) => <option key={n} value={n}>{label}</option>)}
        </select>
      </label>
      <button type="button" className="btn" disabled={!done} onClick={saveViewImage} data-testid="photoreal-save" title={done ? 'Save this picture to your computer (PNG)' : 'Make the picture first'}><ImageDown size={16} aria-hidden /> Save picture</button>
      <button type="button" className="icon-btn" aria-label="Back to the normal view" title="Back to the normal view" onClick={() => setRenderMode('quality')} data-testid="photoreal-close"><X size={16} aria-hidden /></button>
    </div>
  );
}
