/**
 * Pairing with the local companion (`npm run mcp`), kept in this browser. The launcher opens the app
 * with the code after "#charm-pair=" (never sent to the server); it is stored here and removed from
 * the address. Used by the assistant (MCP) and by Redraw with ChatGPT.
 */
export const PAIR_KEY = 'charm.mcp.pairing';
export const CONNECT_KEY = 'charm.mcp.connected';
export const pairingStore = (() => { try { return window.localStorage; } catch { return null; } })();
export const validPairing = (s: string) => /^[A-Za-z0-9_-]{32,128}$/.test(s);
if (typeof location !== 'undefined') {
  const m = /^#charm-pair=([A-Za-z0-9_-]{32,128})$/.exec(location.hash);
  if (m) {
    pairingStore?.setItem(PAIR_KEY, m[1]!);
    history.replaceState(null, '', location.pathname + location.search);
  }
}
export const pairingCode = () => pairingStore?.getItem(PAIR_KEY) ?? '';
