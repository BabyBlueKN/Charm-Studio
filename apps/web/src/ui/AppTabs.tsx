/** The workspaces at the top left (owner, 2026-12-16): Cookie Cutter and 3D Editor (with the splitting in it, W-82), each with its own row of open designs (`DocTabs`), the Inventory (W-71), and the Printers where there are some (W-85). Print is in both workspaces (`PrintPlace`). */
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { CameraView } from '@charm-studio/render';
import { leaveDrawing } from '../state/drawings';
import { closePages } from '../state/pages';
import { viewportRef } from '../state/app';
import { chosenFromEdit, chosenToEdit } from '../state/chosenParts';
import { isModel, tabOfModel, toEditor, toSplitter } from '../state/sharedModel';
import { enterWorkspace, goToPlace, ownWorkspace, showTab, useTabs } from '../state/tabs';
import { useJoined } from '../state/joined';
import { modelInView, showModel, viewOfModel } from '../split/model';
import { lookForPrinters, usePrinters } from '../printers/printers';
import { APP_TABS, editorPlace, inEditor, INVENTORY_TAB, isBeside, isJoined, PRINTERS_TAB, sameTab, useAppTab, useUiMode, useWorkspaceId, workspaceOf, type AppTab } from '../state/uiMode';

/** The design on screen is one of Cookie Cutter, and not one of the 3D Editor as well. */
const onlyCookie = (): boolean => { const { tabs, active } = useTabs.getState(), { spaces } = tabs.find((t) => t.key === active)!; return spaces.includes('cookie') && !spaces.includes('editor'); };

/** The model as it is on both sides now, with what is chosen and hidden: to the tile Edit, or from the design on screen to the others. */
export function bringModel(to: 'editor' | 'splitter', seen: CameraView | null): Promise<void> {
  const then = to === 'editor' ? chosenToEdit : chosenFromEdit();
  return (to === 'editor' ? toEditor : toSplitter)(seen).then(() => { if (useUiMode.getState().tab === to) then(); });
}
/**
 * The 3D model that is open, from a list or a tile. It and its design of the tile Edit are one thing to the person, so what shows is what was
 * done last in either: in Edit the design, in the other tiles the model, with the question when a split would have to be made again.
 */
export async function showOpenModel(): Promise<void> {
  const { tab } = useUiMode.getState(), pair = tabOfModel();
  if (pair === null || (tab === 'splitter' && modelInView())) {
    closePages();
    goToPlace('splitter');
    return showModel();
  }
  leaveDrawing();
  closePages();
  if (tab === 'editor') return bringModel('editor', null);
  await showTab(pair);
  if (useTabs.getState().active !== pair) return;
  goToPlace('splitter');
  if (isModel()) await bringModel('splitter', null);
}
/** Show a workspace, or a place inside one. An open page belongs to the workspace it was opened in. */
export function goToTab(tab: AppTab): void {
  const from = useUiMode.getState().tab;
  if (from === tab) return;
  // The print page shows what is in this workspace, and the inventory leads back to it: nothing is opened or put away.
  if (isBeside(tab)) {
    leaveDrawing();
    closePages();
    return goToPlace(tab);
  }
  // To another workspace the drawing page goes along with its tab; to another place it is closed.
  if (workspaceOf(from) === workspaceOf(tab)) leaveDrawing();
  closePages();
  const was = workspaceOf(from), space = workspaceOf(tab);
  // A 3D model goes along between the tile Edit and the others of the 3D Editor, with where one looks from.
  const along = was === 'splitter' && space === 'editor' && modelInView(), bring = was === 'editor' && space === 'splitter' && isModel();
  const seen = along ? viewOfModel.view?.cameraView() ?? null : bring ? viewportRef.current?.cameraView() ?? null : null;
  // With another design on screen, also in Cookie Cutter, it is still the model with what was done last in either: that can have been in its design.
  const pair = !bring && was !== 'splitter' && space !== was && space !== 'cookie' && modelInView() ? tabOfModel() : null;
  if (pair !== null && space === 'splitter') {
    goToPlace(tab);
    return void showTab(pair).then(() => { if (useTabs.getState().active === pair && useUiMode.getState().tab === tab && isModel()) void bringModel('splitter', null); });
  }
  goToPlace(tab);
  if (along || (pair !== null && useTabs.getState().last.editor === pair)) void bringModel('editor', seen);
  else if (bring) void bringModel('splitter', seen);
  // A design of exact shapes is in all tiles of the 3D Editor alike. Those of Cookie Cutter are in another only when that was asked for ("Show all tools", "Open in the …").
  else if (was !== space) (space !== 'cookie' && !onlyCookie() ? enterWorkspace : ownWorkspace)(space);
}

/** The workspaces have the keyboard: the next bar is another component, so its open one takes the focus over. */
let keepFocus = false;
const ALL_TABS = [...APP_TABS.filter((t) => t.id !== 'splitter'), INVENTORY_TAB, PRINTERS_TAB];
/** With one tab for all work: cookie cutters are in it too. */
const JOINED = ALL_TABS.filter((t) => t.id !== 'cookie').map((t) => (t.id === 'editor' ? { ...t, hint: 'Make cookie cutters, and build, split and print 3D models' } : t));
/** The tab 3D Editor leads back to the tile that was open, and from the inventory and the printers both lead back to their Print when that was open. */
function press(id: (typeof ALL_TABS)[number]['id']): void {
  const { tab, from, printing } = useUiMode.getState();
  goToTab(tab !== 'print' && isBeside(tab) && printing && (isJoined() || sameTab(id, from)) ? 'print' : id === 'editor' ? (isJoined() && workspaceOf(tab) === 'cookie' ? 'cookie' : editorPlace()) : id);
}

/** `few`: there is no room for the tabs beside the work; those that are not open are under More (`MoreMenu`). */
export function AppTabs({ few = false }: { few?: boolean }) {
  const joined = useJoined(), place = useAppTab(), workspace = useWorkspaceId(), space = place !== 'print' && isBeside(place) ? place : joined || inEditor(workspace) ? 'editor' : workspace;
  const host = useRef<HTMLDivElement>(null), printers = usePrinters((s) => s.added), every = (joined ? JOINED : ALL_TABS).filter((t) => t.id !== PRINTERS_TAB.id || printers);
  const all = few ? every.filter((t) => !isBeside(t.id) || t.id === space) : every;
  useEffect(() => { void lookForPrinters(); }, []);
  // There are none any more, or not for this person: back to where one was, but not to Print, which would ask for them again.
  useEffect(() => { if (place === 'printers' && !printers) goToTab(workspaceOf(place)); }, [place, printers]);
  useLayoutEffect(() => {
    if (keepFocus) host.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    keepFocus = false;
  }, [space]);
  return (
    <div className="app-tabs" role="tablist" aria-label="Workspaces" data-count={every.length} ref={host}
      onKeyDown={(e) => {
        const i = all.findIndex((t) => t.id === space), n = all.length;
        const to = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
        if (to < 0) return;
        // Arrow keys also nudge the selected object: here they only choose a workspace.
        e.preventDefault();
        e.stopPropagation();
        keepFocus = all[to]!.id !== space;
        press(all[to]!.id);
      }}>
      {all.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={space === t.id} tabIndex={space === t.id ? 0 : -1} className="app-tab" title={t.hint} data-testid={`tab-${t.id}`} onClick={() => { keepFocus = t.id !== space; if (t.id !== space || (t.id === 'editor' ? place !== 'print' : t.id === 'cookie')) press(t.id); }}>
          {t.label}
        </button>
      ))}
    </div>
  );
}
