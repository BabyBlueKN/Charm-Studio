/** The settings that came with a file from Bambu Studio: whether they are used, and the way to the window where they are seen, used or left out. */
import { fileInUse } from '@charm-studio/printopt';
import { useApp } from '../state/app';
import { designOfModel, useShared } from '../state/sharedModel';
import { docOfTab } from '../state/tabs';
import { showFileSettings } from '../ui/AppTabs';

/** `model`: on the page of the 3D model. It prints with the settings chosen there; those of the file are with its design of the tile Edit. */
export function FileLine({ model = false }: { model?: boolean }) {
  const shown = useApp((s) => s.project), tab = useShared(() => (model ? designOfModel()?.tab ?? null : null)), project = model ? (tab === null ? null : docOfTab(tab)?.project) : shown, file = project?.printing.fromFile;
  if (!project || !file) return null;
  return (
    <p className="print-row file-line" data-testid="print-file">
      <button type="button" className="link-btn" onClick={() => void showFileSettings()} data-testid="print-file-open">Settings from {file.name}</button>
      <strong>{!model && fileInUse(project) ? 'Used' : 'Not used'}</strong>
    </p>
  );
}
