/** "Test which support comes off": print the small samples, pull the support off each, and say how it went. See `letGoTest.ts`. */
import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { filamentById, printerById } from '@charm-studio/catalog';
import { useOwned } from '../printing/ownedFilaments';
import { usePrinting } from '../printing/printing';
import { testProducts, useFitNow } from '../split/fitTest';
import { toast } from '../state/app';
import { isLearning, useLearning } from '../state/learning';
import { dialogFocus, trapTab } from '../ui/dialogFocus';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { answersFor, bestNow, closeLetGoTest, keepLetGo, LET_GO, ribsWereBetter, saveLetGoPiece, SHAPE_NAMES, standsFree, useLetGoTest, WAY_NAMES } from './letGoTest';
import '../split/fitTest.css';

const GRADES = [1, 2, 3, 4, 5], KINDS = ['easy', 'smooth', 'weak'] as const;
type Kind = (typeof KINDS)[number];
export function LetGoTestDialog() {
  return useLetGoTest((s) => s.open) ? <LetGoTest /> : null;
}
function LetGoTest() {
  useLearning();
  const now = useFitNow(), catalog = usePrinting((p) => p.catalog), owned = useOwned((o) => o.list), [picked, setPicked] = useState<string | null>(null), [half, setHalf] = useState<Record<string, number>>({}), [moves, setMoves] = useState<Record<string, boolean>>({}), [saving, setSaving] = useState(false);
  const products = catalog ? testProducts(catalog, owned) : { mine: [], rest: [] }, productId = picked ?? now.productIds?.[0] ?? products.mine[0]?.id ?? products.rest[0]?.id ?? '', printerId = now.printerId ?? '';
  const on = catalog && printerById(catalog, printerId) && filamentById(catalog, productId) ? { printerId, productId } : null, answers = on ? answersFor(catalog, on) : [], better = on ? ribsWereBetter(catalog, on) : null, best = on ? bestNow(catalog, on) : [];
  const movedOf = (sample: number): boolean => moves[`${productId} ${sample}`] ?? answers.find((a) => a.sample === sample)?.moved ?? false;
  const keep = (sample: number, now: Partial<Record<Kind, number>>, moved: boolean): void => {
    if (!on) return;
    const kept = answers.find((a) => a.sample === sample), of = (k: Kind): number | undefined => (k !== 'smooth' && standsFree(sample)) ? 5 : now[k] ?? half[`${productId} ${sample} ${k}`] ?? kept?.[k], easy = of('easy'), smooth = of('smooth'), weak = of('weak');
    if (easy !== undefined && smooth !== undefined && weak !== undefined && !keepLetGo(catalog, on, sample, { easy, smooth, weak, moved })) toast(isLearning() ? 'This browser could not store that.' : 'Learning is off, so this is not kept. Turn it on in Settings.', 'warning');
  };
  const grade = (sample: number, what: Kind, v: number): void => { setHalf({ ...half, [`${productId} ${sample} ${what}`]: v }); keep(sample, { [what]: v }, movedOf(sample)); };
  const move = (sample: number, v: boolean): void => { setMoves({ ...moves, [`${productId} ${sample}`]: v }); keep(sample, {}, v); };
  const save = async (): Promise<void> => {
    if (!on || !catalog) return;
    setSaving(true);
    try { await saveLetGoPiece(catalog, on); } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); } finally { setSaving(false); }
  };
  return (
    <div className="modal-backdrop">
      <div ref={dialogFocus} tabIndex={-1} className="modal fit-test" role="dialog" aria-modal="true" aria-labelledby="let-go-title" data-testid="let-go-test" onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape' && !e.defaultPrevented) closeLetGoTest(); trapTab(e, e.currentTarget); }}>
        <div className="modal-head">
          <h2 id="let-go-title">Test which support comes off</h2>
          <button type="button" className="icon-btn" aria-label="Close" title="Close" onClick={closeLetGoTest}><X /></button>
        </div>
        <div className="fit-on">
          <label className="wide"><span>Filament</span><select value={productId} disabled={!catalog} data-testid="let-go-filament" onChange={(e) => setPicked(e.target.value)}>
            {products.mine.length > 0 && <optgroup label="My filaments">{products.mine.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</optgroup>}
            <optgroup label={products.mine.length ? 'Others' : 'Filaments'}>{products.rest.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</optgroup>
          </select></label>
        </div>
        <section>
          <h3><b>1</b> Print the samples <small>about 45 min</small></h3>
          <div className="fit-save">
            <button type="button" className="btn btn-primary" disabled={!on || saving} data-testid="let-go-save" onClick={() => void save()}><Download aria-hidden /> {saving ? 'Making it…' : 'Save for Bambu Studio'}</button>
            <span className="hint">{on ? 'Print it as it lies.' : 'Choose your printer first.'}</span>
          </div>
        </section>
        <section>
          <h3><b>2</b> Pull the support off each <HelpMark name="How do I rate them?">{helpLines('Easy: 1 is only with tools and force, 5 is by hand at once.', 'Smooth: 1 is torn or rough, 5 is as good as the sides.', 'Crushes: press the support between two fingers. 1 is as hard as the part, 5 folds at once.', 'Moved: tick it when the sample came loose or shifted while it printed.', 'Pull along the plate. Where there is a small tab beside the sample, grip that.')}</HelpMark></h3>
          <p className="hint">1 is bad, 5 is very good. The number is on top of each sample.</p>
          <table className="let-go"><thead><tr><th scope="col">Sample</th><th scope="col">Easy</th><th scope="col">Smooth</th><th scope="col">Crushes</th><th scope="col">Moved</th></tr></thead><tbody>
            {LET_GO.map(({ shape, way }, i) => (
              <tr key={i} data-testid={`let-go-${i + 1}`}>
                <th scope="row">{i + 1} <span>{SHAPE_NAMES[shape]}<small>{WAY_NAMES[way]}</small></span></th>
                {KINDS.map((k) => (
                  <td key={k}>{k !== 'smooth' && standsFree(i + 1) ? <span className="hint" title="Nothing to pull off">none</span> : <select aria-label={`Sample ${i + 1}, ${{ easy: 'how easy', smooth: 'how smooth', weak: 'how it crushes' }[k]}`} disabled={!on} data-testid={`let-go-${i + 1}-${k}`} value={half[`${productId} ${i + 1} ${k}`] ?? answers.find((a) => a.sample === i + 1)?.[k] ?? ''} onChange={(e) => grade(i + 1, k, Number(e.target.value))}>
                    <option value="" disabled>…</option>{GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
                  </select>}</td>
                ))}
                <td><input type="checkbox" aria-label={`Sample ${i + 1} moved`} disabled={!on} data-testid={`let-go-${i + 1}-moved`} checked={movedOf(i + 1)} onChange={(e) => move(i + 1, e.target.checked)} /></td>
              </tr>
            ))}
          </tbody></table>
          {best.length > 0 && <p className="hint" role="status" data-testid="let-go-best">Best so far: {best.map((a) => `sample ${a.sample}, ${SHAPE_NAMES[a.shape as keyof typeof SHAPE_NAMES]?.toLowerCase() ?? a.shape}`).join('; ')}.</p>}
          {better !== null && <p className="hint" role="status" data-testid="let-go-says">{better ? 'The thin ribs came off better in your print. Print now says so beside them.' : 'The support of Bambu Studio stays the better choice here.'}</p>}
        </section>
        <div className="modal-actions"><button type="button" className="btn" data-testid="let-go-done" onClick={closeLetGoTest}>Done</button></div>
      </div>
    </div>
  );
}
