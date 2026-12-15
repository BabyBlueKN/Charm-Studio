/** The user's own shortcut keys (W-12), kept in this browser. The defaults are in `shortcutRegistry.ts`. */
import { create } from 'zustand';
import { chordLabel, keysFor, parseOverrides, rebind, resetKeys, type ActionId, type KeyOverrides } from './shortcutRegistry';

export const KEYS_STORAGE_KEY = 'charm-studio:shortcuts';

function stored(): KeyOverrides {
  try {
    return parseOverrides(globalThis.localStorage?.getItem(KEYS_STORAGE_KEY));
  } catch {
    return {};
  }
}

export const useKeyBindings = create<{ overrides: KeyOverrides }>(() => ({ overrides: stored() }));

function save(overrides: KeyOverrides): void {
  useKeyBindings.setState({ overrides });
  try {
    if (Object.keys(overrides).length) globalThis.localStorage?.setItem(KEYS_STORAGE_KEY, JSON.stringify(overrides));
    else globalThis.localStorage?.removeItem(KEYS_STORAGE_KEY);
  } catch {
    /* private mode: the keys last until the page closes */
  }
}

export const keyOverrides = (): KeyOverrides => useKeyBindings.getState().overrides;
/** Give an action a key (null: none), taking it from the action that had it. */
export const setKey = (id: ActionId, chord: string | null): void => save(rebind(keyOverrides(), id, chord));
export const resetKey = (id: ActionId): void => save(resetKeys(keyOverrides(), id));
export const resetAllKeys = (): void => save({});
/** Use these keys instead of the ones chosen here (a settings file). */
export const replaceKeys = (overrides: KeyOverrides): void => save(overrides);

const first = (o: KeyOverrides, id: ActionId): string | undefined => {
  const k = keysFor(o, id)[0];
  return k === undefined ? undefined : chordLabel(k);
};

/** The key to show beside an action now; undefined when it has none. For menus built on a click. */
export const keyLabel = (id: ActionId): string | undefined => first(keyOverrides(), id);

/** Key labels for tooltips, kept up to date: `key(id)` alone, `tip(text, id)` as "Move (M)". */
export function useKeyLabels(): { key: (id: ActionId) => string | undefined; tip: (text: string, id: ActionId) => string } {
  const o = useKeyBindings((s) => s.overrides);
  return {
    key: (id) => first(o, id),
    tip: (text, id) => {
      const k = first(o, id);
      return k ? `${text} (${k})` : text;
    },
  };
}
