/** One line in each tool that works on one place, while something is protected, with the way to let it go. */
import { ShieldCheck } from 'lucide-react';
import { HelpMark } from '../ui/HelpMark';
import { letGo, useKept } from './kept';
import { useModel } from './model';

export function KeptLine() {
  const some = useKept((s) => s.some), busy = useModel((s) => !!s.busy);
  if (!some) return null;
  return (
    <div className="simple-line kept-line" data-testid="kept-line">
      <span><ShieldCheck aria-hidden /> Protected</span>
      <button type="button" className="btn" disabled={busy} data-testid="kept-clear" onClick={() => void letGo()}>Clear</button>
      <HelpMark what="Protected">The striped places keep their shape and colour whatever you do to the model here, Do it all for me too. They are saved with the design, and stay protected until you clear them or change the size of the model. Cutting the model into parts goes through them.</HelpMark>
    </div>
  );
}
