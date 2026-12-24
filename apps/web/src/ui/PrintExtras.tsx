/**
 * Brim and seam for one part (Orca research items 1 and 3, owner 2026-12-20). Plain words; nothing chosen
 * leaves both to the slicer, as before. Saved with print settings; Shapes only leaves them out.
 */
import { brimFixed, commands, type PartBrim, type PartIroning, type PartSeam, type SceneNode } from '@charm-studio/document';
import { docStore, toast } from '../state/app';

const attempt = (fn: () => void) => {
  try { fn(); } catch (e) { toast(e instanceof Error ? e.message : String(e), 'warning'); }
};

const BRIMS: [PartBrim | '', string][] = [['', 'As the slicer decides'], ['none', 'Nothing extra'], ['full', 'A full ring around it']];
const IRONINGS: [PartIroning | '', string][] = [['', 'As the slicer decides'], ['off', 'No'], ['topmost', 'Only the very top'], ['top', 'Every flat top']];
const SEAMS: [PartSeam | '', string][] = [['', 'As the slicer decides'], ['back', 'At the back'], ['nearest', 'At the nearest corner'], ['random', 'Scattered']];

export const PRINT_EXTRAS_HELP = "A ring around its foot helps a thin, tall part stay down. Pull it off after printing. Smoothing the top makes it shiny and flat but takes longer. Saved with print settings, not with Shapes only.";

/** `short`: the panel of the Cookie Cutter, one line for each, with the explanation behind the "?" of the section. */
export function PrintExtras({ node, disabled, short = false }: { node: SceneNode; disabled?: boolean; short?: boolean }) {
  const set = (extras: Parameters<typeof commands.setPrintExtras>[2]) => attempt(() => commands.setPrintExtras(docStore, node.id, extras));
  return (
    <div className={`print-extras${short ? ' short' : ''}`} data-testid="print-extras">
      {!brimFixed(node.kind) && (
        <label><span>{short ? 'Stick to the plate' : 'Help it stick to the plate'}</span>
          <select value={node.brim === 'ears' ? 'none' : node.brim ?? ''} disabled={disabled} data-testid="print-brim" onChange={(e) => set({ brim: (e.target.value || null) as PartBrim | null })}>
            {BRIMS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </label>
      )}
      <label><span>{short ? 'Layer start' : 'Where each layer starts'}</span>
        <select value={node.seam ?? ''} disabled={disabled} data-testid="print-seam" onChange={(e) => set({ seam: (e.target.value || null) as PartSeam | null })}>
          {SEAMS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
      </label>
      <label><span>Smooth the top</span>
        <select value={node.ironing ?? ''} disabled={disabled} data-testid="print-ironing" onChange={(e) => set({ ironing: (e.target.value || null) as PartIroning | null })}>
          {IRONINGS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
      </label>
      {!short && <p className="hint">{PRINT_EXTRAS_HELP}</p>}
    </div>
  );
}
