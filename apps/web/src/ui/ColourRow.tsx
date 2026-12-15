/**
 * The colour a part has on screen: ready-made colours, a picker, and the exact colour code. Every
 * choice is one undo step; dragging in the picker shows the colour here and applies it once.
 */
import { useEffect, useRef, useState } from 'react';
import { Copy } from 'lucide-react';
import { commands, PALETTE, type NodeId } from '@charm-studio/document';
import { docStore, toast, useApp } from '../state/app';
import { parseHex, recentColours, rememberColour } from './colour';

export function ColourRow({ ids, disabled }: { ids: readonly NodeId[]; disabled?: boolean }) {
  const nodes = useApp((s) => s.project.nodes);
  const used = new Set(ids.map((id) => nodes[id]?.color.toLowerCase()).filter((c): c is string => !!c));
  const current = used.size === 1 ? [...used][0]! : null;
  const [recent, setRecent] = useState(recentColours);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const shown = current ?? '';

  // Another part, an undo or a change from elsewhere replaces what was being typed.
  const key = ids.join(',');
  useEffect(() => { setDraft(null); setError(false); }, [key, current]);

  const set = (colour: string) => {
    setDraft(null);
    setError(false);
    if (colour === current) return;
    try {
      commands.setColor(docStore, ids, colour);
      if (!PALETTE.includes(colour)) setRecent(rememberColour(colour));
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'warning');
    }
  };
  const commit = () => {
    if (draft === null) return;
    const colour = parseHex(draft);
    if (colour) return set(colour);
    if (!draft.trim()) return setDraft(null);
    // The wrong code goes away and the part keeps its colour; the message stays until the next try.
    setDraft(null);
    setError(true);
  };

  // React's onChange is the browser's `input` (many per drag); its `change` comes once, at the end.
  const picked = useRef<(c: string) => void>(set);
  picked.current = set;
  useEffect(() => {
    const el = picker.current!;
    const change = () => picked.current(el.value.toLowerCase());
    el.addEventListener('change', change);
    return () => el.removeEventListener('change', change);
  }, []);

  const copy = () => {
    if (!current) return;
    void navigator.clipboard.writeText(current.toUpperCase()).then(() => toast(`Copied ${current.toUpperCase()}`, 'info'), () => toast('Copying did not work. Select the code and press Ctrl+C.', 'warning'));
  };
  const swatch = (c: string) => (
    <button key={c} type="button" className={`swatch-btn ${c === current ? 'on' : ''}`} style={{ background: c }} title={c.toUpperCase()} aria-label={`Colour ${c}`} aria-pressed={c === current} disabled={disabled} onClick={() => set(c)} />
  );
  const draftColour = draft === null ? null : parseHex(draft);

  return (
    <div className="colour-row">
      {!current && <p className="colour-mixed" data-testid="colour-mixed">Several colours</p>}
      <div className="swatches">{PALETTE.map(swatch)}</div>
      {recent.length > 0 && (
        <div className="colour-recent">
          <span className="field-label" id="colour-recent">Used lately</span>
          <div className="swatches" role="group" aria-labelledby="colour-recent" data-testid="colour-recent">{recent.map(swatch)}</div>
        </div>
      )}
      <div className="colour-code">
        <input ref={picker} type="color" aria-label="Pick any colour" title="Pick any colour" data-testid="colour-picker" value={draftColour ?? current ?? '#ffffff'} disabled={disabled} onChange={(e) => { setDraft(e.target.value.toUpperCase()); setError(false); }} />
        <input type="text" className="text-input" aria-label="Colour code" aria-invalid={error} aria-describedby={error ? 'colour-error' : undefined} data-testid="colour-hex" spellCheck={false} autoComplete="off" maxLength={20} placeholder={current ? '' : '#RRGGBB'} value={draft ?? shown.toUpperCase()} disabled={disabled}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => { setDraft(e.target.value); setError(false); }}
          onBlur={commit}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') { setDraft(null); setError(false); }
          }} />
        <button type="button" className="btn" disabled={!current} data-testid="colour-copy" onClick={copy}><Copy aria-hidden /> Copy</button>
      </div>
      {error && <p className="field-message" role="alert" id="colour-error" data-testid="colour-error">That is not a colour code, so the colour stays as it was. Type one like #E07B24.</p>}
    </div>
  );
}
