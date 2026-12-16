import { cleanNumber, newId } from '@charm-studio/core';
import { printingDefaults } from '@charm-studio/defaults';
import { validateFilamentSlot, validateOptimisation, validatePrinterSetup, type FilamentSlot, type OptimisationSettings, type Plate, type PrinterSetup } from './printing';
import type { DocumentStore } from './store';
import type { NodeId, Transform } from './types';

/** Moves that keep parts on their plates when the plate layout changes (computed by the caller). */
export type PlacementUpdates = ReadonlyArray<{ id: NodeId; transform: Transform }>;

function applyMoves(d: { nodes: Record<NodeId, { transform: Transform } | undefined> }, moves: PlacementUpdates): void {
  for (const u of moves) {
    const n = d.nodes[u.id];
    if (!n) continue;
    n.transform.position = [cleanNumber(u.transform.position[0]), cleanNumber(u.transform.position[1]), cleanNumber(u.transform.position[2])];
    n.transform.rotation = [cleanNumber(u.transform.rotation[0]), cleanNumber(u.transform.rotation[1]), cleanNumber(u.transform.rotation[2])];
    n.transform.mirror = [...u.transform.mirror];
  }
}

function checkPlates(plates: readonly Plate[]): void {
  if (plates.length < 1) throw new Error('A project needs at least one plate.');
  if (plates.length > printingDefaults.maxPlates) throw new Error(`At most ${printingDefaults.maxPlates} plates.`);
}

export const printingCommands = {
  /**
   * Choose the project's printer. `moves` keeps every part at the same place on its plate when the
   * plate size changes (the caller computes them from the old and new plate layout).
   */
  setPrinter(store: DocumentStore, printer: PrinterSetup | null, moves: PlacementUpdates = []): void {
    if (printer) {
      const err = validatePrinterSetup(printer);
      if (err) throw new Error(err);
    }
    store.transact('Printer', (d) => {
      d.printing.printer = printer ? { ...printer, nozzles: printer.nozzles.map((n) => ({ ...n })) } : null;
      applyMoves(d, moves);
    });
  },

  /** Choose the optimisation strategy (and custom layer heights). */
  setOptimisation(store: DocumentStore, o: OptimisationSettings): void {
    const err = validateOptimisation(o);
    if (err) throw new Error(err);
    store.transact('Print strategy', (d) => {
      d.printing.optimisation = { strategy: o.strategy, custom: o.custom ? { ...o.custom } : null };
    });
  },

  /** Add a filament slot; returns its id. */
  addFilament(store: DocumentStore, slot: Omit<FilamentSlot, 'id'>): string {
    const full: FilamentSlot = { ...slot, id: newId('f') };
    const err = validateFilamentSlot(full);
    if (err) throw new Error(err);
    if (store.project.printing.filaments.length >= printingDefaults.maxFilaments) throw new Error(`At most ${printingDefaults.maxFilaments} filaments.`);
    store.transact(`Add filament ${full.name}`, (d) => {
      d.printing.filaments.push(full);
    });
    return full.id;
  },

  updateFilament(store: DocumentStore, id: string, patch: Partial<Omit<FilamentSlot, 'id'>>): void {
    const cur = store.project.printing.filaments.find((f) => f.id === id);
    if (!cur) throw new Error('Filament not found');
    const next: FilamentSlot = { ...cur, ...patch, id };
    const err = validateFilamentSlot(next);
    if (err) throw new Error(err);
    store.transact('Edit filament', (d) => {
      const i = d.printing.filaments.findIndex((f) => f.id === id);
      if (i >= 0) d.printing.filaments[i] = next;
    });
  },

  /** Remove a filament; parts that used it go back to the first filament. */
  removeFilament(store: DocumentStore, id: string): void {
    store.transact('Remove filament', (d) => {
      d.printing.filaments = d.printing.filaments.filter((f) => f.id !== id);
      for (const n of Object.values(d.nodes)) if (n.filamentId === id) n.filamentId = null;
    });
  },

  /** Print these parts with a filament slot (null = the first filament). */
  assignFilament(store: DocumentStore, ids: readonly NodeId[], filamentId: string | null): void {
    if (filamentId !== null && !store.project.printing.filaments.some((f) => f.id === filamentId)) throw new Error('Filament not found');
    store.transact('Assign filament', (d) => {
      for (const id of ids) {
        const n = d.nodes[id];
        if (n) n.filamentId = filamentId;
      }
    });
  },

  addPlate(store: DocumentStore): string {
    const plates = store.project.printing.plates;
    checkPlates([...plates, { id: '', name: '' }]);
    const plate: Plate = { id: newId('pl'), name: `Plate ${plates.length + 1}` };
    store.transact('Add plate', (d) => {
      d.printing.plates.push(plate);
    });
    return plate.id;
  },

  renamePlate(store: DocumentStore, id: string, name: string): void {
    const trimmed = name.trim().slice(0, 120);
    if (!trimmed) return;
    store.transact('Rename plate', (d) => {
      const p = d.printing.plates.find((x) => x.id === id);
      if (p) p.name = trimmed;
    });
  },

  /**
   * Replace the plate list and move parts in one undo step (remove a plate, automatic arrangement).
   * The caller computes the moves so that every part ends up on the plate it should be on.
   */
  /**
   * Move parts out of the way of a part that grew in place, folded into the undo step that made
   * it grow (one undo restores both). Locked parts are refused. With `ownStep` (another change was
   * made since that step) the moves become their own undo step labelled `label` instead.
   */
  makeRoom(store: DocumentStore, moves: PlacementUpdates, plates?: readonly Plate[], ownStep?: { label: string }): void {
    if (plates) checkPlates(plates);
    for (const m of moves) {
      const n = store.project.nodes[m.id];
      if (n && n.locked) throw new Error(`"${n.name}" is locked. Unlock it to move it.`);
    }
    store.transact(
      ownStep?.label ?? 'Make room',
      (d) => {
        if (plates) d.printing.plates = plates.map((p) => ({ ...p }));
        applyMoves(d, moves);
      },
      ownStep ? {} : { amendLast: true },
    );
  },

  /** Lay stamps and cutters out on plates of their own, or all parts together again, in one undo step. */
  setApart(store: DocumentStore, apart: boolean, plates: readonly Plate[], moves: PlacementUpdates): void {
    checkPlates(plates);
    const locked = moves.map((m) => store.project.nodes[m.id]).find((n) => n?.locked);
    if (locked) throw new Error(`"${locked.name}" is locked. Unlock it to move it.`);
    store.transact(apart ? 'Stamps and cutters apart' : 'Stamps and cutters together', (d) => {
      if (apart) d.printing.apart = true;
      else delete d.printing.apart;
      d.printing.plates = plates.map((p) => ({ ...p }));
      applyMoves(d, moves);
    });
  },

  setPlates(store: DocumentStore, plates: readonly Plate[], moves: PlacementUpdates, label: string): void {
    checkPlates(plates);
    const ids = new Set<string>();
    for (const p of plates) {
      if (!p.id || ids.has(p.id) || !p.name.trim()) throw new Error('Plate list is invalid');
      ids.add(p.id);
    }
    for (const m of moves) {
      const n = store.project.nodes[m.id];
      if (n && n.locked) throw new Error(`"${n.name}" is locked. Unlock it to move it.`);
    }
    store.transact(label, (d) => {
      d.printing.plates = plates.map((p) => ({ ...p }));
      applyMoves(d, moves);
    });
  },
};
