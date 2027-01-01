/** "Position for me" for parts that are not of a split: those of several files and those of a design. Looks for the best side of each beside the page, a few at a time (export/position.ts). */
import * as Comlink from 'comlink';
import type { Position } from '../export/position';
import type { Shape, Vec3 } from '../export/saferWay';
import { LANES } from '../split/model';
import type { PositionApi } from './position.worker';
import type { LaidPart } from './layAll';

/** What the panel shows. `said`: only while the parts lie as it says. */
export interface LayState { busy: { done: number; all: number } | null; said: readonly LaidPart[] | null; problem: string | null }
export const NOT_LAID: LayState = { busy: null, said: null, problem: null };

/** One look at a time for each page: the next one, or `stop`, ends the one before. */
export function layRunner(): { stop: () => void; look: (keys: readonly string[], shapeOf: (key: string) => Promise<Shape | null>, step: (done: number) => void) => Promise<Map<string, Position> | null> } {
  let run = 0, workers: Worker[] = [];
  const end = (): void => { for (const w of workers) w.terminate(); workers = []; };
  return {
    stop: () => { run++; end(); },
    /** By their keys; one that cannot be turned is left out. Null: it was stopped. */
    async look(keys, shapeOf, step) {
      end();
      const mine = ++run, todo = [...keys], found = new Map<string, Position>();
      let done = 0;
      try {
        await Promise.all(Array.from({ length: Math.min(LANES, todo.length) }, async () => {
          const worker = new Worker(new URL('./position.worker.ts', import.meta.url), { type: 'module', name: 'position' }), api = Comlink.wrap<PositionApi>(worker);
          workers.push(worker);
          const broken = new Promise<never>((_, no) => { worker.onerror = (e) => no(new Error(e.message || 'The parts could not be looked at.')); });
          for (let key = todo.shift(); key !== undefined && mine === run; key = todo.shift()) {
            const shape = await shapeOf(key);
            if (mine !== run) return;
            if (shape) found.set(key, await Promise.race([api.position(shape, [0, 0, -1] as Vec3, [], null), broken]));
            if (mine === run) step(++done);
          }
        }));
        return mine === run ? found : null;
      } catch (e) {
        if (mine !== run) return null;
        throw e;
      } finally {
        if (mine === run) end();
      }
    },
  };
}
/** What is said of each part that was looked at, after those that were asked for before and still lie so. One that was turned before and still lies so stays turned, and keeps how it lay first: Undo goes back there, however often it was asked for. */
export const laidParts = (keys: readonly string[], found: ReadonlyMap<string, Position>, before: readonly LaidPart[]): LaidPart[] => {
  const first = new Map(before.flatMap((p) => (p.turned ? [[p.key, p] as const] : [])));
  return [...before.filter((p) => !found.has(p.key)), ...keys.flatMap((key) => { const p = found.get(key), was = first.get(key); return p ? [{ key, turned: p.turned || !!was, cleaner: p.turned ? p.cleaner : was?.cleaner ?? p.cleaner, was: was?.was ?? p.now, lies: p.best }] : []; })];
};
/** One of them as it lay before. */
export const putBack = (list: readonly LaidPart[], key: string): LaidPart[] => list.map((p) => (p.key === key ? { ...p, turned: false, cleaner: false, lies: p.was } : p));
