import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { commands, createProject, type MeshNode } from '@charm-studio/document';
import type { FilamentColour, FilamentProduct } from '@charm-studio/catalog';
import { docStore } from '../state/app';
import { NO_CHANGES } from '@charm-studio/printopt';
import { designSubject, ownOf } from '../printing/ownPrint';
import { changeDesign, changesOf, printWith, setDesignChanges, setSupportOfAll, supportOf, withoutExtras } from './designChoices';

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

const own = () => ownOf(designSubject(docStore.project)), now = () => changesOf(docStore.project, own());

it('keeps brim, seam and smoothing in the parts, with undo, and the other settings beside the design', () => {
  const [a, b] = [commands.addPrimitive(docStore, 'box'), commands.addPrimitive(docStore, 'box')] as [string, string];
  changeDesign(null, 'seam_position', 'back', false);
  changeDesign(null, 'wall_loops', '4', false);
  expect(parts().map((n) => n.seam)).toEqual(['back', 'back']);
  expect(own()).toEqual({ all: { wall_loops: '4' }, parts: {} });
  expect(now()).toEqual({ all: { seam_position: 'back', wall_loops: '4' }, parts: {} });
  docStore.undo();
  expect(now()).toEqual({ all: { wall_loops: '4' }, parts: {} });
  // One part alone, and a value that a part has no name for.
  changeDesign(b, 'brim_type', 'no_brim', false);
  changeDesign(null, 'brim_width', '8', false);
  expect(now()).toEqual({ all: { wall_loops: '4', brim_width: '8' }, parts: { [b]: { brim_type: 'no_brim' } } });
  expect(docStore.project.nodes[a]!.brim).toBeUndefined();
  changeDesign(b, 'brim_type', 'auto_brim', false);
  expect(docStore.project.nodes[b]!.brim).toBeUndefined();
  expect(now().parts).toEqual({ [b]: { brim_type: 'auto_brim' } });
});

it('takes all settings at once, and back to none', () => {
  const ids = [commands.addPrimitive(docStore, 'box'), commands.addPrimitive(docStore, 'box')], set = { all: { seam_position: 'random', ironing_type: 'topmost', sparse_infill_density: '30%' }, parts: { [ids[1]!]: { brim_type: 'outer_only', wall_loops: '6' } } } as const;
  setDesignChanges(set, false);
  expect(now()).toEqual(set);
  expect(own()).toEqual({ all: { sparse_infill_density: '30%' }, parts: { [ids[1]!]: { wall_loops: '6' } } });
  expect(Object.values(withoutExtras(docStore.project).nodes).some((n) => n.brim ?? n.seam ?? n.ironing)).toBe(false);
  setDesignChanges(NO_CHANGES, false);
  expect(now()).toEqual(NO_CHANGES);
  // The parts of an opened file keep what came with them.
  commands.setPrintExtras(docStore, ids[0]!, { seam: 'nearest' });
  changeDesign(null, 'seam_position', 'back', true);
  expect(docStore.project.nodes[ids[0]!]!.seam).toBe('nearest');
  expect(own().all).toEqual({ seam_position: 'back' });
});
