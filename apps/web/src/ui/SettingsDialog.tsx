import { HelpMark } from './HelpMark';
import { AssistantSettings } from '../ai/AssistantSettings';
/**
 * Settings (W-20b): one window with a search box, sections down the left and one plain sentence
 * for every option, behind its question mark (W-69). A change applies at once. Every option is read from and written to the state
 * that already owns it; nothing is kept here. Printing, keys and layouts keep their own windows.
 */
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Lightbulb, Sparkles, Magnet, Monitor, Mouse, PanelTop, Printer, Save, Search, Settings, X, type LucideIcon } from 'lucide-react';
import { commands, createProject } from '@charm-studio/document';
import { printerById } from '@charm-studio/catalog';
import { workspaceDefaults } from '@charm-studio/defaults';
import { downloadBytes } from '@charm-studio/io';
import { defaultDetail, DETAIL_ITEMS, DETAIL_LEVELS, detailLevelOf, type DetailKey, type RenderMode } from '@charm-studio/render';
import { loadCatalog, usePrinting } from '../printing/printing';
import { saveProject, setDetail, setRenderMode } from '../state/actions';
import { docStore, useApp } from '../state/app';
import { resetAllKeys, useKeyBindings, useKeyLabels } from '../state/keyBindings';
import { applyLayout, deleteLayout, LAYOUT_NAME_MAX, refuseLayoutName, saveLayout, useLayouts } from '../state/layouts';
import { openPage } from '../state/pages';
import { useToolNames } from './ToolPanel';
import { resetRibbon, RIBBON_GROUPS, setRibbon, useRibbon, type RibbonGroup } from '../state/ribbon';
import { applySettings, parseSettingsFile, SETTINGS_FILE_MAX_BYTES, settingsFileName, settingsFileText } from '../state/settingsFile';
import { decisionsKept, forget, isAlways, learnedLines, setAlways, setLearning, unreadCount, useLearning } from '../state/learning';
import { usedLines } from '../state/learnedLines';
import { BringIn, LearnedEntries } from './LearnedEntries';
import { SharedLine } from './SharedLine';
import { useLengths } from '../state/units';
import { closeSettings, openSettings, SETTINGS_SECTIONS, useSettingsUi, type SettingsSection } from '../state/settingsUi';
import { plural } from '../state/wording';
import { CUBE_CORNERS, parsePrefs, setPrefs, useWorkspace, type CubeCorner, type LengthUnit, type SnapPrefs, type ThemeChoice } from '../state/workspace';
import { dialogFocus, trapTab } from './dialogFocus';
import { NumberField } from './NumberField';
import { plateSize } from './printerChoice';
import { CORNER_NAMES } from './ViewCube';
import { EDITOR_NAME } from '../state/uiMode';
import { openPrinters } from '../printers/open';
import { usePrinters } from '../printers/printers';

export function SettingsDialog() {
  const section = useSettingsUi((s) => s.section);
  return section ? <SettingsWindow section={section} /> : null;
}

const ICONS: Record<SettingsSection, LucideIcon> = { look: Monitor, mouse: Mouse, toolbar: PanelTop, snapping: Magnet, printer: Printer, saving: Save, learned: Lightbulb, assistant: Sparkles };
const NOTES: Partial<Record<SettingsSection, string>> = {
  toolbar: `The groups of tools in the tile Edit of ${EDITOR_NAME}.`,
  snapping: 'Parts jump to the nearest useful place while you move them.',
  learned: 'A new picture starts between the usual lines and the ones you choose, nearer to yours each time you set them. A picture whose lines have no room starts at less. The app learns when you save a design or go on to printing. Prints, sliced files and figures you cut teach it too, and it only uses what does better than its usual rule. It stays on your own devices. Designs you already have, and the sizes a cutter needs, never change.',
};

const THEMES: { id: ThemeChoice; label: string }[] = [{ id: 'system', label: 'Automatic' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }];
const UNITS: { id: LengthUnit; label: string }[] = [{ id: 'mm', label: 'Millimetres' }, { id: 'in', label: 'Inches' }];
const COOKIES: { id: 'plate' | 'point'; label: string }[] = [{ id: 'plate', label: 'On the plate' }, { id: 'point', label: 'When I point' }];
const VIEWS: { id: 'depth' | 'flat'; label: string }[] = [{ id: 'depth', label: 'With depth' }, { id: 'flat', label: 'Flat' }];
const DRAWING: { id: RenderMode; label: string }[] = [{ id: 'performance', label: 'Fast' }, { id: 'quality', label: 'Smooth' }, { id: 'photoreal', label: 'Realistic' }];
const SHOW: Record<DetailKey, { label: string; text: string }> = {
  dimensions: { label: 'Sizes', text: 'Shows how wide, deep and tall the chosen part is.' },
  measurements: { label: 'Measured distances', text: 'Shows the line and the number of the Measure tool.' },
  axes: { label: 'Direction arrows', text: 'Shows which way is X, Y and Z.' },
  plateLabels: { label: 'Plate names', text: 'Shows the name of each plate beside it.' },
  grid: { label: 'Grid lines', text: 'Shows squares on the plate, to help you judge sizes.' },
  edges: { label: 'Outlines', text: 'Draws a thin line along the edges of every part.' },
  handles: { label: 'Move and turn handles', text: 'Shows the arrows and rings you drag to move, turn or resize a part.' },
};
const GROUP_TEXT: Record<RibbonGroup, string> = {
  shapes: 'Boxes, cylinders and other shapes to start from.',
  combine: 'Join shapes, or cut one out of another.',
  copies: 'Flip a shape, or repeat it.',
  edges: 'Round the edges, or make a shape hollow.',
  mechanical: 'Holes for screws and metal inserts, and bolts, gears and hinges.',
  arrange: 'Line shapes up, or space them evenly.',
  measure: 'Find out a distance or an angle.',
};
const SNAPS: { id: keyof Omit<SnapPrefs, 'insetMm'>; label: string; text: string }[] = [
  { id: 'edges', label: 'Edges and middles', text: 'Lines what you drag up with the edges and middles of what is around it. In 3D it can also stand on another part, turn parallel to it and grow to the same size.' },
  { id: 'points', label: 'Corners', text: 'Lets a corner land on another corner, or on the middle of a line.' },
  { id: 'spacing', label: 'Equal gaps', text: 'Keeps the same gap between three or more, and in 3D a clean gap beside a part.' },
  { id: 'inset', label: 'Stay inside the cookie', text: 'Stops a piece a little before the edge of the cookie, in the 2D view.' },
];

interface Option {
  id: string;
  section: SettingsSection;
  title: string;
  text: string;
  /** More words that find this option. */
  words?: string;
  control?: React.ReactNode;
  /** Its sentence is a fact about now, not an explanation. */
  says?: boolean;
  /** Below the sentence, over the full width. */
  more?: React.ReactNode;
}

/** A control is named by its option's title and described by its sentence. */
const named = (id: string) => ({ 'aria-labelledby': `set-${id}-title`, 'aria-describedby': `set-${id}-text` });

function Switch({ id, on, set }: { id: string; on: boolean; set: (on: boolean) => void }) {
  return <input type="checkbox" role="switch" className="set-switch" checked={on} onChange={(e) => set(e.target.checked)} data-testid={`set-${id}`} {...named(id)} />;
}

function Choice<T extends string>({ id, value, options, set }: { id: string; value: T; options: readonly { id: T; label: string }[]; set: (v: T) => void }) {
  return (
    <div className="segmented" role="group" {...named(id)}>
      {options.map((o) => <button key={o.id} type="button" aria-pressed={value === o.id} className={value === o.id ? 'on' : ''} onClick={() => set(o.id)} data-testid={`set-${id}-${o.id}`}>{o.label}</button>)}
    </div>
  );
}

type Say = (text: string, error?: boolean) => void;

function Layouts({ say }: { say: Say }) {
  const saved = useLayouts((s) => s.saved);
  const [name, setName] = useState('');
  const field = useRef<HTMLInputElement>(null);
  return (
    <>
      {saved.length > 0 && (
        <ul className="set-layouts" data-testid="set-layouts">
          {saved.map((l) => (
            <li key={l.name}>
              <span title={l.name}>{l.name}</span>
              <button type="button" className="btn" aria-label={`Use the layout ${l.name}`} onClick={() => { applyLayout(l); say(`The layout “${l.name}” is in use.`); }}>Use</button>
              <button type="button" className="btn" aria-label={`Delete the layout ${l.name}`} onClick={() => { deleteLayout(l.name); say(`The layout “${l.name}” is deleted.`); field.current?.focus(); }}>Delete</button>
            </li>
          ))}
        </ul>
      )}
      <form className="set-layout-new" onSubmit={(e) => {
        e.preventDefault();
        const no = refuseLayoutName(name);
        if (no) return say(no, true);
        saveLayout(name);
        say(`The layout “${name.trim()}” is saved.`);
        setName('');
      }}>
        <input ref={field} className="text-input" value={name} maxLength={LAYOUT_NAME_MAX} autoComplete="off" placeholder="Name for how it looks now" aria-label="Name for the layout as it looks now" onChange={(e) => setName(e.target.value)} data-testid="set-layout-name" />
        <button type="submit" className="btn" data-testid="set-layout-save">{saved.some((l) => l.name.toLowerCase() === name.trim().toLowerCase()) ? 'Replace' : 'Save layout'}</button>
      </form>
    </>
  );
}

/** Forgetting all cannot be undone, so it asks first. */
function ForgetAll({ say }: { say: Say }) {
  const [sure, setSure] = useState(false), first = useRef<HTMLButtonElement>(null);
  const back = () => { setSure(false); requestAnimationFrame(() => first.current?.focus()); };
  if (!sure) return <button ref={first} type="button" className="btn" onClick={() => setSure(true)} data-testid="learned-forget-all" aria-describedby="set-learned-all-text">Forget all</button>;
  return (
    <div className="set-ask" role="group" aria-label="Forget all? This cannot be undone.">
      <span>This cannot be undone.</span>
      {/* Keep is where the first press was: pressing twice forgets nothing. */}
      <button type="button" className="btn" onClick={() => { const ok = forget(); say(ok ? 'All is forgotten.' : NOT_STORED, !ok); document.querySelector<HTMLElement>('[data-testid="set-learn"]')?.focus(); }} data-testid="learned-forget-sure">Forget all</button>
      <button type="button" className="btn" autoFocus onClick={back} data-testid="learned-keep">Keep</button>
    </div>
  );
}
const NOT_STORED = 'This browser could not store that. Nothing was changed.';

function useOptions(say: Say): Option[] {
  const theme = useWorkspace((s) => s.theme);
  const snap = useWorkspace((s) => s.snap);
  const units = useWorkspace((s) => s.units);
  const flatView = useWorkspace((s) => s.flatView), joined = useWorkspace((s) => s.joined);
  const cubeCorner = useWorkspace((s) => s.cubeCorner);
  const cookieOnHover = useWorkspace((s) => s.cookieOnHover);
  const renderMode = useApp((s) => s.renderMode);
  const detail = useApp((s) => s.detail);
  const settings = useApp((s) => s.project.settings);
  const printer = useApp((s) => s.project.printing.printer), watched = usePrinters((s) => s.added);
  const savedAt = useApp((s) => s.autosavedAt);
  const ribbon = useRibbon(), toolNames = useToolNames();
  const help = useKeyLabels().key('help');
  const cat = usePrinting((s) => s.catalog);
  const model = cat && printer ? printerById(cat, printer.modelId) : undefined;
  const load = useRef<HTMLInputElement>(null);
  const { on: learning, rev: _again } = useLearning(), lengths = useLengths();
  const learned = [...learnedLines((mm) => lengths.len(mm)), ...usedLines(decisionsKept())];

  const level = detailLevelOf(detail);
  const setSnap = (patch: Partial<SnapPrefs>) => setPrefs({ snap: { ...snap, ...patch } });
  const setGrid = (patch: Parameters<typeof commands.setSettings>[1]) => commands.setSettings(docStore, patch);

  const move = (id: RibbonGroup, by: -1 | 1) => {
    const order = [...ribbon.order];
    const from = order.indexOf(id);
    const to = from + by;
    if (to < 0 || to >= order.length) return;
    order.splice(from, 1);
    order.splice(to, 0, id);
    setRibbon({ order });
    say(`${RIBBON_GROUPS.find((g) => g.id === id)!.label} is now number ${to + 1} of ${order.length}.`);
    // The row has moved, or its button is at the end now: the keyboard stays with this group.
    requestAnimationFrame(() => {
      const button = (way: 'up' | 'down') => document.querySelector<HTMLButtonElement>(`[data-testid="set-group-${id}-${way}"]`);
      const same = button(by < 0 ? 'up' : 'down');
      (same?.disabled ? button(by < 0 ? 'down' : 'up') : same)?.focus();
    });
  };

  const loadFile = async (f: File) => {
    const r = parseSettingsFile(f.size > SETTINGS_FILE_MAX_BYTES ? '' : await f.text());
    if (!r.ok) return say(r.problem, true);
    applySettings(r.parts);
    say('Your settings are loaded.');
  };

  return [
    { id: 'theme', section: 'look', title: 'Colours', text: 'Automatic follows your computer.', words: 'theme dark light night', control: <Choice id="theme" value={theme} options={THEMES} set={(v) => setPrefs({ theme: v })} /> },
    { id: 'units', section: 'look', title: 'Sizes in', text: 'For the sizes you see and type. Your design stays exactly the same. Printer and nozzle sizes are always in millimetres.', words: 'units mm millimeters inch imperial metric measure', control: <Choice id="units" value={units} options={UNITS} set={(v) => setPrefs({ units: v })} /> },
    { id: 'cookie', section: 'look', title: 'Picture of the cookie', text: 'On the plate, beside your parts, or only when you point at a stamp.', words: 'preview hover dough pop up', control: <Choice id="cookie" value={cookieOnHover ? 'point' : 'plate'} options={COOKIES} set={(v) => setPrefs({ cookieOnHover: v === 'point' })} /> },
    { id: 'view', section: 'look', title: '3D view', text: 'With depth looks like a photo: what is further away is smaller. Flat looks like a drawing: equal sizes look equal.', words: 'perspective orthographic parallel camera', control: <Choice id="view" value={flatView ? 'flat' : 'depth'} options={VIEWS} set={(v) => setPrefs({ flatView: v === 'flat' })} /> },
    {
      id: 'cube', section: 'look', title: 'Where the view cube sits', text: 'The cube in the 3D view that you click to look from another side.', words: 'corner position navigation',
      control: (
        <select value={cubeCorner} onChange={(e) => setPrefs({ cubeCorner: e.target.value as CubeCorner })} data-testid="set-cube" {...named('cube')}>
          {CUBE_CORNERS.map((c) => <option key={c} value={c}>{CORNER_NAMES[c]}</option>)}
        </select>
      ),
    },
    { id: 'drawing', section: 'look', title: 'Picture quality', text: 'Fast helps a slow computer. Realistic adds soft shadows and takes longer. The app always starts with Smooth.', words: 'rendering drawing speed', control: <Choice id="drawing" value={renderMode} options={DRAWING} set={setRenderMode} /> },
    {
      id: 'level', section: 'look', title: 'How much to show', text: 'Sets all the switches from Sizes to Move and turn handles at once. It only changes what you see, never your design.', words: 'detail level',
      control: (
        <select value={level ?? 'own'} onChange={(e) => setDetail({ ...DETAIL_LEVELS[Number(e.target.value)]!.flags })} data-testid="set-level" {...named('level')}>
          {level === null && <option value="own">Your own mix</option>}
          {DETAIL_LEVELS.map((l, i) => <option key={l.name} value={i}>{l.name}</option>)}
        </select>
      ),
    },
    ...DETAIL_ITEMS.map(({ key, label }): Option => ({ id: `show-${key}`, section: 'look', title: SHOW[key].label, text: SHOW[key].text, words: `show ${label}`, control: <Switch id={`show-${key}`} on={detail[key]} set={(on) => setDetail({ ...detail, [key]: on })} /> })),
    // Half as wide, like the switches before it: it stands beside the last one and takes no height.
    { id: 'joined', section: 'look', title: 'Cookies and 3D in one tab', text: 'Being built, so off at first. Your designs and files stay the same.', words: 'one workspace joined combine cookie cutter tab tiles', control: <Switch id="joined" on={joined} set={(on) => setPrefs({ joined: on })} /> },

    { id: 'turn', section: 'mouse', title: 'Turn the view', text: 'Hold the right mouse button and drag.', words: 'orbit rotate' },
    { id: 'pan', section: 'mouse', title: 'Move the view', text: 'Press the mouse wheel and drag. No wheel? Hold Shift and drag with the right button.', words: 'pan slide' },
    { id: 'zoom', section: 'mouse', title: 'Zoom in and out', text: 'Roll the mouse wheel. The view zooms towards the pointer.', words: 'closer bigger smaller scroll' },
    { id: 'choose', section: 'mouse', title: 'Choose parts', text: 'Click a part. Hold Shift and click to choose more than one.', words: 'select' },
    { id: 'keys', section: 'mouse', title: 'All keys', text: `See every key, and change the ones you want.${help ? ` You can also press ${help}.` : ''}`, words: 'shortcuts keyboard help', control: <button type="button" className="btn" onClick={() => { closeSettings(); useApp.setState({ helpOpen: true }); }} data-testid="set-keys">Open the list</button> },

    { id: 'names', section: 'toolbar', title: 'Names beside the tools', text: 'In Edit, as in every other step. Without them the tools are one slim column of pictures.', words: 'narrow wide words labels icons', control: <Switch id="names" on={toolNames} set={(on) => setRibbon({ names: on })} /> },
    ...ribbon.order.map((id, i): Option => {
      const { label } = RIBBON_GROUPS.find((g) => g.id === id)!;
      return {
        id: `group-${id}`, section: 'toolbar', title: label, text: GROUP_TEXT[id], words: 'tools group show hide order',
        control: (
          <>
            <button type="button" className="icon-btn" disabled={i === 0} title="Move up" aria-label={`Move ${label} up`} onClick={() => move(id, -1)} data-testid={`set-group-${id}-up`}><ArrowUp size={16} /></button>
            <button type="button" className="icon-btn" disabled={i === ribbon.order.length - 1} title="Move down" aria-label={`Move ${label} down`} onClick={() => move(id, 1)} data-testid={`set-group-${id}-down`}><ArrowDown size={16} /></button>
            <Switch id={`group-${id}`} on={!ribbon.hidden.includes(id)} set={(on) => setRibbon({ hidden: on ? ribbon.hidden.filter((g) => g !== id) : [...ribbon.hidden, id] })} />
          </>
        ),
      };
    }),

    { id: 'grid', section: 'snapping', title: 'Snap to the grid', text: 'Things land on the grid when there is nothing else to line up with, and parts turn in even steps. The grid is saved with your design.', words: 'snapping steps', control: <Switch id="grid" on={settings.snapEnabled} set={(on) => setGrid({ snapEnabled: on })} /> },
    { id: 'step', section: 'snapping', title: 'Grid step', text: 'How far apart the lines of the grid are.', words: 'size', control: <NumberField label="Grid step" value={settings.snapMm} min={0.001} max={100} step={0.1} disabled={!settings.snapEnabled} testId="set-step" onCommit={(v) => setGrid({ snapMm: v })} /> },
    { id: 'angle', section: 'snapping', title: 'Turning step', text: 'How far a part turns each time.', words: 'rotate angle degrees', control: <NumberField label="Turning step" unit="deg" value={settings.rotationSnapDeg} min={0.1} max={180} disabled={!settings.snapEnabled} testId="set-angle" onCommit={(v) => setGrid({ rotationSnapDeg: v })} /> },
    ...SNAPS.map((s): Option => ({ id: `snap-${s.id}`, section: 'snapping', title: s.label, text: s.text, words: 'artwork', control: <Switch id={`snap-${s.id}`} on={snap[s.id]} set={(on) => setSnap({ [s.id]: on })} /> })),
    { id: 'margin', section: 'snapping', title: 'How far inside', text: 'The distance from the edge that “Stay inside the cookie” keeps.', words: 'margin outline', control: <NumberField label="How far inside" value={snap.insetMm} min={workspaceDefaults.snapInsetRangeMm[0]} max={workspaceDefaults.snapInsetRangeMm[1]} step={0.1} disabled={!snap.inset} testId="set-margin" onCommit={(v) => setSnap({ insetMm: v })} /> },

    {
      id: 'printer', section: 'printer', title: 'Your printer', says: true, text: printer ? `${printer.modelName} with a ${[...new Set(printer.nozzles.map((n) => n.diameterMm))].join(' and ')} mm nozzle. The choice is saved with your design.` : 'You have not chosen a printer yet.', words: 'model bambu',
      control: <button type="button" className="btn" onClick={() => { closeSettings(); openPage('printing'); }} data-testid="set-printer">{printer ? 'Change printer' : 'Choose printer'}</button>,
    },
    {
      id: 'printers', section: 'printer', title: 'Watch your printers', says: true, words: 'monitor status camera ams progress add remote network',
      text: watched ? 'Their state, their camera and what is in them. Another one is added with npm run printers:add on the computer that runs Charm Studio.' : 'To see here how your printers are, run npm run printers:add on the computer that runs Charm Studio. The file DEPLOYMENT.md says the rest.',
      ...(watched && { control: <button type="button" className="btn" onClick={() => { closeSettings(); openPrinters(); }} data-testid="set-printers">Open Printers</button> }),
    },
    ...(model ? [{ id: 'plate', section: 'printer', title: 'Plate size', text: 'The biggest space this printer can print in: width, depth and height. It comes with the printer.', words: 'bed area', control: <span data-testid="set-plate">{Object.values(plateSize(model)).join(' × ')} mm</span> } satisfies Option] : []),

    { id: 'learn', section: 'learned', title: 'Learn from what I do', text: 'Off keeps nothing new and uses nothing. What is below stays until you forget it.', words: 'machine learning smart private history', control: <Switch id="learn" on={learning} set={(on) => { if (!setLearning(on)) say(NOT_STORED, true); }} /> },
    ...learned.map((l): Option => ({
      id: l.about, section: 'learned', title: l.title, text: l.text, says: true, words: 'learned remember forget',
      control: <>{isAlways(l.about) && <button type="button" className="btn" aria-label={`Ask first: ${l.title}`} onClick={() => { const ok = setAlways(false, l.about); say(ok ? 'From now on the app asks first.' : NOT_STORED, !ok); document.querySelector<HTMLElement>(`[data-testid="forget-${l.about}"]`)?.focus(); }} data-testid={`ask-${l.about}`}>Ask first</button>}<button type="button" className="btn" aria-label={`Forget: ${l.title}`} onClick={() => { const ok = forget(l.about); say(ok ? `Forgotten: ${l.title}.` : NOT_STORED, !ok); document.querySelector<HTMLElement>('[data-testid="set-learn"]')?.focus(); }} data-testid={`forget-${l.about}`}>Forget</button></>,
    })),
    // Whatever is kept can be seen and removed, also a kind this version has no sentence for.
    ...(decisionsKept().length || unreadCount()
      ? [{ id: 'learned-each', section: 'learned', title: 'What it goes by', text: 'Every single result, with where it is from. Each can be removed.', words: 'source evidence results remove photo', more: <LearnedEntries say={say} /> } satisfies Option,
        { id: 'learned-all', section: 'learned', title: 'Everything', text: 'Forgets all of the above. This cannot be undone. What another device learned and did not share yet stays there.', words: 'forget delete clear reset learned', control: <ForgetAll say={say} /> } satisfies Option]
      : [{ id: 'learned-none', section: 'learned', title: 'Nothing yet', says: true, text: 'Make a cookie from a picture, and save it.', words: 'learned remember' } satisfies Option]),
    { id: 'learned-bring', section: 'learned', title: 'Bring in results', text: 'A file with what prints, sliced files or figures cut by hand showed. Only what was measured is taken.', words: 'import evidence prints', control: <BringIn say={say} />, more: <SharedLine kind="learned" /> },

    { id: 'assistant', section: 'assistant', title: 'Chat on this computer', text: 'The helper connects Charm Studio to Claude Code or Codex using your usual sign-in on this computer.', words: 'AI pairing connection stay connected apply automatically warnings', more: <AssistantSettings /> },
    { id: 'copy', section: 'saving', title: 'Automatic copy', text: 'The app keeps a copy of your design in this browser while you work, and brings it back after a crash. Clearing your browser data deletes it.', words: 'autosave backup recovery last saved', control: <span data-testid="set-copy">{savedAt ? `Last copy at ${new Date(savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'No new copy yet'}</span> },
    { id: 'file', section: 'saving', title: 'Keep your design safe', text: 'Save it as a file that you can open again later, or on another computer.', words: 'backup project', control: <button type="button" className="btn" onClick={() => void saveProject()} data-testid="set-save-design">Save design</button> },
    { id: 'layouts', section: 'saving', title: 'Layouts', text: 'A layout remembers which panels are open and how wide they are.', words: 'arrangement workspace', more: <Layouts say={say} /> },
    {
      id: 'settings', section: 'saving', title: 'Your settings as a file', text: 'Take your colours, units, keys, toolbar and layouts to another computer. Your designs, the grid and your printers are not in it.', words: 'export import backup move restore',
      control: (
        <>
          <button type="button" className="btn" onClick={() => { const now = new Date(); downloadBytes(new TextEncoder().encode(settingsFileText(now)), settingsFileName(now), 'application/json'); say('Your settings are saved. Look in your Downloads folder.'); }} data-testid="set-export">Save settings</button>
          <button type="button" className="btn" onClick={() => load.current?.click()} data-testid="set-import">Load settings</button>
          <input ref={load} type="file" accept=".json,application/json" hidden data-testid="set-import-file" onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void loadFile(f);
          }} />
        </>
      ),
    },
  ];
}

const RESETS: Partial<Record<SettingsSection, () => void>> = {
  look: () => { const { theme, units, flatView, cubeCorner, cookieOnHover } = parsePrefs(null); setPrefs({ theme, units, flatView, cubeCorner, cookieOnHover }); setDetail(defaultDetail()); setRenderMode('quality'); },
  mouse: resetAllKeys,
  toolbar: resetRibbon,
  snapping: () => {
    setPrefs({ snap: parsePrefs(null).snap });
    const { snapEnabled, snapMm, rotationSnapDeg } = createProject().settings;
    const now = docStore.project.settings;
    // The grid is part of the design, so this is one step that Undo takes back.
    if (now.snapEnabled !== snapEnabled || now.snapMm !== snapMm || now.rotationSnapDeg !== rotationSnapDeg) commands.setSettings(docStore, { snapEnabled, snapMm, rotationSnapDeg });
  },
};

const labelOf = (id: SettingsSection) => SETTINGS_SECTIONS.find((s) => s.id === id)!.label;

/** Every typed word must appear in the option or its section. */
function matches(query: string, o: Option): boolean {
  const hay = [o.title, o.text, o.words, labelOf(o.section)].join(' ').toLowerCase();
  return query.toLowerCase().trim().split(/\s+/).every((w) => hay.includes(w));
}

function SettingsWindow({ section }: { section: SettingsSection }) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<{ text: string; error: boolean } | null>(null);
  const [sure, setSure] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const main = useRef<HTMLDivElement>(null);
  const changedKeys = useKeyBindings((s) => Object.keys(s.overrides).length);
  const say: Say = (text, error = false) => setStatus({ text, error });
  const options = useOptions(say);
  useEffect(() => {
    search.current?.focus();
    void loadCatalog();
  }, []);
  const searching = !!query.trim();
  useEffect(() => {
    if (main.current) main.current.scrollTop = 0;
  }, [section, searching]);

  const go = (id: SettingsSection) => {
    setQuery('');
    setStatus(null);
    setSure(false);
    openSettings(id);
  };
  const reset = (id: SettingsSection) => {
    // Keys someone chose one by one are not given away on a single press.
    if (id === 'mouse' && !sure) return setSure(true);
    RESETS[id]!();
    setSure(false);
    say(`${labelOf(id)}: back to how it was at the start.`);
    // The button for the keys is gone now; the keyboard stays in the window.
    if (id === 'mouse') main.current?.focus();
  };
  const shown = SETTINGS_SECTIONS
    .map((s) => ({ ...s, options: options.filter((o) => o.section === s.id && (searching ? matches(query, o) : s.id === section)) }))
    .filter((s) => s.options.length);

  return (
    <div className="modal-backdrop" onClick={closeSettings}>
      <div ref={dialogFocus} tabIndex={-1} className="modal settings" role="dialog" aria-modal="true" aria-labelledby="settings-title" data-testid="settings"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          // Nothing typed here reaches the design behind.
          e.stopPropagation();
          if (e.key !== 'Escape') return trapTab(e, e.currentTarget);
          e.preventDefault();
          if (query) {
            setQuery('');
            search.current?.focus();
          } else closeSettings();
        }}>
        <div className="modal-head">
          <h2 id="settings-title"><Settings size={18} /> Settings</h2>
          <button type="button" className="icon-btn" aria-label="Close" title="Close (Esc)" onClick={closeSettings}><X size={18} /></button>
        </div>
        <div className="set-side">
          <div className="set-search">
            <Search size={16} aria-hidden="true" />
            <input ref={search} type="search" className="text-input" placeholder="Search settings" aria-label="Search settings" value={query} onChange={(e) => { setQuery(e.target.value); setStatus(null); }} data-testid="settings-search" />
          </div>
          <nav className="set-nav" aria-label="Settings sections">
            {SETTINGS_SECTIONS.map((s) => {
              const Icon = ICONS[s.id];
              const on = !searching && s.id === section;
              return <button key={s.id} type="button" className={on ? 'on' : ''} aria-current={on ? 'true' : undefined} onClick={() => go(s.id)} data-testid={`settings-${s.id}`}><Icon aria-hidden="true" /> {s.label}</button>;
            })}
          </nav>
        </div>
        <div className="set-main" ref={main} tabIndex={-1}>
          {shown.map((s) => (
            <section key={s.id} className="set-section" aria-labelledby={`set-section-${s.id}`}>
              <div className="set-head">
                <h3 id={`set-section-${s.id}`}>{s.label}</h3>
                {!searching && NOTES[s.id] && <HelpMark what={s.label}>{NOTES[s.id]}</HelpMark>}
                {!searching && RESETS[s.id] && (s.id !== 'mouse' || changedKeys > 0) && (
                  <button type="button" className="btn" onClick={() => reset(s.id)} onBlur={() => setSure(false)} data-testid="settings-reset">{s.id !== 'mouse' ? 'Reset' : sure ? `Reset ${plural(changedKeys, 'key')}?` : 'Reset keys'}</button>
                )}
              </div>
              <ul className="set-rows">
                {s.options.map((o) => (
                  <li key={o.id} className="set-row" data-testid={`option-${o.id}`}>
                    <div>
                      <strong id={`set-${o.id}-title`}>{o.title}</strong>
                      {/* What tells how to do something, or what is so now, stays in sight. */}
                      {(o.control || o.more) && !o.says && <HelpMark what={o.title}>{o.text}</HelpMark>}
                      <p id={`set-${o.id}-text`} className={(o.control || o.more) && !o.says ? 'sr-only' : undefined}>{o.text}</p>
                    </div>
                    {o.control && <div className="set-control">{o.control}</div>}
                    {o.more && <div className="set-more">{o.more}</div>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {!shown.length && <p className="set-none" role="status" data-testid="settings-none">Nothing found for “{query.trim()}”. Try another word.</p>}
        </div>
        <div className="modal-actions">
          <p className={`set-status${status?.error ? ' is-error' : ''}`} role="status" data-testid="settings-status">{status?.text ?? 'Changes work at once.'}</p>
          <button type="button" className="btn btn-primary" onClick={closeSettings} data-testid="settings-done">Done</button>
        </div>
      </div>
    </div>
  );
}
