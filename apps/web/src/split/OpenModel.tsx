/** Your 3D models: go on with one opened before. */
import { useEffect, useId, useState } from 'react';
import { Box, Trash2 } from 'lucide-react';
import type { ModelCard } from '@charm-studio/persistence';
import { toast } from '../state/app';
import { showOpenModel } from '../ui/AppTabs';
import { closedWhileWorking, closeDeleted, listChanged, modelLibrary, openKeptModel, useLibraryVersion, useModel } from './model';
import './split.css';

/** The page was closed by the browser while a step was being made: said once, when it is opened again. */
export function useClosedEarly(): void {
  useEffect(() => {
    const said = closedWhileWorking();
    if (said) toast(said, 'warning', 15000);
  }, []);
}

/** The 3D models kept in this browser. Null until they are read. */
export function useKeptModels(): ModelCard[] | null {
  const [cards, setCards] = useState<ModelCard[] | null>(null), version = useLibraryVersion((s) => s.version);
  useEffect(() => { void modelLibrary.list().then(setCards, () => setCards([])); }, [version]);
  return cards;
}
/** `before`: what has to be done first, where no 3D model is shown yet. `then`: once it is open, such as on to Print. */
export function KeptModels({ before, then }: { before?: () => void; then?: () => void }) {
  const cards = useKeptModels() ?? [], open = useModel((s) => s.id), title = useId();
  if (!cards.length) return null;
  const remove = (c: ModelCard) => {
    if (!confirm(`Delete “${c.name}” and its cuts from this browser? This cannot be undone. The file you opened stays where it is.`)) return;
    if (c.id === open) closeDeleted();
    modelLibrary.remove(c.id).then(listChanged, () => toast('The model was not deleted.', 'error'));
  };
  return (
    <section aria-labelledby={title}>
      <h2 id={title}>Your 3D models</h2>
      <ul className="split-cards">
        {cards.map((c) => (
          <li key={c.id} className="kept-model">
            <button type="button" className="welcome-shape" aria-label={`Open ${c.name}`} title={c.name} data-testid="kept-model" onClick={() => { before?.(); void (c.id === open ? showOpenModel() : openKeptModel(c.id)).then(() => { const s = useModel.getState(); if (s.id === c.id && s.inView) then?.(); }); }}>
              <span className="design-picture">{c.picture ? <img src={c.picture} alt="" /> : <Box aria-hidden />}</span>
              <span>{c.name}</span>
              <small>{c.about}</small>
            </button>
            <button type="button" className="icon-btn" title="Delete" aria-label={`Delete ${c.name}`} onClick={() => remove(c)}><Trash2 size={16} /></button>
          </li>
        ))}
      </ul>
    </section>
  );
}
