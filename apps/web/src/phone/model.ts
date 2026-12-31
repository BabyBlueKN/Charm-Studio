/** A 3D model chosen on the phone page. All work in 3D is in the layout of a computer, which a phone shows too: it opens there. */
import { toast } from '../state/app';
import { isModelFile, SHAPE_FILE } from '../state/fileKinds';
import { chooseLayout } from '../state/phoneLayout';
import { goToPlace } from '../state/tabs';
import { openFiles } from '../ui/openFiles';

export function openModelHere(file: File): void {
  if (!SHAPE_FILE.test(file.name)) return toast('This is not a 3D model. Choose a GLB, OBJ, STL, 3MF or STEP file.', 'warning', 8000);
  // Several shapes with settings of their own (3MF, STEP) are asked about in Edit.
  if (!isModelFile(file.name)) goToPlace('editor');
  chooseLayout('computer');
  // Once that layout is there to take it.
  setTimeout(() => {
    openFiles([file]);
    toast('3D models open in the computer layout. For cookies, go back with Cookie in 3 steps, at the bottom.', 'info', 8000);
  }, 0);
}
