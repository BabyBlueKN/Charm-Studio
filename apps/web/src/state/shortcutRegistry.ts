/**
 * Every keyboard shortcut of the application, described once (W-12): what it does, where it
 * applies and its default keys. Tooltips, menus, the shortcuts panel and the key dispatch
 * (`ui/shortcuts.ts`) all read this table, so a label can never disagree with the key. Pure data
 * and functions; the user's own keys are in `state/keyBindings.ts`.
 *
 * A key is written as a chord: `Ctrl+Shift+G`, `Delete`, `?`. Ctrl also stands for Cmd. Letters
 * are upper case. For other printable characters Shift is already part of the character (`?`), so
 * it is not written.
 */

/**
 * Where a key applies. `app` works everywhere in the workspace. The others are narrower places
 * that take a key before `app` does: an arrow in the object list moves between rows instead of
 * moving the object. Two actions conflict only inside one context.
 */
export type ShortcutContext = 'app' | 'art' | 'cut' | 'list' | 'sketch' | 'model' | 'import' | 'field';

export const CONTEXT_LABELS: Record<ShortcutContext, string> = {
  app: 'Everywhere',
  art: '2D artwork view',
  cut: 'While cutting a line',
  list: 'Object list',
  sketch: 'Drawing a shape',
  model: '3D Splitter',
  import: 'Picture page',
  field: 'Number fields',
};

export interface ShortcutAction {
  id: string;
  label: string;
  group: string;
  context: ShortcutContext;
  keys: readonly string[];
  /** The key cannot be changed: it is handled where it is used, or (Escape) must always work. */
  fixed?: boolean;
  /** Acts on the selected 3D objects, so it is off while the artwork editor owns the keys. */
  objects?: boolean;
  /** Workspace-wide command the 2D view does not know: it is run directly, even from there. */
  direct?: boolean;
}

const def = <const T extends readonly ShortcutAction[]>(a: T) => a;

export const SHORTCUTS = def([
  { id: 'open', label: 'My designs', group: 'Project', context: 'app', keys: ['Ctrl+O'] },
  { id: 'save', label: 'Save project', group: 'Project', context: 'app', keys: ['Ctrl+S'] },
  { id: 'saveAs', label: 'Save project as', group: 'Project', context: 'app', keys: ['Ctrl+Shift+S'] },
  { id: 'newProject', label: 'New project', group: 'Project', context: 'app', keys: [], direct: true },
  { id: 'export', label: 'Export for Bambu Studio', group: 'Project', context: 'app', keys: [], direct: true },

  { id: 'undo', label: 'Undo', group: 'Edit', context: 'app', keys: ['Ctrl+Z'] },
  { id: 'redo', label: 'Redo', group: 'Edit', context: 'app', keys: ['Ctrl+Y', 'Ctrl+Shift+Z'] },
  { id: 'duplicate', label: 'Copy', group: 'Edit', context: 'app', keys: ['Ctrl+D'], objects: true },
  { id: 'delete', label: 'Delete', group: 'Edit', context: 'app', keys: ['Delete', 'Backspace'], objects: true },
  { id: 'selectAll', label: 'Select all', group: 'Edit', context: 'app', keys: ['Ctrl+A'] },
  { id: 'cancel', label: 'Cancel the tool, or clear the selection', group: 'Edit', context: 'app', keys: ['Escape'], fixed: true },

  { id: 'move', label: 'Move', group: 'Tools', context: 'app', keys: ['M'] },
  { id: 'rotate', label: 'Rotate', group: 'Tools', context: 'app', keys: ['R'] },
  { id: 'resize', label: 'Resize', group: 'Tools', context: 'app', keys: ['E'] },
  { id: 'workplane', label: 'Workplane', group: 'Tools', context: 'app', keys: ['W'] },
  { id: 'measure', label: 'Measure', group: 'Tools', context: 'app', keys: [], direct: true },
  { id: 'pickUp', label: 'Pick up and place', group: 'Tools', context: 'app', keys: ['P'] },
  { id: 'placeOnFace', label: 'Place on face', group: 'Tools', context: 'app', keys: [], objects: true },

  { id: 'group', label: 'Join', group: 'Objects', context: 'app', keys: ['Ctrl+G'], objects: true },
  { id: 'ungroup', label: 'Split up', group: 'Objects', context: 'app', keys: ['Ctrl+Shift+G'], objects: true },
  { id: 'solid', label: 'Make solid', group: 'Objects', context: 'app', keys: ['S'], objects: true },
  { id: 'hole', label: 'Make hole', group: 'Objects', context: 'app', keys: ['H'], objects: true },
  { id: 'hide', label: 'Hide or show', group: 'Objects', context: 'app', keys: ['Shift+H'], objects: true },
  { id: 'drop', label: 'Drop to build plate', group: 'Objects', context: 'app', keys: ['D'], objects: true },
  { id: 'nudgeLeft', label: 'Move left one grid step (Shift: 10)', group: 'Objects', context: 'app', keys: ['ArrowLeft'], objects: true },
  { id: 'nudgeRight', label: 'Move right one grid step (Shift: 10)', group: 'Objects', context: 'app', keys: ['ArrowRight'], objects: true },
  { id: 'nudgeBack', label: 'Move back one grid step (Shift: 10)', group: 'Objects', context: 'app', keys: ['ArrowUp'], objects: true },
  { id: 'nudgeFront', label: 'Move forward one grid step (Shift: 10)', group: 'Objects', context: 'app', keys: ['ArrowDown'], objects: true },
  { id: 'nudgeUp', label: 'Move up one grid step (Shift: 10)', group: 'Objects', context: 'app', keys: ['PageUp'], objects: true },
  { id: 'nudgeDown', label: 'Move down one grid step (Shift: 10)', group: 'Objects', context: 'app', keys: ['PageDown'], objects: true },

  { id: 'view3d', label: '3D view', group: 'View', context: 'app', keys: ['1'] },
  { id: 'view2d', label: '2D artwork view', group: 'View', context: 'app', keys: ['2'] },
  { id: 'viewSplit', label: 'Split view', group: 'View', context: 'app', keys: ['3'] },
  { id: 'fit', label: 'Zoom to the selection (2D view: the whole picture)', group: 'View', context: 'app', keys: ['F'] },
  { id: 'fitAll', label: 'Show everything', group: 'View', context: 'app', keys: ['Home'] },
  { id: 'peek', label: 'Show every view detail while held', group: 'View', context: 'app', keys: ['V'] },
  { id: 'viewTop', label: 'Look from the top', group: 'View', context: 'app', keys: [], direct: true },
  { id: 'viewFront', label: 'Look from the front', group: 'View', context: 'app', keys: [], direct: true },
  { id: 'viewRight', label: 'Look from the right', group: 'View', context: 'app', keys: [], direct: true },
  { id: 'viewIso', label: 'Look from a corner', group: 'View', context: 'app', keys: [], direct: true },

  { id: 'toggleLeft', label: 'Show or hide the object list', group: 'Workspace', context: 'app', keys: [], direct: true },
  { id: 'toggleRight', label: 'Show or hide the properties', group: 'Workspace', context: 'app', keys: [], direct: true },
  { id: 'layoutDefault', label: 'Layout: Default', group: 'Workspace', context: 'app', keys: [], direct: true },
  { id: 'layoutArtwork', label: 'Layout: Artwork editing', group: 'Workspace', context: 'app', keys: [], direct: true },
  { id: 'help', label: 'Help and keyboard shortcuts', group: 'Workspace', context: 'app', keys: ['?'] },

  { id: 'artCut', label: 'Cut tool: draw a line across a piece', group: '2D artwork view', context: 'art', keys: ['C'] },
  { id: 'artErase', label: 'Eraser', group: '2D artwork view', context: 'art', keys: ['E'] },
  { id: 'artPush', label: 'Push tool: drag an edge to bend it', group: '2D artwork view', context: 'art', keys: ['P'] },
  { id: 'cutLine', label: 'Delete part of the selected line', group: '2D artwork view', context: 'art', keys: ['K'] },
  { id: 'cutApply', label: 'Delete the highlighted part', group: '2D artwork view', context: 'cut', keys: ['Enter'] },
  { id: 'cutSide', label: 'Pick the other part of the loop', group: '2D artwork view', context: 'cut', keys: ['O'] },

  { id: 'listDown', label: 'Next row', group: 'Object list', context: 'list', keys: ['ArrowDown'], fixed: true },
  { id: 'listUp', label: 'Previous row', group: 'Object list', context: 'list', keys: ['ArrowUp'], fixed: true },
  { id: 'listFirst', label: 'First row', group: 'Object list', context: 'list', keys: ['Home'], fixed: true },
  { id: 'listLast', label: 'Last row', group: 'Object list', context: 'list', keys: ['End'], fixed: true },
  { id: 'rename', label: 'Rename', group: 'Object list', context: 'list', keys: ['F2'], fixed: true },
  { id: 'listFit', label: 'Zoom to the object', group: 'Object list', context: 'list', keys: ['Enter'], fixed: true },
  { id: 'listMenu', label: 'Open the menu', group: 'Object list', context: 'list', keys: ['Shift+F10', 'ContextMenu'], fixed: true },

  { id: 'sketchChange', label: 'Change', group: 'Drawing a shape', context: 'sketch', keys: ['V'] },
  { id: 'sketchLine', label: 'Line', group: 'Drawing a shape', context: 'sketch', keys: ['L'] },
  { id: 'sketchPencil', label: 'Pencil: draw by hand', group: 'Drawing a shape', context: 'sketch', keys: ['P'] },
  { id: 'sketchBox', label: 'Box', group: 'Drawing a shape', context: 'sketch', keys: ['B'] },
  { id: 'sketchCircle', label: 'Circle', group: 'Drawing a shape', context: 'sketch', keys: ['O'] },
  { id: 'sketchCurve', label: 'Curve', group: 'Drawing a shape', context: 'sketch', keys: ['C'] },
  { id: 'sketchReady', label: 'Ready-made shapes', group: 'Drawing a shape', context: 'sketch', keys: ['R'] },
  { id: 'sketchNext', label: 'Go to the next line or corner (Shift: the one before)', group: 'Drawing a shape', context: 'sketch', keys: ['N'] },
  { id: 'sketchAdd', label: 'Choose one more', group: 'Drawing a shape', context: 'sketch', keys: ['Plus'] },
  { id: 'sketchBend', label: 'Type how far the chosen line bends', group: 'Drawing a shape', context: 'sketch', keys: ['Shift+B'] },
  { id: 'sketchFit', label: 'Show all of the drawing', group: 'Drawing a shape', context: 'sketch', keys: ['F'] },
  { id: 'sketchPut', label: 'Put down a corner, choose what is under the cross, or type its size', group: 'Drawing a shape', context: 'sketch', keys: ['Enter'], fixed: true },
  { id: 'sketchLeft', label: 'Move the cross or what is chosen left (Shift: 10 steps)', group: 'Drawing a shape', context: 'sketch', keys: ['ArrowLeft'], fixed: true },
  { id: 'sketchRight', label: 'Move the cross or what is chosen right (Shift: 10 steps)', group: 'Drawing a shape', context: 'sketch', keys: ['ArrowRight'], fixed: true },
  { id: 'sketchUp', label: 'Move the cross or what is chosen up (Shift: 10 steps)', group: 'Drawing a shape', context: 'sketch', keys: ['ArrowUp'], fixed: true },
  { id: 'sketchDown', label: 'Move the cross or what is chosen down (Shift: 10 steps)', group: 'Drawing a shape', context: 'sketch', keys: ['ArrowDown'], fixed: true },
  { id: 'sketchCancel', label: 'End the line being drawn, then let go of what is chosen', group: 'Drawing a shape', context: 'sketch', keys: ['Escape'], fixed: true },
  { id: 'sketchDelete', label: 'Delete what is chosen in the drawing', group: 'Drawing a shape', context: 'sketch', keys: ['Delete', 'Backspace'], fixed: true },
  { id: 'modelFront', label: 'Look at the model from the front', group: '3D Splitter', context: 'model', keys: ['1'], fixed: true },
  { id: 'modelBack', label: 'Look at the model from the back', group: '3D Splitter', context: 'model', keys: ['2'], fixed: true },
  { id: 'modelLeft', label: 'Look at the model from the left', group: '3D Splitter', context: 'model', keys: ['3'], fixed: true },
  { id: 'modelRight', label: 'Look at the model from the right', group: '3D Splitter', context: 'model', keys: ['4'], fixed: true },
  { id: 'modelTop', label: 'Look at the model from the top', group: '3D Splitter', context: 'model', keys: ['5'], fixed: true },
  { id: 'modelBottom', label: 'Look at the model from the bottom', group: '3D Splitter', context: 'model', keys: ['6'], fixed: true },
  { id: 'modelBehind', label: 'Hold to look behind what is in the way, while dots are put', group: '3D Splitter', context: 'model', keys: ['B'], fixed: true },
  { id: 'importUndo', label: 'Undo the last area edit', group: 'Pages and fields', context: 'import', keys: ['Ctrl+Z'], fixed: true },
  { id: 'fieldUp', label: 'Increase the value (Shift: 10 steps)', group: 'Pages and fields', context: 'field', keys: ['ArrowUp'], fixed: true },
  { id: 'fieldDown', label: 'Decrease the value (Shift: 10 steps)', group: 'Pages and fields', context: 'field', keys: ['ArrowDown'], fixed: true },
  { id: 'fieldApply', label: 'Apply the typed value', group: 'Pages and fields', context: 'field', keys: ['Enter'], fixed: true },
  { id: 'fieldRevert', label: 'Put the old value back', group: 'Pages and fields', context: 'field', keys: ['Escape'], fixed: true },
]);

export type ActionId = (typeof SHORTCUTS)[number]['id'];
/** The actions that apply everywhere; `ui/shortcuts.ts` must run every one of them. */
export type AppActionId = Extract<(typeof SHORTCUTS)[number], { context: 'app' }>['id'];

const BY_ID = new Map<string, ShortcutAction>(SHORTCUTS.map((a) => [a.id, a]));
export const actionOf = (id: ActionId): ShortcutAction => BY_ID.get(id)!;
export const isActionId = (id: string): id is ActionId => BY_ID.has(id);

/** Mouse gestures: shown in the shortcuts panel, not keys and not changeable. */
export const GESTURES: readonly { keys: string; label: string }[] = [
  { keys: 'Right-drag', label: 'Orbit the 3D view' },
  { keys: 'Middle-drag', label: 'Pan' },
  { keys: 'Scroll', label: 'Zoom at the cursor' },
  { keys: 'Click / Shift+Click', label: 'Select / add to the selection' },
  { keys: 'Click in the Add panel', label: 'Pick a shape up; click to put it down (Shift: several, Alt: no snapping, Esc: cancel)' },
  { keys: 'H / B while carrying', label: 'Keep the present surface / go to the surface behind it' },
  { keys: 'Drag on empty space', label: 'Box select' },
  { keys: '2D view: drag', label: 'Move pieces; corner handles resize, the round handle rotates (Shift: 15° steps)' },
  { keys: 'Alt while dragging', label: 'No snapping (2D, 3D and sketches)' },
  { keys: '2D view: right-drag', label: 'Pan' },
  { keys: 'Drawing with fingers', label: 'One finger draws and drags; two fingers slide and zoom' },
  { keys: 'Number fields', label: 'Type arithmetic such as 65/2 or 20+0.5' },
];

// ---- chords

/** What a chord is read from: a DOM or React keyboard event. */
export interface KeyLike { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }

const isLetter = (k: string) => k.length === 1 && k.toLowerCase() !== k.toUpperCase();

/** The key part of a chord, or null for modifiers, dead keys and input-method keys. */
export function baseKey(key: string): string | null {
  if (!key || ['Control', 'Shift', 'Alt', 'AltGraph', 'Meta', 'OS', 'CapsLock', 'NumLock', 'ScrollLock', 'Fn', 'Dead', 'Process', 'Unidentified', 'Compose'].includes(key)) return null;
  if (key === ' ') return 'Space';
  if (key === '+') return 'Plus';
  return isLetter(key) ? key.toUpperCase() : key;
}

/** The chord an event stands for, or null while only modifiers are down. */
export function chordOf(e: KeyLike): string | null {
  const k = baseKey(e.key);
  if (!k) return null;
  const shifted = e.shiftKey && (k.length > 1 && k !== 'Plus' || isLetter(k));
  return `${e.ctrlKey || e.metaKey ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${shifted ? 'Shift+' : ''}${k}`;
}

/** The event fields a chord stands for. */
export function eventOf(chord: string): KeyLike {
  const parts = chord.split('+');
  const k = parts.pop()!;
  const key = k === 'Space' ? ' ' : k === 'Plus' ? '+' : isLetter(k) && !parts.includes('Shift') ? k.toLowerCase() : k;
  return { key, ctrlKey: parts.includes('Ctrl'), metaKey: false, altKey: parts.includes('Alt'), shiftKey: parts.includes('Shift') };
}

const KEY_LABELS: Record<string, string> = {
  Delete: 'Del', Escape: 'Esc', ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down',
  PageUp: 'Page Up', PageDown: 'Page Down', ContextMenu: 'Menu', Plus: '+',
};

/** A chord as shown to the user: `Ctrl+D`, `Del`, `Page Up`. */
export function chordLabel(chord: string): string {
  const parts = chord.split('+');
  const k = parts.pop()!;
  return [...parts, KEY_LABELS[k] ?? k].join('+');
}

/** Why a chord cannot be given to an action; null when it can. */
export function refuseChord(id: ActionId, chord: string): string | null {
  const k = chord.split('+').pop()!;
  if (k === 'Escape') return 'Esc always cancels, so it cannot be used here.';
  if (k === 'Tab') return 'Tab moves between controls, so it cannot be used here.';
  if (k === 'Space' || (k === 'Enter' && actionOf(id).context !== 'cut')) return `${chordLabel(k)} presses the focused button, so it cannot be used here.`;
  return null;
}

// ---- bindings

/** Keys the user changed, by action. An empty list means the action has no key. */
export type KeyOverrides = Partial<Record<ActionId, readonly string[]>>;

export function keysFor(o: KeyOverrides, id: ActionId): readonly string[] {
  return o[id] ?? actionOf(id).keys;
}

/** The action in the same context that already uses a chord, other than `id` itself. */
export function conflictOf(o: KeyOverrides, id: ActionId, chord: string): ActionId | null {
  const { context } = actionOf(id);
  return SHORTCUTS.find((a) => a.id !== id && a.context === context && keysFor(o, a.id).includes(chord))?.id ?? null;
}

/** Actions in other places that take the same chord there first (or instead). Not a conflict. */
export function alsoUsedBy(o: KeyOverrides, id: ActionId, chord: string): ActionId[] {
  const { context } = actionOf(id);
  return SHORTCUTS.filter((a) => a.context !== context && (a.context === 'app' || context === 'app') && keysFor(o, a.id).includes(chord)).map((a) => a.id);
}

/**
 * Give an action one key instead of its present keys. An action of the same context that had the
 * key loses it, so one press never means two things. Returns the same object when a fixed action
 * would be changed or lose its key.
 */
export function rebind(o: KeyOverrides, id: ActionId, chord: string | null): KeyOverrides {
  if (actionOf(id).fixed) return o;
  const taken = chord ? conflictOf(o, id, chord) : null;
  if (taken && actionOf(taken).fixed) return o;
  const next: KeyOverrides = { ...o, [id]: chord ? [chord] : [] };
  if (taken) next[taken] = keysFor(o, taken).filter((c) => c !== chord);
  return tidy(next);
}

/**
 * Put an action's default keys back. Another action that was given one of them loses it.
 */
export function resetKeys(o: KeyOverrides, id: ActionId): KeyOverrides {
  const next: KeyOverrides = { ...o };
  delete next[id];
  for (const chord of actionOf(id).keys) {
    const taken = conflictOf(next, id, chord);
    if (taken) next[taken] = keysFor(next, taken).filter((c) => c !== chord);
  }
  return tidy(next);
}

/** Drop entries that say the same as the default. */
function tidy(o: KeyOverrides): KeyOverrides {
  const out: KeyOverrides = {};
  for (const [id, keys] of Object.entries(o) as [ActionId, readonly string[]][]) {
    const d = actionOf(id).keys;
    if (keys.length !== d.length || keys.some((k, i) => k !== d[i])) out[id] = keys;
  }
  return out;
}

export interface Resolved {
  id: ActionId;
  /** Shift was held on top of the chord (ten grid steps instead of one). */
  shift: boolean;
}

/**
 * The action a key press means in the given contexts, earlier contexts first. A press with Shift
 * that has no meaning of its own counts as the key without Shift, so Shift+arrow still moves.
 */
export function resolveKey(o: KeyOverrides, e: KeyLike, contexts: readonly ShortcutContext[]): Resolved | null {
  const chord = chordOf(e);
  if (!chord) return null;
  const find = (c: string) => {
    for (const ctx of contexts) for (const a of SHORTCUTS) if (a.context === ctx && keysFor(o, a.id).includes(c)) return a.id;
    return null;
  };
  const exact = find(chord);
  if (exact) return { id: exact, shift: false };
  if (!chord.includes('Shift+')) return null;
  const plain = find(chord.replace('Shift+', ''));
  return plain ? { id: plain, shift: true } : null;
}

/** Read stored keys; unknown actions, fixed actions and broken entries are ignored. */
export function parseOverrides(raw: string | null | undefined): KeyOverrides {
  if (!raw) return {};
  try {
    const p = JSON.parse(raw) as unknown;
    if (!p || typeof p !== 'object' || Array.isArray(p)) return {};
    let out: KeyOverrides = {};
    for (const [id, keys] of Object.entries(p)) {
      if (!isActionId(id) || actionOf(id).fixed || !Array.isArray(keys)) continue;
      out[id] = [...new Set(keys.filter((k): k is string => typeof k === 'string' && k !== '' && chordOf(eventOf(k)) === k && !refuseChord(id, k)))];
    }
    // A later version may give a default key to another action: the user's own key keeps it.
    for (const id of Object.keys(out) as ActionId[]) {
      for (const chord of out[id]!) {
        for (let taken = conflictOf(out, id, chord); taken; taken = conflictOf(out, id, chord)) {
          const keep = actionOf(taken).fixed ? id : taken;
          out = { ...out, [keep]: keysFor(out, keep).filter((c) => c !== chord) };
          if (keep === id) break;
        }
      }
    }
    return tidy(out);
  } catch {
    return {};
  }
}
