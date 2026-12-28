/** One line beside the filaments and My shapes: they are the same on the phone and the computer, or why not now (W-27). Nothing when that is not on. */
import { useEffect } from 'react';
import { lookAtFilaments, matchLists, useLists, type ListKind } from '../state/sharedLists';
import { HelpMark } from './HelpMark';

const FILE = { filaments: 'Filaments.csv', shapes: 'my-shapes.json', fits: 'my-fit-tests.json', learned: 'what-i-learned.json' };
const WHY = { empty: 'It is empty.', quote: 'A quotation mark in it is never closed', head: 'Its first line has to name the columns: Brand, Product, Material, Colour and so on.', long: 'It is much longer than a list of filaments can be.' };

export function SharedLine({ kind }: { kind: ListKind }) {
  const offered = useLists((s) => s.offered), trouble = useLists((s) => s[kind]), whole = useLists((s) => s.file.whole);
  // What the other device did meanwhile is there when the list is looked at.
  useEffect(() => { if (offered && kind === 'filaments') return lookAtFilaments(); void matchLists(kind); return undefined; }, [kind, offered]);
  if (!offered) return null;
  const here = { filaments: 'Your filaments', shapes: 'Your shapes', fits: 'Your fit tests', learned: 'What was learned' }[kind];
  return (
    <p className={`shared-line${trouble ? ' off' : ''}`} role="status" data-testid={`shared-${kind}`}>
      {!trouble ? <>On phone and computer <HelpMark name="How is it the same on both?">What you add, change or remove here is added, changed or removed on the other one too. If you change the same thing on both, the later change counts. {kind === 'filaments' ? <>The list is the file Filaments.csv in the Charm Studio folder on your computer. You can also open it there with Excel and change it.</> : 'It is kept in the Charm Studio folder on your computer.'}</HelpMark></>
        : trouble === 'away' ? <>Computer not reached <HelpMark name="What does that mean?">Your computer or its folder does not answer now. {here} work as always, and what you change goes there by itself as soon as it can be reached.</HelpMark></>
          : trouble === 'open' ? <>Filaments.csv is open in another program <HelpMark name="What does that mean?">Probably in Excel. What you change here is kept, and goes into the file by itself soon after you close it there.</HelpMark></>
          : trouble === 'unsaved' ? <>Not stored on this device <HelpMark name="What can I do?">This browser has no room for what came from your computer, so nothing was sent there either. {here} here still work. Make some room, or allow the app to store data. It is tried again by itself.</HelpMark></>
          : trouble === 'prints' ? <>Saved prints not on both <HelpMark name="What does that mean?">Your filaments are the same on both. The prints that wait are not: the file saved-prints.json in the Charm Studio folder on your computer cannot be read or written now. It is tried again by itself. If this stays, move that file out of the folder. Your devices then make a new one.</HelpMark></>
          : trouble === 'broken' && kind === 'filaments' ? <>Filaments.csv cannot be read <HelpMark name="What can I do?">{whole && <span className="help-line">{WHY[whole.fault]}{whole.fault === 'quote' && `, from line ${whole.line} on.`}</span>}<span className="help-line">Nothing in it was changed, and {here.toLowerCase()} here still work. Correct the file, or move it out of the Charm Studio folder: then a new one is made from this list.</span></HelpMark></>
          : trouble === 'broken' ? <>Damaged on computer <HelpMark name="What can I do?">The list in the folder on your computer cannot be read. {here} here still work, and nothing was changed there. Move the file {FILE[kind]} out of the Charm Studio folder there. Your devices then make a new one.</HelpMark></>
            : <>Too many for both <HelpMark name="What can I do?">There are too many to keep the same on both. {here} here still work, but what is new stays on this device. Remove some that you do not need.</HelpMark></>}
    </p>
  );
}
