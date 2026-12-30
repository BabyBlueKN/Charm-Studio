/**
 * The Cookie Cutter tab on a phone (W-27), in three steps: choose a cookie, make it yours, save. The
 * cookie stays large at the top, what can be chosen is under it, and the main button is always at the
 * bottom. The page shows the cookie of the open design, so after a reload, or with a design or a file
 * that is opened again, it goes on where it was.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, Box, ChevronLeft, CirclePlus, Cookie, Images, ListOrdered, Menu, Monitor, Moon, Package, Pencil, Redo2, SquarePlus, Undo2 } from 'lucide-react';
import * as A from '../state/actions';
import { docStore, useApp } from '../state/app';
import { designName } from '../state/designs';
import { faultOf } from '../state/faults';
import { flowIssues } from '../state/flow';
import { setPrefs } from '../state/workspace';
import { ContextMenu, MenuButton } from '../ui/ContextMenu';
import type { EditTool } from '../ui/importEdits';
import { PhoneInventory } from '../inventory/InventoryTab';
import { openInventory, useInventory } from '../inventory/open';
import { MainButton } from '../ui/MainButton';
import { RecoveryDialog, Toasts } from '../ui/Overlays';
import { useShownTheme } from '../ui/theme';
import { Choose, type Way } from './Choose';
import { canUndo } from './cookie';
import { Notes } from './Fold';
import { openModelHere } from './model';
import { HomeScreen, onHomeScreen } from './HomeScreen';
import { PartsTab, PictureTab, SizeTab, StyleTab, Tabs, WordsTab, type Tab } from './Make';
import { useLayers } from '../print/layers';
import { useSaving } from './Save';
import { LayersChips, SaveStep } from './SaveStep';
import { goToTab } from '../ui/AppTabs';
import { Drawing, PictureStage, View3D, wordsOn, WordsStage } from './Stage';
import { useWork } from './work';
import { useWordsUnderWay } from '../state/textEdit';
import { MyPrinters } from '../printers/MyPrinters';
import { openPrinters, usePrintersOnPhone } from '../printers/open';
import { PhonePrinters } from '../printers/PrintersTab';
import { usePrinters } from '../printers/printers';
import './phone.css';
import './small.css';
import { chooseLayout } from '../state/phoneLayout';
import { EDITOR_NAME } from '../state/uiMode';

/** The way back from the computer layout, on a small screen only, at the end of the tabs: to the page that makes a cookie in three steps. */
export function ToPhone() {
  return <button type="button" className="btn to-phone" data-testid="to-phone" onClick={() => chooseLayout('phone')}><ListOrdered aria-hidden />Cookie in 3{"\u00a0"}steps</button>;
}

const STEPS = [{ id: 'cookie', name: 'Cookie' }, { id: 'make', name: 'Make it yours' }, { id: 'save', name: 'Save' }] as const;
type Step = (typeof STEPS)[number]['id'];

/** The name of the design; a tap changes it. */
function Name({ name }: { name: string }) {
  const [text, setText] = useState<string | null>(null), button = useRef<HTMLButtonElement>(null);
  if (text === null) return <h1><button ref={button} type="button" aria-label={`${name}, change the name`} onClick={() => setText(name)}><span>{name}</span><Pencil aria-hidden /></button></h1>;
  const done = (keep: boolean) => { if (keep) A.renameProject(text); setText(null); };
  return <h1><input autoFocus value={text} aria-label="Name of the design" maxLength={80} enterKeyHint="done" autoComplete="off" spellCheck={false} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setText(e.target.value)} onBlur={() => done(true)}
    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') done(false); }} /></h1>;
}

export function Phone({ computer }: { computer: () => void }) {
  const work = useWork(), { n, made, fresh } = work, saving = useSaving(), theme = useShownTheme();
  const project = useApp((s) => s.project), results = useApp((s) => s.results), current = useApp((s) => s.resultsProject === s.project), redo = useApp((s) => s.canRedo);
  const there = project.rootIds.length > 0, drawing = useWordsUnderWay();
  const [step, setStep] = useState<Step>(there ? 'make' : 'cookie'), [way, setWay] = useState<Way>('shape'), [tab, setTab] = useState<Tab>('size');
  const [tool, setTool] = useState<EditTool | null>(null), [hint, setHint] = useState<string | null>(null), [word, setWord] = useState<string | null>(null), [home, setHome] = useState(false);
  const inventory = useInventory((s) => s.onPhone), printers = usePrintersOnPhone((s) => s.on), hasPrinters = usePrinters((s) => s.added);
  const [bar, setBar] = useState<HTMLElement | null>(null), [over, setOver] = useState<HTMLElement | null>(null);

  const model = useRef<HTMLInputElement>(null), title = useRef<HTMLHeadingElement>(null), moved = useRef(false);
  const go = useCallback((next: Step) => { moved.current = true; setTool(null); setHint(null); setStep(next); }, []);
  // A screen reader hears where it is now. Not when the page has just opened.
  useEffect(() => { if (moved.current) title.current?.focus({ preventScroll: true }); }, [step]);
  useEffect(() => docStore.subscribe((p, kind) => { if (kind === 'load' && p.rootIds.length) { setTab('size'); go('make'); } }), [go]);

  // A phone shows nothing as selected, and the commands of the editor select what they made.
  const selected = useApp((s) => s.selection.length > 0);
  useEffect(() => { if (selected) A.setSelection([]); }, [selected]);

  const picture = !fresh && !!n && (made?.traced ? !!made.from.own : n.artwork.source?.kind === 'png');
  const shownTab: Tab = fresh || (tab === 'picture' && !picture) ? 'size' : tab;
  const words = n && !n.artwork.text ? wordsOn(n) : [];
  const parts = project.rootIds.filter((id) => project.nodes[id]?.visible && project.nodes[id]?.role === 'solid');
  const ready = !fresh && !work.busy && !drawing && current && parts.length > 0 && parts.every((id) => results.get(id)?.bounds && !faultOf(project, results, id));
  const issues = !fresh && current ? flowIssues(project, results, project.rootIds) : [];
  const name = step === 'cookie' ? null : fresh?.name ?? designName(project);

  const make = step === 'make', traced = made?.traced;
  const flat = !make || fresh ? null
    : shownTab === 'picture' && n && made && traced ? <PictureStage key={n.id} n={n} made={{ ...made, traced }} work={work} tool={tool} onHint={setHint} />
      : shownTab === 'words' && n && words.length ? <WordsStage n={n} words={words} chosen={word ?? words.at(-1)!.key} choose={setWord} /> : null;
  // The layers of the sliced file take the place of the parts, and the way back is under them.
  const layered = useLayers((s) => !!s.kept) && step === 'save' && !saving.file, layers = useLayers((s) => s.open) && layered;
  const show3D = step !== 'cookie' && !fresh && !flat && there && !layers;
  const [seen, setSeen] = useState(false);
  if (show3D && !seen) setSeen(true);

  const toCookies = () => { work.leave(); go('cookie'); };
  const back = () => {
    if (step === 'save') return saving.file ? saving.again() : go('make');
    toCookies();
  };
  const goOn = there && !fresh && <button type="button" className="phone-primary" onClick={() => go('make')}>Go on with {designName(project)}</button>;
  return <div className="phone" data-testid="phone" data-step={step} data-layers={layers || undefined}><div className="phone-app">
    <header>
      {step === 'cookie' ? <span className="phone-mark"><Cookie aria-hidden /></span> : <button type="button" aria-label="Back" onClick={back}><ChevronLeft aria-hidden /></button>}
      {name === null || fresh ? <h1><span>{name ?? 'Charm Studio'}</span></h1> : <Name key={project.id} name={name} />}
      {step !== 'cookie' && <>
        <button type="button" aria-label="Undo" disabled={!!fresh || !(work.busy || canUndo())} onClick={() => { if (!work.cancel()) A.undo(); }}><Undo2 aria-hidden /></button>
        <button type="button" aria-label="Redo" disabled={!!fresh || work.busy || !redo} onClick={A.redo}><Redo2 aria-hidden /></button>
      </>}
      <MenuButton className="phone-menu" title="Menu" menu="Menu" words={false} testId="phone-menu" label={<Menu aria-hidden />} entries={() => [
        { label: 'New cookie', icon: CirclePlus, run: () => { setWay('shape'); go('cookie'); } },
        { label: 'My designs', icon: Images, run: () => { setWay('mine'); go('cookie'); } },
        { label: 'Open a 3D model', hint: 'To split, color and print it', icon: Box, run: () => model.current?.click() },
        { label: 'Inventory', hint: 'What you have at home', icon: Package, run: openInventory },
        hasPrinters && { label: 'Printers', hint: 'How they are', icon: Activity, run: openPrinters },
        { label: EDITOR_NAME, hint: 'For all 3D work', icon: Box, run: () => { computer(); goToTab('editor'); } },
        'separator',
        { label: 'Dark theme', icon: Moon, checked: theme === 'dark', run: () => setPrefs({ theme: theme === 'dark' ? 'light' : 'dark' }) },
        !onHomeScreen() && { label: 'Put on Home Screen', icon: SquarePlus, run: () => setHome(true) },
        { label: 'Computer layout', hint: 'All tools and tabs', icon: Monitor, run: computer },
      ]} />
    </header>
    <ol className="phone-steps" aria-label="Steps">{STEPS.map((s, i) => <li key={s.id} aria-current={s.id === step ? 'step' : undefined} data-done={i < STEPS.findIndex((x) => x.id === step) || undefined}>{s.name}</li>)}</ol>

    {make && <Drawing work={work} onOther={toCookies} />}
    {flat}
    {seen && <View3D hidden={!show3D} n={n} busy={work.busy} chips={layered ? <LayersChips /> : undefined} />}
    <div className="phone-over" ref={setOver} />
    {/* No list of types here either: an iPhone does not know them. */}
    <input ref={model} type="file" hidden aria-label="3D model" data-testid="phone-model" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) openModelHere(f); }} />

    <main>
      <h2 ref={title} tabIndex={-1} className="sr-only">{step === 'cookie' ? 'Choose a cookie' : step === 'make' ? 'Make it yours' : 'Save'}</h2>
      <div hidden={step !== 'cookie'} className="phone-panel" tabIndex={0}>
        {step === 'cookie' && <MyPrinters all />}
        <Choose shown={step === 'cookie'} way={way} setWay={setWay} bar={step === 'cookie' ? bar : null} goOn={goOn} onChoose={(s) => { work.choose(s); setTab('size'); go('make'); }} onOpened={() => go('make')} />
      </div>
      {make && (n || fresh ? <Tabs tab={shownTab} picture={picture} ready={!fresh} onTab={(t) => { setTab(t); setTool(null); setHint(null); }}>
        {work.error && !fresh && <p role="alert" className="phone-alert" data-testid="phone-error">{work.error}</p>}
        {fresh || !n || shownTab === 'size' ? <SizeTab work={work} />
          : shownTab === 'style' ? <StyleTab n={n} />
            : shownTab === 'parts' ? <PartsTab n={n} />
              : shownTab === 'words' ? <WordsTab n={n} words={words} chosen={word} choose={setWord} />
                : <PictureTab work={work} tool={tool} setTool={setTool} hint={hint} />}
        {!fresh && <Notes notes={made?.notes ?? []} issues={issues} onLeaveOut={() => work.reading && work.ask({ reading: { ...work.reading, removeThin: true } })} />}
      </Tabs> : <div className="phone-panel" tabIndex={0}><p>You can look at this design here and save it.</p><button type="button" onClick={computer}><Monitor aria-hidden />Change it in the computer layout</button><Notes notes={[]} issues={issues} /></div>)}
      {step === 'save' && <div className="phone-panel" tabIndex={0}>
        <SaveStep ready={ready} waiting={work.busy || drawing || !current} saving={saving} issues={issues} stage={over} bar={bar} toPrint={() => { computer(); goToTab('print'); }} />
      </div>}
    </main>

    <div className="phone-bar" ref={setBar}>
      {make && <MainButton ready={!fresh && !work.busy && there} waiting={work.busy} onPress={() => go('save')} testId="phone-next">Next: save</MainButton>}

    </div>
    {home && <HomeScreen onClose={() => {
      setHome(false);
      // Safari does not focus a button that is tapped, so the dialog has nothing to go back to.
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.phone-menu')?.focus());
    }} />}
    {inventory && <PhoneInventory />}
    {printers && <PhonePrinters />}
    <ContextMenu /><Toasts /><RecoveryDialog device="phone" />
  </div></div>;
}
