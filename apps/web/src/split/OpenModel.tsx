/** The way in: choose or drop a 3D file, or go on with one opened before. */
import { useEffect, useRef, useState } from 'react';
import { Box, FolderOpen, Trash2 } from 'lucide-react';
import type { ModelCard } from '@charm-studio/persistence';
import { toast } from '../state/app';
import { MODEL_ACCEPT } from '../state/fileKinds';
import { closedWhileWorking, closeModel, modelLibrary, openKeptModel, openModelFile, showModel, useLibraryVersion, useModel } from './model';
import './split.css';

export function OpenModel() {
  const input = useRef<HTMLInputElement>(null);
  // The page was closed by the browser while a step was being made: said once, when it is opened again.
  useEffect(() => {
    const said = closedWhileWorking();
    if (said) toast(said, 'warning', 15000);
  }, []);
  return (
    <div className="open-model">
      <button type="button" className="btn btn-primary btn-main" onClick={() => input.current?.click()} data-testid="model-open"><FolderOpen aria-hidden /> Open a 3D model</button>
      <p>A GLB, OBJ or STL file. You can also drop it here. It stays on this computer.</p>
      <input ref={input} type="file" accept={MODEL_ACCEPT} hidden data-testid="model-input" onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) void openModelFile(f);
        e.target.value = '';
      }} />
    </div>
  );
}

/** Whether a file is held over the page, and the handlers that take it when it is dropped. */
export function useModelDrop(): [boolean, Pick<React.DOMAttributes<HTMLElement>, 'onDragOver' | 'onDragLeave' | 'onDrop'>] {
  const [over, setOver] = useState(false);
  return [over, {
    onDragOver: (e) => {
      if (![...e.dataTransfer.types].includes('Files')) return;
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); },
    onDrop: (e) => {
      e.preventDefault();
      setOver(false);
      const f = e.dataTransfer.files[0];
      if (f) void openModelFile(f);
    },
  }];
}

export function KeptModels() {
  const [cards, setCards] = useState<ModelCard[]>([]), open = useModel((s) => s.id), version = useLibraryVersion((s) => s.version);
  const load = () => modelLibrary.list().then(setCards, () => setCards([]));
  useEffect(() => { void load(); }, [version]);
  if (!cards.length) return null;
  const remove = (c: ModelCard) => {
    if (!confirm(`Delete “${c.name}” and its cuts from this browser? This cannot be undone. The file you opened stays where it is.`)) return;
    if (c.id === open) closeModel();
    modelLibrary.remove(c.id).then(load, () => toast('The model was not deleted.', 'error'));
  };
  return (
    <section aria-labelledby="kept-models">
      <h2 id="kept-models">Your 3D models</h2>
      <ul className="split-cards">
        {cards.map((c) => (
          <li key={c.id} className="kept-model">
            <button type="button" className="welcome-shape" aria-label={`Open ${c.name}`} title={c.name} data-testid="kept-model" onClick={() => (c.id === open ? showModel() : void openKeptModel(c.id))}>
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
