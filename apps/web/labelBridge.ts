import { randomUUID } from 'node:crypto';
import type { Connect } from 'vite';
import { parseLabels, validPicture, MAX_LABEL_FEATURES, MAX_PICTURE_CHARS } from './src/ai/labelContract.ts';

/** How long one shared relief draft stays readable by the paired MCP client. */
export const LABEL_SHARE_MS = 180_000;
const MAX_SUMMARY_CHARS = 60_000;

/**
 * Paired MCP route for AI feature labelling (`/__charm_mcp_label`). The browser shares one relief
 * draft summary (and, if chosen, the numbered map picture) and waits; the local MCP client reads
 * it with a one-use ticket and sends one labelling proposal, validated here before it is handed
 * to the browser for review. Same credentials and origin rules as the dimension bridge. Nothing
 * here edits the document, and the model runs in the person's own MCP client.
 *
 * Lifetime: the share ends at an absolute deadline (LABEL_SHARE_MS after it was opened), when the
 * browser cancels (closes its request), or when one proposal is accepted, whichever comes first.
 * Until then the client may call inspect_relief repeatedly; it gets the same ticket each time.
 * The ticket is accepted once: a replay, a wrong ticket, a late or a second concurrent submission
 * is refused and never reaches the browser.
 */
export function labelBridge(pairing: string, client: string): Connect.NextHandleFunction {
  let pending: { id: string; deadline: number; summary: string; count: number; picture?: string; deliver: (value: unknown) => boolean } | undefined;
  const now = () => Date.now();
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
        if (raw.length > MAX_SUMMARY_CHARS + MAX_PICTURE_CHARS + 4000) return fail(413);
      }
      const data = JSON.parse(raw);
      if (browser) {
        if (pending) return fail(409);
        if (typeof data.summary !== 'string' || data.summary.length > MAX_SUMMARY_CHARS || !Number.isSafeInteger(data.count) ||
            data.count < 1 || data.count > MAX_LABEL_FEATURES || (data.picture !== undefined && !validPicture(data.picture))) return fail(400);
        JSON.parse(data.summary);
        const id = randomUUID();
        const end = () => { if (pending?.id === id) pending = undefined; };
        const timer = setTimeout(() => { end(); fail(408); }, LABEL_SHARE_MS);
        res.on('close', () => { clearTimeout(timer); end(); });
        pending = { id, deadline: now() + LABEL_SHARE_MS, summary: data.summary, count: data.count, ...(data.picture ? { picture: data.picture } : {}),
          deliver: (proposal) => {
            if (res.writableEnded || res.destroyed) return false;
            clearTimeout(timer);
            res.end(JSON.stringify({ proposal }));
            return true;
          } };
        return;
      }
      if (pending && now() >= pending.deadline) pending = undefined;
      if (!pending) return fail(409);
      if (data.name === 'inspect_relief') {
        res.end(JSON.stringify({ ticket: pending.id, draft: JSON.parse(pending.summary), ...(pending.picture ? { picture: pending.picture } : {}) }));
        return;
      }
      if (data.name !== 'label_features' || data.ticket !== pending.id) return fail(403);
      const proposal = parseLabels({ features: data.features, notes: data.notes ?? '' }, pending.count);
      const share = pending;
      pending = undefined; // one accepted proposal per ticket, even if delivery then fails
      if (!share.deliver(proposal)) return fail(409);
      res.end(JSON.stringify({ status: 'Delivered for review in Charm Studio. No edit committed.' }));
    } catch { fail(400); }
  };
}
