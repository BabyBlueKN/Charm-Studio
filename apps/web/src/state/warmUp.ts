/**
 * The first cookie set of a visit took about half a second longer than the next one: the parts for the handle
 * had to be read, and the engine had never run. The picture page has a small set made and thrown away when it opens,
 * while the engine has nothing to do. Nothing of it reaches the design.
 */
import { commands, createProject, DocumentStore } from '@charm-studio/document';
import { kernel } from './app';

let asked = false;
export function warmUp(): void {
  if (asked) return;
  asked = true;
  const store = new DocumentStore(createProject()), circle = (r: number, turn = 1) => Array.from({ length: 48 }, (_, i): [number, number] => { const a = (turn * 2 * Math.PI * i) / 48; return [r * Math.cos(a), r * Math.sin(a)]; });
  commands.addCookieSet(store, { name: 'Warm up', mode: 'deboss', cutter: true, hole: true, handle: true, lock: true, artwork: { detail: [{ outer: circle(20), holes: [circle(19, -1)] }], silhouette: [{ outer: circle(22), holes: [] }], source: null } });
  // Only a head start: without it the set takes as long as it did.
  void kernel.warmUp(store.project).catch(() => undefined);
}
