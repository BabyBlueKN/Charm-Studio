/** Which part is chosen and which are hidden goes along between Edit and the other tiles of the 3D Editor (W-82): the parts are the same ones there. */
import { hidePart, selectPart, useModel } from '../split/model';
import { docStore, useApp } from './app';
import { partsOnBoth } from './sharedModel';

/** After the model came to Edit. */
export function chosenToEdit(): void {
  const both = partsOnBoth(docStore.project.id), { selected, hidden, now } = useModel.getState(), p = docStore.project;
  // A model in one piece is not chosen there by itself.
  if (!both || now.parts.length < 2) return;
  const wrong = both.filter((x) => p.nodes[x.id] && p.nodes[x.id]!.visible === hidden.includes(x.key));
  // Nothing about the design changed, so there is nothing to undo.
  if (wrong.length) docStore.transact('Hide or show', (d) => { for (const x of wrong) d.nodes[x.id]!.visible = !hidden.includes(x.key); }, { untracked: true });
  const id = both.find((x) => x.key === selected)?.id;
  if (id && p.nodes[id]) useApp.setState({ selection: [id] });
}
/** Before it goes from Edit, and what to do once it is there. */
export function chosenFromEdit(): () => void {
  const p = docStore.project, [id] = useApp.getState().selection;
  return () => {
    const both = partsOnBoth(p.id), s = useModel.getState(), keys = new Set(s.now.parts.map((q) => q.key));
    if (!both || s.phase !== 'open' || s.now.parts.length < 2) return;
    for (const x of both) if (p.nodes[x.id] && keys.has(x.key) && s.hidden.includes(x.key) === p.nodes[x.id]!.visible) hidePart(x.key);
    const key = both.find((x) => x.id === id)?.key;
    if (key && keys.has(key)) selectPart(key);
  };
}
