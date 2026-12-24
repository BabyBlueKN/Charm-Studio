/** One line beside My filaments and My shapes: they are the same on the phone and the computer, or why not now (W-27). Nothing when that is not on. */
import { useEffect } from 'react';
import { matchLists, useLists, type ListKind } from '../state/sharedLists';
import { HelpMark } from './HelpMark';

const FILE = { filaments: 'my-filaments.json', shapes: 'my-shapes.json', fits: 'my-fit-tests.json' };

export function SharedLine({ kind }: { kind: ListKind }) {
  const offered = useLists((s) => s.offered), trouble = useLists((s) => s[kind]);
  // What the other device did meanwhile is there when the list is looked at.
  useEffect(() => { void matchLists(kind); }, [kind, offered]);
  if (!offered) return null;
  const here = { filaments: 'Your filaments', shapes: 'Your shapes', fits: 'Your fit tests' }[kind];
  return (
    <p className={`shared-line${trouble ? ' off' : ''}`} role="status" data-testid={`shared-${kind}`}>
      {!trouble ? <>On phone and computer <HelpMark name="How is it the same on both?">What you add, change or remove here is added, changed or removed on the other one too. If you change the same thing on both, the later change counts. It is kept in the Charm Studio folder on your computer.</HelpMark></>
        : trouble === 'away' ? <>Computer not reached <HelpMark name="What does that mean?">Your computer or its folder does not answer now. {here} work as always, and what you change goes there by itself as soon as it can be reached.</HelpMark></>
          : trouble === 'broken' ? <>Damaged on computer <HelpMark name="What can I do?">The list in the folder on your computer cannot be read. {here} here still work, and nothing was changed there. Move the file {FILE[kind]} out of the Charm Studio folder there. Your devices then make a new one.</HelpMark></>
            : <>Too many for both <HelpMark name="What can I do?">There are too many to keep the same on both. {here} here still work, but what is new stays on this device. Remove some that you do not need.</HelpMark></>}
    </p>
  );
}
