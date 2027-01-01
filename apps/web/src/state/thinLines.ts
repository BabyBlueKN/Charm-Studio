/**
 * Lines of a stamp's picture that are too thin to print, looked for in the worker once an edit has
 * settled. The Check step and the status bar count them, so they never say "No problems found"
 * beside a panel that names them.
 */
import { useCallback, useEffect, useState } from 'react';
import type { StampNode } from '@charm-studio/document';
import { create } from 'zustand';
import { useApp } from './app';
import { designChecks } from './artworkSources';
import { designOf } from './designOf';
import { useSimple } from './uiMode';

/** Pieces with such lines, by picture. An edit makes a new picture, so an old answer is never used for it. */
const found = new WeakMap<StampNode['artwork'], number>();
const asked = new WeakSet<StampNode['artwork']>();
/** A new function with every answer, so whoever counts with it counts again. */
const counter = () => (n: StampNode): number => found.get(n.artwork) ?? 0;
const useCounter = create(() => ({ of: counter() }));

/** How many pieces of a stamp's picture have such lines. As in the stamp's panel, a picture in one piece is looked at in simple mode only. */
export function useThinLines(): (n: StampNode) => number {
  const nodes = useApp((s) => s.project.nodes);
  const simple = useSimple();
  const of = useCounter((s) => s.of);
  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      // One after the other: handing over many detailed pictures at once would hold up the page.
      for (const n of Object.values(nodes)) {
        if (!live) return;
        if (n.kind !== 'stamp' || asked.has(n.artwork) || !(simple || n.artwork.design)) continue;
        const art = n.artwork;
        asked.add(art);
        try {
          const pieces = (await designChecks().thinPieces(designOf(n))).length;
          found.set(art, pieces);
          if (pieces) useCounter.setState({ of: counter() });
        } catch {
          asked.delete(art);
        }
      }
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [nodes, simple]);
  return useCallback((n) => (simple || n.artwork.design ? of(n) : 0), [of, simple]);
}

/** Whether lines of a stamp's picture stand closer than the dough keeps apart: what the page of the picture said of it, for the step Check. Looked for while `stamp` is given. */
export function useCloseLines(stamp: StampNode | null): boolean {
  const art = stamp?.artwork ?? null, [close, setClose] = useState<{ art: StampNode['artwork']; yes: boolean } | null>(null);
  useEffect(() => {
    if (!art) return;
    let live = true;
    void designChecks().hasNarrowGaps(art.detail).then((yes) => { if (live) setClose({ art, yes }); }, () => {});
    return () => { live = false; };
  }, [art]);
  return !!close && close.art === art && close.yes;
}
