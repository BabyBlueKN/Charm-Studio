/** Print settings in the saved file, and their quality (owner, 2026-12-19). */
import { EXPORT_QUALITIES } from '../../printing/exportQuality';
import { setExportQuality, usePrinting } from '../../printing/printing';
import { useSimple } from '../../state/uiMode';

export function QualityPicker({ disabled }: { disabled?: boolean }) {
  const q = usePrinting((s) => s.exportQuality);
  const chosen = EXPORT_QUALITIES.find((x) => x.id === q)!;
  const simple = useSimple();
  return (
    <section className="quality-picker" data-testid="export-quality">
      <h4>Print settings</h4>
      <div className="segmented" role="radiogroup" aria-label="Print settings">
        {EXPORT_QUALITIES.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={q === x.id} className={q === x.id ? 'on' : ''} disabled={disabled} title={x.description} data-testid={`export-quality-${x.id}`} onClick={() => setExportQuality(x.id)}>{x.name}</button>
        ))}
      </div>
      <p className="hint">{chosen.description}{q === 'fine' && !simple && ' Follows the Optimise page when you change it there.'}{q !== 'shapes' && ' Every part is solid inside, with three walls and no supports.'}</p>
    </section>
  );
}
