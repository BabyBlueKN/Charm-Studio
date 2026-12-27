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
      <HelpMark what="Protected">The striped places keep their shape and colour in Brush the shape, Smooth a spot, Rebuild a patch and Touch up colours. Jobs for the whole model, such as Do it all for me, still change them. They are protected until you clear them or open another model, and are not saved with the design.</HelpMark>
    </div>
  );
}
