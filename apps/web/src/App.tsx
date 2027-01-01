import { FloatingChat } from './ai/FloatingChat';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { commands } from '@charm-studio/document';
import { docStore, kernel, storage, useApp } from './state/app';
import * as A from './state/actions';
import { useCarry } from './state/carry';
import { hidePage, leavePage, startUp, wouldLose } from './state/startUp';
import { noteModel, restoreModel } from './state/modelReload';
import { startSharing } from './state/sharedDesigns';
import { inEditor, useAppTab, useWorkspaceId } from './state/uiMode';
import { isCookieTab, useJoined } from './state/joined';
import { useTabs } from './state/tabs';
import { useSplitStart, useWelcome, Welcome, welcomeReady } from './ui/Welcome';
import { DocTabs } from './ui/DocTabs';
import { EditorStart, SplitStart } from './ui/EditorStart';
import { CompareSplits } from './split/CompareSplits';
import { FitTestDialog } from './split/FitTestDialog';
import { LetGoTestDialog } from './print/LetGoTestDialog';
import { RuleTestDialog } from './print/RuleTestDialog';
import { ModelSplit } from './split/ModelSplit';
import { modelInView, useModel } from './split/model';
import { InventoryTab } from './inventory/InventoryTab';
import { PrintersTab } from './printers/PrintersTab';
import { TileRail } from './ui/TileRail';
import { PrintPlace } from './ui/PrintPlace';
import { ToolPanel, useToolNames } from './ui/ToolPanel';
import { SketchStart } from './ui/SketchStart';
import { ToolRail, Toolbar } from './ui/Toolbar';
import { Library } from './ui/Library';
import { CookiePanel } from './ui/CookiePanel';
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
import { SharedModel } from './ui/SharedModel';
import { MyDesignsPage } from './ui/MyDesigns';
import { GeneratePage } from './generate/GeneratePage';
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
import { Phone, ToPhone } from './phone/Phone';
import { chooseLayout, useOnPhone, usePhone } from './state/phoneLayout';
import './state/printPhotos';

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
  const cookie = tab === 'cookie', editor = tab === 'editor', splitter = tab === 'splitter', sketch = tab === 'sketch', handles = tab === 'handles', print = tab === 'print', inventory = tab === 'inventory', printers = tab === 'printers', beside = print || inventory || printers;
  // A 3D model in view covers the design, also its start page.
  const model = useModel(modelInView) && splitter;
  // Print is the last tile of the 3D Editor and the last step of the Cookie Cutter.
  const in3d = inEditor(useWorkspaceId()), printCookie = print && !in3d;
  const flowPref = useWorkspace((s) => s.stepsOpen);
  // One tab for everything (W-82): a cookie has its steps as tiles, also with all tools or the cut open on it.
  const joined = useJoined(), cookieTab = useTabs((s) => isCookieTab(s.tabs.find((t) => t.key === s.active)));
  const cookieTiles = joined && !inventory && !printers && (!in3d || (cookieTab && !model));
  const flowOpen = !cookieTiles && opened !== 'draw' && (cookie || printCookie || (flowPref && editor));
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
  const splitStart = useSplitStart() && !model;
  const start = (welcome && cookie) || splitStart || model;
  const tiles = cookieTiles || editor || splitter || sketch || (print && in3d);
  const leftWidth = useWorkspace((s) => s.leftWidth);
  const rightWidth = useWorkspace((s) => s.rightWidth);
  const toolNames = useToolNames(), tools3d = editor || sketch;
  const phone = usePhone(), onPhone = useOnPhone();
  const wasPhone = useRef(phone);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await startUp(() => cancelled);
      if (!cancelled) {
        welcomeReady();
        if (!wasPhone.current) void restoreModel(() => cancelled || wasPhone.current);
      }
    })();
    const onHide = () => {
      if (!wasPhone.current) noteModel();
      leavePage();
    };
    const onHidden = () => { if (document.hidden) hidePage(); };
    const onLeave = (e: BeforeUnloadEvent) => { if (wouldLose()) e.preventDefault(); };
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) void storage.resume();
    };
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('beforeunload', onLeave);
    window.addEventListener('pageshow', onShow);
    return () => {
      cancelled = true;
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('beforeunload', onLeave);
      window.removeEventListener('pageshow', onShow);
    };
  }, []);

  useEffect(() => {
    // Test and benchmark hooks. They expose read-only state and actions; no secrets.
    Object.assign((window.__charmStudio ??= {}), { docStore, kernel, actions: A, useApp, commands, storage, printing: P, pages: { openImport } });
  }, []);

  // The page for a phone and the tabs have a 3D view each: the new one shows the whole design, not what lies in the middle of an empty plate.
  useEffect(() => { if (wasPhone.current && !phone) void A.fitWhenReady(); wasPhone.current = phone; }, [phone]);
  if (phone) return <Phone computer={() => chooseLayout('computer')} />;

  return (
    <div
      onKeyDownCapture={radioKeys}
      onClickCapture={(e) => {
        if (e.target instanceof Element && welcome) {
          startButton.current = e.target.closest<HTMLElement>('.welcome button')?.dataset['testid'] ?? null;
        }
      }}
      className={`app tab-${tab}${cookie ? ' simple' : ''}${page ? ' page-open' : ''}${docked ? ' add-docked' : ''}${tiles ? ' with-tiles' : ''}${tools3d && toolNames ? ' named-tools' : ''}${flowOpen ? '' : ' flow-closed'}${onPhone ? ' on-phone' : ''}`}
      style={{ '--left-w': `${leftWidth}px`, '--right-w': `${rightWidth}px`, '--rail-w': !tools3d ? 'max(56px, var(--fs-xs) * 4.6)' : toolNames ? 'var(--step-w)' : '52px' } as React.CSSProperties}
    >
      <Toolbar />
      {onPhone && <ToPhone />}
      {(print || !beside) && <DocTabs />}
      {flowOpen && <FlowBar />}
      {cookieTiles ? <FlowBar tiles inert={opened === 'draw'} /> : tiles && <TileRail inert={page} />}
      <div className="behind-page" inert={page || start || sketch || handles || beside}>
      {tools3d ? <ToolPanel /> : <ToolRail />}
      {addOpen && !splitter && (
        <aside className={`sidebar sidebar-left${carried ? ' aside' : ''}`}>
          <Library />
          <Divider pref="leftWidth" className="edge-right" label="Resize the Add panel" testId="left-divider" onDrag={(x) => setPrefs({ leftWidth: x - (document.querySelector('.sidebar-left')?.getBoundingClientRect().left ?? 0) })} />
        </aside>
      )}
      <main className="center">
        <Workspace>{welcome && editor && <EditorStart />}</Workspace>
      </main>
      {!model && !beside && <CookiePanel />}
      </div>
      {welcome && cookie && <Welcome />}
      {splitStart && <SplitStart />}
      {model && <ModelSplit />}
      {print && <PrintPlace inert={page} />}
      {inventory && <InventoryTab inert={page} />}
      {printers && <PrintersTab inert={page} />}
      {sketch && !page && <SketchStart />}
      {handles && !page && <HandlesStart />}
      <FloatingChat hidden={page || sketch || handles || beside} />
      <StatusBar />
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
      <GeneratePage />
      {(editor || splitter || (joined && cookie)) && <OpenShapes />}
      <SharedModel />
      <PrintingDialog />
      <ExportDialog />
      <SketchDialog />
      <MeasurePanel />
      <SettingsDialog />
      <FitTestDialog />
      <CompareSplits />
      <LetGoTestDialog />
      <RuleTestDialog />
      <ShapeNameDialog />
      <RecoveryDialog />
    </div>
  );
}
