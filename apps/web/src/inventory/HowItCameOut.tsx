/** One question after a print (W-72g): how did it come out? One press answers it; rough asks where, and a photo can go with it. Never in the way: it can be closed. */
import { useEffect, useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { answerPrint, stopAsking, usePrintAsk, type Answer, type Rough } from '../state/learnedUse';
import { keepPhoto } from '../state/printPhotos';
import '../ui/learnedEntries.css';

const ANSWERS: { id: string; label: string; answer: Answer | 'rough' }[] = [
  { id: 'well', label: 'Came out well', answer: 'well' }, { id: 'loose', label: 'Came off the plate', answer: 'came-loose' }, { id: 'rough', label: 'Rough', answer: 'rough' },
  { id: 'tight', label: 'Parts too tight', answer: 'too-tight' }, { id: 'wobbly', label: 'Parts too loose', answer: 'too-loose' },
];
const WHERE: { id: Rough; label: string }[] = [{ id: 'over-support', label: 'Where it lay on support' }, { id: 'on-top', label: 'On top' }, { id: 'on-the-sides', label: 'On the sides' }, { id: 'underneath', label: 'Underneath' }];

export function HowItCameOut() {
  const ask = usePrintAsk((s) => s.ask);
  return ask && <Question key={ask.of} name={ask.name} />;
}
/** Only spans: it is also shown inside a paragraph. */
function Question({ name }: { name: string }) {
  const [step, setStep] = useState<'how' | 'where' | 'thanks' | 'failed'>('how'), [photo, setPhoto] = useState<'none' | 'kept' | 'failed'>('none'), of = useRef<string | null>(null), file = useRef<HTMLInputElement>(null), box = useRef<HTMLSpanElement>(null);
  // The button that was pressed is gone, so the keyboard goes on with what came in its place.
  useEffect(() => { if (step !== 'how') box.current?.querySelector<HTMLElement>('.print-ask-ways button')?.focus(); }, [step]);
  const say = (a: Answer): void => { of.current = answerPrint(a); setStep(of.current ? 'thanks' : 'failed'); };
  return (
    <span className="print-ask" role="group" aria-label={`How did it come out? ${name}`} data-testid="print-ask" ref={box}>
      <span className="print-ask-head">
        <strong role="status">{step === 'how' ? 'How did it come out?' : step === 'where' ? 'Where is it rough?' : step === 'failed' ? 'This browser could not store that.' : photo === 'kept' ? 'Thank you. The photo is kept with it.' : photo === 'failed' ? 'That photo could not be kept.' : 'Thank you, that is kept.'}</strong>
        <HelpMark name="What is this for?">{helpLines('It teaches the app, so that later it can warn better before a print.', 'It stays on your own devices, a photo only on this one. You can remove it in Settings, What I learned.')}</HelpMark>
        <button type="button" className="icon-btn" title="Close" aria-label="Close the question" onClick={stopAsking} data-testid="print-ask-close"><X aria-hidden /></button>
      </span>
      {step === 'how' && <span className="print-ask-ways">{ANSWERS.map((a) => <button key={a.id} type="button" className="btn" data-testid={`print-ask-${a.id}`} onClick={() => (a.answer === 'rough' ? setStep('where') : say(a.answer))}>{a.label}</button>)}</span>}
      {step === 'where' && <span className="print-ask-ways">{WHERE.map((w) => <button key={w.id} type="button" className="btn" data-testid={`print-ask-${w.id}`} onClick={() => say({ rough: w.id })}>{w.label}</button>)}</span>}
      {step === 'thanks' && photo !== 'kept' && (
        <span className="print-ask-ways">
          <button type="button" className="btn" onClick={() => file.current?.click()} data-testid="print-ask-photo"><Camera aria-hidden /> Add a photo</button>
          <input ref={file} type="file" accept="image/*" hidden aria-label="Photo of the print" data-testid="print-ask-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f && of.current) void keepPhoto(of.current, f).then((ok) => setPhoto(ok ? 'kept' : 'failed')); }} />
        </span>
      )}
    </span>
  );
}
