/**
 * Key dispatch. What a key means comes from the shortcut registry and the user's own keys; this
 * file decides who may take the key now (page, line cut, artwork pieces, 3D objects) and runs it.
 */
import { useEffect } from 'react';
import { commands } from '@charm-studio/document';
import { currentLineCut, lineCutKey } from '../state/lineCut';
import { docStore, toast, useApp } from '../state/app';
import * as A from '../state/actions';
import { setPrefs, useWorkspace, type WorkspaceView } from '../state/workspace';
import { hasStamp, hasViews } from '../state/shownView';
import { closePages, openedPage, openPage } from '../state/pages';
import { artOwnsKeys, pieceKey } from '../state/artwork';
import { ungroupStamp } from '../state/ungroup';
import { pickUpSelection } from '../state/carry';
import { keyOverrides } from '../state/keyBindings';
import { applyLayout, BUILT_IN_LAYOUTS } from '../state/layouts';
import { actionOf, baseKey, eventOf, keysFor, resolveKey, type AppActionId, type KeyLike, type Resolved, type ShortcutContext } from '../state/shortcutRegistry';
import { chooseGizmo } from '../state/split';
import { clearFace } from '../state/face';
import { redoOne, undoOne } from '../state/oneUndo';
import { filesShown, undoFiles } from './filesShown';
import { cancelModel, modelInView } from '../split/model';
import { inEditor, isBeside, useUiMode, workspaceOf } from '../state/uiMode';

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
}

/** Text entry fields, where the peek key types a letter (checkboxes and sliders do not). */
export function isTextEntry(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  if (el.tagName === 'INPUT') return !['checkbox', 'radio', 'range', 'button', 'color'].includes((el as HTMLInputElement).type);
  return el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
}

/** The picture of a stamp, alone or beside the 3D view. The 3D Editor says so when there is none to show. */
function pictureView(view: WorkspaceView): void {
  const { tab } = useUiMode.getState();
  if (hasViews(tab, hasStamp(docStore.project))) setPrefs({ view });
  else if (tab === 'editor') toast('The 2D view is for the picture on a stamp. This design has no stamp.', 'info');
}

/** Key presses rewritten by `rewriteForArtwork`, with the action they stand for. */
const rewritten = new WeakMap<Event, Resolved>();

/** The action a press means, with the keys of a line cut first while one is in progress. */
function resolve(e: KeyboardEvent): Resolved | null {
  const contexts: ShortcutContext[] = currentLineCut() ? ['cut', 'app'] : ['app'];
  return rewritten.get(e) ?? resolveKey(keyOverrides(), e, contexts);
}

/** The press of an action's default key: what the piece and line cut handlers understand. */
function defaultPress({ id, shift }: Resolved): KeyLike | null {
  const chord = actionOf(id).keys[0];
  if (!chord) return null;
  const e = eventOf(chord);
  return { ...e, shiftKey: e.shiftKey || shift };
}

/**
 * The 2D artwork view handles its own keys and knows only the default ones. When the user has
 * given an action another key, the press is replaced, before the view sees it, by a press of the
 * default key; a default key that now means nothing is kept from it. The view's own rules (no
 * command during a drag, cutting, pieces before objects) therefore hold for the user's keys too.
 */
function rewriteForArtwork(e: KeyboardEvent, pointerHeld: boolean): void {
  const overrides = keyOverrides();
  const t = e.target instanceof Element ? e.target : null;
  if (rewritten.has(e) || !Object.keys(overrides).length || !t?.closest('.ws-2d') || isTyping(t) || openedPage() || useApp.getState().helpOpen) return;
  const contexts: ShortcutContext[] = currentLineCut() ? ['cut', 'art', 'app'] : ['art', 'app'];
  const now = resolveKey(overrides, e, contexts);
  const was = resolveKey({}, e, contexts);
  if (now?.id === was?.id && now?.shift === was?.shift) return;
  e.stopImmediatePropagation();
  if (!now) return;
  e.preventDefault();
  if (actionOf(now.id).direct) {
    if (!pointerHeld) run(now);
    return;
  }
  const press = defaultPress(now);
  if (!press) return;
  const copy = new KeyboardEvent('keydown', { ...press, bubbles: true, cancelable: true, repeat: e.repeat });
  rewritten.set(copy, now);
  t.dispatchEvent(copy);
}

/** Hold the peek key (V): show every overlay while it is down (detail level peek). */
function usePeekKey(): void {
  useEffect(() => {
    const set = (on: boolean) => {
      if (useApp.getState().detailPeek !== on) useApp.setState({ detailPeek: on });
    };
    const down = (e: KeyboardEvent) => {
      if (isTextEntry(e.target) || openedPage() || useApp.getState().helpOpen || resolve(e)?.id !== 'peek') return;
      set(true);
    };
    const up = (e: KeyboardEvent) => {
      const k = baseKey(e.key);
      if (keysFor(keyOverrides(), 'peek').some((c) => c.split('+').pop() === k)) set(false);
    };
    const off = () => set(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', off);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', off);
    };
  }, []);
}

/** Run an application action. False when it is not one (a line cut key) or is held, not pressed (peek). */
function run({ id, shift }: Resolved): boolean {
  const step = useApp.getState().project.settings.snapMm * (shift ? 10 : 1);
  const w = useWorkspace.getState();
  const actions: Record<Exclude<AppActionId, 'peek'>, () => void> = {
    open: () => openPage('designs'),
    save: () => void A.saveProject(false),
    saveAs: () => void A.saveProject(true),
    newProject: () => void A.newProject(),
    export: () => openPage('export'),
    undo: () => undoOne(),
    redo: () => redoOne(),
    duplicate: () => A.duplicateSelection(),
    delete: () => A.deleteSelection(),
    selectAll: () => A.selectAll(),
    cancel: () => {
      if (useApp.getState().tool !== 'select') useApp.setState({ tool: 'select' });
      // First the side, then the part it is on.
      else if (!clearFace()) A.setSelection([]);
      useApp.setState({ detailOpen: false });
    },
    move: () => chooseGizmo('translate'),
    rotate: () => chooseGizmo('rotate'),
    resize: () => chooseGizmo('scale'),
    workplane: () => A.setTool(useApp.getState().tool === 'workplane' ? 'select' : 'workplane'),
    measure: () => A.toggleMeasure(),
    placeOnFace: () => A.setTool(useApp.getState().tool === 'placeOnFace' ? 'select' : 'placeOnFace'),
    pickUp: () => void pickUpSelection(),
    group: () => void A.groupSelection(),
    ungroup: () => void (ungroupStamp() || A.ungroupSelection()),
    solid: () => A.setRole('solid'),
    hole: () => A.setRole('hole'),
    hide: () => {
      const nodes = useApp.getState().selection.map((i) => docStore.project.nodes[i]).filter((n) => !!n);
      if (nodes.length) commands.setVisible(docStore, nodes.map((n) => n.id), nodes.every((n) => !n.visible));
    },
    drop: () => void A.dropSelection(),
    nudgeLeft: () => A.nudge([-step, 0, 0]),
    nudgeRight: () => A.nudge([step, 0, 0]),
    nudgeBack: () => A.nudge([0, step, 0]),
    nudgeFront: () => A.nudge([0, -step, 0]),
    nudgeUp: () => A.nudge([0, 0, step]),
    nudgeDown: () => A.nudge([0, 0, -step]),
    view3d: () => setPrefs({ view: '3d' }),
    view2d: () => pictureView('2d'),
    viewSplit: () => pictureView('split'),
    fit: () => A.fitSelection(),
    fitAll: () => A.fitAll(),
    viewTop: () => A.viewFrom([0, 0, 1]),
    viewFront: () => A.viewFrom([0, -1, 0]),
    viewRight: () => A.viewFrom([1, 0, 0]),
    viewIso: () => A.viewFrom([1, -1.4, 1]),
    toggleLeft: () => setPrefs({ leftOpen: !w.leftOpen }),
    toggleRight: () => setPrefs({ rightOpen: !w.rightOpen }),
    layoutDefault: () => applyLayout(BUILT_IN_LAYOUTS[0]!),
    layoutArtwork: () => applyLayout(BUILT_IN_LAYOUTS[1]!),
    help: () => useApp.setState({ helpOpen: true }),
  };
  if (!(id in actions)) return false;
  actions[id as keyof typeof actions]();
  return true;
}

export function useShortcuts(): void {
  usePeekKey();
  useEffect(() => {
    let pointerHeld = false;
    const onPointer = (e: Event) => { pointerHeld = e.type === 'pointerdown'; };
    const onCapture = (e: KeyboardEvent) => rewriteForArtwork(e, pointerHeld);
    const onKey = (e: KeyboardEvent) => {
      // The shortcuts panel is on top of everything; it handles its own keys while focus is in it.
      if (useApp.getState().helpOpen) {
        if (e.key === 'Escape') {
          useApp.setState({ helpOpen: false });
          e.preventDefault();
        }
        return;
      }
      // A page covers the workspace: no key acts on what is behind it. Escape closes the page from
      // anywhere (the page handles it itself while focus is inside).
      if (openedPage()) {
        if (e.key === 'Escape') {
          closePages();
          e.preventDefault();
        }
        return;
      }
      const r = resolve(e);
      if (!r) return;
      // The print page changes no shapes: only the steps can be taken back there, and what is behind it stays as it is.
      if (isBeside(useUiMode.getState().tab)) {
        if (isTextEntry(e.target)) return;
        // The inventory and the printers have nothing to do with the design, so no step of that is taken back unseen.
        if (useUiMode.getState().tab !== 'print') { if (r.id === 'help') useApp.setState({ helpOpen: true }); if (['help', 'save', 'saveAs', 'export', 'open', 'newProject'].includes(r.id)) e.preventDefault(); return; }
        const in3d = inEditor(workspaceOf('print')), files = filesShown();
        const there: Partial<Record<string, () => void>> = { undo: files ? undoFiles : in3d ? undoOne : A.undo, redo: files ? () => {} : in3d ? redoOne : A.redo, help: () => useApp.setState({ helpOpen: true }) };
        there[r.id]?.();
        if (there[r.id] || ['save', 'saveAs', 'export', 'open', 'newProject'].includes(r.id)) e.preventDefault();
        return;
      }
      // A 3D model covers the design: the keys that mean something for it work on it, the others do nothing.
      if (useUiMode.getState().tab === 'splitter' && modelInView()) {
        if (isTextEntry(e.target)) return;
        // One press, one step back: Escape held down must not go on to throw away what is being set up.
        if (r.id === 'cancel' && e.repeat) return e.preventDefault();
        const forModel: Partial<Record<string, () => void>> = { undo: undoOne, redo: redoOne, cancel: cancelModel, open: () => openPage('designs'), newProject: () => A.newProject(), help: () => useApp.setState({ helpOpen: true }) };
        forModel[r.id]?.();
        if (forModel[r.id] || ['save', 'saveAs', 'export'].includes(r.id)) e.preventDefault();
        return;
      }
      // Switches and sliders keep their own keys, but Undo works right after one was used.
      if (isTyping(e.target) && (isTextEntry(e.target) || (r.id !== 'undo' && r.id !== 'redo'))) return;
      const press = defaultPress(r);
      // A line cut in progress takes Escape, Enter, Delete and O first (W-09); then selected
      // artwork pieces take Delete, arrows, Ctrl+D and Escape before the 3D objects do.
      if (press && (lineCutKey(press) || pieceKey(press))) {
        e.preventDefault();
        return;
      }
      // After working in the artwork editor the object keys stay off the 3D objects, until the
      // 3D view or the object list is used again.
      if (actionOf(r.id).objects && artOwnsKeys()) return;
      if (run(r)) e.preventDefault();
    };
    // The surface used last owns the object keys. A press or keyboard focus in the 2D artwork
    // editor gives them to it. They return to the 3D objects when an object is chosen (see
    // objectsChosen), or on a press in the 3D view or the object list while no piece is selected, so
    // orbiting the model keeps the pieces being edited. Presses elsewhere change nothing.
    const onPress = (e: Event) => {
      const t = e.target instanceof Element ? e.target : null;
      const w = useWorkspace.getState();
      const keysTo = t?.closest('.ws-2d') ? 'art' : e.type === 'pointerdown' && !w.pieceSel.ids.length && t?.closest('.ws-3d, .parts-window .tree') ? 'app' : null;
      if (keysTo && w.keysTo !== keysTo) useWorkspace.setState({ keysTo });
    };
    for (const t of ['pointerdown', 'pointerup', 'pointercancel']) window.addEventListener(t, onPointer, true);
    window.addEventListener('keydown', onCapture, true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPress, true);
    window.addEventListener('focusin', onPress, true);
    return () => {
      for (const t of ['pointerdown', 'pointerup', 'pointercancel']) window.removeEventListener(t, onPointer, true);
      window.removeEventListener('keydown', onCapture, true);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPress, true);
      window.removeEventListener('focusin', onPress, true);
    };
  }, []);
}
