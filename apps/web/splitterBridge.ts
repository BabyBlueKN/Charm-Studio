import { randomUUID } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import type { Connect } from 'vite';
import { caller, readJson } from './mcpBridge.ts';
import { isSplitTool, LIMITS } from './src/ai/splitContract.ts';

/**
 * Between an assistant and the 3D Splitter in the browser, or the Inventory with its own tools (`known`): the browser waits for the next request, the assistant waits for the answer.
 * One window, one request at a time. It only passes things on: the browser checks and does them. Nothing is kept.
 */
export function splitterBridge(pairing: string, client: string, { answerMs = LIMITS.answerMs + 15_000, holdMs = 300_000, comeBackMs = 3000, known = isSplitTool as (name: unknown) => boolean } = {}): Connect.NextHandleFunction {
  let window: ServerResponse | null = null, job: { id: string; done(answer: unknown): void } | null = null, arrived: (() => void) | null = null;
  return async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    const end = (code: number, value: unknown = {}): void => { if (!res.writableEnded) { res.statusCode = code; res.end(JSON.stringify(value)); } };
    const who = caller(req, pairing, client);
    if (!who) return end(403);
    try {
      const data = await readJson(req, who === 'browser' ? LIMITS.answer : LIMITS.ask);
      if (data === null) return end(413);
      if (who === 'browser') {
        if (data['answer'] !== undefined) {
          if (!job || data['id'] !== job.id) return end(410);
          job.done(data['answer']);
          return end(200);
        }
        // The window that asks last is the one in use.
        if (window && !window.writableEnded) { window.statusCode = 409; window.end('{}'); }
        window = res;
        const timer = setTimeout(() => end(408), holdMs);
        res.on('close', () => { clearTimeout(timer); if (window === res) window = null; });
        arrived?.();
        return;
      }
      if (!known(data['name'])) return end(400);
      if (job) return end(429);
      const id = randomUUID();
      let answered!: (a: unknown) => void;
      const answer = new Promise<unknown>((r) => { answered = r; });
      job = { id, done: answered };
      const timers: NodeJS.Timeout[] = [];
      const within = (ms: number): Promise<null> => new Promise((r) => { timers.push(setTimeout(() => r(null), ms)); });
      try {
        // Between two requests the window needs a moment to come back.
        if (!window) await Promise.race([new Promise<void>((r) => { arrived = r; }), within(comeBackMs)]);
        arrived = null;
        const to = window as ServerResponse | null;
        if (!to || to.writableEnded) return end(409);
        window = null;
        to.end(JSON.stringify({ id, name: data['name'], args: data['args'] }));
        const said = await Promise.race([answer, within(answerMs)]);
        if (said === null) return end(504);
        end(200, said);
      } finally {
        timers.forEach(clearTimeout);
        job = null;
      }
    } catch { end(400); }
  };
}
