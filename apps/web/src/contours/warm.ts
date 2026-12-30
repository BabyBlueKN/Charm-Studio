/**
 * Artwork workers that are ready before a picture is chosen. A worker that has just started takes one to three
 * seconds longer for the same picture than one that has worked before: it has to be loaded, and the engine
 * runs new code slowly at first. The pages a cookie begins on therefore have two of them (one for the picture, one
 * for the size that comes next) draw a small made-up face, one after the other. Nothing of it is kept.
 */
import { ContourClient } from './client';

interface Warming { client: ContourClient; ready: boolean }
let kept: Warming[] = [];
/** The page that has them now. */
let owner: object | null = null;

/** Begin, with the workers that another page has ready; what comes back ends it, and every worker that was not taken or handed on. */
export function warmWorkers(make: () => ContourClient = () => new ContourClient()): () => void {
  const me = owner = {};
  void (async () => {
    for (let i = kept.length; i < 2 && owner === me; i++) {
      const w: Warming = { client: make(), ready: false };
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
    if (owner !== me) return;
    owner = null;
    for (const w of [...kept]) drop(w);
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
