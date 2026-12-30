/**
 * The top bar of the 3D Editor (W-82): the same buttons in the same places in every tile, whatever is open. What only one tile has is in that tile;
 * the view of Edit is at the end of the row of open designs (`EditView`). With cookies in the same tab it is their bar too, and what only a cookie
 * has is in the same place as the view of Edit (`CookieView`).
 */
import { Box, ChevronDown, CircleHelp, Download, FilePlus, FolderOpen, ListTree, PanelRight, Plus, Printer, Redo2, Save, Triangle, Undo2 } from 'lucide-react';
import * as A from '../state/actions';
import { useApp } from '../state/app';
import { keyLabel, useKeyLabels } from '../state/keyBindings';
import { redoDrawing, undoDrawing, useDrawingSteps } from '../state/drawings';
import { redoOne, undoOne, useCan, useNextSide } from '../state/oneUndo';
import { undoFiles, useFilesShown, useFilesUndo } from './filesShown';
import { cutsWait } from '../state/sharedModel';
import { openPage, usePage } from '../state/pages';
import { dotSteps, dropAt, hollowed, modelInView, saveParts, sizeAt, useModel } from '../split/model';
import { useAppTab, useWorkspaceId } from '../state/uiMode';
import { useJoined } from '../state/joined';
import { useHasStamp } from '../state/shownView';
import { setPrefs, useWorkspace } from '../state/workspace';
import { AppTabs, goToTab } from './AppTabs';
import { Btn } from './BarControls';
import { MenuButton, type MenuEntries } from './ContextMenu';
import { InsideMenu, useInside } from './LookInside';
import { Gear, ThemeSwitch, ViewSwitch } from './Toolbar';
import { createEntries } from './partMenus';
import { ViewTools } from './ToolPanel';
import { fitClass, useFit } from './useFit';
import { useOpenProject } from './Welcome';

/** A 3D model is on screen, not a design. */
function useModelShown(): boolean {
  const inView = useModel(modelInView), side = useWorkspaceId() === 'splitter';
  return inView && side;
}

/** What can be done with the steps, and in which words. */
function useSteps() {
  const { tip } = useKeyLabels(), model = useModelShown(), drawing = usePage() === 'draw', drawn = useDrawingSteps();
  const { canUndo, canRedo, undoLabel, redoLabel } = useApp(), oneBack = useCan('undo'), oneForth = useCan('redo'), backIn = useNextSide('undo'), forthIn = useNextSide('redo');
  // On the Print page the last step can be a choice for printing, which no name of a cut fits.
  const printing = useAppTab() === 'print', files = useFilesShown(), arranged = useFilesUndo();
  // While drawing dots the steps are those of the dots.
  const idle = useModel((s) => !s.busy), dots = useModel((s) => !!s.dots), dropped = useModel((s) => dropAt(s, 'undo')), drops = useModel((s) => dropAt(s, 'redo')), sized = useModel((s) => sizeAt(s.past)), sizes = useModel((s) => sizeAt(s.future));
  const back = useModel((s) => s.handSteps?.back ?? (s.dots ? dotSteps(s).back : !!s.plan?.back?.length || s.past.length > 0)), forth = useModel((s) => s.handSteps?.forth ?? (s.dots ? dotSteps(s).forth : !!s.plan?.forth?.length || s.future.length > 0));
  if (files) return { undo: { can: arranged, run: undoFiles, title: tip(arranged ? 'Arrange them as before' : 'Nothing to undo here', 'undo') }, redo: { can: false, run: () => {}, title: tip('Nothing to redo here', 'redo') } };
  if (drawing) return { undo: { can: drawn.back, run: undoDrawing, title: tip(drawn.back ? 'Undo the last step of the drawing' : 'Nothing to undo', 'undo') }, redo: { can: drawn.forth, run: redoDrawing, title: tip(drawn.forth ? 'Do it again' : 'Nothing to redo', 'redo') } };
  if (!model) return { undo: { can: oneBack ?? canUndo, run: undoOne, title: tip(backIn === 'model' ? 'Undo the last change to the model in the other tiles' : backIn === 'none' && cutsWait('undo') ? 'Nothing to undo here. The cuts made before this can be taken back in the tile Split' : `Undo ${canUndo ? undoLabel ?? '' : ''}`, 'undo') }, redo: { can: oneForth ?? canRedo, run: redoOne, title: tip(forthIn === 'model' ? 'Do the last change to the model again' : forthIn === 'none' && cutsWait('redo') ? 'Nothing to redo here. The cuts made after this come back in the tile Split' : `Redo ${canRedo ? redoLabel ?? '' : ''}`, 'redo') } };
  return {
    undo: { can: idle && (oneBack ?? back), run: undoOne, title: tip(!back && oneBack ? 'Undo the last change in Edit' : back ? (dots ? 'Undo the last change to the dots' : sized ? 'Put the size back' : dropped ? 'Bring the deleted part back' : printing ? 'Undo it' : 'Undo the last cut') : 'Nothing to undo', 'undo') },
    redo: { can: idle && (oneForth ?? forth), run: redoOne, title: tip(!forth && oneForth ? 'Do it again in Edit' : forth ? (dots ? 'Redo the change to the dots' : sizes ? 'Give it the new size again' : drops ? 'Delete the part again' : printing ? 'Redo it' : 'Make the cut again') : 'Nothing to redo', 'redo') },
  };
}

/** Everything that leaves the app as a file, of the parts of a model or of a design. */
function useExports(): () => MenuEntries {
  const model = useModelShown(), printing = useAppTab() === 'print', has = useApp((s) => s.selection.length > 0), empty = useApp((s) => s.project.rootIds.length === 0);
  const idle = useModel((s) => !s.busy), several = useModel((s) => s.now.parts.length > 1), changed = useModel((s) => s.now.cuts.length > 0 || hollowed(s) || s.lay.on);
  if (model) return () => [
    { label: several ? 'Save the parts' : 'Save the model', hint: several ? 'One STL file for each part, in a ZIP' : 'One STL file', icon: Download, testId: 'save-parts', why: !idle ? 'Wait until it is ready' : !changed && 'Nothing is changed yet: it is still the file you opened', run: () => void saveParts() },
    !printing && { label: 'Print', hint: 'Colors, quality and plates in one place', icon: Printer, testId: 'export-print', run: () => goToTab('print') },
  ];
  const none = empty && 'There is nothing here yet', why = none || (!has && 'Click a part first');
  return () => [
    { heading: 'For printing' },
    !printing && { label: 'Print', hint: 'Colors, quality and plates in one place', icon: Printer, testId: 'export-print', run: () => goToTab('print') },
    { label: 'Bambu Studio project…', hint: 'Parts placed on plates, ready to slice there', icon: Printer, testId: 'export-bambu', run: () => openPage('export') },
    { label: 'Printer, filaments and plates…', hint: 'What it is printed with', icon: Printer, testId: 'open-printing', run: () => openPage('printing') },
    'separator',
    { heading: 'Shapes only' },
    { label: 'STL: everything you see', hint: 'For any slicer. Fine triangles, within 0.005 mm', icon: Triangle, testId: 'export-stl', why: none, run: () => void A.exportStl(false) },
    { label: 'STL: only the selected parts', why, icon: Triangle, testId: 'export-stl-some', run: () => void A.exportStl(true) },
    { label: 'STEP: everything you see', hint: 'For other CAD programs. Exact shapes', icon: Box, testId: 'export-step', why: none, run: () => void A.exportStep(false) },
    { label: 'STEP: only the selected parts', why, icon: Box, testId: 'export-step-some', run: () => void A.exportStep(true) },
  ];
}

/** A cookie has only its own steps, as in its tab of its own. */
function useCookieSteps(): ReturnType<typeof useSteps> {
  const { tip } = useKeyLabels(), steps = useSteps(), drawing = usePage() === 'draw', files = useFilesShown(), { canUndo, canRedo, undoLabel, redoLabel } = useApp();
  // The drawing page and the page of files have steps of their own, not those of the cookie behind them.
  if (drawing || files) return steps;
  return { undo: { can: canUndo, run: A.undo, title: tip(canUndo ? `Undo: ${undoLabel ?? ''}` : 'Nothing to undo', 'undo') }, redo: { can: canRedo, run: A.redo, title: tip(canRedo ? `Redo: ${redoLabel ?? ''}` : 'Nothing to redo', 'redo') } };
}

/** `cookie`: the design is a cookie. Everything stands where it does for a 3D model, and the main button opens the one page that saves a cookie. */
export function EditorBar({ cookie = false }: { cookie?: boolean }) {
  const { tip } = useKeyLabels(), model = useModelShown();
  // View comes once a model is shown: the bar then has to fit anew.
  const inside = useInside((v) => v.ready);
  const steps3d = useSteps(), stepsCookie = useCookieSteps(), steps = cookie ? stepsCookie : steps3d, empty = useApp((s) => s.project.rootIds.length === 0);
  const exports = useExports(), [input] = useOpenProject('open-input'), [ref, step] = useFit<HTMLElement>(6, `editor ${model && inside}`);
  // One word for both kinds in one tab, the plain one (docs/design/FRIENDLY_UI.md).
  const joined = useJoined(), main = joined ? 'Save for printing' : 'Export';
  const kept = joined ? 'Kept on this computer by itself. For files, press Save for printing' : 'Kept on this computer by itself. To save files for printing, press Export', save = model ? kept : tip('Save the project as a file', 'save');
  return (
    <header className={`toolbar simple editor-bar${fitClass(step)}`} role="toolbar" aria-label="Main toolbar" ref={ref}>
      <span className="brand-mark" aria-hidden="true" />
      <AppTabs />
      <div className="tb-group">
        {step < 2 ? <>
          <Btn title={tip('Start a new project', 'newProject')} label="New" onClick={() => A.newProject()} testId="new-project"><FilePlus /></Btn>
          <Btn title={tip('Open one of your designs, or a file', 'open')} label="My designs" onClick={() => openPage('designs')} testId="open"><FolderOpen /></Btn>
          <Btn title={save} label="Save" onClick={() => void A.saveProject()} disabled={model} testId="save"><Save /></Btn>
        </> : (
          <MenuButton title="New, open or save a project" menu="File" label={<>File <ChevronDown /></>} testId="project-menu" entries={() => [
            { label: 'New', hint: 'This design stays open in its tab', icon: FilePlus, keys: keyLabel('newProject'), testId: 'new-project', run: () => A.newProject() },
            { label: 'My designs', hint: 'Open one again, or a file', icon: FolderOpen, keys: keyLabel('open'), testId: 'open', run: () => openPage('designs') },
            { label: 'Save', hint: 'As a file, to keep a copy or move it', icon: Save, keys: keyLabel('save'), testId: 'save', why: model && kept, run: () => void A.saveProject() },
          ]} />
        )}
        {input}
      </div>
      <div className="tb-group">
        <Btn title={steps.undo.title} onClick={steps.undo.run} disabled={!steps.undo.can} testId="undo"><Undo2 /></Btn>
        <Btn title={steps.redo.title} onClick={steps.redo.run} disabled={!steps.redo.can} testId="redo"><Redo2 /></Btn>
      </div>
      <div className="tb-spacer" />
      {/* In Edit it is with the other view tools; a design in Print has it in the row of open designs (PrintView). */}
      {model && <InsideMenu />}
      {cookie
        ? <button type="button" className="btn btn-primary tb-main" title={empty ? 'There is nothing here yet' : 'Choose your printer and save a file for it'} disabled={empty} data-testid="export-menu" onClick={() => openPage('export')}><Download aria-hidden /> <span>{main}</span></button>
        : <MenuButton title={joined ? 'Save files for printing, or the shapes' : 'Export: save files for printing'} menu={main} className="btn btn-primary tb-main" label={<><Download aria-hidden /> <span>{main}</span></>} testId="export-menu" entries={exports} />}
      <Btn title={tip('Help', 'help')} label="Help" onClick={() => useApp.setState({ helpOpen: true })} testId="help"><CircleHelp /></Btn>
      <ThemeSwitch />
      <Gear />
    </header>
  );
}

/** For a cookie, where a 3D model has the view of Edit: what to add, and the picture, the parts or both. */
export function CookieView() {
  return (
    <div className="edit-view">
      <MenuButton className="btn view-create" title="Make a cookie cutter, or add something to this project" menu="Create" testId="new-menu" label={<><Plus aria-hidden /> <span>Create</span></>} entries={createEntries} />
      <ViewSwitch />
    </div>
  );
}

/** View of a design in Print, where Edit has its own: the bar above is the same in every tile. A 3D model has it in the bar. */
export function PrintView() {
  const model = useModelShown(), ready = useInside((s) => s.ready);
  return !model && ready && <div className="edit-view"><InsideMenu /></div>;
}

/** What Edit shows and how: at the end of the row of open designs, so that the bar above is the same in every tile. */
export function EditView() {
  const { tip } = useKeyLabels(), leftOpen = useWorkspace((s) => s.leftOpen), rightOpen = useWorkspace((s) => s.rightOpen), stamp = useHasStamp();
  return (
    <div className="edit-view">
      {/* Without a stamp there is no picture to edit, so 3D is the only view. */}
      {stamp && <ViewSwitch />}
      <ViewTools />
      <Btn title={tip(leftOpen ? 'Hide the object list' : 'Show the object list', 'toggleLeft')} onClick={() => setPrefs({ leftOpen: !leftOpen })} active={leftOpen} testId="toggle-left"><ListTree /></Btn>
      <Btn title={tip(rightOpen ? 'Hide the properties panel' : 'Show the properties panel', 'toggleRight')} onClick={() => setPrefs({ rightOpen: !rightOpen })} active={rightOpen} testId="toggle-right"><PanelRight /></Btn>
    </div>
  );
}
