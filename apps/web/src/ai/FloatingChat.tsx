import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { GripHorizontal, Sparkles, X } from 'lucide-react';
import { isEffectivelyLocked } from '@charm-studio/document';
import { useApp } from '../state/app';
import { useTabs } from '../state/tabs';
import { useWorkspaceId } from '../state/uiMode';
import { useWorkspace } from '../state/workspace';
import { useRegion } from '../ui/PartTools';
import { trapTab } from '../ui/dialogFocus';
import { modelInView, useModel } from '../split/model';
import { modelNow } from '../split/link';
import { Assistant } from './Assistant';
import { connect } from './pairing';
import './chat.css';

export type Turn = { by: string; text: string };
type Point = { x: number; y: number };

// Reserve a strip for the cube, even while dragging or resizing the properties panel.
function useChatArea() {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = host.current!;
    const place = () => {
      const target = document.querySelector('.model-view') ?? document.querySelector('.app > .welcome') ?? document.querySelector('main.center');
      if (!target) return;
      const box = target.getBoundingClientRect();
      const cube = target.querySelector('.view-cube-corner')?.getBoundingClientRect();
      let left = Math.max(0, box.left), right = Math.min(innerWidth, box.right);
      const props = document.querySelector<HTMLElement>('.props-window')?.getBoundingClientRect();
      // Only where it lies over the view.
      if (target.matches('main.center') && props && props.right > left + 1 && props.top < box.bottom - 1) right = Math.min(right, props.left);
      // On a phone the button is at the left, away from the cube and from what is at the right edge below it, and with a model at the lower right (phone/small.css).
      const phone = target.matches('.on-phone *');
      let top = box.top, bottom = Math.min(innerHeight, box.bottom), atLeft = phone && target.matches('main.center');
      const size = el.querySelector<HTMLElement>('.chat-bubble')?.offsetHeight ?? 0, button = el.querySelector<HTMLElement>('.chat-bubble')?.offsetWidth ?? 0;
      const bar = target.querySelector('.art-bar')?.getBoundingClientRect();
      if (bar?.height) top = Math.max(top, bar.bottom);
      if (!atLeft && !target.querySelector('.view-2d') && cube?.width && cube.right > left && cube.left < right) {
        if (right - left > 470) {
          if (cube.left > (right + left) / 2) right = cube.left - 6;
          else left = cube.right + 6;
        } else if (cube.top < (top + bottom) / 2) {
          // In a narrow window the view of a model can be too low for a button under the cube: there it would lie over the tools. Not those at the upper left.
          const tools = [...target.querySelectorAll('.model-foot > *, .tool-rail-3d')].map((x) => x.getBoundingClientRect()).filter((r) => r.height && r.right > right - 8 - button);
          atLeft = !phone && Math.min(...tools.map((r) => r.top)) < cube.bottom + size + 14;
          if (!atLeft) top = cube.bottom + 6;
        }
        else bottom = cube.top - 6;
      }
      // The bar over a chosen stamp is in the middle: in a narrow window it reaches to where the button is.
      const tools = target.querySelector('.picture-bar')?.getBoundingClientRect();
      if (tools?.width && (atLeft ? tools.left < left + 8 + button : tools.right + 6 > right - 8 - button)) top = Math.max(top, tools.bottom);
      // Nor over what says what the app is doing, with its Cancel.
      const x = atLeft ? left + 8 : right - 8 - button;
      target.querySelectorAll('.model-note > *').forEach((e) => { const r = e.getBoundingClientRect(); if (r.height && r.left < x + button && r.right > x) top = Math.max(top, r.bottom); });
      el.classList.toggle('at-left', atLeft);
      Object.assign(el.style, { left: left + 8 + 'px', top: top + 8 + 'px',
        width: Math.max(0, right - left - 16) + 'px', height: Math.max(0, bottom - top - 16) + 'px' });
    };
    place();
    const observer = new ResizeObserver(place);
    document.querySelectorAll('main.center,.model-view,.welcome,.art-bar,.view-cube-corner,.props-window,.ws-3d').forEach(node => observer.observe(node));
    window.addEventListener('resize', place);
    // Bars such as the Splitter's "Show the whole model" appear after this runs: place again when the page changes.
    let frame = 0;
    const later = new MutationObserver(() => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; place(); }); });
    later.observe(document.querySelector('.app') ?? document.body, { childList: true, subtree: true });
    return () => { observer.disconnect(); later.disconnect(); cancelAnimationFrame(frame); window.removeEventListener('resize', place); };
  });
  return host;
}

export function FloatingChat({ hidden }: { hidden: boolean }) {
  const workspace = useWorkspaceId(), tab = useTabs(s => s.active);
  const model = useModel(s => modelInView(s) ? modelNow(s) || 'opening' : '');
  const split = workspace === 'splitter' && !!model;
  const project = useApp(s => s.project), selection = useApp(s => s.selection);
  const view = useWorkspace(s => s.view), pieces = useWorkspace(s => s.pieceSel);
  useWorkspace(s => s.cubeCorner);
  const region = useRegion();
  const id = split ? '' : pieces.ids.length && pieces.stampId ? pieces.stampId : selection.length === 1 ? selection[0]! : '';
  const node = project.nodes[id];
  const editable = node && (node.kind === 'stamp' || node.kind === 'cutter') && !isEffectivelyLocked(project, id) && !(region.id === id && region.blocked);
  // Design edits go to the set's stamp: the stamp itself, the stamp of a selected cutter or handle,
  // or with nothing selected the project's only stamp.
  const stampOf = (key: string) => { const n = project.nodes[key]; return n?.kind === 'stamp' ? key : (n?.kind === 'cutter' || n?.kind === 'handle') && n.stampId ? n.stampId : ''; };
  const stamps = Object.values(project.nodes).filter(n => n.kind === 'stamp');
  const designTarget = split ? '' : id ? stampOf(id) : !selection.length && stamps.length === 1 ? stamps[0]!.id : '';
  const designId = designTarget && !isEffectivelyLocked(project, designTarget) ? designTarget : '';
  const index = region.id === id && node?.kind === 'stamp' && node.artwork.detail[region.index ?? -1] ? region.index : undefined;
  const design = split ? model : tab + ':' + project.id;
  const [history, setHistory] = useState(new Map<string, Turn[]>());
  const turns = history.get(design) ?? [];
  const append = (turn: Turn) => setHistory(old => new Map(old).set(design, [...old.get(design) ?? [], turn]));
  useEffect(() => useTabs.subscribe(({ tabs }) => {
    setHistory(old => {
      const kept = new Map(old);
      for (const key of kept.keys()) if (key.includes(':') && !tabs.some(t => key.startsWith(t.key + ':'))) kept.delete(key);
      return kept.size === old.size ? old : kept;
    });
  }), []);
  const [open, show] = useState(false);
  const bubble = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null);
  const area = useChatArea();
  const [position, move] = useState<Point>();
  const drag = useRef<Point | null>(null);
  useEffect(() => { void connect(); }, []);
  useLayoutEffect(() => {
    if (open && !hidden) panel.current?.focus();
  }, [open, hidden]);
  function close() {
    show(false);
    bubble.current?.focus();
  }
  return <div className="chat-area" ref={area} hidden={hidden}>
    <button className="chat-bubble btn btn-primary" ref={bubble} aria-label="Ask AI: Charm design assistant" title="Charm design assistant"
      aria-expanded={open} aria-controls="design-assistant" data-testid="open-assistant" onClick={() => open ? close() : show(true)}>
      <Sparkles size={18} aria-hidden /> <span><span className="chat-ask">Ask </span>AI</span>
    </button>
    <div id="design-assistant" className="assistant" role={open ? 'dialog' : undefined} aria-label="Charm design assistant" tabIndex={-1} hidden={!open}
      ref={panel} style={position && { left: 'clamp(0px,' + position.x + 'px,100% - var(--w))', top: 'clamp(0px,' + position.y + 'px,100% - var(--h))' }}
      onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); close(); } else trapTab(e, e.currentTarget); }}>
      <header>
        <div onPointerDown={e => {
          const box = panel.current!.getBoundingClientRect();
          drag.current = { x: e.clientX - box.left, y: e.clientY - box.top };
          e.currentTarget.setPointerCapture(e.pointerId);
        }} onLostPointerCapture={() => { drag.current = null; }} onPointerMove={e => {
          if (!drag.current) return;
          const box = area.current!.getBoundingClientRect();
          move({ x: e.clientX - box.left - drag.current.x, y: e.clientY - box.top - drag.current.y });
        }}><GripHorizontal size={18} aria-hidden /> Design assistant</div>
        <button className="icon-btn" aria-label="Close chat" onClick={close}><X size={18} /></button>
      </header>
      <Assistant key={JSON.stringify([design, workspace, id, designId, index, pieces.ids, selection, !!editable])}
        id={editable ? id : ''} designId={index === undefined ? designId : ''} region={index} workspace={workspace} view={view} split={split} turns={turns} append={append} />
    </div>
  </div>;
}
