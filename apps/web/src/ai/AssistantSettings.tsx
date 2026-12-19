import { chooseAgent, connect, stayConnected, useHelper } from './pairing';

export function StartHelper() {
  return <div>To chat with Claude or Codex, start the local helper from the Charm Studio folder.
    <pre>npm run mcp</pre>Save this design and open it in the companion window that appears.</div>;
}

export function AssistantSettings() {
  const h = useHelper();
  return <div className="chat-settings">
    <div role="status">{h.checking ? 'Checking this computer…' : !h.available ? <StartHelper /> : !h.paired ? 'Waiting for a connection.' :
      h.chat && !h.agents.length ? 'Connected. Sign in to Claude Code or Codex and check again.' : 'Connected to the helper on this computer.'}</div>
    {h.agents.length > 0 && <label>Chat with <select value={h.agent} onChange={e => chooseAgent(e.target.value)}>
      {h.agents.map(a => <option key={a}>{a}</option>)}</select></label>}
    <label><input type="checkbox" data-testid="assistant-connect" disabled={!h.mcp || !h.paired} checked={h.connected}
      onChange={e => stayConnected(e.target.checked)} />Stay connected and share the selected stamp or cutter with paired apps after every change</label>
    <label><input type="checkbox" data-testid="assistant-auto-apply" checked={h.live}
      onChange={e => useHelper.setState({ live: e.target.checked })} />Apply edits automatically when there are no warnings. Undo takes each edit back.</label>
    {h.available && <>
      <button className="btn" disabled={h.checking} onClick={() => void connect()}>Check again</button>
      <details><summary>Connect by hand</summary>
        <form onSubmit={e => {
          e.preventDefault();
          const input = e.currentTarget.elements.namedItem('code') as HTMLInputElement;
          void connect(input.value);
          input.value = '';
        }}>
          <label>Private code from your helper<input name="code" type="password" required autoComplete="off" /></label>
          <button className="btn" disabled={h.checking}>Connect</button>
        </form>
      </details>
    </>}
  </div>;
}
