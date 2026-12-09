import { useEffect } from 'react';
import { useApp } from '../state/app';
import * as A from '../state/actions';

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
}

export function useShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      const step = useApp.getState().project.settings.snapMm * (e.shiftKey ? 10 : 1);
      let handled = true;
      if (ctrl && k === 'z' && !e.shiftKey) A.undo();
      else if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) A.redo();
      else if (ctrl && k === 'd') A.duplicateSelection();
      else if (ctrl && k === 'g' && e.shiftKey) A.ungroupSelection();
      else if (ctrl && k === 'g') void A.groupSelection();
      else if (ctrl && k === 'a') A.selectAll();
      else if (ctrl && k === 's') void A.saveProject(e.shiftKey);
      else if (ctrl && k === 'o') (document.querySelector('[data-testid="open-input"]') as HTMLInputElement | null)?.click();
      else if (ctrl) handled = false;
      else if (k === 'delete' || k === 'backspace') A.deleteSelection();
      else if (k === 'escape') {
        if (useApp.getState().tool !== 'select') useApp.setState({ tool: 'select' });
        else A.setSelection([]);
        useApp.setState({ helpOpen: false });
      } else if (k === 'm') useApp.setState({ gizmoMode: 'translate', tool: 'select' });
      else if (k === 'r') useApp.setState({ gizmoMode: 'rotate', tool: 'select' });
      else if (k === 'e') useApp.setState({ gizmoMode: 'scale', tool: 'select' });
      else if (k === 'h') A.setRole('hole');
      else if (k === 's') A.setRole('solid');
      else if (k === 'd') void A.dropSelection();
      else if (k === 'w') A.setTool(useApp.getState().tool === 'workplane' ? 'select' : 'workplane');
      else if (k === 'f') A.fitSelection();
      else if (k === 'home') A.fitAll();
      else if (k === '?') useApp.setState({ helpOpen: true });
      else if (k === 'arrowleft') A.nudge([-step, 0, 0]);
      else if (k === 'arrowright') A.nudge([step, 0, 0]);
      else if (k === 'arrowup') A.nudge([0, step, 0]);
      else if (k === 'arrowdown') A.nudge([0, -step, 0]);
      else if (k === 'pageup') A.nudge([0, 0, step]);
      else if (k === 'pagedown') A.nudge([0, 0, -step]);
      else handled = false;
      if (handled) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
