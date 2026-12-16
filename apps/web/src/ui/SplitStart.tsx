/** The 3D Splitter with nothing open: choose one of your designs to cut. It says plainly what it cannot do yet. */
import { FolderOpen } from 'lucide-react';
import * as A from '../state/actions';
import { openPage } from '../state/pages';
import { goToTab } from './AppTabs';
import { DesignPictureView, useDesigns } from './MyDesigns';
import { useOpenProject } from './Welcome';

const SHOWN = 6;

export function SplitStart() {
  const cards = useDesigns(true);
  const [input, openFile] = useOpenProject('split-open-input');
  return (
    <section className="welcome" aria-labelledby="split-title" data-testid="split-start">
      <div className="welcome-in split-start">
        <header>
          <h1 id="split-title">What would you like to cut?</h1>
          <p>Choose a design. Then click a part, move the red line and cut it into two parts.</p>
        </header>
        {!!cards?.length && (
          <ul className="split-cards">
            {cards.slice(0, SHOWN).map((c) => (
              <li key={c.id}><button type="button" className="welcome-shape" aria-label={`Open ${c.name}`} title={c.name} data-testid="split-design" onClick={() => void A.openDesign(c.id)}>
                <span className="design-picture"><DesignPictureView card={c} /></span>
                <span>{c.name}</span>
              </button></li>
            ))}
          </ul>
        )}
        {cards?.length === 0 && <p className="split-none">You have no designs yet. <button type="button" className="link-btn" onClick={() => goToTab('cookie')}>Make a cookie cutter</button> or <button type="button" className="link-btn" onClick={() => goToTab('editor')}>build a shape in the 3D Editor</button> first.</p>}
        <div className="split-more">
          {(cards?.length ?? 0) > SHOWN && <button type="button" className="btn" onClick={() => openPage('designs')} data-testid="split-all">See all my designs</button>}
          <button type="button" className="btn" onClick={openFile} data-testid="split-open"><FolderOpen aria-hidden /> Open a saved project</button>
          {input}
        </div>
        <p className="sketch-notes">For now this cuts designs made in Charm Studio. Opening 3D files from elsewhere (STL, 3MF), cutting along a drawn line and joints between the pieces come later.</p>
      </div>
    </section>
  );
}
