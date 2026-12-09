import { useEffect } from 'react';
import { commands } from '@webcad/document';
import { docStore, kernel, storage, toast, useApp } from './state/app';
import * as A from './state/actions';
import { Toolbar } from './ui/Toolbar';
import { Library } from './ui/Library';
import { SceneTree } from './ui/SceneTree';
import { Inspector } from './ui/Inspector';
import { ViewportPanel } from './ui/ViewportPanel';
import { StatusBar } from './ui/StatusBar';
import { HelpDialog, RecoveryDialog, Toasts } from './ui/Overlays';
import { useShortcuts } from './ui/shortcuts';

// Start the storage session exactly once (React StrictMode runs effects twice in development).
let sessionStart: ReturnType<typeof storage.beginSession> | null = null;

export function App() {
  useShortcuts();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        sessionStart ??= storage.beginSession();
        const recovery = await sessionStart;
        if (cancelled) return;
        if (recovery && recovery.project.rootIds.length > 0) {
          useApp.setState({ recovery });
        } else {
          // Clean shutdown: reopen the last autosaved project, like a desktop app.
          const last = await storage.loadAutosave();
          if (last && !cancelled && last.project.rootIds.length > 0) {
            docStore.load(last.project);
            // Adopt a closed tab's snapshot into this tab's session.
            if (last.sessionId !== storage.sessionId) void storage.discard(last.sessionId);
            await kernel.whenIdle();
            A.fitAll();
          }
        }
      } catch (e) {
        toast(`Local storage unavailable: ${e instanceof Error ? e.message : String(e)}. Autosave is disabled.`, 'warning', 8000);
      }
    })();
    const onHide = () => storage.endSession(docStore.project);
    window.addEventListener('pagehide', onHide);
    return () => {
      cancelled = true;
      window.removeEventListener('pagehide', onHide);
    };
  }, []);

  useEffect(() => {
    // Test and benchmark hooks. They expose read-only state and actions; no secrets.
    Object.assign((window.__webcad ??= {}), { docStore, kernel, actions: A, useApp, commands, storage });
  }, []);

  return (
    <div className="app">
      <Toolbar />
      <aside className="sidebar sidebar-left">
        <Library />
        <SceneTree />
      </aside>
      <main className="center">
        <ViewportPanel />
      </main>
      <aside className="sidebar sidebar-right">
        <Inspector />
      </aside>
      <StatusBar />
      <Toasts />
      <HelpDialog />
      <RecoveryDialog />
    </div>
  );
}
