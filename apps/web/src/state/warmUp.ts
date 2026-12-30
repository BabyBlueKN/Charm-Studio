/**
 * The first cookie set of a visit took about half a second longer than the next one: the parts for the handle
 * had to be read, and the engine had never run. The pages a cookie begins on have a small set made and thrown away,
 * while the engine has nothing to do. Nothing of it reaches the design.
 */
import { useEffect } from 'react';
import { commands, createProject, DocumentStore } from '@charm-studio/document';
import { warmWorkers } from '../contours/warm';
import { kernel, useApp } from './app';

let asked = false;
export function warmUp(): void {
  if (asked) return;
  asked = true;
  const store = new DocumentStore(createProject()), circle = (r: number, turn = 1) => Array.from({ length: 48 }, (_, i): [number, number] => { const a = (turn * 2 * Math.PI * i) / 48; return [r * Math.cos(a), r * Math.sin(a)]; });
  commands.addCookieSet(store, { name: 'Warm up', mode: 'deboss', cutter: true, hole: true, handle: true, lock: true, artwork: { detail: [{ outer: circle(20), holes: [circle(19, -1)] }], silhouette: [{ outer: circle(22), holes: [] }], source: null } });
  // Only a head start: without it the set takes as long as it did.
  void kernel.warmUp(store.project).catch(() => undefined);
}

/** A page that opens after a start page takes over its workers within this time (ms). */
const HAND_ON = 5000;
/** For a page on which a cookie is chosen: the engine and the picture workers get ready while the person looks round. `on`: it is in view. */
export function useWarm(on: boolean): void {
  const ready = useApp((s) => s.kernelStatus === 'ready' || s.kernelStatus === 'busy');
  useEffect(() => {
    if (!on || !ready) return;
    warmUp();
    const end = warmWorkers();
    return () => { setTimeout(end, HAND_ON); };
  }, [on, ready]);
}
