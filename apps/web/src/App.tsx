import { useEffect } from 'react';
import { commands } from '@charm-studio/document';
import { docStore, initialRevision, kernel, storage, toast, useApp } from './state/app';
import * as A from './state/actions';
import { useAppTab } from './state/uiMode';
import { useWelcome, Welcome, welcomeReady } from './ui/Welcome';
import { Ribbon } from './ui/Ribbon';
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
  const simple = tab === 'cookie', editor = tab === 'editor', sketch = tab === 'sketch', handles = tab === 'handles';
  // The Cookie Cutter tab has no buttons to bring a hidden panel back, so all of them show there.
  const leftOpen = useWorkspace((s) => s.leftOpen) || simple;
  const flowOpen = (useWorkspace((s) => s.flowOpen) || simple) && !sketch && !handles;
  const rightOpen = useWorkspace((s) => s.rightOpen) || simple;
  const welcome = useWelcome();
  const leftWidth = useWorkspace((s) => s.leftWidth);
  const rightWidth = useWorkspace((s) => s.rightWidth);

  // The rail is wider when its buttons have words under them.
  const railWidth = simple ? 68 : 44;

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
        if (cancelled) return;
        const own = last && last.sessionId === storage.sessionId && last.project.rootIds.length > 0 ? last : null;
        if (own && docStore.revision === initialRevision) {
          A.restoreSnapshot(own.project, own.kept);
          void kernel.whenIdle().then(() => A.fitAll());
        }
        if (recovery && recovery.project.rootIds.length > 0) {
          useApp.setState({ recovery });
        } else if (!own) {
          // Reopen the last autosaved project of a closed tab, like a desktop app.
          // Never replace work the user started while storage was loading.
          if (!last || cancelled || last.project.rootIds.length === 0 || docStore.revision !== initialRevision) return;
          // A closed tab's snapshot is copied into this tab before its original is removed.
          if (last.sessionId !== storage.sessionId && !(await storage.adopt(last))) {
            toast('Reopened your last design; its original snapshot was kept because it could not be moved into this tab.', 'warning', 7000);
          }
          if (docStore.revision !== initialRevision) return;
          A.restoreSnapshot(last.project, last.kept);
          await kernel.whenIdle();
          A.fitAll();
        }
      } catch (e) {
        toast(`Local storage unavailable: ${e instanceof Error ? e.message : String(e)}. Autosave is disabled.`, 'warning', 8000);
      } finally {
        if (!cancelled) welcomeReady();
      }
    })();
    const onHide = () => storage.endSession(docStore.project);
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
      className={`app tab-${tab}${simple ? ' simple' : ''}${page ? ' page-open' : ''}${leftOpen ? '' : ' left-closed'}${rightOpen ? '' : ' right-closed'}${flowOpen ? '' : ' flow-closed'}`}
      style={{ '--left-w': `${leftWidth}px`, '--right-w': `${rightWidth}px`, '--rail-w': `${railWidth}px` } as React.CSSProperties}
    >
      <Toolbar />
      {flowOpen && <FlowBar />}
      <div className="behind-page" inert={page || (welcome && simple) || sketch || handles}>
      {editor && <Ribbon />}
      <ToolRail />
      {leftOpen && (
        <aside className="sidebar sidebar-left">
          <SceneTree />
          <Library />
          <Divider className="edge-right" label="Resize the left panel" testId="left-divider" onDrag={(x) => setPrefs({ leftWidth: x - railWidth })} />
        </aside>
      )}
      <main className="center">
        <Workspace>{welcome && editor && <Welcome />}</Workspace>
      </main>
      {rightOpen && (
        <aside className="sidebar sidebar-right">
          <Divider className="edge-left" label="Resize the properties panel" testId="right-divider" onDrag={(x) => setPrefs({ rightWidth: window.innerWidth - x })} />
          <Inspector />
        </aside>
      )}
      </div>
      {welcome && simple && <Welcome />}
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
