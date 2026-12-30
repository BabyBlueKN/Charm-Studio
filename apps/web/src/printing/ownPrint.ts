/**
 * What was changed on the Print page (W-65), and "My settings": changes saved under a name, for any design. The format of a design has no
 * place for most of these (docs/design/PRINT_WORKSPACE.md), so this browser keeps them for each design and each split model, and another one
 * starts from the profile again. Brim, seam, smoothing and support of a part do have a place there and stay in the design.
 */
import { create } from 'zustand';
import { ownPrintDefaults } from '@charm-studio/defaults';
import { fixedPrintPart, type Project, type SceneNode } from '@charm-studio/document';
import { isUnchanged, NO_CHANGES, readChanges, type OwnChanges, type OwnKey, type OwnValues } from '@charm-studio/printopt';

const KEY = 'charm-studio:print-changes:v1', MINE = 'charm-studio:print-settings:v1';
/** Settings of one's own. `profile`: the one they were made on, for each kind of design it was chosen in. */
export interface MySettings { name: string; values: OwnValues; profile?: { kind: ProfileKind; id: string } }
export type ProfileKind = 'cookie' | 'design' | 'model';
export const MY_NAME_MAX = 60;

const read = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null; // storage is off in this browser, or holds something else
  }
};
const keep = (key: string, value: unknown): boolean => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false; // kept until the page is closed
  }
};
/** In the order they were changed, the last one at the end. */
export function readRemembered(raw: unknown): [string, OwnChanges][] {
  if (!Array.isArray(raw)) return [];
  const all = raw.flatMap((e: unknown) => (Array.isArray(e) && typeof e[0] === 'string' ? [[e[0], readChanges(e[1])] as [string, OwnChanges]] : [])).filter(([, o]) => !isUnchanged(o));
  return [...new Map(all)].slice(-ownPrintDefaults.remembered);
}
const goodName = (n: unknown): n is string => typeof n === 'string' && n.trim() === n && n.length > 0 && n.length <= MY_NAME_MAX;
export function readMine(raw: unknown): MySettings[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.flatMap((e: unknown): MySettings[] => {
    const { name, values, profile } = (e ?? {}) as Record<string, unknown>, p = (profile ?? {}) as Record<string, unknown>;
    if (!goodName(name) || seen.has(name.toLowerCase())) return [];
    seen.add(name.toLowerCase());
    return [{ name, values: readChanges({ all: values }).all, ...((p.kind === 'cookie' || p.kind === 'design' || p.kind === 'model') && typeof p.id === 'string' && { profile: { kind: p.kind, id: p.id } }) }];
  }).slice(0, ownPrintDefaults.mine);
}

interface OwnPrint { of: ReadonlyMap<string, OwnChanges>; mine: readonly MySettings[] }
export const useOwnPrint = create<OwnPrint>(() => ({ of: new Map(readRemembered(read(KEY))), mine: readMine(read(MINE)) }));
export const designSubject = (p: Pick<Project, 'id'>): string => `design ${p.id}`;
/** A split model; null: one that is not kept yet. */
export const splitSubject = (id: string | null): string => `model ${id}`;
/** The same object as long as nothing changes. */
export const ownOf = (subject: string): OwnChanges => useOwnPrint.getState().of.get(subject) ?? NO_CHANGES;
export const useOwnOf = (subject: string): OwnChanges => useOwnPrint((s) => s.of.get(subject) ?? NO_CHANGES);
export function setOwn(subject: string, next: OwnChanges): void {
  if (isUnchanged(next) && !useOwnPrint.getState().of.has(subject)) return;
  const of = new Map(useOwnPrint.getState().of);
  of.delete(subject);
  if (!isUnchanged(next)) of.set(subject, next);
  while (of.size > ownPrintDefaults.remembered) of.delete(of.keys().next().value!);
  useOwnPrint.setState({ of });
  keep(KEY, [...of]);
}
/** How full a part is, by hand or by a level: the one that is chosen takes the place of the other. */
const INSTEAD: Partial<Record<OwnKey, OwnKey>> = { sparse_infill_density: 'fill_places', fill_places: 'sparse_infill_density' };
/** One change; null takes it back. `part`: for that part alone. */
export function changeOwn(subject: string, part: string | null, key: OwnKey, value: string | null): void {
  const now = ownOf(subject), was = part === null ? now.all : now.parts[part] ?? {};
  if ((was[key] ?? null) === value) return;
  const other = value === null ? undefined : INSTEAD[key], { [key]: _, ...kept } = was, rest: OwnValues = other ? Object.fromEntries(Object.entries(kept).filter(([k]) => k !== other)) : kept, next: OwnValues = value === null ? rest : { ...rest, [key]: value };
  if (part === null) return setOwn(subject, { ...now, all: next });
  const { [part]: _part, ...others } = now.parts;
  setOwn(subject, { ...now, parts: Object.keys(next).length ? { ...others, [part]: next } : others });
}

/** Why these cannot be saved, in words, or null once they are. The same name again takes the place of the old ones. */
export function saveMine(one: MySettings): string | null {
  if (!goodName(one.name)) return `Give them a name of up to ${MY_NAME_MAX} letters.`;
  const same = (m: MySettings): boolean => m.name.toLowerCase() === one.name.toLowerCase(), { mine } = useOwnPrint.getState(), next = mine.some(same) ? mine.map((m) => (same(m) ? one : m)) : [...mine, one];
  if (next.length > ownPrintDefaults.mine) return `There is room for ${ownPrintDefaults.mine}. Remove one first.`;
  if (!keep(MINE, next)) return 'This browser could not save them. Check its storage settings.';
  useOwnPrint.setState({ mine: next });
  return null;
}
export function removeMine(name: string): void {
  const mine = useOwnPrint.getState().mine.filter((m) => m.name !== name);
  keep(MINE, mine);
  useOwnPrint.setState({ mine });
}

/** Handles and locks print by the standard's own recipe, whatever is chosen for the others: their fit depends on it. */
const keepsItsOwn = (n: SceneNode): boolean => n.kind === 'lockPart' || (n.kind === 'handle' && n.settings.standard !== 'legacy') || (n.kind === 'primitive' && n.fitStep !== undefined);
export const fixedIds = (p: Project): Set<string> => new Set(p.rootIds.filter((id) => keepsItsOwn(p.nodes[id]!)));
/** A part of the Charm standard, whose settings were chosen for it. */
export const holdsCookieParts = (p: Project): boolean => p.rootIds.some((id) => { const n = p.nodes[id]!; return n.visible && fixedPrintPart(n.kind); });
