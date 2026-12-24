/**
 * All settings of this browser to a file and back (W-20b).
 *
 * Adapted from github.com/henmedia/layerling at commit 84ab646b, apps/web/src/lib/settingsFile.ts
 * and apps/web/src/lib/applySettingsFile.ts.
 * Copyright (C) 2026 layerling contributors and SketchForge contributors, AGPL-3.0-only.
 * Changed for Charm Studio: kept the envelope (format name, version, size limit, byte order mark),
 * reading only the parts a file has, and adding named layouts to the ones already here. The
 * settings are Charm Studio's own, read by their own parsers; a broken value keeps the value in use
 * instead of going back to a default; a refused file says why; the open design is never touched.
 *
 * Never in the file: designs, shapes and pictures, saved printers and filaments, file names or
 * folders, what the app learned from use, and the pairing of an assistant. The grid belongs to each design, so it is not here.
 */
import { DETAIL_ITEMS, type DetailFlags } from '@charm-studio/render';
import { setDetail } from './actions';
import { useApp } from './app';
import { replaceKeys, useKeyBindings } from './keyBindings';
import { addLayouts, parseLayouts, useLayouts, type SavedLayout } from './layouts';
import { parseRibbon, setRibbon, useRibbon, type RibbonPrefs } from './ribbon';
import { parseOverrides, type ActionId, type KeyOverrides } from './shortcutRegistry';
import { parsePrefs, setPrefs, useWorkspace, type WorkspacePrefs } from './workspace';

export const SETTINGS_FILE_FORMAT = 'charm-studio-settings';
export const SETTINGS_FILE_VERSION = 1;
/** A settings file is a few kilobytes; one far beyond that is something else. */
export const SETTINGS_FILE_MAX_BYTES = 1_000_000;

/** What a file can hold. Every part is optional: a file without one leaves that part as it is. */
export interface SettingsParts {
  workspace?: Partial<WorkspacePrefs>;
  detail?: Partial<DetailFlags>;
  keys?: KeyOverrides;
  toolbar?: Pick<RibbonPrefs, 'order' | 'hidden' | 'names'>;
  layouts?: SavedLayout[];
}

/** The preferences that are remembered; the rest of the workspace state is about the open design. */
const WORKSPACE_KEYS = Object.keys(parsePrefs(null)) as (keyof WorkspacePrefs)[];

export const settingsFileName = (now: Date): string => `charm-studio-settings-${now.toISOString().slice(0, 10)}.json`;

/** The settings in use now, as the text of a file. */
export function settingsFileText(now: Date): string {
  const all = useWorkspace.getState();
  const { order, hidden, names } = useRibbon.getState();
  const file = {
    format: SETTINGS_FILE_FORMAT,
    version: SETTINGS_FILE_VERSION,
    savedAt: now.toISOString(),
    workspace: Object.fromEntries(WORKSPACE_KEYS.map((k) => [k, all[k]])),
    detail: useApp.getState().detail,
    keys: useKeyBindings.getState().overrides,
    toolbar: { order, hidden, names },
    layouts: useLayouts.getState().saved,
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}

type Fields = Record<string, unknown>;
const fields = (x: unknown): Fields | null => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Fields) : null);

/** The values that the workspace would store itself; numbers are brought into range. */
function readWorkspace(x: Fields): Partial<WorkspacePrefs> {
  const out: Fields = {};
  const good = (given: unknown, read: unknown) => (typeof given === 'number' ? typeof read === 'number' : given === read);
  for (const k of WORKSPACE_KEYS) {
    if (!Object.hasOwn(x, k)) continue;
    const read = parsePrefs(JSON.stringify({ [k]: x[k] }))[k];
    const inner = fields(x[k]);
    if (k !== 'snap') {
      if (good(x[k], read)) out[k] = read;
    } else if (inner) {
      const kept = Object.entries(read).filter(([s, v]) => Object.hasOwn(inner, s) && good(inner[s], v));
      if (kept.length) out.snap = { ...useWorkspace.getState().snap, ...Object.fromEntries(kept) };
    }
  }
  return out as Partial<WorkspacePrefs>;
}

/** The user's keys. An action whose keys are all broken is left out; [] means "no key" and stays. */
function readKeys(x: Fields): KeyOverrides | null {
  const usable = Object.entries(x).filter(([id, v]) => Array.isArray(v) && (!v.length || parseOverrides(JSON.stringify({ [id]: v }))[id as ActionId]?.length !== 0));
  const keys = parseOverrides(JSON.stringify(Object.fromEntries(usable)));
  // No entries at all means "the keys of the app"; only broken ones say nothing.
  return !Object.keys(x).length || Object.keys(keys).length ? keys : null;
}

export type SettingsFileResult = { ok: true; parts: SettingsParts } | { ok: false; problem: string };

/** Read a file. Unknown parts and broken values are left out; a file that is not ours is refused. */
export function parseSettingsFile(text: string): SettingsFileResult {
  const no = (problem: string): SettingsFileResult => ({ ok: false, problem });
  const other = 'This is not a Charm Studio settings file. Nothing was changed.';
  if (text.length > SETTINGS_FILE_MAX_BYTES) return no(other);
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return no(other);
  }
  const file = fields(raw);
  if (file?.format !== SETTINGS_FILE_FORMAT || typeof file.version !== 'number' || file.version < 1) return no(other);
  if (file.version > SETTINGS_FILE_VERSION) return no('This file is from a newer version of Charm Studio. Update the app first. Nothing was changed.');

  const parts: SettingsParts = {};
  const workspace = readWorkspace(fields(file.workspace) ?? {});
  if (Object.keys(workspace).length) parts.workspace = workspace;

  const shown = fields(file.detail) ?? {};
  const detail: Partial<DetailFlags> = {};
  for (const { key } of DETAIL_ITEMS) {
    const on = Object.hasOwn(shown, key) ? shown[key] : undefined;
    if (typeof on === 'boolean') detail[key] = on;
  }
  if (Object.keys(detail).length) parts.detail = detail;

  const given = fields(file.keys);
  const keys = given && readKeys(given);
  if (keys) parts.keys = keys;

  const toolbar = fields(file.toolbar);
  if (toolbar && Array.isArray(toolbar.order)) {
    const read = parseRibbon(JSON.stringify(toolbar));
    parts.toolbar = { order: read.order, hidden: Array.isArray(toolbar.hidden) ? read.hidden : useRibbon.getState().hidden, names: typeof toolbar.names === 'boolean' ? toolbar.names : useRibbon.getState().names };
  }
  const layouts = parseLayouts(JSON.stringify(file.layouts ?? null));
  if (layouts.length) parts.layouts = layouts;

  return Object.keys(parts).length ? { ok: true, parts } : no('There are no settings in this file that the app can use. Nothing was changed.');
}

/** Use what a file holds, at once. The open design does not change. */
export function applySettings(parts: SettingsParts): void {
  if (parts.workspace) setPrefs(parts.workspace);
  if (parts.detail) setDetail({ ...useApp.getState().detail, ...parts.detail });
  if (parts.keys) replaceKeys(parts.keys);
  if (parts.toolbar) setRibbon(parts.toolbar);
  if (parts.layouts) addLayouts(parts.layouts);
}
