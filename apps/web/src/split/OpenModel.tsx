/** Your 3D models: go on with one opened before. */
import { useEffect, useState } from 'react';
import { Box, Trash2 } from 'lucide-react';
import type { ModelCard } from '@charm-studio/persistence';
import { toast } from '../state/app';
import { showOpenModel } from '../ui/AppTabs';
import { closedWhileWorking, closeModel, modelLibrary, openKeptModel, useLibraryVersion, useModel } from './model';
import './split.css';

/** The page was closed by the browser while a step was being made: said once, when it is opened again. */
export function useClosedEarly(): void {
  useEffect(() => {
    const said = closedWhileWorking();
    if (said) toast(said, 'warning', 15000);
  }, []);
}

/** `before`: what has to be done first, where no 3D model is shown yet. */
export function KeptModels({ before }: { before?: () => void }) {
  const [cards, setCards] = useState<ModelCard[]>([]), open = useModel((s) => s.id), version = useLibraryVersion((s) => s.version);
  const load = () => modelLibrary.list().then(setCards, () => setCards([]));
  useEffect(() => { void load(); }, [version]);
  if (!cards.length) return null;
  const remove = (c: ModelCard) => {
    if (!confirm(`Delete “${c.name}” and its cuts from this browser? This cannot be undone. The file you opened stays where it is.`)) return;
    if (c.id === open) void closeModel(true);
    modelLibrary.remove(c.id).then(load, () => toast('The model was not deleted.', 'error'));
  };
  return (
    <section aria-labelledby="kept-models">
      <h2 id="kept-models">Your 3D models</h2>
      <ul className="split-cards">
        {cards.map((c) => (
          <li key={c.id} className="kept-model">
            <button type="button" className="welcome-shape" aria-label={`Open ${c.name}`} title={c.name} data-testid="kept-model" onClick={() => { before?.(); if (c.id === open) showOpenModel(); else void openKeptModel(c.id); }}>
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
