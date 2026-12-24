import { FloatingChat } from './ai/FloatingChat';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { commands } from '@charm-studio/document';
import { docStore, initialRevision, kernel, storage, toast, useApp } from './state/app';
import * as A from './state/actions';
import { useCarry } from './state/carry';
import { leaveTabs, restoreTabs, rowWithDrawing, savedTabs } from './state/tabs';
import { startSharing } from './state/sharedDesigns';
import { useAppTab, useSimple } from './state/uiMode';
import { useSplitStart, useWelcome, Welcome, welcomeReady } from './ui/Welcome';
import { DocTabs } from './ui/DocTabs';
import { backToList } from './ui/openPanel';
import { SplitStart } from './ui/SplitStart';
import { FitTestDialog } from './split/FitTestDialog';
import { ModelSplit } from './split/ModelSplit';
import { modelInView, useModel } from './split/model';
import { PrintTab } from './print/PrintTab';
import { InventoryTab } from './inventory/InventoryTab';
import { ToolPanel } from './ui/ToolPanel';
import { SketchStart } from './ui/SketchStart';
import { ToolRail, Toolbar } from './ui/Toolbar';
import { Library } from './ui/Library';
import { CookiePanel } from './ui/CookiePanel';
import { PartsWindow } from './ui/PartsWindow';
import { Inspector } from './ui/Inspector';
import { Divider, Workspace } from './ui/Workspace';
import { FlowBar } from './ui/FlowBar';
import { ContextMenu } from './ui/ContextMenu';
import { openImport, usePage } from './state/pages';
import { setPrefs, useWorkspace } from './state/workspace';
import { useTheme } from './ui/theme';
import { StatusBar } from './ui/StatusBar';
import { RecoveryDialog, Toasts } from './ui/Overlays';
import { useShortcuts } from './ui/shortcuts';
import { SettingsDialog } from './ui/SettingsDialog';
import { ShortcutsPanel } from './ui/ShortcutsPanel';
import { ImportArtworkDialog } from './ui/ImportArtwork';
import { TextEditorDialog } from './ui/TextEditor';
import { HandlesStart } from './ui/HandlesStart';
import { MoreSizesPage } from './ui/MoreSizes';
import { OpenShapes } from './ui/OpenShapes';
import { MyDesignsPage } from './ui/MyDesigns';
import { ShapeNameDialog } from './ui/MyShapes';
import { PrintingDialog } from './ui/PrintingDialog';
import { ExportDialog } from './ui/ExportDialog';
import { SketchDialog } from './sketch/SketchDialog';
import { MeasurePanel } from './ui/MeasurePanel';
import { CookieStudio } from './ui/CookieStudio';
import { keepFocus } from './ui/keepFocus';
import * as P from './printing/printing';
import { LearnPanel } from './lessons/LearnPanel';
import { LessonCard } from './lessons/LessonCard';
import { Phone, ToPhone, usePhone } from './phone/Phone';

// Button-based radio groups need the same arrow keys as native radio inputs.
// Handle these before a dialog or a modelling shortcut can consume the key.
function radioKeys(e: React.KeyboardEvent) {
  if (!(e.target instanceof HTMLButtonElement) || e.target.role !== 'radio' || e.altKey || e.ctrlKey || e.metaKey) return;
  const group = e.target.closest('[role="radiogroup"]');
  if (!group || group.closest('.page-open .view-switch')) return;
  const direction = ['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : ['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : 0;
  if (!direction) return;
  const choices = [...group.querySelectorAll<HTMLButtonElement>('button[role="radio"]:enabled')].filter(b => b.getClientRects().length);
  const index = choices.indexOf(e.target);
  if (index < 0) return;
  e.preventDefault();
  e.stopPropagation();
  const next = choices[(index + direction + choices.length) % choices.length]!;
  next.focus();
  next.click();
}

export function App() {
  useShortcuts();
  useTheme();
  useEffect(keepFocus, []);
  useEffect(startSharing, []);
  // The workspace behind an open page is inert: no pointer, no Tab stop, hidden from screen readers.
  const opened = usePage(), page = opened !== null;
  const tab = useAppTab();
  const cookie = tab === 'cookie', editor = tab === 'editor', splitter = tab === 'splitter', sketch = tab === 'sketch', handles = tab === 'handles', print = tab === 'print', inventory = tab === 'inventory', beside = print || inventory;
  // Properties slide out beside the parts list when something is chosen. Only the 3D Editor can keep them closed.
  const propsPref = useWorkspace((s) => s.rightOpen), chosen = useApp((s) => s.selection.some((id) => s.project.nodes[id]));
  const simple = useSimple(), propsOpen = chosen && (propsPref || !editor);
  const flowPref = useWorkspace((s) => s.flowOpen);
  const flowOpen = opened !== 'draw' && (cookie || (flowPref && editor));
  const addOpen = useWorkspace((s) => s.addOpen), docked = useWorkspace((s) => s.addPinned) && addOpen && editor;
  const carried = useCarry((s) => s.item !== null);
  const welcome = useWelcome();
  // Opening a start page unmounts Welcome, so dialogFocus loses its original button.
  const startButton = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (page || !startButton.current) return;
    if (welcome && document.activeElement === document.body) {
      document.querySelector<HTMLElement>(`[data-testid="welcome"] [data-testid="${CSS.escape(startButton.current)}"]`)?.focus();
    }
    startButton.current = null;
  }, [page, welcome]);
  // A 3D model in view covers the design, also its start page.
  const model = useModel(modelInView) && splitter;
  const splitStart = useSplitStart() && !model;
  const start = (welcome && cookie) || splitStart || model;
  const leftWidth = useWorkspace((s) => s.leftWidth);
  const rightWidth = useWorkspace((s) => s.rightWidth);
  const railWidth = editor || sketch ? 160 : 56;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // beginSession is idempotent (React StrictMode runs effects twice in development).
        const recovery = await storage.beginSession();
        if (cancelled) return;
        // This tab's own snapshot (a reload) always comes back, even when another tab's crashed
        // snapshot is offered for recovery: otherwise declining the offer would leave this tab
        // empty and its next autosave would drop its own design.
        const last = await storage.loadAutosave();
        // The other tabs: those of this window before a reload, or of the window whose design is reopened.
        const mine = savedTabs(storage.sessionId), before = last ? savedTabs(last.sessionId) : null;
        const more = !!mine && (mine.tabs.length > 1 || mine.tabs.some((t) => t.draw));
        if (cancelled) return;
        const own = last && last.sessionId === storage.sessionId && last.project.rootIds.length > 0 ? last : null;
        if (own && docStore.revision === initialRevision) {
          A.restoreSnapshot(own.project, own.kept);
          void A.fitWhenReady();
        }
        if (recovery && recovery.project.rootIds.length > 0) {
          // Read now: this window writes its own row over it.
          savedTabs(recovery.sessionId);
          useApp.setState({ recovery });
        } else if (!own && !more) {
          // Reopen the last autosaved project of a closed tab, like a desktop app.
          // Never replace work the user started while storage was loading.
          if (!last || last.project.rootIds.length === 0 || docStore.revision !== initialRevision) return void (await restoreTabs(await rowWithDrawing()));
          // A closed tab's snapshot is copied into this tab before its original is removed.
          if (last.sessionId !== storage.sessionId && !(await storage.adopt(last))) {
            toast('Your last design is open again. An earlier copy of it was kept too.', 'info', 7000);
          }
          if (docStore.revision !== initialRevision) return void (await restoreTabs(null));
          A.restoreSnapshot(last.project, last.kept);
          await restoreTabs(before);
          await A.fitWhenReady();
          return;
        }
        await restoreTabs(mine);
      } catch (e) {
        void restoreTabs(null);
        toast(`Local storage unavailable: ${e instanceof Error ? e.message : String(e)}. Autosave is disabled.`, 'warning', 8000);
      } finally {
        if (!cancelled) welcomeReady();
      }
    })();
    const onHide = () => { leaveTabs(); storage.endSession(docStore.project); };
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) void storage.resume();
    };
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', onShow);
    return () => {
      cancelled = true;
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('pageshow', onShow);
    };
  }, []);

  useEffect(() => {
    // Test and benchmark hooks. They expose read-only state and actions; no secrets.
    Object.assign((window.__charmStudio ??= {}), { docStore, kernel, actions: A, useApp, commands, storage, printing: P, pages: { openImport } });
  }, []);

  const layout = usePhone();
  if (layout.phone) return <Phone computer={() => layout.choose('computer')} />;

  return (
    <div
      onKeyDownCapture={radioKeys}
      onClickCapture={(e) => {
        if (e.target instanceof Element && welcome) {
          startButton.current = e.target.closest<HTMLElement>('.welcome button')?.dataset['testid'] ?? null;
        }
      }}
      className={`app tab-${tab}${cookie ? ' simple' : ''}${page ? ' page-open' : ''}${docked ? ' add-docked' : ''}${propsOpen && !simple ? '' : ' right-closed'}${flowOpen ? '' : ' flow-closed'}`}
      style={{ '--left-w': `${leftWidth}px`, '--right-w': `${rightWidth}px`, '--rail-w': `max(${railWidth}px, var(--fs-xs) * ${editor || sketch ? 11.6 : 4.6})` } as React.CSSProperties}
    >
      <Toolbar />
      {!beside && <DocTabs />}
      {flowOpen && <FlowBar />}
      <div className="behind-page" inert={page || start || sketch || handles || beside}>
      {editor || sketch ? <ToolPanel /> : <ToolRail />}
      {addOpen && !splitter && (
        <aside className={`sidebar sidebar-left${carried ? ' aside' : ''}`}>
          <Library />
          <Divider pref="leftWidth" className="edge-right" label="Resize the Add panel" testId="left-divider" onDrag={(x) => setPrefs({ leftWidth: x - railWidth })} />
        </aside>
      )}
      <main className="center">
        <Workspace>{welcome && editor && <Welcome />}</Workspace>
      </main>
      {!simple && propsOpen && !model && !beside && (
        <aside className="sidebar props-window" aria-label="Properties" onKeyDown={backToList}>
          <Divider pref="rightWidth" className="edge-left" label="Resize the properties" testId="right-divider" onDrag={(x) => setPrefs({ rightWidth: document.querySelector('.props-window')!.getBoundingClientRect().right - x })} />
          <div className="props"><Inspector /></div>
        </aside>
      )}
      {simple ? !model && !beside && <CookiePanel /> : <PartsWindow />}
      </div>
      {welcome && cookie && <Welcome />}
      {splitStart && <SplitStart />}
      {model && <ModelSplit />}
      {print && <PrintTab inert={page} />}
      {inventory && <InventoryTab inert={page} />}
      {sketch && !page && <SketchStart />}
      {handles && !page && <HandlesStart />}
      <FloatingChat hidden={page || sketch || handles || beside} />
      <StatusBar />
      {layout.small && <ToPhone onPress={() => layout.choose('phone')} />}
      <Toasts />
      <ContextMenu />
      <ShortcutsPanel />
      <LearnPanel />
      <LessonCard />
      <CookieStudio />
      <ImportArtworkDialog />
      <TextEditorDialog />
      <MoreSizesPage />
      <MyDesignsPage />
      {editor && <OpenShapes />}
      <PrintingDialog />
      <ExportDialog />
      <SketchDialog />
      <MeasurePanel />
      <SettingsDialog />
      <FitTestDialog />
      <ShapeNameDialog />
      <RecoveryDialog />
    </div>
  );
}
