import { useEffect, useRef, useState } from 'react';
import type { Project } from '@charm-studio/document';
import { createStampPreviewWorker, type MeshData } from '@charm-studio/kernel/browser';

interface Preview { project: Project; id: string; key: string; mesh: MeshData }
let serial = 0;

/** Only the viewport sees provisional meshes. Keep the worker warm between edits,
 * but terminate unfinished jobs on supersession, exact publication or unmount. */
export function useStampPreview(project: Project, evaluated: Project | null) {
  const worker = useRef<Worker | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  useEffect(() => () => {
    worker.current?.terminate();
    worker.current = null;
  }, []);
  useEffect(() => {
    setPreview(null);
    if (!evaluated || evaluated === project) return;
    for (const id of project.rootIds) {
      const n = project.nodes[id], old = evaluated.nodes[id];
      if (n?.kind !== 'stamp' || !n.visible || n.settings.mode !== 'deboss' || !n.artwork.design ||
          old?.kind !== 'stamp' || n.artwork.design === old.artwork.design) continue;
      const w = worker.current ??= createStampPreviewWorker();
      let pending = true;
      w.onmessage = ({ data }: MessageEvent<MeshData | null>) => {
        pending = false;
        if (data) setPreview({ project, id, key: 'preview-' + ++serial, mesh: data });
      };
      const { detail, silhouette, detailHeights } = n.artwork;
      w.postMessage({ settings: n.settings, artwork: { detail, silhouette, detailHeights } });
      return () => {
        w.onmessage = null;
        if (pending) {
          w.terminate();
          worker.current = null;
        }
      };
    }
  }, [project, evaluated]);
  return evaluated && evaluated !== project && preview?.project === project ? preview : null;
}
