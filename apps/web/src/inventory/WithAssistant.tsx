/** "With Claude or Codex" (W-71): the second way for a picture that is not read well here, and for many grams at once. What it proposes goes to the same table. */
import { Copy } from 'lucide-react';
import { toast } from '../state/app';
import { HelpMark } from '../ui/HelpMark';
import { linkStock, unlinkStock, useAssistant } from './assistant';

/** What to ask for, with the picture beside it. */
const ASK = 'Use the charm_studio tools. Read the picture of my order that I add here and propose the filaments in it with filament_propose. Leave out everything that is not filament. Say in "unsure" what you could not read well. I check the rows in Charm Studio myself.';

export function WithAssistant({ onBack }: { onBack: () => void }) {
  const { link, why } = useAssistant(), on = link !== 'off';
  const copy = (): void => void navigator.clipboard.writeText(ASK).then(() => toast('Copied. Paste it into Claude or Codex and add your picture.', 'info'), () => toast('Copying did not work.', 'warning'));
  return (
    <section className="stock-picture" aria-label="With Claude or Codex" data-testid="stock-assistant">
      <div className="stock-say"><h2>With Claude or Codex</h2><HelpMark name="What can it see and do?" testId="assistant-help">It can read the names, rolls and grams of your list, but no prices, shops or notes. A picture you give it goes to the company of your assistant. It can only propose: you check every row, and only your button adds them.</HelpMark></div>
      <div className="stock-drop">
        <p>Your assistant reads the picture of an order and proposes the filaments in it. You check them here.</p>
        <label className="check"><input type="checkbox" checked={on} data-testid="stock-link" onChange={(e) => { if (e.target.checked) void linkStock(); else unlinkStock(); }} /> Let it read my list and propose filaments</label>
        {on ? (
          <>
            <p role="status" data-testid="stock-link-state">{link === 'away' ? 'It stopped answering. Trying again…' : 'Connected. What it proposes opens here to check.'}</p>
            <button type="button" className="btn btn-primary" data-testid="stock-ask" onClick={copy}><Copy aria-hidden /> Copy what to ask</button>
          </>
        ) : why === 'another window' ? <p role="status" data-testid="stock-link-why">Another window of Charm Studio is connected now.</p>
          : why && <p role="status" data-testid="stock-link-why">It is not running here. Start Charm Studio with <code>npm run mcp</code> on your computer. The window that opens has a list of its own. Save it there as a CSV and open it here.</p>}
      </div>
      <div className="stock-foot"><button type="button" className="btn" data-testid="stock-back" onClick={onBack}>Back</button></div>
    </section>
  );
}
