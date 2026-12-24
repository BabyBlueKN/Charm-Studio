/** Claude or Codex working on the model: turning it on, what it may see, what it did, and its list of filaments. */
import { Bot, Copy, ExternalLink } from 'lucide-react';
import { toast } from '../state/app';
import { HelpMark } from '../ui/HelpMark';
import { Section } from '../ui/Section';
import { linkUp, modelNow, unlink, useLink } from './link';
import { useModel } from './model';

/** What to ask for the whole way from a file to parts that can be printed. */
export const ASK = [
  'Use the charm_studio tools. Prepare the model that is open in the 3D Splitter for printing, with as little work for me as possible.',
  '1. Read splitter_state, then look at it from all sides with splitter_views.',
  '2. Split off the things that print better on their own, such as hair, arms, things held in the hands and large eyes. Check each choice in its picture before you split it off, and name each part. Undo what went wrong.',
  '3. If much support is left or a part is too big for my printer, use split_by_itself. Turn the parts for printing.',
  '4. Make bumps and scars smooth that should clearly not be there. Leave the face alone unless something is plainly broken.',
  '5. Compare splitter_colours with my filaments. Leave out colours that are only shading or thin lines. For what is missing, find the right filament on the web, with its kind (matte, silk, basic), shop page, price and whether it is in stock. Show it with splitter_advice.',
  'Then tell me briefly what you did, what I should check, and what to buy. Do not buy anything.',
].join('\n');

const WHY: Record<string, string> = {
  'another window': 'Another window of Charm Studio is connected now.',
  'not paired': 'This browser is not paired any more. Start the link again as described here.',
};

export function AssistantSection() {
  const { link, why, picturesOf, advice, ...l } = useLink(), s = useModel(), me = modelNow(s), { health } = s, done = l.done.filter((d) => d.of === me);
  if (health && !health.ready) return null;
  const on = link !== 'off', list = advice?.of === me ? advice : null, missing = list?.filaments.filter((f) => !f.have) ?? [];
  const copy = (text: string, what: string): void => void navigator.clipboard.writeText(text).then(() => toast(`Copied ${what}.`, 'info'), () => toast('Copying did not work.', 'warning'));
  return (
    <Section kind="more" icon={Bot} title="Let Claude do it" id="model-assistant" one="cut" defaultOpen={false} hint={list ? 'Filament list' : on ? 'On' : 'Off'} help="Claude or Codex can look for parts to split off, repair spots, and check your filaments and the shops. Every step can be undone. Saving and buying stay with you.">
      <label className="check"><input type="checkbox" checked={on} data-testid="link-on" onChange={(e) => { if (e.target.checked) void linkUp(); else unlink(); }} /> Let Claude or Codex work on it</label>
      {!on && why && WHY[why] && <p className="hint" role="status" data-testid="link-why">{WHY[why]}</p>}
      {!on && why && why !== 'another window' && (
        <p className="hint" data-testid="link-how">{why === 'no companion' && 'The link is not running here. '}Start Charm Studio with <code>npm run mcp</code> in its folder. It opens ready to use, and says how to add it to Claude or Codex once. Models and filaments of this window are not in that one: open the file there again.</p>
      )}
      {on && (
        <>
          <p className="hint" role="status" data-testid="link-state">{link === 'away' ? 'The link stopped answering. Trying again…' : 'Connected. Sizes, colours, names of parts and your list of filaments can be read.'}</p>
          <label className="check"><input type="checkbox" checked={picturesOf === me} data-testid="link-pictures" onChange={(e) => useLink.setState({ picturesOf: e.target.checked ? me : null })} /> It may see pictures of this model</label>
          <p className="hint">Pictures go to the company of your assistant. <HelpMark name="Why does it need pictures?">It needs them to find hair, arms or eyes. They are sent only while this is on.</HelpMark></p>
          <button type="button" className="btn btn-main" data-testid="link-ask" onClick={() => copy(ASK, 'the request. Paste it into Claude or Codex')}><Copy aria-hidden /> Copy what to ask</button>
        </>
      )}
      {done.length > 0 && (
        <>
          <h3 className="buy-head">What it did</h3>
          <ul className="buy-list" data-testid="link-done">{done.slice(0, 8).map((d) => <li key={d.id}>{d.text}</li>)}</ul>
        </>
      )}
      {list && (
        <>
          <h3 className="buy-head">Filaments it suggests</h3>
          <ul className="lay-list" data-testid="link-advice">
            {list.filaments.map((f, i) => (
              <li key={i}>
                <span className="swatch" style={{ background: f.colour }} aria-hidden />
                <div>
                  <strong>{f.have ? 'You have' : 'To buy'}: {f.name}</strong>
                  {f.price && <small>{f.price}</small>}
                  {f.note && <small>{f.note}</small>}
                  {f.shop && <small><a href={f.shop} target="_blank" rel="noopener noreferrer">{new URL(f.shop).hostname} <ExternalLink size={12} aria-hidden /><span className="sr-only"> (opens a new tab)</span></a></small>}
                </div>
              </li>
            ))}
          </ul>
          {list.notes!.length > 0 && <ul className="buy-list">{list.notes!.map((n, i) => <li key={i}>{n}</li>)}</ul>}
          {missing.length > 0 && <button type="button" className="btn" data-testid="link-copy" onClick={() => copy(missing.map((f) => [f.name, f.shop].filter(Boolean).join(' ')).join('\n'), 'the buying list')}><Copy aria-hidden /> Copy what to buy</button>}
          <p className="hint">Written by the assistant. Check price and colour in the shop before you buy.</p>
        </>
      )}
    </Section>
  );
}
