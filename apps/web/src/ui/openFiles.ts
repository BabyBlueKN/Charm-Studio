/** One way in for every file of the 3D Editor (W-82), whichever tile is open and whether it was chosen or dropped. */
import { isModelFile, SHAPE_FILE } from '../state/fileKinds';
import * as A from '../state/actions';
import { docStore } from '../state/app';
import { closePages } from '../state/pages';
import { enterWorkspace, goToPlace, ownTab } from '../state/tabs';
import { placeNow } from '../state/uiMode';
import { useCutTool } from '../split/cutTool';
import { openModelFile } from '../split/model';

/** A place for a 3D model that is about to be opened: what is on screen stays in its tab, and nothing is handed over. */
export function roomForModel(): void {
  if (placeNow() === 'splitter') return goToPlace('splitter');
  closePages();
  goToPlace('splitter');
  (docStore.project.rootIds.length ? ownTab : enterWorkspace)('splitter');
}

/**
 * A saved project opens as it is. A 3D model opens at Prepare, where its size is asked and faults are repaired. What brings more than one shape,
 * settings or pictures of its own (3MF, STEP, an OBJ with its colours beside it) opens in Edit, after the questions about it. `toEdit`: a model too.
 */
export function openFiles(files: readonly File[], toEdit = false): void {
  // While a cut is being made the whole window is about that.
  if (useCutTool.getState().kind) return;
  const design = files.find((f) => /\.(wcad|json)$/i.test(f.name)), shapes = files.filter((f) => SHAPE_FILE.test(f.name));
  if (design) {
    // Dropped together with shapes: the project first, then they open beside it, in a design of their own.
    if (shapes.length) return void A.openProjectFile(design).then(() => { window.dispatchEvent(new CustomEvent('open-shapes', { detail: shapes })); });
    return void A.openProjectFile(design);
  }
  if (!toEdit && files.length === 1 && isModelFile(files[0]!.name)) {
    roomForModel();
    closePages();
    return void openModelFile(files[0]!);
  }
  window.dispatchEvent(new CustomEvent('open-shapes', { detail: [...files] }));
}
