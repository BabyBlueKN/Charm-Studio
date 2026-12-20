/**
 * Brim and seam for one part (Orca research items 1 and 3, owner 2026-12-20). Plain words; nothing chosen
 * leaves both to the slicer, as before. Saved with print settings; Shapes only leaves them out.
 */
import { brimFixed, commands, type PartBrim, type PartIroning, type PartSeam, type SceneNode } from '@charm-studio/document';
import { docStore, toast } from '../state/app';

const attempt = (fn: () => void) => {
  try { fn(); } catch (e) { toast(e instanceof Error ? e.message : String(e), 'warning'); }
};

const BRIMS: [PartBrim | '', string][] = [['', 'As the slicer decides'], ['none', 'Nothing extra'], ['ears', 'Small ears at the corners'], ['full', 'A full ring around it']];
const IRONINGS: [PartIroning | '', string][] = [['', 'As the slicer decides'], ['off', 'No'], ['topmost', 'Only the very top'], ['top', 'Every flat top']];
const SEAMS: [PartSeam | '', string][] = [['', 'As the slicer decides'], ['back', 'At the back'], ['nearest', 'At the nearest corner'], ['random', 'Scattered']];

export function PrintExtras({ node, disabled }: { node: SceneNode; disabled?: boolean }) {
  const set = (extras: Parameters<typeof commands.setPrintExtras>[2]) => attempt(() => commands.setPrintExtras(docStore, node.id, extras));
  return (
    <div className="print-extras" data-testid="print-extras">
      {!brimFixed(node.kind) && (
        <label>Help it stick to the plate
          <select value={node.brim ?? ''} disabled={disabled} data-testid="print-brim" onChange={(e) => set({ brim: (e.target.value || null) as PartBrim | null })}>
            {BRIMS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </label>
      )}
      <label>Where each layer starts
        <select value={node.seam ?? ''} disabled={disabled} data-testid="print-seam" onChange={(e) => set({ seam: (e.target.value || null) as PartSeam | null })}>
          {SEAMS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
      </label>
      <label>Smooth the top
        <select value={node.ironing ?? ''} disabled={disabled} data-testid="print-ironing" onChange={(e) => set({ ironing: (e.target.value || null) as PartIroning | null })}>
          {IRONINGS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
      </label>
      <p className="hint">Small ears help thin, tall parts stay down and snap off after printing. Smoothing the top makes it shiny and flat but takes longer. Saved with print settings, not with Shapes only.</p>
    </div>
  );
}
