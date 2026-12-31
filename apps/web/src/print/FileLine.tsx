/** The settings that came with a file from Bambu Studio: whether they are used, and the way to the window where they are seen, used or left out. */
import { fileInUse } from '@charm-studio/printopt';
import { useApp } from '../state/app';
import { openPage } from '../state/pages';
import { PegsLeft, useFileOfModel } from './fileOfModel';

/** `model`: on the page of the 3D model. It prints with what is chosen there; the settings of the file are with its design in Edit. */
export function FileLine({ model = false }: { model?: boolean }) {
  const shown = useApp((s) => s.project), of = useFileOfModel(), project = model ? of : shown, file = project?.printing.fromFile;
  return (
    <>
      {project && file && (
        <p className="print-row file-line" data-testid="print-file">
          <button type="button" className="link-btn" onClick={() => openPage('printing', 'optimise')} data-testid="print-file-open">Settings from {file.name}</button>
          <strong>{!model && fileInUse(project) ? 'Used' : 'Not used'}</strong>
        </p>
      )}
      {!model && <PegsLeft />}
    </>
  );
}
