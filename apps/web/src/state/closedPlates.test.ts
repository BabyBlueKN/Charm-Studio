import 'fake-indexeddb/auto';
import { beforeAll, expect, it, vi } from 'vitest';
import { rect } from '@charm-studio/contours';
import { commands, createProject, DocumentStore, type Project } from '@charm-studio/document';
import type { NodeResult } from '@charm-studio/kernel/browser';

// The page starts workers when it loads; asking needs none.
vi.stubGlobal('Worker', class { postMessage(): void { /* nothing runs */ } addEventListener(): void { /* nothing runs */ } terminate(): void { /* nothing runs */ } });
let app: typeof import('./app');
beforeAll(async () => { app = await import('./app'); await import('./closedPlates'); }, 60_000);

/** A design with one set, begun on this day. */
function design(createdAt: string): Project {
  const s = new DocumentStore(createProject('Ring'));
  commands.addCookieSet(s, { name: 'Ring', artwork: { detail: [rect(-5, -5, 5, 5)], silhouette: [rect(-20, -20, 20, 20)], source: null }, hole: false, handle: false });
  return { ...s.project, createdAt };
}
/** Opened, and its parts made: what is said. */
function open(p: Project, openings: number): string[] {
  app.useApp.setState({ toasts: [] });
  app.docStore.load(p);
  made(openings);
  return app.useApp.getState().toasts.map((t) => t.text);
}
function made(openings: number): void {
  const { project } = app.docStore, results = new Map(project.rootIds.map((id) => [id, { id, info: project.nodes[id]!.kind === 'stamp' ? { openingsClosed: openings } : {} } as unknown as NodeResult]));
  app.useApp.setState({ project, results, resultsProject: project });
}

it('a design from before is told once that its plate is closed now', () => {
  const old = design('2026-12-20T10:00:00.000Z');
  expect(open(old, 2)).toEqual(['The plate of the stamp in this design is closed now. Openings in the picture no longer go through it. A stamp you printed before can look different.']);
  expect(open(old, 2)).toEqual([]);
  // Without openings, and one that was begun with the closed plate.
  expect(open(design('2026-12-20T10:00:00.000Z'), 0)).toEqual([]);
  expect(open(design('2027-01-05T10:00:00.000Z'), 2)).toEqual([]);
});

it('openings that are drawn in it later are no surprise', () => {
  expect(open(design('2026-12-20T10:00:00.000Z'), 0)).toEqual([]);
  commands.setProjectName(app.docStore, 'With a ring');
  made(1);
  expect(app.useApp.getState().toasts).toEqual([]);
});
