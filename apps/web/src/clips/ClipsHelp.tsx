/** The "?" at the tools: what each of them does, one clip at a time. It is how a phone gets to them, where nothing can be pointed at. */
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { setPrefs, useWorkspace } from '../state/workspace';
import { dialogFocus, trapTab } from '../ui/dialogFocus';
import { TOOLS, type ToolName } from './catalogue';
import { ToolClip } from './ToolClip';
import { Tap } from '../ui/Tap';

export function ClipsHelp({ tools = Object.keys(TOOLS) as ToolName[] }: { tools?: readonly ToolName[] }) {
  const [open, setOpen] = useState(false), [at, setAt] = useState<ToolName>(tools[0]!), on = useWorkspace((s) => s.clips), close = (): void => setOpen(false);
  return (
    <>
      <button type="button" className="clips-ask" aria-haspopup="dialog" aria-label="What do the tools do?" title="What do the tools do?" data-testid="clips-ask" onClick={() => setOpen(true)}><span aria-hidden>?</span></button>
      {open && createPortal(
        <div className="modal-backdrop" onClick={close}>
          <div ref={dialogFocus} tabIndex={-1} className="modal clips-window" role="dialog" aria-modal="true" aria-labelledby="clips-title" data-testid="clips-window" onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') close(); else trapTab(e, e.currentTarget); }}>
            <div className="modal-head"><h2 id="clips-title">What the tools do</h2><button type="button" className="icon-btn" aria-label="Close" title="Close" data-testid="clips-close" onClick={close}><X aria-hidden /></button></div>
            <ToolClip of={at} always />
            <p role="status" data-testid="clips-about"><Tap><strong>{TOOLS[at].name}</strong> {TOOLS[at].about}</Tap></p>
            <div className="clips-tools" role="group" aria-label="Tools">
              {tools.map((t) => <button key={t} type="button" aria-pressed={t === at} className={t === at ? 'on' : ''} data-testid={`clips-show-${t}`} onClick={() => setAt(t)}>{TOOLS[t].name}</button>)}
            </div>
            <label className="check"><input type="checkbox" checked={on} data-testid="clips-on" onChange={(e) => setPrefs({ clips: e.target.checked })} /> Show a clip when I point at a tool</label>
          </div>
        </div>, document.body)}
    </>
  );
}
