/**
 * The one start page of the 3D Editor (W-82): open any 3D file, start with a shape, or go on with a model or a design. In the tile Edit it is a card
 * over the plate, which steps aside while something is dragged in or carried; in the others, which have nothing to build with, it fills the view.
 */
import { useEffect, useState } from 'react';
import { FolderOpen, PenTool, Type } from 'lucide-react';
import * as A from '../state/actions';
import { useCarry } from '../state/carry';
import { useShared } from '../state/sharedModel';
import { openPage } from '../state/pages';
import { onPhone } from '../state/thisDevice';
import { KeptModels, useClosedEarly } from '../split/OpenModel';
import { MakeFromPictures } from '../generate/MakeFromPictures';
import { SIDE_STEPS, useSide } from '../split/side';
import { LearnButton } from '../lessons/LearnPanel';
import { goToTab } from './AppTabs';
import { PrimitiveIcon } from './icons';
import { DesignPictureView, useDesigns, useStays } from './MyDesigns';
import { roomForModel } from './openFiles';
import { BASICS, leaveWelcome, useBooted, useOpenProject, WhichKind } from './Welcome';

const SHOWN = 6;

function Start({ full }: { full: boolean }) {
  const cards = useDesigns(true), [input, open] = useOpenProject(full ? 'model-input' : 'welcome-open-input');
  const stays = useStays();
  useClosedEarly();
  // What is built goes into Edit, in a new design when another tile is open.
  const build = (run: () => void) => () => { if (full) A.newProject(); run(); };
  return <>
    <WhichKind now="editor" />
    {full && <StepSays />}
    <h1 id="editor-start">What would you like to make?</h1>
    <div className="welcome-files">
      <button type="button" className="btn btn-primary welcome-file" data-testid={full ? 'model-open' : 'welcome-open'} onClick={open}><FolderOpen aria-hidden /> Open a 3D file</button>
      <MakeFromPictures short />
    </div>
    <p>STL, OBJ, GLB, 3MF, STEP or a saved project. {!onPhone() && 'You can also drop it here. '}{stays}</p>
    {input}
    <h2>Or start with a shape</h2>
    <div className="welcome-quick">
      {BASICS.map((s) => <button key={s.kind} type="button" className="welcome-mini" data-testid={`start-${s.kind}`} onClick={build(() => void A.addPrimitive(s.kind))}><PrimitiveIcon kind={s.kind} size={30} /><span>{s.word}</span></button>)}
      <button type="button" className="welcome-mini" data-testid="start-text" onClick={build(() => openPage('text'))}><Type aria-hidden /><span>Text</span></button>
      <button type="button" className="welcome-mini" data-testid="start-sketch" onClick={build(() => goToTab('sketch'))}><PenTool aria-hidden /><span>Sketch</span></button>
    </div>
    <KeptModels before={roomForModel} />
    {!!cards?.length && (
      <section aria-labelledby="start-designs">
        <h2 id="start-designs">My designs</h2>
        <ul className="split-cards">
          {cards.slice(0, SHOWN).map((c) => (
            <li key={c.id}><button type="button" className="welcome-shape" aria-label={`Open ${c.name}`} title={c.name} data-testid="split-design" onClick={() => void A.openDesign(c.id)}>
              <span className="design-picture"><DesignPictureView card={c} /></span>
              <span>{c.name}</span>
            </button></li>
          ))}
        </ul>
      </section>
    )}
    <div className="welcome-links">
      {(cards?.length ?? 0) > SHOWN && <button type="button" className="link-btn" onClick={() => openPage('designs')} data-testid="split-all">See all my designs</button>}
      <button type="button" className="link-btn" data-testid="welcome-empty" onClick={build(leaveWelcome)}>Start with an empty plate</button>
      <LearnButton />
    </div>
  </>;
}

/** Over the plate of the tile Edit. */
export function EditorStart() {
  // A model that is on its way from another step is no empty design.
  const coming = useShared((s) => !!s.busy);
  const booted = useBooted(), carried = useCarry((s) => s.item !== null), [over, setOver] = useState(false);
  // The 3D view takes drops, so the card is out of the way during any drag.
  useEffect(() => {
    const on = () => setOver(true);
    const off = (e: DragEvent) => { if (e.type !== 'dragleave' || !e.relatedTarget) setOver(false); };
    window.addEventListener('dragenter', on, true);
    window.addEventListener('dragleave', off, true);
    window.addEventListener('dragend', off, true);
    window.addEventListener('drop', off, true);
    return () => {
      window.removeEventListener('dragenter', on, true);
      window.removeEventListener('dragleave', off, true);
      window.removeEventListener('dragend', off, true);
      window.removeEventListener('drop', off, true);
    };
  }, []);
  if (!booted || over || carried || coming) return null;
  return <section className="welcome-card editor-start" aria-labelledby="editor-start" data-testid="welcome"><Start full={false} /></section>;
}

/** What the step is for that was pressed before there is a model. */
function StepSays() {
  const step = useSide((u) => u.step), { name, about } = SIDE_STEPS.find((s) => s.id === step)!;
  return <p className="start-step"><strong>{name}</strong> {about} It works on a 3D model, so open one first.</p>;
}

/** In the place of the model, in the other tiles. */
export const SplitStart = () => <section className="welcome" aria-labelledby="editor-start" data-testid="split-start"><div className="welcome-card editor-start"><Start full /></div></section>;
