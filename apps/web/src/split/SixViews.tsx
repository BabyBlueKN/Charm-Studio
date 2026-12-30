/** The view cube and the six sides (ui/ViewCube.tsx, ui/SixViews.tsx) for a model in the 3D Splitter. Always all of the model, but while a cut is checked: there the cut stays in the middle, as near as it was. */
import { ViewCube } from '../ui/ViewCube';
import { SixViews } from '../ui/SixViews';
import { useByHand } from './byHand';
import { useClean } from './cleanParts';
import { useCutTool } from './cutTool';
import { useHiddenParts } from './hiddenParts';
import { useModel, viewOfModel } from './model';

export function ModelSixViews() {
  // The pictures show the same parts as the model: when another one is worked on, or one is hidden, they are made again.
  const hidden = useHiddenParts().hidden.join();
  const now = useModel((s) => s.now), colours = useClean((c) => c.made), done = useCutTool((s) => s.step === 'done');
  // In filaments or not: the small pictures show the same as the model.
  const printed = useByHand((h) => h.shown);
  return (
    <SixViews of={[now, done, printed, colours, hidden]} within=".model-split"
      pictures={(ways, px) => { const v = viewOfModel.view, { apart } = useModel.getState(); return v ? ways.map((way) => v.look({ way, apart, box: v.around({ way, apart }) }, px)) : []; }}
      look={(way) => viewOfModel.view?.lookFrom(way, useCutTool.getState().step === 'check' && useCutTool.getState().kind !== null)} />
  );
}

export const ModelCube = () => <ViewCube what="model" view={() => viewOfModel.view} home={() => viewOfModel.view?.fit(true)} fit={() => viewOfModel.view?.fit()} />;
