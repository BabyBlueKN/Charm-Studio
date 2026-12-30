import { commands, createProject, DocumentStore } from '@charm-studio/document';
import { expect, it } from 'vitest';
import { noHandleLine } from './handleWords';

const square = { outer: [[-9, -9], [9, -9], [9, 9], [-9, 9]] as [number, number][], holes: [] };
const artwork = { detail: [square], silhouette: [square], source: null };

it('before a file is saved, it is said that no handle is in it, only when a stamp in it has none', () => {
  const s = new DocumentStore(createProject());
  expect(noHandleLine(s.project)).toBeNull();
  const first = commands.addCookieSet(s, { name: 'Mia', artwork, handle: false });
  expect(noHandleLine(s.project)).toBe('No handle is in this file. The stamp needs one to press the cookie.');
  commands.addCookieSet(s, { name: 'Leo', artwork, handle: false });
  expect(noHandleLine(s.project)).toContain('The stamps need one');
  // With a handle, or with nothing but the cutter to save, there is nothing to say.
  const third = commands.addCookieSet(s, { name: 'Anna', artwork });
  expect(noHandleLine(s.project)).toBeNull();
  commands.setVisible(s, [third.handleId!], false);
  expect(noHandleLine(s.project)).toContain('No handle');
  commands.setVisible(s, Object.values(s.project.nodes).filter((n) => n.kind === 'stamp').map((n) => n.id), false);
  expect(noHandleLine(s.project)).toBeNull();
  expect(first.handleId).toBeNull();
});
