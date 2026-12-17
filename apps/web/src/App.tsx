import { useEffect, useRef } from 'react';
import { commands } from '@charm-studio/document';
import { docStore, initialRevision, kernel, storage, toast, useApp } from './state/app';
import * as A from './state/actions';
import { useCarry } from './state/carry';
import { leaveTabs, restoreTabs, savedTabs } from './state/tabs';
import { useAppTab } from './state/uiMode';
import { useSplitStart, useWelcome, Welcome, welcomeReady } from './ui/Welcome';
import { DocTabs } from './ui/DocTabs';
import { backToList } from './ui/openPanel';
import { SplitStart } from './ui/SplitStart';
import { ModelSplit } from './split/ModelSplit';
import { modelInView, useModel } from './split/model';
import { ToolPanel } from './ui/ToolPanel';
import { SketchStart } from './ui/SketchStart';
import { ToolRail, Toolbar } from './ui/Toolbar';
import { Library } from './ui/Library';
import { SceneTree } from './ui/SceneTree';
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
import { MyDesignsPage } from './ui/MyDesigns';
import { PrintingDialog } from './ui/PrintingDialog';
import { ExportDialog } from './ui/ExportDialog';
import { SketchDialog } from './sketch/SketchDialog';
import { MeasurePanel } from './ui/MeasurePanel';
import { CookieStudio } from './ui/CookieStudio';
import * as P from './printing/printing';

export function App() {
  useShortcuts();
  useTheme();
  // The workspace behind an open page is inert: no pointer, no Tab stop, hidden from screen readers.
  const page = usePage() !== null;
  const tab = useAppTab();
  const cookie = tab === 'cookie', editor = tab === 'editor', splitter = tab === 'splitter', sketch = tab === 'sketch', handles = tab === 'handles';
  // Cookie Cutter and 3D Splitter have no buttons to bring a hidden panel back, so all of them show there.
  const listPref = useWorkspace((s) => s.leftOpen), propsPref = useWorkspace((s) => s.rightOpen);
  const listOpen = listPref || !editor, propsOpen = propsPref || !editor;
  const flowPref = useWorkspace((s) => s.flowOpen);
  const flowOpen = cookie || (flowPref && editor);
  const addOpen = useWorkspace((s) => s.addOpen), docked = useWorkspace((s) => s.addPinned) && addOpen && editor;
  const carried = useCarry((s) => s.item !== null);
  const welcome = useWelcome();
  // A 3D model in view covers the design, also its start page.
  const model = useModel(modelInView) && splitter;
  const splitStart = useSplitStart() && !model;
  const start = (welcome && cookie) || splitStart || model;
  const leftWidth = useWorkspace((s) => s.leftWidth);
  const rightWidth = useWorkspace((s) => s.rightWidth);
  const listShare = useWorkspace((s) => s.listShare);
  const column = useRef<HTMLElement>(null);
  const railWidth = editor || sketch ? 168 : 76;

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
        const more = !!mine && mine.tabs.length > 1;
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
          if (!last || last.project.rootIds.length === 0 || docStore.revision !== initialRevision) return void (await restoreTabs(null));
          // A closed tab's snapshot is copied into this tab before its original is removed.
          if (last.sessionId !== storage.sessionId && !(await storage.adopt(last))) {
            toast('Reopened your last design; its original snapshot was kept because it could not be moved into this tab.', 'warning', 7000);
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

  return (
    <div
      className={`app tab-${tab}${cookie ? ' simple' : ''}${page ? ' page-open' : ''}${docked ? ' add-docked' : ''}${listOpen || propsOpen ? '' : ' right-closed'}${flowOpen ? '' : ' flow-closed'}`}
      style={{ '--left-w': `${leftWidth}px`, '--right-w': `${rightWidth}px`, '--rail-w': `${railWidth}px` } as React.CSSProperties}
    >
      <Toolbar />
      <DocTabs />
      {flowOpen && <FlowBar />}
      <div className="behind-page" inert={page || start || sketch || handles}>
      {editor || sketch ? <ToolPanel /> : <ToolRail />}
      {addOpen && !splitter && (
        <aside className={`sidebar sidebar-left${carried ? ' aside' : ''}`}>
          <Library />
          <Divider className="edge-right" label="Resize the Add panel" testId="left-divider" onDrag={(x) => setPrefs({ leftWidth: x - railWidth })} />
        </aside>
      )}
      <main className="center">
        <Workspace>{welcome && editor && <Welcome />}</Workspace>
      </main>
      {(listOpen || propsOpen) && (
        <aside className={`sidebar sidebar-right${listShare && listOpen && propsOpen ? ' shared' : ''}${propsOpen ? '' : ' list-only'}`} ref={column} style={{ '--list': `${listShare * 100}%` } as React.CSSProperties} onKeyDown={(e) => { if (e.target instanceof Element && e.target.closest('.props')) backToList(e); }}>
          <Divider className="edge-left" label="Resize the right side" testId="right-divider" onDrag={(x) => setPrefs({ rightWidth: window.innerWidth - x })} />
          {listOpen && <SceneTree />}
          {listOpen && propsOpen && <Divider row className="between" label="Give the list or the properties more room. Double-click: automatic" testId="list-divider" onReset={() => setPrefs({ listShare: 0 })} onDrag={(_, y) => {
            const r = column.current!.getBoundingClientRect();
            setPrefs({ listShare: (y - r.top) / r.height });
          }} />}
          {propsOpen && <div className="props"><Inspector /></div>}
        </aside>
      )}
      </div>
      {welcome && cookie && <Welcome />}
      {splitStart && <SplitStart />}
      {model && <ModelSplit />}
      {sketch && !page && <SketchStart />}
      {handles && !page && <HandlesStart />}
      <StatusBar />
      <Toasts />
      <ContextMenu />
      <ShortcutsPanel />
      <CookieStudio />
      <ImportArtworkDialog />
      <TextEditorDialog />
      <MoreSizesPage />
      <MyDesignsPage />
      <PrintingDialog />
      <ExportDialog />
      <SketchDialog />
      <MeasurePanel />
      <SettingsDialog />
      <RecoveryDialog />
    </div>
  );
}
