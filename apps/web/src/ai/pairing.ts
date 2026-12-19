import { create } from 'zustand';

const CONNECT_KEY = 'charm.mcp.connected', AGENT_KEY = 'charm.chat.agent';
const store = (() => { try { return globalThis.localStorage; } catch { return null; } })();
// Retire the old persisted pairing on first use. New sessions only live in memory.
let token = store?.getItem('charm.mcp.pairing') ?? '';
store?.removeItem('charm.mcp.pairing');
export const pairingCode = () => token;
export const useHelper = create<{
  available: boolean; mcp: boolean; chat: boolean; providers: string[]; agents: string[];
  agent: string; connected: boolean; live: boolean; checking: boolean; paired: boolean;
}>(() => ({
  available: false, mcp: false, chat: false, providers: [], agents: [], agent: store?.getItem(AGENT_KEY) ?? '',
  connected: store?.getItem(CONNECT_KEY) === '1', live: false, checking: false, paired: false,
}));
export function stayConnected(connected: boolean) {
  if (connected) store?.setItem(CONNECT_KEY, '1');
  else store?.removeItem(CONNECT_KEY);
  useHelper.setState({ connected });
}
export function chooseAgent(agent: string) {
  store?.setItem(AGENT_KEY, agent);
  useHelper.setState({ agent });
}
export async function post(path: string, data: object, signal?: AbortSignal) {
  return fetch(path, { method: 'POST', redirect: 'error', cache: 'no-store', signal,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
}
export async function connect(manual?: string) {
  if (useHelper.getState().checking) return;
  useHelper.setState({ checking: true });
  try {
    const r = await fetch('/__charm_status', { redirect: 'error', cache: 'no-store' });
    if (!r.ok) throw new Error();
    const info = await r.json();
    if (!Array.isArray(info.providers) && !info.mcp) throw new Error();
    useHelper.setState({ available: true, mcp: !!info.mcp, chat: !!info.chat, providers: info.providers ?? [] });
    if (info.chat) {
      const code = manual ?? (await (await post('/__charm_pair', {})).json()).code;
      if (!code) throw new Error();
      const session = await (await post('/__charm_pair', { code })).json();
      if (!session.token) throw new Error();
      token = session.token;
      useHelper.setState({ paired: true });
      const { agents } = await (await post('/__charm_chat', { detect: true })).json();
      const chosen = useHelper.getState().agent;
      useHelper.setState({ agents, agent: agents.includes(chosen) ? chosen : agents[0] ?? '' });
    } else {
      if (manual) token = manual;
      useHelper.setState({ paired: !!token });
    }
  } catch {
    useHelper.setState({ paired: false, agents: [], agent: '' });
  } finally { useHelper.setState({ checking: false }); }
}
