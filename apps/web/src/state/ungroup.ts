/**
 * Ungroup in the app (W-68): looks in a worker whether the chosen pieces have lines that cross or
 * meet, so the button is there only when it does something, and takes them apart in one undo step.
 */
import { useEffect } from 'react';
import * as Comlink from 'comlink';
import { create } from 'zustand';
import type { Region } from '@charm-studio/contours';
import { cutPieceOfSet, isEffectivelyLocked, type CookieDesign, type DesignEntity, type NodeId, type StampNode } from '@charm-studio/document';
import type { BreakLinesApi } from '../contours/breakLines.worker';
import { docStore, toast, useApp } from './app';
import { commitDesign } from './design';
import { designOf } from './designOf';
import { asRegions, shapeKey, ungroupPieces } from './designOps';
import { mayBreak, takeApart, wasTaken } from './lineGroups';
import { didNotWork } from './wording';
import { activeStamp, useWorkspace } from './workspace';

let desk: Comlink.Remote<BreakLinesApi> | null = null;
const linesDesk = () => (desk ??= Comlink.wrap<BreakLinesApi>(new Worker(new URL('../contours/breakLines.worker.ts', import.meta.url), { type: 'module', name: 'lines' })));

/** What was found, by the points of the shape. */
const known = new Map<string, Region[] | null>(), asked = new Map<string, Promise<Region[] | null>>();
const MOST = 300;
const keys = new WeakMap<DesignEntity, string>();
function keyOf(e: DesignEntity): string {
  let k = keys.get(e);
  if (!k) keys.set(e, (k = shapeKey(asRegions(e))));
  return k;
}
/** Counts the answers, so that what is on screen follows them. */
const useAnswers = create<{ n: number }>(() => ({ n: 0 }));

/** The lines in a shape, looked up once. */
export function linesIn(shape: Region): Promise<Region[] | null> {
  const key = shapeKey([shape]);
  if (known.has(key)) return Promise.resolve(known.get(key)!);
  let p = asked.get(key);
  if (!p) {
    asked.set(key, (p = linesDesk().lines(shape).then((found) => {
      known.set(key, found);
      if (known.size > MOST) known.delete(known.keys().next().value!);
      return found;
    }).finally(() => { asked.delete(key); useAnswers.setState((s) => ({ n: s.n + 1 })); })));
  }
  return p;
}
const lookFor = (e: DesignEntity) => { const g = asRegions(e); return g.length === 1 ? linesIn(g[0]!) : Promise.resolve(null); };

const pictures = new WeakMap<StampNode['artwork'], CookieDesign>();
/** The pieces of the picture, also before it is made of pieces. Words stay words until they are made pieces. */
function pictureOf(n: StampNode): CookieDesign | null {
  if (n.artwork.design) return n.artwork.design;
  if (n.artwork.text) return null;
  let d = pictures.get(n.artwork);
  if (!d) pictures.set(n.artwork, (d = designOf(n)));
  return d;
}
/** The whole picture, without the pieces somebody made a group of. */
const allOf = (d: CookieDesign) => d.entities.filter((e) => !e.locked && !e.excluded && (!e.groupId || wasTaken(e.id))).map((e) => e.id);

export type CanUngroup = 'yes' | 'no' | 'looking';
/** Whether Ungroup does something with these pieces, as far as is known. */
export function canUngroup(d: CookieDesign | null, ids: readonly string[]): CanUngroup {
  const chosen = d?.entities.filter((e) => ids.includes(e.id) && !e.locked) ?? [];
  if (chosen.some((e) => e.groupId)) return 'yes';
  const maybe = chosen.filter(mayBreak).map((e) => known.get(keyOf(e)));
  return maybe.some((x) => x) ? 'yes' : maybe.includes(undefined) ? 'looking' : 'no';
}

/** The same for what is on screen: looks, and shows the answer when it is there. */
export function useCanUngroup(d: CookieDesign | null, ids: readonly string[]): CanUngroup {
  useAnswers((s) => s.n);
  const now = canUngroup(d, ids), key = ids.join();
  useEffect(() => {
    // An answer that does not come is told when the button is pressed.
    if (now === 'looking') for (const e of d!.entities) if (key.split(',').includes(e.id) && mayBreak(e)) lookFor(e).catch(() => {});
  }, [d, key, now]);
  return now;
}
export function useCanUngroupPicture(n: StampNode | null): CanUngroup {
  const d = n && pictureOf(n);
  return useCanUngroup(d, d ? allOf(d) : []);
}
export const canUngroupPicture = (n: StampNode): CanUngroup => { const d = pictureOf(n); return canUngroup(d, d ? allOf(d) : []); };

/** Take the group apart, or else the pieces where their lines cross or meet. `ids` left out: the whole picture. */
export async function ungroup(stampId: NodeId, ids?: readonly string[]): Promise<boolean> {
  const n = docStore.project.nodes[stampId], from = n?.kind === 'stamp' ? pictureOf(n) : null;
  if (n?.kind !== 'stamp' || !from) return false;
  if (isEffectivelyLocked(docStore.project, n.id)) return toast(`${n.name} is locked. Unlock it to change it.`, 'error'), false;
  const wanted = ids ?? allOf(from), chosen = from.entities.filter((e) => wanted.includes(e.id));
  const free = chosen.filter((e) => !e.locked);
  if (chosen.length && !free.length) return toast('This is locked. Unlock it to change it.', 'error'), false;
  const commit = (d: CookieDesign, now: string[]) => {
    const r = commitDesign(stampId, d, 'Ungroup');
    if (!r.ok) return toast(r.message, 'error'), false;
    useWorkspace.setState({ pieceSel: { stampId, ids: now } });
    return true;
  };
  const d = structuredClone(from);
  // A group first: its pieces may be words, or lines that belong together.
  if (free.some((e) => e.groupId) && !free.some((e) => wasTaken(e.id))) {
    ungroupPieces(d, wanted);
    return commit(d, chosen.map((e) => e.id));
  }
  try {
    const found = await Promise.all(free.filter(mayBreak).map(async (e) => [e.id, await lookFor(e)] as const));
    if (docStore.project.nodes[stampId] !== n) throw new Error('The picture changed while this ran. Try again.');
    const lines = new Map(found.flatMap(([id, g]) => (g ? [[id, g] as const] : [])));
    if (!lines.size && !free.some((e) => e.groupId)) return toast('Nothing to ungroup: no lines cross or meet here.', 'info'), false;
    return commit(d, takeApart(d, chosen.map((e) => e.id), lines));
  } catch (e) {
    toast(didNotWork('Ungrouping', e), 'error');
    return false;
  }
}

/** Ctrl+Shift+G on a stamp with none of its pieces chosen: its whole picture. False when that is not what is chosen. */
export function ungroupStamp(): boolean {
  const { project, selection } = useApp.getState(), stamp = selection.length === 1 && project.nodes[selection[0]!]?.kind === 'stamp' ? activeStamp(project, selection) : null;
  if (!stamp || cutPieceOfSet(project, stamp.id) || !pictureOf(stamp)) return false;
  void ungroup(stamp.id);
  return true;
}
