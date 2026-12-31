/** One way in for every file of the 3D Editor (W-82), whichever tile is open and whether it was chosen or dropped. */
import { isModelFile, isPicture, SHAPE_FILE } from '../state/fileKinds';
import * as A from '../state/actions';
import { docStore } from '../state/app';
import { hasDrawing } from '../state/drawings';
import { askForCookie } from '../state/joined';
import { closePages, openImport } from '../state/pages';
import { enterWorkspace, goToPlace, onlyIn, ownTab, useTabs } from '../state/tabs';
import { isBeside, isJoined, placeNow, useUiMode, workspaceOf } from '../state/uiMode';
import { useCutTool } from '../split/cutTool';
import { openModelFile } from '../split/model';

/** A place for a 3D model that is about to be opened: what is on screen stays in its tab, and nothing is handed over. */
export function roomForModel(): void {
  if (placeNow() === 'splitter') return goToPlace('splitter');
  closePages();
  // The empty first page of a cookie becomes the place of the model (W-82).
  if (isJoined() && placeNow() === 'cookie' && !docStore.project.rootIds.length && !hasDrawing(useTabs.getState().active)) { onlyIn('splitter'); return goToPlace('splitter'); }
  goToPlace('splitter');
  (docStore.project.rootIds.length ? ownTab : enterWorkspace)('splitter');
}

/** Files that were chosen where their questions are not asked, such as on Print: `OpenShapes` takes them as soon as it is there. */
let waiting: File[] | null = null;
export function takeWaiting(): File[] | null { const files = waiting; waiting = null; return files; }
function askAbout(files: readonly File[]): void {
  const { tab } = useUiMode.getState();
  if (!isBeside(tab)) return void window.dispatchEvent(new CustomEvent('open-shapes', { detail: [...files] }));
  waiting = [...files];
  goToPlace(workspaceOf(tab));
}

/** One tab for everything (W-82): on the first page of a cookie a picture is its picture. Anywhere else it is asked about. */
export function pictureFile(file: File): void {
  if (placeNow() === 'cookie' && !docStore.project.rootIds.length) openImport({ file });
  else askForCookie(file);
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
  if (isJoined() && !shapes.length && files[0] && isPicture(files[0])) return pictureFile(files[0]);
  if (!toEdit && files.length === 1 && isModelFile(files[0]!.name)) {
    roomForModel();
    closePages();
    return void openModelFile(files[0]!);
  }
  askAbout(files);
}
