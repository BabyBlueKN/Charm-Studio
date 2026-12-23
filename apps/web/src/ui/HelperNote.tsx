import type { SceneNode } from '@charm-studio/document';
import { HELPS } from '../printing/helperShapes';
import { useApp } from '../state/app';

/** What a helper shape of an opened file does here (W-26e). */
export function HelperNote({ node: n }: { node: SceneNode }) {
  const file = useApp((s) => s.project.printing.fromFile);
  if (!n.filePrint?.helper || !file?.use) return null;
  return (
    <p className="hint" data-testid="helper-note">
      A helper shape from {file.name}. {n.visible
        ? 'It is shown, so it prints as a part. Hide it to use it as a helper again.'
        : `It is not printed: it ${HELPS[n.filePrint.helper]}, and it follows that part when you move it.`}
    </p>
  );
}
