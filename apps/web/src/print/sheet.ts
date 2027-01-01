/**
 * Parts of several files on shared plates (W-83 a): which files, how many of each part, what is printed already, and what stays where somebody put it.
 * The shapes wait in the export worker; here are only their names and choices. As long as the page is open.
 */
import { create } from 'zustand';
import { arrangeDefaults, sheetDefaults, splitterDefaults } from '@charm-studio/defaults';
import type { Project } from '@charm-studio/document';
import { printSetting, withChange, type OwnChanges, type OwnKey, type OwnValues } from '@charm-studio/printopt';
import { sheetAddInWorker, sheetAwayInWorker, sheetDropInWorker, sheetHeldInWorker, sheetScaleInWorker, sheetShapesInWorker, sheetTurnInWorker } from '../export/client';
import type { ArrangeBy, SheetStay } from '../export/sheetRuns';
import type { PrintCost } from '../export/shownPart';
import type { SheetAdded, SheetItem, SheetJob } from '../export/worker';
import type { PartHow, SheetPartSaid } from '../export/sheetParts';
import { choosePrinter, chooseSplitWay, useSplitPrinter, useSplitWay } from '../split/plates';
import { unitsTogether } from '../split/recipe';
import { howFrom } from './partHow';

export interface SheetFile { printerNote?: string; id: string; name: string; /** How high it stands, mm; 0: not known. */ heightMm: number; /** The file does not say how large it is. */ guess: boolean; /** Its size was taken from the files it was added with. */ beside?: true; /** Something in it is not taken over. */ ignored: boolean; /** Saved by a slicer: whether its parts print as its maker set them, and what of that the list has no place for. */ maker?: { on: boolean; notTaken: string }; /** What of a saved design is not printed here. */ left?: string; parts: readonly SheetPartSaid[] }
export interface SheetChoice { copies: number; /** Printed already. */ done: boolean }
type Spool = { productId: string; colour: string };
type Before = Pick<Sheet, 'arrange' | 'other' | 'sent' | 'stays' | 'held' | 'full'> & { /** "Fewest plates and filament changes" was pressed: what else it changed, what the plates took before, and what it says of shades. */ fewest?: Pick<Sheet, 'all' | 'hows' | 'chosen'> & { cost: PrintCost | null; words: readonly string[] } };
export interface Sheet {
  /** The list is what the Print page shows. */ on: boolean;
  files: readonly SheetFile[];
  choices: Readonly<Record<string, SheetChoice>>;
  /** How single parts print, by their ids. */
  hows: Readonly<Record<string, PartHow>>;
  /** The layers and the filling of all of them (`EACH_KEYS`). */ all: OwnValues;
  /** By the id of the part and its number (`itemKey`). */
  stays: Readonly<Record<string, SheetStay>>;
  /** Those of `stays` that stay when the rest is arranged again; the others were only not moved. */
  held: ReadonlySet<string>;
  /** Those of `held` whose whole plate is held: nothing else comes onto it by itself. */
  full: ReadonlySet<string>;
  /** The filament that was chosen for a colour. */
  chosen: Readonly<Record<string, Spool>>;
  /** From the slicer, only where somebody asked for it (owner, 2026-12-29). */ support: boolean;
  /** An opened file asked for it, not a person: the parts of other files that are kept free of it. */ fileSupport: readonly string[] | null;
  /** The printer and the nozzle that somebody chose or kept here (`nozzleKey`): one that is only left from an earlier print is said first. */ nozzle: string | null;
  arrange: ArrangeBy;
  /** Another printer takes some of the parts: its id. */ other: string | null;
  /** Parts that somebody sent to the first or the other printer, by their ids. */ sent: Readonly<Record<string, 0 | 1>>;
  /** How it was before the last way was taken, for one Undo. Gone once something else changed. */ before: Before | null;
  /** What is being read. */ reading: string | null;
  problems: readonly string[];
}
export const NO_SHEET: Sheet = { on: false, files: [], choices: {}, hows: {}, all: {}, stays: {}, held: new Set(), full: new Set(), chosen: {}, support: false, fileSupport: null, nozzle: null, arrange: 'plates', other: null, sent: {}, before: null, reading: null, problems: [] };
export const useSheet = create<Sheet>(() => NO_SHEET);
const set = useSheet.setState, get = useSheet.getState;
const MODEL = /\.(3mf|stl|obj|glb|wcad|json)$/i, DESIGN = /\.(wcad|json)$/i, BESIDE = /\.(mtl|png|jpe?g|webp)$/i;
const ONE: SheetChoice = { copies: 1, done: false };
export const choiceOf = (choices: Sheet['choices'], id: string): SheetChoice => choices[id] ?? ONE;
/** What the parts of a file are called, in their order: of several with one name those that measure otherwise have their size behind it. */
export function namesIn({ parts }: Pick<SheetFile, 'parts'>): string[] {
  const long = (p: SheetPartSaid): string => `${Math.round(Math.max(...p.sizeMm))} mm`, whole = (p: SheetPartSaid): string => `${[...p.sizeMm].sort((a, b) => b - a).map((v) => Math.round(v)).join(' × ')} mm`;
  return parts.map((p) => {
    const alike = parts.filter((q) => q.name === p.name), sizes = new Set(alike.map(whole)).size;
    return sizes < 2 ? p.name : `${p.name}, ${new Set(alike.map(long)).size === sizes ? long(p) : whole(p)}`;
  });
}
/** What each part is called away from the list, by its id: with its file where parts of several files have the same name. */
export function partNames(files: Sheet['files']): ReadonlyMap<string, string> {
  const inFiles = new Map<string, Set<string>>();
  for (const f of files) for (const p of f.parts) inFiles.set(p.name, (inFiles.get(p.name) ?? new Set()).add(f.id));
  return new Map(files.flatMap((f) => { const names = namesIn(f); return f.parts.map((p, i) => [p.id, inFiles.get(p.name)!.size > 1 ? `${names[i]!} (${f.name.replace(MODEL, '')})` : names[i]!] as const); }));
}
export const itemName = (names: ReadonlyMap<string, string>, { id, copy }: Pick<SheetItem, 'id' | 'copy'>): string => { const name = names.get(id) ?? 'A part'; return copy > 1 ? `${name} ${copy}` : name; };
export const itemKey = (i: Pick<SheetItem, 'id' | 'copy'>): string => `${i.id} ${i.copy}`;

/** Everything that is printed, in the order of the list. */
export const itemsOf = ({ files, choices, stays }: Pick<Sheet, 'files' | 'choices' | 'stays'>): SheetItem[] =>
  files.flatMap((f) => f.parts).flatMap(({ id }) => { const { copies, done } = choiceOf(choices, id); return done ? [] : Array.from({ length: copies }, (_, k): SheetItem => { const stay = stays[itemKey({ id, copy: k + 1 })]; return { id, copy: k + 1, ...(stay && { stay }) }; }); });
/** The colours of what is printed, in the order of the list. */
export const hexesOf = ({ files, choices }: Pick<Sheet, 'files' | 'choices'>): string[] => [...new Set(files.flatMap((f) => f.parts).filter((p) => !choiceOf(choices, p.id).done).flatMap((p) => p.hexes))];
/** What stays, but for parts that are not there any more. */
const staysOf = (stays: Sheet['stays'], keep: (id: string, copy: number) => boolean): Sheet['stays'] => Object.fromEntries(Object.entries(stays).filter(([k]) => { const at = k.lastIndexOf(' '); return keep(k.slice(0, at), Number(k.slice(at + 1))); }));

/** Which files hold shapes, those that go with an OBJ, and those that cannot be used. */
export function sortFiles<F extends { name: string }>(files: readonly F[]): { models: F[]; beside: F[]; no: string[] } {
  const models = files.filter((f) => MODEL.test(f.name)), beside = files.filter((f) => BESIDE.test(f.name)), obj = models.some((f) => /\.obj$/i.test(f.name));
  return { models, beside: obj ? beside : [], no: files.filter((f) => !models.includes(f) && !(obj && beside.includes(f))).map((f) => f.name) };
}
let made = 0;
const said = (e: unknown): string => (e instanceof Error ? e.message : String(e));
/** What was read, with what the page adds to it for a design: what is left out, and how its parts print. */
type Read = SheetAdded & { printerNote?: string; left?: string; hows?: Sheet['hows']; /** The filaments it was made for. */ spools?: Sheet['chosen'] };
const take = (id: string, name: string, a: Read): void => set((s) => ({ before: null, ...((a.hows || s.fileSupport) && { hows: { ...s.hows, ...a.hows, ...(s.fileSupport && none(a.hows ?? {}, a.parts.map((p) => p.id))) } }), ...(s.fileSupport && { fileSupport: [...s.fileSupport, ...a.parts.map((p) => p.id)] }), ...(a.spools && { chosen: { ...a.spools, ...s.chosen } }), files: [...s.files, { id, name, heightMm: a.heightMm, guess: a.guess, ignored: a.ignored, ...(a.notTaken !== undefined && { maker: { on: false, notTaken: a.notTaken } }), ...(a.printerNote && { printerNote: a.printerNote }), ...(a.left && { left: a.left }), parts: a.parts }] }));
let work: Promise<void> = Promise.resolve();
interface Plain { id: string; heightMm: number; box: NonNullable<SheetAdded['box']> }
/** Files that do not say their unit and came together have one: those too small to be judged alone get the size they have beside the others. Not one whose height was set meanwhile. */
async function sizeTogether(files: readonly Plain[]): Promise<void> {
  const units = unitsTogether(files.map((f) => f.box));
  for (const [i, { id, heightMm, box }] of files.entries()) {
    const high = units[i] ? units[i] * (box.high[2] - box.low[2]) : 0, is = get().files.find((f) => f.id === id);
    if (!high || !is?.guess || is.heightMm !== heightMm) continue;
    changed(await sheetScaleInWorker(is.parts.map((p) => p.id), high / heightMm));
    set((s) => ({ files: s.files.map((f) => (f.id === id ? { ...f, heightMm: high, beside: true as const } : f)) }));
  }
}
interface Reading { name: string; replace?: string; after?: () => void; read: (id: string) => Promise<Read> }
/** One after another, in the order they were given. One that cannot be read does not keep the others out. */
function addAll(list: readonly Reading[], problems: readonly string[]): Promise<void> {
  set({ on: true, problems });
  const problem = (text: string): void => set((s) => ({ problems: [...s.problems, text] }));
  return (work = work.then(async () => {
    const plain: Plain[] = [];
    for (const { name, read, replace, after } of list) {
      const id = `file${++made}`;
      set({ reading: name });
      try {
        const a = await read(id);
        const n = get().files.filter((f) => f.id !== replace).reduce((m, f) => m + f.parts.length, 0);
        if (n + a.parts.length > sheetDefaults.mostParts) { sheetDropInWorker(a.parts.map((p) => p.id)); throw new Error(`A list holds up to ${sheetDefaults.mostParts} parts.`); }
        if (replace) loseFile(replace);
        take(id, name, a);
        after?.();
        if (a.box) plain.push({ id, heightMm: a.heightMm, box: a.box });
        if (a.notTaken !== undefined) asMade(id, true);
        if (a.leftOut) problem(`${name}: ${a.leftOut.join(' ')}`);
        if (a.ringsLost) problem(`${name}: the solid plastic round its screw holes does not come along from a 3MF file. Add the model as a GLB file to keep it.`);
      } catch (e) {
        problem(`${name}: ${said(e)}`);
      }
    }
    // Each keeps the size it was read with. Without this nothing more could be added after it.
    try { await sizeTogether(plain); } catch { problem('These files could not be given their sizes beside each other. Check the height of each.'); }
    set({ reading: null });
  }));
}
const triangles = sheetDefaults.mostTriangles;
/** The shapes of a saved design. It is not opened. `onNodes`: told which part is of which object of it. */
async function shapesIn(id: string, name: string, design: Project, onNodes?: (partOf: ReadonlyMap<string, string>, source: Opened['source']) => void): Promise<Read> {
  const { shapes, solid, left, own, nodes, spools } = await (await import('./designShapes')).shapesOfDesign(design), a = await sheetShapesInWorker({ id, name, shapes, solid, triangles });
  const hows = howsOf(a.parts, own.all, (_, i) => own.parts[nodes[i]!]);
  onNodes?.(new Map(a.parts.map((p, i) => [nodes[i]!, p.id])), { hows, spools, parts: a.parts, heightMm: a.heightMm });
  const printerNote = mixedNozzles(name, design.printing.printer);
  return { ...a, hows, spools, ...(printerNote && { printerNote }), ...(left.length && { left: left.join(' ') }) };
}
export function addFiles(list: readonly File[]): Promise<void> {
  const { models, beside, no } = sortFiles(list);
  return addAll(models.map((file): Reading => ({ name: file.name, read: async (id) => (DESIGN.test(file.name) ? shapesIn(id, file.name, await (await import('../state/actions')).readDesignFile(file)) : sheetAddInWorker({ id, file, others: /\.obj$/i.test(file.name) ? beside : [], triangles })) })),
    no.length ? [`${no.join(', ')}: only 3MF, STL, OBJ, GLB and Charm Studio files have parts to print.`] : []);
}
/** Saved designs, each read when its turn comes. */
export const addDesigns = (list: readonly { name: string; read: () => Promise<Project> }[]): Promise<void> => addAll(list.map(({ name, read }): Reading => ({ name, read: async (id) => shapesIn(id, name, await read()) })), []);
interface Opened { source: Pick<SheetAdded, 'parts' | 'heightMm'> & { hows: Sheet['hows']; spools: Sheet['chosen'] }; id: string; design: WeakRef<Project>; partOf: ReadonlyMap<string, string> }
const opened = new Map<string, Opened>();
function mixedNozzles(name: string, its: Project['printing']['printer']): string | null {
  const sizes = [...new Set(its?.nozzles.map((n) => n.diameterMm))];
  return its && sizes.length > 1 ? `${name} uses the ${its.modelName} with ${sizes.join(' and ')} mm nozzles. This list uses one nozzle size. Check the selected printer and nozzle.` : null;
}
/** The printer, the nozzle and the plate of a design that comes here first count for the list. Beside other parts they do not: then what differs is said. */
function printerOf(name: string, its: Project['printing']['printer'], replace?: string): string | null {
  const nozzles = [...new Set(its?.nozzles.map((n) => n.diameterMm) ?? [])], way = useSplitWay.getState();
  if (!its || nozzles.length !== 1) return null;
  if (get().files.some((f) => f.id !== replace)) return its.modelId === useSplitPrinter.getState().id && nozzles[0] === way.nozzleMm ? null : `${name} was set for the ${its.modelName} with a ${nozzles[0]} mm nozzle. Here all parts print with the printer and the nozzle of this list.`;
  choosePrinter(its.modelId);
  chooseSplitWay({ nozzleMm: nozzles[0]!, bedType: its.bedType });
  keepNozzle(its.modelId, nozzles[0]!);
  return null;
}
/** Match by node across edits. Worker IDs and list order can both change. */
function restoreChoices(before: Sheet, was: Opened, next: Opened): void {
  const file = before.files.find((f) => f.id === was.id);
  if (!file) return;
  const lost: string[] = [], colors = new Set(get().files.flatMap((f) => f.parts.flatMap((p) => p.hexes)));
  if (file.heightMm !== was.source.heightMm) lost.push('height');
  for (const [node, old] of was.partOf) {
    const id = next.partOf.get(node), choice = before.choices[old], part = file.parts.find((p) => p.id === old)!;
    const original = was.source.parts.find((p) => p.id === old)!;
    const mine = before.hows[old], source = was.source.hows[old], fresh = id ? next.source.hows[id] : undefined;
    const how = differences(mine, { ...source, ...(before.fileSupport?.includes(old) && { support: 'none' }) });
    const missing = [
      Object.keys(before.stays).some((k) => k.startsWith(old + ' ')) && 'place on the plate',
      [...before.held].some((k) => k.startsWith(old + ' ')) && 'hold',
      before.sent[old] === 1 ? 'second printer' : before.sent[old] === 0 && 'first printer',
      (part.away !== original.away || part.flat !== original.flat) && 'turn',
      part.support && 'painted support',
    ];
    // A missing setting is a choice too. Compare against Edit, without automatic support exclusions.
    const change: Parameters<typeof setHow>[1] = { ...how };
    const own = { ...fresh?.own, ...how.own };
    const rows = { walls: 'wall_loops', smooth: 'ironing_type', foot: 'joined_foot' } as const;
    for (const key of Object.keys(rows) as (keyof typeof rows)[]) {
      if (source?.[key] === undefined || mine?.[key] !== undefined) continue;
      if (id && fresh?.[key] === source[key]) change[key] = undefined;
      else if (!id || fresh?.[key] !== undefined || fresh?.own?.[rows[key]] !== undefined) missing.push(key === 'foot' ? 'joined foot' : key === 'smooth' ? 'smooth top' : 'walls');
    }
    for (const key of Object.keys(source?.own ?? {}) as OwnKey[]) {
      if (mine?.own?.[key] !== undefined) continue;
      if (id && fresh?.own?.[key] === source?.own?.[key]) delete own[key];
      else if (!id || fresh?.own?.[key] !== undefined || Object.entries(rows).some(([row, k]) => k === key && fresh?.[row as keyof typeof rows] !== undefined)) missing.push(printSetting(key)?.label ?? key);
    }
    if (how.own || Object.keys(own).length !== Object.keys(fresh?.own ?? {}).length) change.own = Object.keys(own).length ? own : undefined;
    if (id) {
      if (choice) choose(id, choice);
      if (Object.keys(change).length) setHow(id, change);
    } else {
      missing.push(choice && 'copies or print status', how.foot && 'joined foot', Object.keys(how).some((k) => k !== 'foot') && 'print settings');
    }
    if (missing.some(Boolean)) lost.push(`${part.name}: ${missing.filter(Boolean).join(', ')}`);
  }
  for (const hex of new Set(file.parts.flatMap((p) => p.hexes))) {
    const spool = before.chosen[hex], original = was.source.spools[hex];
    if (!spool) continue;
    if (spool.productId === original?.productId && spool.colour === original.colour) {
      // Another file can keep the old color in the list while this file is replaced.
      const fresh = next.source.spools[hex];
      if (fresh) giveSpool(hex, fresh);
      else if (get().chosen[hex]) {
        const { [hex]: _, ...chosen } = get().chosen;
        set({ chosen });
      }
      continue;
    }
    if (colors.has(hex)) giveSpool(hex, spool);
    else lost.push(`filament for ${hex}`);
  }
  set((s) => ({ problems: [...s.problems, `${file.name} was changed in Edit, so it was taken again.${lost.length ? ` It could not keep ${lost.join(', ')}.` : ''}`] }));
}
export async function addOpenDesign(name: string, design: Project, ours: readonly string[]): Promise<void> {
  const entry = opened.get(design.id), was = entry && get().files.some((f) => f.id === entry.id) ? entry : null;
  if (was?.design.deref() === design) openSheet(true);
  else {
    const other = printerOf(name, design.printing.printer, was?.id);
    let before: Sheet, next: Opened;
    await addAll([{
      name, ...(was && { replace: was.id }),
      read: (id) => shapesIn(id, name, design, (partOf, source) => { before = get(); next = { source, id, design: new WeakRef(design), partOf }; }),
      after: () => { opened.set(design.id, next); if (was) restoreChoices(before, was, next); },
    }], other ? [other] : []);
  }
  const current = opened.get(design.id);
  if (current?.design.deref() === design) for (const node of ours) { const part = current.partOf.get(node); if (part) changeOwns(part, 'own_cradle', '1'); }
}
/** Here other files are beside it: what counted for all of its parts is now of each of them, but for what it had of its own. Its print order was of other plates. */
const howsOf = (parts: readonly SheetPartSaid[], all: OwnValues, ownOf: (p: SheetPartSaid, i: number) => OwnValues | undefined): Record<string, PartHow> => Object.fromEntries(parts.flatMap((p, i) => {
  const how = howFrom(all, ownOf(p, i));
  return Object.keys(how).length ? [[p.id, how]] : [];
}));
const supports = (f: SheetFile): boolean => !!f.maker?.on && f.parts.some((p) => p.file?.support);
const none = (hows: Sheet['hows'], ids: readonly string[]): Sheet['hows'] => ({ ...hows, ...Object.fromEntries(ids.map((k) => [k, { ...hows[k], support: 'none' as const }])) });
/** Those of the list that were only kept free of the support of a file get what counts for all again. */
const freed = (hows: Sheet['hows'], ids: readonly string[]): Sheet['hows'] => Object.fromEntries(Object.entries(hows).flatMap(([k, how]) => { const { support, ...rest } = how; return !ids.includes(k) || support !== 'none' ? [[k, how]] : Object.keys(rest).length ? [[k, rest]] : []; }));
/** What a person chose for a part that printed as its file says: all that is not word for word of the file. */
function chosenFor(how: PartHow = {}, p: SheetPartSaid): PartHow {
  return differences(how, { ...howFrom({}, p.file?.own), ...(!p.file?.support && { support: 'none' }) });
}
function differences(how: PartHow = {}, source: PartHow): PartHow {
  const { own: said = {}, ...rest } = source, { own: mine = {}, ...others } = how, whole: Record<string, unknown> = rest;
  const own = Object.fromEntries(Object.entries(mine).filter(([k, v]) => said[k as OwnKey] !== v)), left = Object.fromEntries(Object.entries(others).filter(([k, v]) => whole[k] !== v));
  return { ...left, ...(Object.keys(own).length > 0 && { own }) };
}
/** The parts of this file print as its maker set them, support included, or as all others. Support that only a file asked for comes to no part of another one; what a person chose for a part stays. */
export function asMade(id: string, on: boolean): void {
  const f = get().files.find((q) => q.id === id);
  if (!f?.maker || f.maker.on === on) return;
  set((s) => {
    const its = new Set(f.parts.map((p) => p.id)), rest = Object.fromEntries(Object.entries(s.hows).filter(([k]) => !its.has(k))), files = s.files.map((q) => (q.id === id ? { ...q, maker: { ...f.maker!, on } } : q)), kept = s.fileSupport ?? [];
    if (!on) {
      const hows = { ...rest, ...Object.fromEntries(f.parts.flatMap((p) => { const how = chosenFor(s.hows[p.id], p); return Object.keys(how).length ? [[p.id, how]] : []; })) };
      if (!s.fileSupport) return { ...later(s), files, hows };
      // The support goes with the last file that asked for it, and with it what kept the other parts free of it.
      if (!files.some(supports)) return { ...later(s), files, support: false, fileSupport: null, hows: freed(hows, kept) };
      const free = f.parts.map((p) => p.id).filter((k) => !hows[k]?.support);
      return { ...later(s), files, fileSupport: [...kept, ...free], hows: none(hows, free) };
    }
    const asks = f.parts.some((p) => p.file?.support), first = asks && !s.support, others = first ? s.files.flatMap((q) => q.parts.map((p) => p.id)).filter((k) => !its.has(k) && !rest[k]?.support) : [], mine = freed(s.hows, kept);
    const made = Object.fromEntries(f.parts.flatMap((p) => { const said = howFrom({}, p.file?.own), own = { ...said.own, ...mine[p.id]?.own }, how: PartHow = { ...said, ...(!p.file?.support && { support: 'none' as const }), ...mine[p.id], ...(Object.keys(own).length > 0 && { own }) }; return Object.keys(how).length ? [[p.id, how]] : []; }));
    return { ...later(s), files, ...(s.fileSupport && { fileSupport: kept.filter((k) => !its.has(k)) }), ...(first && { support: true, fileSupport: others }), hows: none({ ...rest, ...made }, others) };
  });
}
/** The parts of the model in view, as they lie on its own page, with their filaments. `own`: what was chosen there for all of its parts. */
export async function addHeld(ask: Omit<Parameters<typeof sheetHeldInWorker>[0], 'id'>, name: string, spools: readonly Spool[], own: OwnValues = {}): Promise<boolean> {
  const id = `file${++made}`, a = await sheetHeldInWorker({ ...ask, id });
  if (!a) return false;
  take(id, name, a);
  const hows = howsOf(a.parts, own, (p) => p.own);
  set((s) => ({ on: true, problems: [], hows: { ...s.hows, ...hows }, chosen: { ...Object.fromEntries(ask.hexes.flatMap((h, i) => (spools[i] && a.parts.some((p) => p.hexes.includes(h)) ? [[h, spools[i]!]] : []))), ...s.chosen } }));
  return true;
}
/** What the page with several files calls itself where the layers are kept. */
export const SHEET = 'several files';
export const openSheet = (on: boolean): void => set({ on });
export function loseFile(id: string): void {
  for (const [project, entry] of opened) if (entry.id === id) opened.delete(project);
  asMade(id, false);
  const f = get().files.find((q) => q.id === id), gone = new Set(f?.parts.map((p) => p.id));
  sheetDropInWorker([...gone]);
  const files = get().files.filter((q) => q.id !== id);
  const used = new Set(files.flatMap((q) => q.parts.flatMap((p) => p.hexes)));
  set((s) => ({ before: null, files, chosen: Object.fromEntries(Object.entries(s.chosen).filter(([hex]) => used.has(hex))), sent: Object.fromEntries(Object.entries(s.sent).filter(([k]) => !gone.has(k))), choices: Object.fromEntries(Object.entries(s.choices).filter(([k]) => !gone.has(k))), hows: Object.fromEntries(Object.entries(s.hows).filter(([k]) => !gone.has(k.split('/')[0]!))), stays: staysOf(s.stays, (k) => !gone.has(k)) }));
}
export function choose(id: string, change: Partial<SheetChoice>): void {
  set((s) => {
    const next = { ...choiceOf(s.choices, id), ...change }, copies = Math.max(1, Math.min(sheetDefaults.mostCopies, Math.round(next.copies) || 1));
    return { before: null, choices: { ...s.choices, [id]: { ...next, copies } }, stays: staysOf(s.stays, (k, copy) => k !== id || (!next.done && copy <= copies)) };
  });
}
/** These lie or measure otherwise now: they get their places anew. */
export const changed = (list: readonly SheetPartSaid[]): void => { const by = new Map(list.map((p) => [p.id, p])); set((s) => ({ before: null, files: s.files.map((f) => (f.parts.some((p) => by.has(p.id)) ? { ...f, parts: f.parts.map((p) => by.get(p.id) ?? p) } : f)), stays: staysOf(s.stays, (k) => !by.has(k)) })); };
export async function setHeight(id: string, heightMm: number): Promise<void> {
  const f = get().files.find((q) => q.id === id);
  if (!f || !(f.heightMm > 0) || !(heightMm > 0) || !Number.isFinite(heightMm)) return;
  const list = await sheetScaleInWorker(f.parts.map((p) => p.id), heightMm / f.heightMm);
  changed(list);
  set((s) => ({ files: s.files.map((q) => (q.id === id ? { ...q, heightMm, guess: false } : q)) }));
}
export async function turnPart(id: string, flat: boolean): Promise<void> { const p = await sheetTurnInWorker(id, flat); if (p) changed([p]); }
/** Turned so that it stands while it prints, or as it was. False: no way is better. */
export async function turnAway(id: string, on: boolean): Promise<boolean> { const p = await sheetAwayInWorker(id, on); if (p) changed([p]); return !!p; }
/** Support was painted on it, or taken away: it stays where it is. */
export const painted = (p: SheetPartSaid): void => set((s) => ({ files: s.files.map((f) => (f.parts.some((q) => q.id === p.id) ? { ...f, parts: f.parts.map((q) => (q.id === p.id ? p : q)) } : f)) }));
/** How this part prints. `undefined` takes a choice back. */
export const setHow = (id: string, change: { [K in keyof PartHow]?: PartHow[K] | undefined }): void => set((s) => {
  const { [id]: was, ...others } = s.hows, next = Object.fromEntries(Object.entries({ ...was, ...change }).filter(([, v]) => v !== undefined)) as PartHow;
  return { ...later(s), ...('support' in change && s.fileSupport && { fileSupport: s.fileSupport.filter((k) => k !== id) }), hows: Object.keys(next).length ? { ...others, [id]: next } : others };
});
/** How all and how single parts print, as `HowParts` shows and changes it. */
export const ownsOf = ({ all, hows }: Pick<Sheet, 'all' | 'hows'>): OwnChanges => ({ all, parts: Object.fromEntries(Object.entries(hows).flatMap(([id, h]) => (h.own ? [[id, h.own]] : []))) });
export function setOwns({ all, parts }: OwnChanges): void {
  set((s) => ({ ...later(s), all }));
  for (const id of new Set([...Object.keys(get().hows), ...Object.keys(parts)])) { const own = parts[id]; setHow(id, { own: own && Object.keys(own).length ? own : undefined }); }
}
/** One of them; null takes it back. `part`: for that one alone. */
export function changeOwns(part: string | null, key: OwnKey, value: string | null): void {
  const { all, parts } = ownsOf(get());
  setOwns(part === null ? { all: withChange(all, key, value), parts } : { all, parts: { ...parts, [part]: withChange(parts[part] ?? {}, key, value) } });
}
/** The same job with other choices for how each part prints. */
export function withOwns({ own: whole = {}, hows, ...job }: SheetJob, to: (own: OwnValues, part: string | null) => OwnValues): SheetJob {
  const all = to(whole, null), ids = [...new Set([...Object.keys(hows ?? {}), ...job.items.map((i) => i.id)])], next = Object.fromEntries(ids.flatMap((id) => { const { own: was = {}, ...rest } = hows?.[id] ?? {}, own = to(was, id), how = { ...rest, ...(Object.keys(own).length > 0 && { own }) }; return Object.keys(how).length ? [[id, how]] : []; }));
  return { ...job, ...(Object.keys(all).length > 0 && { own: all }), ...(Object.keys(next).length > 0 && { hows: next }) };
}

export const giveSpool = (hex: string, spool: Spool): void => set((s) => ({ ...later(s), chosen: { ...s.chosen, [hex]: spool } }));
export const USUAL_NOZZLE: number = splitterDefaults.project.nozzleMm;
const nozzleKey = (printer: string | null, nozzleMm: number): string => `${printer ?? ''} ${nozzleMm}`;
export const keepNozzle = (printer: string | null, nozzleMm: number): void => set({ nozzle: nozzleKey(printer, nozzleMm) });
/** Whether the nozzle is another than the usual one, and nobody chose it here for this printer. */
export const leftNozzle = (chosenHere: string | null, printer: string | null, nozzleMm: number): boolean => !!printer && nozzleMm !== USUAL_NOZZLE && chosenHere !== nozzleKey(printer, nozzleMm);
/** Chosen by a person it counts for all parts, also for those that were only kept free of a file's. */
export const setSupport = (support: boolean): void => set((s) => ({ support, fileSupport: null, ...(s.fileSupport && { hows: freed(s.hows, s.fileSupport) }) }));
/** Each of these stays there; null: it may go anywhere again. */
export const stay = (list: Readonly<Record<string, SheetStay | null>>): void => set((s) => ({ before: null, stays: Object.fromEntries(Object.entries({ ...s.stays, ...list }).flatMap(([k, v]) => (v ? [[k, v]] : []))) }));
/** Holds these, or lets them go, also for what Undo brings back: then their plate takes other parts again. `plate`: with all of their plate. */
export const holdParts = (keys: readonly string[], on: boolean, plate = false): void => set((s) => { const change = (h: ReadonlySet<string>): ReadonlySet<string> => new Set(on ? [...h, ...keys] : [...h].filter((k) => !keys.includes(k))); const open = (stays: Sheet['stays']): Sheet['stays'] => Object.fromEntries(Object.entries(stays).map(([k, v]) => { if (!keys.includes(k) || !v.full) return [k, v]; const { full: _, ...at } = v; return [k, at]; })); return { held: change(s.held), ...(!on && { stays: open(s.stays) }), ...((plate || !on) && { full: change(s.full) }), ...(!on && s.before && { before: { ...s.before, held: change(s.before.held), full: change(s.before.full), stays: open(s.before.stays) } }) }; });
/** Another way to arrange them. `held`: what stays where it is; all else that was put by hand is arranged too. */
export const rearrange = (change: Partial<Pick<Sheet, 'arrange' | 'other' | 'sent'>>, held: ReadonlySet<string>): void => set((s) => ({ ...change, ...(change.other !== undefined && change.other !== s.other && { sent: {} }), stays: staysOf(s.stays, (id, copy) => held.has(itemKey({ id, copy }))), held, full: new Set([...s.full].filter((k) => held.has(k))), before: { arrange: s.arrange, other: s.other, sent: s.sent, stays: s.stays, held: s.held, full: s.full } }));
/** One press for the fewest plates and changes: `next` is how all of it prints then, `words` what is said of it, `cost` what it took before. */
export function takeFewest(held: ReadonlySet<string>, next: Pick<Sheet, 'all' | 'hows' | 'chosen'>, words: readonly string[], cost: PrintCost | null): void {
  const { all, hows, chosen } = get();
  rearrange({ arrange: 'plates' }, held);
  set((s) => ({ ...next, before: { ...s.before!, fewest: { all, hows, chosen, words, cost } } }));
}
/** Small parts by themselves after all, for a finer nozzle. The same Undo goes back to before both. */
export const smallApart = (): void => set({ arrange: 'small' });
export const undoArrange = (): void => set((s) => { if (!s.before) return {}; const { fewest, ...was } = s.before; return { ...was, ...(fewest && { all: fewest.all, hows: fewest.hows, chosen: fewest.chosen }), before: null }; });
/** Undo of that press would take a later choice away with it. */
const later = (s: Sheet): Partial<Sheet> => (s.before?.fewest ? { before: null } : {});
/** The ways that give something of their own. `finer`: there is a finer nozzle for small parts, so that they are worth it without others too. */
export function waysFor({ files, choices }: Pick<Sheet, 'files' | 'choices'>, finer = false): ArrangeBy[] {
  const parts = files.flatMap((f) => f.parts.flatMap((p) => (choiceOf(choices, p.id).done ? [] : [{ file: f.id, small: Math.max(...p.sizeMm) <= arrangeDefaults.smallMm }])));
  return ['plates', 'colour', ...(parts.some((p) => p.small) && (finer || parts.some((p) => !p.small)) ? ['small' as const] : []), 'height', ...(new Set(parts.map((p) => p.file)).size > 1 ? ['figure' as const] : []), 'fast'];
}
/** What each file is called after: its printer where there are two or where it is not the one that is chosen, its nozzle where the files differ or where it is not the chosen one. Empty: the one file for what is chosen. */
export function runNames(runs: readonly { printerId: string; nozzleMm?: number }[], chosen: { printerId: string; nozzleMm?: number | undefined }, shortName: (printerId: string) => string, two: boolean): string[] {
  const nozzle = (r: { nozzleMm?: number | undefined }): number | undefined => r.nozzleMm ?? chosen.nozzleMm, printers = two || runs.some((r) => r.printerId !== chosen.printerId), nozzles = runs.some((r) => nozzle(r) !== chosen.nozzleMm);
  return runs.map((r) => [printers && shortName(r.printerId), nozzles && `${nozzle(r)} mm nozzle`].filter(Boolean).join(', '));
}
