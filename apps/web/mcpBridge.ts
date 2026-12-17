import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Connect } from 'vite';
import { parseChanges, type Kind } from './src/ai/contract.ts';
import { looksLikeDesignEdit } from './src/ai/designContract.ts';

const HOST = '127.0.0.1:4173';
/** Who is asking: the app in the browser or a local client, each with its own secret. Null for anyone else. */
export function caller(req: IncomingMessage, pairing: string, client: string): 'browser' | 'client' | null {
  const { origin, host, authorization } = req.headers;
  if (req.method !== 'POST' || req.socket.remoteAddress !== '127.0.0.1' || host !== HOST || req.headers['content-type'] !== 'application/json') return null;
  if (origin === `http://${HOST}` && authorization === 'Bearer ' + pairing) return 'browser';
  return !origin && authorization === 'Bearer ' + client ? 'client' : null;
}
/** The body of a request, null when it is too long. */
export async function readJson(req: IncomingMessage, most: number): Promise<Record<string, unknown> | null> {
  const parts: string[] = [];
  let long = 0;
  req.setEncoding('utf8');
  for await (const chunk of req as AsyncIterable<string>) {
    if ((long += chunk.length) > most) return null;
    parts.push(chunk);
  }
  const data: unknown = JSON.parse(parts.join(''));
  if (!data || typeof data !== 'object') throw new Error('Not an object');
  return data as Record<string, unknown>;
}

/** One selected part, one proposal, one browser. No files or saved credentials. */
export function mcpBridge(pairing: string, client: string): Connect.NextHandleFunction {
  let pending: { id: string; kind: Kind | 'design'; summary: string; deliver: (value: unknown) => void } | undefined;
  return async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    const fail = (code: number) => { res.statusCode = code; res.end('{}'); };
    const who = caller(req, pairing, client), browser = who === 'browser';
    if (!who) return fail(403);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- every field is checked below
      const data = (await readJson(req, 16000)) as any;
      if (!data) return fail(413);
      if (browser) {
        if (pending) return fail(409);
        if (!['stamp', 'cutter', 'region', 'design'].includes(data.kind) || typeof data.summary !== 'string' ||
            data.summary.length > (data.kind === 'design' ? 12000 : 1000)) return fail(400);
        const id = randomUUID();
        // One share lasts 45 s; a connected panel (hold) re-shares by itself, so it may wait 5 minutes.
        const timer = setTimeout(() => fail(408), data.hold === true ? 300_000 : 45_000);
        res.on('close', () => {
          clearTimeout(timer);
          if (pending?.id === id) pending = undefined;
        });
        pending = { id, kind: data.kind, summary: data.summary, deliver: (args) => res.end(JSON.stringify({ args })) };
        return;
      }
      if (!pending) return fail(409);
      if (data.name === 'inspect_selection') {
        res.end(JSON.stringify({ ticket: pending.id, selection: JSON.parse(pending.summary) }));
        return;
      }
      const design = pending.kind === 'design';
      if (data.name !== (design ? 'edit_design' : 'set_dimensions') || data.ticket !== pending.id) return fail(403);
      const args = design ? { operations: data.operations } : { changes: data.changes };
      if (design) {
        if (!looksLikeDesignEdit(args)) return fail(400);
      } else parseChanges(pending.kind as Kind, args);
      pending.deliver(args);
      pending = undefined;
      res.end(JSON.stringify({ status: 'Delivered for CAD validation and user review. No edit committed.' }));
    } catch { fail(400); }
  };
}
