/** "Test the limits": print ten small samples, and say how each came out. See `ruleTest.ts`. */
import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { filamentById, printerById } from '@charm-studio/catalog';
import type { Came } from '@charm-studio/learning';
import { useOwned } from '../printing/ownedFilaments';
import { usePrinting } from '../printing/printing';
import { testProducts, useFitNow } from '../split/fitTest';
import { toast } from '../state/app';
import { isLearning, useLearning } from '../state/learning';
import { useLengths } from '../state/units';
import { dialogFocus, trapTab } from '../ui/dialogFocus';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { closeRuleTest, keepSample, RULE_SAMPLES, sampleAnswers, sampleFindings, SAMPLE_NAMES, SAMPLE_SAYS, SAMPLE_WAYS, saveRulePiece, useRuleTest } from './ruleTest';
import '../split/fitTest.css';

export function RuleTestDialog() {
  return useRuleTest((s) => s.open) ? <RuleTest /> : null;
}
function RuleTest() {
  useLearning();
  const now = useFitNow(), L = useLengths(), catalog = usePrinting((p) => p.catalog), owned = useOwned((o) => o.list), [picked, setPicked] = useState<string | null>(null), [saving, setSaving] = useState(false);
  const products = catalog ? testProducts(catalog, owned) : { mine: [], rest: [] }, productId = picked ?? now.productIds?.[0] ?? products.mine[0]?.id ?? products.rest[0]?.id ?? '', printerId = now.printerId ?? '';
  const on = catalog && printerById(catalog, printerId) && filamentById(catalog, productId) ? { printerId, productId } : null, answers = sampleAnswers(catalog, on), found = sampleFindings(answers);
  const say = (sample: number, came: Came): void => { if (on && !keepSample(catalog, on, sample, came)) toast(isLearning() ? 'This browser could not store that.' : 'Learning is off, so this is not kept. Turn it on in Settings.', 'warning'); };
  const save = async (): Promise<void> => {
    if (!on || !catalog) return;
    setSaving(true);
    try { await saveRulePiece(catalog, on); } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); } finally { setSaving(false); }
  };
  return (
    <div className="modal-backdrop">
      <div ref={dialogFocus} tabIndex={-1} className="modal fit-test" role="dialog" aria-modal="true" aria-labelledby="limits-title" data-testid="limits-test" onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape' && !e.defaultPrevented) closeRuleTest(); trapTab(e, e.currentTarget); }}>
        <div className="modal-head">
          <h2 id="limits-title">Test the limits on your printer</h2>
          <button type="button" className="icon-btn" aria-label="Close" title="Close" onClick={closeRuleTest}><X /></button>
        </div>
        <div className="fit-on">
          <label className="wide"><span>Filament</span><select value={productId} disabled={!catalog} data-testid="limits-filament" onChange={(e) => setPicked(e.target.value)}>
            {products.mine.length > 0 && <optgroup label="My filaments">{products.mine.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</optgroup>}
            <optgroup label={products.mine.length ? 'Others' : 'Filaments'}>{products.rest.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</optgroup>
          </select></label>
        </div>
        <section>
          <h3><b>1</b> Print the samples <small>about an hour</small> <HelpMark name="What if one falls over?">{helpLines('That is an answer: some of 1 to 4 stand on almost nothing. They print last, each behind a small wall.', 'Stop the print only if plastic hangs on the nozzle.')}</HelpMark></h3>
          <div className="fit-save">
            <button type="button" className="btn btn-primary" disabled={!on || saving} data-testid="limits-save" onClick={() => void save()}><Download aria-hidden /> {saving ? 'Making it…' : 'Save for Bambu Studio'}</button>
            <span className="hint">{on ? 'Print it as it lies, without a brim or support.' : 'Choose your printer first.'}</span>
          </div>
        </section>
        <section>
          <h3><b>2</b> Say how each came out <HelpMark name="How do I judge them?">{helpLines('Each has its number and a short name in front of it.', 'Necks: try to break 7 and 8 by hand.', 'Posts: feel along 9 and 10, up to the top.', 'Legs: look at 5 and 6 from below.')}</HelpMark></h3>
          <table className="let-go limits"><thead><tr><th scope="col">Sample</th><th scope="col">How it came out</th></tr></thead><tbody>
            {RULE_SAMPLES.map(({ shape, size, way }, i) => (
              <tr key={i} data-testid={`limits-${i + 1}`}>
                <th scope="row"><b>{i + 1}</b> <span>{L.text(SAMPLE_NAMES[shape](size))}{SAMPLE_WAYS[way] && <> <small>{SAMPLE_WAYS[way]}</small></>}</span></th>
                <td><select aria-label={`Sample ${i + 1}, how it came out`} disabled={!on} data-testid={`limits-${i + 1}-came`} value={answers.find((a) => a.sample === i + 1)?.came ?? ''} onChange={(e) => say(i + 1, e.target.value as Came)}>
                  <option value="" disabled>…</option>{SAMPLE_SAYS[shape].map(([came, name]) => <option key={came} value={came}>{name}</option>)}
                </select></td>
              </tr>
            ))}
          </tbody></table>
          {found.length > 0 && <p className="hint" role="status" data-testid="limits-says">{found.join(' ')}</p>}
        </section>
        <div className="modal-actions"><button type="button" className="btn" data-testid="limits-done" onClick={closeRuleTest}>Done</button></div>
      </div>
    </div>
  );
}
