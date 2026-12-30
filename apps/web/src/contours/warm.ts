/**
 * Artwork workers that are ready before a picture is chosen. A worker that has just started takes one to three
 * seconds longer for the same picture than one that has worked before: it has to be loaded, and the engine
 * runs new code slowly at first. The picture page therefore has two of them (one for the picture, one for the
 * size that comes next) draw a small made-up face, one after the other. Nothing of it is kept.
 */
import { ContourClient } from './client';

interface Warming { client: ContourClient; ready: boolean }
let kept: Warming[] = [];

/** Begin; what comes back ends it, and every worker that was not taken. */
export function warmWorkers(make: () => ContourClient = () => new ContourClient()): () => void {
  let live = true;
  const mine: Warming[] = [];
  void (async () => {
    for (let i = 0; i < 2 && live; i++) {
      const w: Warming = { client: make(), ready: false };
      mine.push(w);
      kept.push(w);
      try {
        await w.client.warm();
        w.ready = true;
      } catch {
        // Only a head start: without it a picture takes as long as it did.
        drop(w);
        return;
      }
    }
  })();
  return () => {
    live = false;
    for (const w of mine) drop(w);
  };
}

function drop(w: Warming): void {
  if (!kept.includes(w)) return;
  kept = kept.filter((x) => x !== w);
  w.client.dispose();
}

/** A worker for a picture: a warm one if there is one. One that is still busy warming up would keep the picture waiting, and ends. */
export function takeWorker(make: () => ContourClient = () => new ContourClient()): ContourClient {
  const w = kept.find((x) => x.ready);
  for (const x of kept) if (!x.ready) drop(x);
  if (!w) return make();
  kept = kept.filter((x) => x !== w);
  return w.client;
}
