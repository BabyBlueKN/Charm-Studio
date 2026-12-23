/**
 * Who may ask the owner's own server (tools/host.mjs) for more than the app itself: the folder for designs (designFolder.ts) and the
 * slicer (slicer.ts). One place for these checks, so that they cannot differ.
 */
import type { IncomingMessage } from 'node:http';

/** Said to the app: a number and one fixed word. */
export class Refused<Word extends string = string> extends Error {
  constructor(readonly code: number, readonly word: Word) { super(word); }
}

export interface Owner { login: string; site: string }

/** `<name>_LOGIN` and `<name>_SITE` with one more setting. Null when all are empty. Throws (without the values) when it is only half set, or set in a way that would not be safe. */
export function ownerSettings(env: Record<string, string | undefined>, name: string, main: string): (Owner & { main: string }) | null {
  const names = [main, `${name}_LOGIN`, `${name}_SITE`] as const, [first, login, site] = names.map((n) => env[n]?.trim() ?? '') as [string, string, string];
  if (!first && !login && !site) return null;
  const missing = names.filter((n) => !env[n]?.trim());
  if (missing.length) throw new Error(`${missing.join(' and ')} not set`);
  let url: URL | null = null;
  try { url = new URL(site); } catch { /* below */ }
  if (!url || url.origin !== site || !(url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === '127.0.0.1'))) throw new Error(`${name}_SITE must be the https address of the app, with nothing after the name`);
  return { main: first, login: login.toLowerCase(), site };
}

export interface OwnerOnly {
  /** This is the owner, at the app's own address, and not through Tailscale Funnel. */
  isOwner(req: IncomingMessage): boolean;
  /** Throws unless it is the owner, asking from the app itself, and not too often. */
  check(req: IncomingMessage): void;
}

/** `mark`: the header that the app sends for this one thing, in small letters. */
export function ownerOnly({ login, site }: Owner, mark: string, requestsPerMinute: number): OwnerOnly {
  const host = new URL(site).host;
  let minute = 0, asked = 0;
  const isOwner = (req: IncomingMessage) => req.headers['tailscale-funnel-request'] === undefined && String(req.headers['tailscale-user-login'] ?? '').toLowerCase() === login && req.headers.host?.toLowerCase() === host;
  /** Another website can make the owner's browser ask, but not with these marks: the browser sets the first two, and the third needs a permission that is never given. */
  const fromTheApp = ({ headers, method }: IncomingMessage) => headers['sec-fetch-site'] === 'same-origin' && headers[mark] === '1' && (headers.origin === site || (method === 'GET' && headers.origin === undefined));
  return {
    isOwner,
    check(req) {
      if (!isOwner(req) || !fromTheApp(req)) throw new Refused(403, 'not-allowed');
      const now = Math.floor(Date.now() / 60_000);
      if (now !== minute) [minute, asked] = [now, 0];
      if (++asked > requestsPerMinute) throw new Refused(429, 'busy');
    },
  };
}

/** For an answer that is data only: never shown as a page, never run, never kept, never for another site. */
export const dataOnly = (type: string, name: string, req: IncomingMessage): Record<string, string> => ({
  'Content-Type': type, 'Content-Disposition': `attachment; filename="${name}"`, 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin', 'Cache-Control': 'no-store', ...(!req.complete && { Connection: 'close' }),
});
