/**
 * One question after a print (W-72g): how did it come out? One press answers it, and that is all that has to be. Rough asks where; which part it was, what it really took and
 * a photo can go with it. Never in the way: it can be closed, and it is asked once.
 */
import { useEffect, useRef, useState } from 'react';
import { Camera, Clock, X } from 'lucide-react';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { answerPrint, canSayTook, noteTook, partsFor, stopAsking, usePrintAsk, type Answer, type Ask, type Rough, type Said } from '../state/learnedUse';
import { evaluateExpression } from '../ui/expr';
import { aboutGrams, aboutTime } from '../print/costs';
import { keepPhoto } from '../state/printPhotos';
import '../ui/learnedEntries.css';

const ANSWERS: { id: string; label: string; answer: Answer | 'rough' | 'moved' }[] = [
  { id: 'well', label: 'Came out well', answer: 'well' }, { id: 'moved', label: 'Moved or came loose', answer: 'moved' }, { id: 'support', label: 'Support hard to remove', answer: 'support-hard' }, { id: 'rough', label: 'Rough', answer: 'rough' },
  { id: 'tight', label: 'Parts too tight', answer: 'too-tight' }, { id: 'wobbly', label: 'Parts too loose', answer: 'too-loose' },
];
const WHERE: { id: Rough; label: string }[] = [{ id: 'over-support', label: 'Where it lay on support' }, { id: 'on-top', label: 'On top' }, { id: 'on-the-sides', label: 'On the sides' }, { id: 'underneath', label: 'Underneath' }];

const MOVED: { id: string; label: string; answer: Answer }[] = [{ id: 'loose', label: 'Came off the plate', answer: 'came-loose' }, { id: 'off-support', label: 'Came loose from its support', answer: 'off-support' }, { id: 'shifted', label: 'Shifted near the top', answer: 'shifted' }];

export function HowItCameOut() {
  const ask = usePrintAsk((s) => s.ask);
  return ask && <Question key={ask.of} ask={ask} />;
}
const HEAD = { how: 'How did it come out?', more: 'What else happened?', where: 'Where is it rough?', moved: 'What happened?', thanks: 'Thank you, that is kept.', failed: 'This browser could not store that.' } as const;
/** Only spans: it is also shown inside a paragraph. */
function Question({ ask }: { ask: Ask }) {
  const [step, setStep] = useState<keyof typeof HEAD>('how'), [photo, setPhoto] = useState<'none' | 'kept' | 'failed'>('none'), [said, setSaid] = useState<Answer | null>(null), [which, setWhich] = useState<readonly number[]>([]), [took, setTook] = useState<'no' | 'asked' | 'kept'>('no'), [before, setBefore] = useState<readonly Said[]>([]), [rest, setRest] = useState(false);
  const of = useRef<string | null>(null), file = useRef<HTMLInputElement>(null), box = useRef<HTMLSpanElement>(null), parts = said ? partsFor(ask, said) : [];
  // The button that was pressed is gone, so the keyboard goes on with what came in its place.
  useEffect(() => { if (step !== 'how') box.current?.querySelector<HTMLElement>('.print-ask-ways button')?.focus(); }, [step]);
  const say = (a: Answer): void => { of.current = answerPrint(a, [], { before }); setSaid(a); setStep(of.current ? 'thanks' : 'failed'); };
  // The answer is kept already; with its parts it takes the place of the one before.
  const keep = (next: readonly number[], well: boolean): void => { const key = said && answerPrint(said, next, { before, rest: well }); if (key) { of.current = key; setWhich(next); setRest(well); } else setStep('failed'); };
  const choose = (i: number): void => { const next = which.includes(i) ? which.filter((k) => k !== i) : [...which, i]; keep(next, rest && next.length > 0); };
  // Another part of the same print can have done something else.
  const another = (): void => { setBefore([...before, { a: said!, which }]); setSaid(null); setWhich([]); setRest(false); setStep('more'); };
  const left = (ask.facts.parts?.length ?? 0) > new Set([...before.flatMap((b) => b.which), ...which]).size;
  return (
    <span className="print-ask" role="group" aria-label={`How did it come out? ${ask.name}`} data-testid="print-ask" ref={box}>
      <span className="print-ask-head">
        <strong role="status">{step !== 'thanks' ? HEAD[step] : photo === 'kept' ? 'Thank you. The photo is kept with it.' : photo === 'failed' ? 'That photo could not be kept.' : HEAD.thanks}</strong>
        <HelpMark name="What is this for?">{helpLines('It teaches the app, so that later it can warn better before a print, and offer a better gap for connectors.', 'It stays on your own devices, a photo only on this one. You can remove it in Settings, What I learned.')}</HelpMark>
        <button type="button" className="icon-btn" title="Close" aria-label="Close the question" onClick={stopAsking} data-testid="print-ask-close"><X aria-hidden /></button>
      </span>
      {(step === 'how' || step === 'more') && <span className="print-ask-ways">{ANSWERS.filter((a) => step === 'how' || a.id !== 'well').map((a) => <button key={a.id} type="button" className="btn" data-testid={`print-ask-${a.id}`} onClick={() => (a.answer === 'rough' ? setStep('where') : a.answer === 'moved' ? setStep('moved') : say(a.answer))}>{a.label}</button>)}</span>}
      {step === 'where' && <span className="print-ask-ways">{WHERE.map((w) => <button key={w.id} type="button" className="btn" data-testid={`print-ask-${w.id}`} onClick={() => say({ rough: w.id })}>{w.label}</button>)}</span>}
      {step === 'moved' && <span className="print-ask-ways">{MOVED.map((m) => <button key={m.id} type="button" className="btn" data-testid={`print-ask-${m.id}`} onClick={() => say(m.answer)}>{m.label}</button>)}</span>}
      {step === 'thanks' && (photo !== 'kept' || (canSayTook(ask) && took === 'no')) && (
        <span className="print-ask-ways">
          {photo !== 'kept' && <button type="button" className="btn" onClick={() => file.current?.click()} data-testid="print-ask-photo"><Camera aria-hidden /> Add a photo</button>}
          {canSayTook(ask) && took === 'no' && <button type="button" className="btn" onClick={() => setTook('asked')} data-testid="print-ask-took"><Clock aria-hidden /> What did it really take?</button>}
          <input ref={file} type="file" accept="image/*" hidden aria-label="Photo of the print" data-testid="print-ask-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f && of.current) void keepPhoto(of.current, f).then((ok) => setPhoto(ok ? 'kept' : 'failed')); }} />
        </span>
      )}
      {/* A photo is kept under the answer, so the parts are chosen before it. */}
      {step === 'thanks' && photo !== 'kept' && parts.length > 1 && (
        <span className="print-ask-more" role="group" aria-label="Which part was it?" data-testid="print-ask-parts">
          <span>Which part was it?</span>
          <span className="print-ask-ways">{parts.map((i) => <button key={i} type="button" className={`btn${which.includes(i) ? ' on' : ''}`} aria-pressed={which.includes(i)} onClick={() => choose(i)}>{ask.facts.parts![i]!.name}</button>)}</span>
        </span>
      )}
      {step === 'thanks' && photo !== 'kept' && which.length > 0 && left && (
        <span className="print-ask-more" role="group" aria-label="And the rest?" data-testid="print-ask-rest">
          <span>And the rest?</span>
          <span className="print-ask-ways">
            <button type="button" className={`btn${rest ? ' on' : ''}`} aria-pressed={rest} onClick={() => keep(which, !rest)} data-testid="print-ask-rest-well">Came out well</button>
            <button type="button" className="btn" onClick={another} data-testid="print-ask-another">Something else happened</button>
          </span>
        </span>
      )}
      {step === 'thanks' && took === 'asked' && <Took ask={ask} onKept={() => setTook('kept')} />}
      {step === 'thanks' && took === 'kept' && <span className="print-ask-more" role="status" data-testid="print-ask-took-kept">Kept. After a few prints the app counts it in.</span>}
    </span>
  );
}
/** Null: nothing in it. NaN: not a number. */
const read = (text: string): number | null => (text.trim() ? evaluateExpression(text) ?? NaN : null);
/** What the printer says that it took, beside what was worked out here. */
function Took({ ask, onKept }: { ask: Ask; onKept: () => void }) {
  const [hours, setHours] = useState(''), [mins, setMins] = useState(''), [grams, setGrams] = useState(''), [wrong, setWrong] = useState(''), first = useRef<HTMLInputElement>(null), { seconds, grams: g } = ask.facts.estimate!;
  useEffect(() => first.current?.focus(), []);
  const keep = (): void => {
    const [h, m, w] = [read(hours), read(mins), read(grams)], minutes = h === null && m === null ? undefined : 60 * (h ?? 0) + (m ?? 0);
    if ([h, m, w].some((v) => v !== null && !(v >= 0)) || (minutes === undefined && w === null)) return setWrong('Type the time, the weight or both, in numbers.');
    const done = noteTook({ minutes, grams: w ?? undefined });
    if (done === 'kept') onKept(); else setWrong(done === 'odd' ? 'That is far from what was worked out. Is it the same print?' : HEAD.failed);
  };
  const field = (label: string, value: string, put: (v: string) => void, id: string) => <label><input ref={id === 'hours' ? first : undefined} type="text" inputMode="decimal" autoComplete="off" value={value} aria-describedby="print-ask-took-says" onChange={(e) => { put(e.target.value); setWrong(''); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); keep(); } }} data-testid={`print-took-${id}`} /> {label}</label>;
  return (
    <span className="print-ask-more" role="group" aria-label="What did it really take?">
      <span>Worked out here: {aboutTime(seconds).replace('≈ ', 'about ')}, {aboutGrams(g).replace('≈ ', '')}. <HelpMark name="Where do I find this?">The printer and the Bambu Handy app show the time and the weight of a finished print. The weight is all of it, with what was flushed.</HelpMark></span>
      <span className="print-ask-took">{field('hours', hours, setHours, 'hours')}{field('minutes', mins, setMins, 'minutes')}{field('grams', grams, setGrams, 'grams')}<button type="button" className="btn" onClick={keep} data-testid="print-took-keep">Keep</button></span>
      <span role="alert" id="print-ask-took-says">{wrong}</span>
    </span>
  );
}
