import { expect, it } from 'vitest';
import { commands, createProject, DocumentStore, fileNameFor } from './index';

const square = { outer: [[-9, -9], [9, -9], [9, 9], [-9, 9]] as [number, number][], holes: [] };
const add = (s: DocumentStore, name: string) => commands.addCookieSet(s, { name, artwork: { detail: [square], silhouette: [square], source: null } });

it('a saved file carries the project name, or the cookie in it when nobody named the project', () => {
  const s = new DocumentStore(createProject());
  expect(fileNameFor(s.project)).toBe('Untitled project');
  const { stampId, cutterId, handleId } = add(s, 'goat');
  expect(fileNameFor(s.project)).toBe('Goat');
  commands.duplicate(s, [stampId, cutterId!, handleId!]);
  expect(fileNameFor(s.project)).toBe('Goat and 1 more');
  expect(fileNameFor({ ...s.project, name: 'Christmas' })).toBe('Christmas');
});
