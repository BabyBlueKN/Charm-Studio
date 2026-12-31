import { cleanNumber, newId } from '@charm-studio/core';
import { printingDefaults } from '@charm-studio/defaults';
import { isEffectivelyLocked } from './project';
import { hasFileCode, isCodeKey, validateFilamentSlot, validateOptimisation, validatePrinterSetup, type CustomFilament, type FilamentSlot, type OptimisationSettings, type Plate, type PrinterSetup } from './printing';
import type { DocumentStore } from './store';
import type { NodeId, Project, Transform } from './types';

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

const sameCustom = (a: CustomFilament, b: CustomFilament): boolean => a.densityGcm3 === b.densityGcm3 && a.nozzleTempC.min === b.nozzleTempC.min && a.nozzleTempC.max === b.nozzleTempC.max && a.bedTempC === b.bedTempC && a.maxVolumetricSpeedMm3S === b.maxVolumetricSpeedMm3S;

function assertUnlocked(p: Project, ids: readonly NodeId[]): void {
  const n = ids.map((id) => p.nodes[id]).find((x) => x && isEffectivelyLocked(p, x.id));
  if (n) throw new Error(`"${n.name}" is locked. Unlock it to change its filament.`);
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

  /** Print with the settings that came with an opened file, or with the project's own strategy. */
  setFileSettings(store: DocumentStore, use: boolean): void {
    if (!store.project.printing.fromFile || store.project.printing.fromFile.use === use) return;
    store.transact(use ? 'Use the settings from the file' : 'Stop using the settings from the file', (d) => {
      d.printing.fromFile!.use = use;
    });
  },

  /** Leave out code that was turned on when the file was opened. It cannot be turned on again here: it is not kept. */
  dropFileCode(store: DocumentStore): void {
    const f = store.project.printing.fromFile;
    if (!f || !hasFileCode(f)) return;
    store.transact('Leave out the code from the file', (d) => {
      const file = d.printing.fromFile!;
      delete file.code;
      for (const p of Object.values(file.plates ?? {})) if (p.events) p.events = p.events.filter((e) => e.kind !== 'code');
      for (const v of Object.values(file.filaments ?? {})) for (const k of Object.keys(v)) if (isCodeKey(k)) delete v[k];
    });
  },

  /** Choose the optimisation strategy (and custom layer heights). Settings from a file are kept, but no longer used. */
  setOptimisation(store: DocumentStore, o: OptimisationSettings): void {
    const err = validateOptimisation(o);
    if (err) throw new Error(err);
    store.transact('Print strategy', (d) => {
      d.printing.optimisation = { strategy: o.strategy, custom: o.custom ? { ...o.custom } : null };
      if (d.printing.fromFile) d.printing.fromFile.use = false;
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
      for (const n of Object.values(d.nodes)) {
        if (n.filamentId === id) n.filamentId = null;
        if (n.kind === 'mesh') for (const c of n.paint?.colours ?? []) if (c.filamentId === id) c.filamentId = null;
      }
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

  /**
   * Print these parts with a filament, as one undo step: the slot is used if the project has it and
   * added if not. Catalogue slots that these parts alone used go, so trying colours does not fill
   * the project; one with its own settings or a nozzle stays. Returns the slot's id.
   */
  printWith(store: DocumentStore, ids: readonly NodeId[], slot: Omit<FilamentSlot, 'id'>, colour?: number): string {
    const p = store.project;
    assertUnlocked(p, ids);
    const slots = p.printing.filaments;
    const made: FilamentSlot = { ...slot, id: newId('f') };
    const err = validateFilamentSlot(made);
    if (err) throw new Error(err);
    // One with settings of its own is the same when these are the same too.
    const have = slots.find((f) => f.productId === slot.productId && f.colourName === slot.colourName && f.hex === slot.hex && (slot.custom ? !!f.custom && f.extruder === 'auto' && f.vendor === slot.vendor && f.name === slot.name && f.type === slot.type && sameCustom(f.custom, slot.custom) : !f.custom));
    const target = have ?? made;
    const chosen = new Set(ids);
    const first = slots[0]?.id ?? target.id;
    const of = (id: NodeId) => { const f = p.nodes[id]?.filamentId; return f && slots.some((x) => x.id === f) ? f : first; };
    const part = p.nodes[ids[0]!];
    const ink = part?.kind === 'mesh' && colour !== undefined ? part.paint?.colours[colour] : undefined;
    if (colour !== undefined && (!ink || ids.length !== 1)) throw Error('Choose a colour on one part.');
    const before = new Set(ink ? [ink.filamentId] : ids.map(of));
    const used = new Set(Object.values(p.nodes).filter((n) => !chosen.has(n.id) && (n.parentId === null || n.filamentId)).map((n) => of(n.id)));
    for (const n of Object.values(p.nodes)) if (n.kind === 'mesh') {
      for (const c of n.paint?.colours ?? []) if (c !== ink && c.filamentId) used.add(c.filamentId);
    }
    const keep = slots.filter((f) => f.id === target.id || used.has(f.id) || !before.has(f.id) || f.custom || f.extruder !== 'auto');
    if (have && keep.length === slots.length && (ink ? ink.filamentId === have.id && !ink.near : ids.every((id) => { const n = p.nodes[id]; return of(id) === have.id && !(n?.kind === 'mesh' && n.paint?.colours.some((c) => c.near)); }))) return have.id;
    if (!have && keep.length >= printingDefaults.maxFilaments) throw new Error(`At most ${printingDefaults.maxFilaments} filaments.`);
    store.transact('Filament', (d) => {
      // The first slot is what parts without a choice use. While one does, it stays; when it goes, the new choice takes its place.
      const rest = keep.filter((f) => f.id !== target.id);
      const next = slots[0] && !keep.some((f) => f.id === first) ? [target, ...rest] : have ? keep : [...keep, made];
      d.printing.filaments = next.map((f) => ({ ...f }));
      for (const id of ids) {
        const n = d.nodes[id];
        if (n?.kind === 'mesh' && n.paint && colour !== undefined) {
          n.paint.colours[colour] = { hex: n.paint.colours[colour]!.hex, filamentId: target.id };
          n.filamentId = n.paint.colours[0]!.filamentId;
        } else if (n) {
          // One filament for the whole part: every colour of a painted mesh prints in it.
          for (const c of n.kind === 'mesh' ? n.paint?.colours ?? [] : []) { c.filamentId = target.id; delete c.near; }
          n.filamentId = target.id;
        }
      }
    });
    return target.id;
  },

  /** Take every filament out of the project, so parts show their own colours again. */
  clearFilaments(store: DocumentStore): void {
    assertUnlocked(store.project, store.project.rootIds);
    store.transact('Take the filaments off', (d) => {
      d.printing.filaments = [];
      for (const n of Object.values(d.nodes)) {
        if (n.filamentId) n.filamentId = null;
        if (n.kind === 'mesh') for (const c of n.paint?.colours ?? []) c.filamentId = null;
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
