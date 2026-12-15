import { randomUUID } from 'node:crypto';
import type { Connect } from 'vite';
import { parseChanges, type Kind } from './src/ai/contract.ts';
import { looksLikeDesignEdit } from './src/ai/designContract.ts';

/** One selected part, one proposal, one browser. No files or saved credentials. */
export function mcpBridge(pairing: string, client: string): Connect.NextHandleFunction {
  let pending: { id: string; kind: Kind | 'design'; summary: string; deliver: (value: unknown) => void } | undefined;
  return async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    const fail = (code: number) => { res.statusCode = code; res.end('{}'); };
    if (req.method !== 'POST' || req.socket.remoteAddress !== '127.0.0.1' || req.headers.host !== '127.0.0.1:4173' ||
        req.headers['content-type'] !== 'application/json') return fail(403);
    const browser = req.headers.origin === 'http://127.0.0.1:4173' && req.headers.authorization === 'Bearer ' + pairing;
    const external = !req.headers.origin && req.headers.authorization === 'Bearer ' + client;
    if (!browser && !external) return fail(403);
    try {
      let raw = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 16000) return fail(413);
      }
      const data = JSON.parse(raw);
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
