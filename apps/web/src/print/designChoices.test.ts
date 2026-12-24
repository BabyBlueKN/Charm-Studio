import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { commands, createProject, type MeshNode } from '@charm-studio/document';
import type { FilamentColour, FilamentProduct } from '@charm-studio/catalog';
import { docStore } from '../state/app';
import { printWith, setSupportOfAll, supportOf } from './designChoices';

vi.mock('@charm-studio/kernel/browser', () => ({ KernelClient: class { update() {} } }));

beforeEach(() => docStore.load(createProject()));
const parts = () => docStore.project.rootIds.map((id) => docStore.project.nodes[id]!);

it('takes the support of all parts back in one step', () => {
  for (let i = 0; i < 3; i++) commands.addPrimitive(docStore, 'box');
  setSupportOfAll('tree');
  expect(supportOf(docStore.project)).toBe('tree');
  docStore.undo();
  expect(supportOf(docStore.project)).toBe('off');
});

it('takes a filament that was chosen for several parts and colours back in one step', () => {
  const product = { id: 'pla', name: 'PLA Basic', vendor: 'Bambu Lab', type: 'PLA' } as FilamentProduct, colour = { name: 'Red', code: '1', hex: ['#ff0000'] } as unknown as FilamentColour;
  const ids = [commands.addPrimitive(docStore, 'box'), commands.addPrimitive(docStore, 'box')], [plain, painted] = ids as [string, string];
  // A part with two colours, as an opened model has.
  docStore.transact('Paint', (d) => { d.nodes[painted] = { ...(d.nodes[painted] as unknown as MeshNode), kind: 'mesh', paint: { colours: [{ hex: '#111111', filamentId: null }, { hex: '#222222', filamentId: null }] } as unknown as NonNullable<MeshNode['paint']> }; });
  const before = parts();
  printWith([{ ids: [plain] }, { ids: [painted], ink: 0 }, { ids: [painted], ink: 1 }], product, colour);
  expect(new Set([docStore.project.nodes[plain]!.filamentId, ...(docStore.project.nodes[painted] as MeshNode).paint!.colours.map((c) => c.filamentId)]).size).toBe(1);
  docStore.undo();
  expect(parts()).toEqual(before);
});
