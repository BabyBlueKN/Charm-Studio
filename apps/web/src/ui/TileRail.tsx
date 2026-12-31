/**
 * The tiles of the 3D Editor (W-82): Prepare, Edit, Split, Paint and Join for one and the same object, and under them Print. One is open at a time;
 * its tools are beside it. Edit is the modeller; the others work on a 3D model (`ModelSplit`), and Split on a design of exact shapes too. Print is the whole Print page, for either.
 */
import { useEffect, useRef } from 'react';
import { Bandage, Move3d, Printer, Puzzle, Scissors, SwatchBook, TriangleAlert, type LucideIcon } from 'lucide-react';
import { toast, passedToasts, useApp } from '../state/app';
import { arrived, isModel } from '../state/sharedModel';
import { useAppTab, useUiMode, useWorkspaceId, EDITOR_NAME } from '../state/uiMode';
import { closePaint } from '../split/byHand';
import { useInks } from '../split/inkChoice';
import { modelInView, useModel } from '../split/model';
import { goToStep, SIDE_STEPS, useSide, type SideStep } from '../split/side';
import { toPaint } from '../split/TilePanel';
import { goToTab, showOpenModel } from './AppTabs';
import { useOpenProject } from './Welcome';
import { MeasureTile } from '../measure/MeasureTile';
import './tiles.css';

export type Tile = 'edit' | SideStep;
const about = (id: SideStep): string => SIDE_STEPS.find((s) => s.id === id)!.about;
export const EDIT_ABOUT = 'Move, shape and add to the model.';
const TILES: readonly { id: Tile; test: string; name: string; about: string; icon: LucideIcon }[] = [
  { id: 'ready', test: 'prepare', name: 'Prepare', about: about('ready'), icon: Bandage },
  { id: 'edit', test: 'edit', name: 'Edit', about: EDIT_ABOUT, icon: Move3d },
  { id: 'cut', test: 'split', name: 'Split', about: about('cut'), icon: Scissors },
  { id: 'paint', test: 'paint', name: 'Paint', about: about('paint'), icon: SwatchBook },
  { id: 'join', test: 'join', name: 'Join', about: about('join'), icon: Puzzle },
  { id: 'save', test: 'print', name: 'Print', about: about('save'), icon: Printer },
];

export function goToTile(tile: Tile): void {
  passedToasts();
  // Also from the Sketch page, which is in the same tile.
  if (tile === 'edit') return goToTab('editor');
  if (tile === 'save') {
    const s = useModel.getState();
    // A model that is set aside comes first.
    if (useUiMode.getState().tab === 'splitter' && s.phase !== 'none' && !s.inView && !useApp.getState().project.rootIds.length) return modelToPrint();
    closePaint();
    return goToTab('print');
  }
  onModel(tile);
}
/** The Print page for the open model, from its entry in the row of open designs or while it is set aside. */
export function modelToPrint(): void {
  goToStep('save');
  void showOpenModel().then(() => { if (useUiMode.getState().tab === 'splitter' && useModel.getState().inView) goToTab('print'); });
}
/** The other half of the tile Print: what is checked, turned and bought. */
export const toParts = (): void => onModel('save');
function onModel(tile: SideStep): void {
  // A model that is only set aside for a design is what these tiles are about.
  if (useUiMode.getState().tab === 'splitter') {
    const s = useModel.getState();
    if (s.phase !== 'none' && !s.inView && !useApp.getState().project.rootIds.length) void showOpenModel();
  } else {
    useSide.setState({ wish: tile });
    goToTab('splitter');
    void arrived().then(() => useSide.setState((s) => (s.wish === tile ? { wish: null } : s)));
  }
  if (tile === 'paint') return toPaint();
  closePaint();
  goToStep(tile);
}
/** Which tile is open now. A design of exact shapes can only be cut there. */
function useTile(): Tile {
  const place = useAppTab(), step = useSide((s) => s.step), painting = useInks((i) => i.panel), model = useModel(modelInView), exact = useApp((s) => s.project.rootIds.length > 0);
  return place === 'print' ? 'save' : place !== 'splitter' ? 'edit' : painting && model ? 'paint' : !model && exact ? 'cut' : step;
}

export function TileRail({ inert }: { inert: boolean }) {
  const open = useTile(), row = useRef<HTMLDivElement>(null), side = useWorkspaceId() === 'splitter';
  const mesh = useApp((s) => isModel(s.project)), empty = useApp((s) => s.project.rootIds.length === 0);
  // While exact shapes are on screen, only Edit, Split and Print have something to do with them.
  const model = useModel((s) => modelInView(s)) && side, exact = !model && !empty && !mesh;
  const wrong = useModel((s) => (s.pegProblem ? 'join' : s.wayProblem ? 'save' : null));
  const why = (id: Tile): string | null => (exact && id !== 'edit' && id !== 'cut' && id !== 'save' ? `${TILES.find((t) => t.id === id)!.name} is for a 3D model from a file.` : null);
  const [input, openFile] = useOpenProject('tile-open-input');
  // A gray step says why when it is pressed, and offers what it needs.
  const press = (id: Tile): void => { const no = why(id); if (no) toast(no, 'info', 8000, { label: 'Open a 3D file', run: openFile }); else if (open !== id || id === 'edit' || id === 'save') goToTile(id); };
  useEffect(() => { row.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [open]);
  return (
    <nav className="tiles" aria-label={EDITOR_NAME} inert={inert} data-testid="tiles">
      <div role="tablist" aria-label="What to do" aria-orientation="vertical" ref={row} onKeyDown={(e) => {
        const can = TILES.filter((t) => !why(t.id)), at = can.findIndex((t) => t.id === open), n = can.length;
        const to = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? (at + 1) % n : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? (at + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
        if (to < 0) return;
        // Arrow keys also move the chosen part: here they only choose a tile.
        e.preventDefault();
        e.stopPropagation();
        goToTile(can[to]!.id);
        row.current?.querySelector<HTMLElement>(`[data-testid="tile-${can[to]!.test}"]`)?.focus();
      }}>
        {TILES.map(({ id, test, name, about: text, icon: Icon }) => (
          <button key={id} type="button" role="tab" id={`side-tab-${id}`} aria-selected={open === id} tabIndex={open === id ? 0 : -1} aria-disabled={!!why(id)} className="tile" title={why(id) ?? text} data-testid={`tile-${test}`} onClick={() => press(id)}>
            <Icon aria-hidden /><span>{name}</span>{wrong === id && <TriangleAlert className="tile-warn" aria-label="Something to look at" />}
          </button>
        ))}
      </div>
      {input}
      <MeasureTile edit={() => goToTile('edit')} disabled={empty && !model} />
    </nav>
  );
}
