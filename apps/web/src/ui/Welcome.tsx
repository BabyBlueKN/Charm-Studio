/**
 * The welcome screen (W-16a): what people see while the project is empty. Picture cards for each way
 * to start, the ready-made shapes, and a saved project. In simple mode it fills the workspace. In the
 * 3D Editor it is a small card over the plate: open a 3D file, or start with a basic shape. It steps
 * aside while something is dragged in or carried.
 */
import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { FolderOpen, PenTool, Type } from 'lucide-react';
import type { PrimitiveKind } from '@charm-studio/document';
import { cookieShape, cookieShapeBox, type CookieShape } from '@charm-studio/contours';
import type { XY } from '../state/artworkFrame';
import * as A from '../state/actions';
import { useApp } from '../state/app';
import { featuredShapes, libraryShapes, libraryUrl, loadedLoops, loadLoops, type LibraryShape } from '../state/cookieLibrary';
import { COMPANION_FILE, EDITOR_ACCEPT, MODEL_ACCEPT, SHAPE_FILE } from '../state/fileKinds';
import { GO_ON, useWaiting } from '../state/drawings';
import { closePages, openImport, openPage, usePage } from '../state/pages';
import { openModelFile } from '../split/model';
import { openCookieDrawing } from '../sketch/SketchDialog';
import { useCarry } from '../state/carry';
import { useAppTab, useSimple } from '../state/uiMode';
import { useWorkspace } from '../state/workspace';
import { newSetFromLibrary } from './CookieLibrary';
import { LearnButton } from '../lessons/LearnPanel';
import { MakeFromPictures } from '../generate/MakeFromPictures';
import { goToTab } from './AppTabs';
import { PrimitiveIcon } from './icons';
import { openAddPanel } from './Library';
import { DesignPictureView, useDesigns } from './MyDesigns';

/** `booted`: the last design has been looked for, so the project really is empty. `leftFor`: the project whose welcome was closed. */
const useWelcomeState = create<{ booted: boolean; leftFor: string | null }>(() => ({ booted: false, leftFor: null }));
export const welcomeReady = (): void => useWelcomeState.setState({ booted: true });

/** Whether the welcome screen shows: an empty project, with nothing else going on. */
export function useWelcome(): boolean {
  const empty = useApp((s) => s.project.rootIds.length === 0);
  const id = useApp((s) => s.project.id);
  const left = useWelcomeState((s) => s.leftFor === id);
  const adding = useWorkspace((s) => s.addOpen);
  return usePage() === null && empty && !left && !adding;
}

/** The 3D Splitter has nothing to add parts with, so its start shows whenever there is nothing to cut. */
export function useSplitStart(): boolean {
  const empty = useApp((s) => s.project.rootIds.length === 0);
  const splitter = useAppTab() === 'splitter';
  return usePage() === null && empty && splitter;
}

/** The picture page with its photo part open: the photo is redrawn there, then built like a drawing. */
function openPhoto(): void {
  openPage('picture');
  requestAnimationFrame(() => {
    const photo = document.querySelector<HTMLDetailsElement>('details[data-testid="redraw-disclosure"]');
    if (!photo) return;
    photo.open = true;
    photo.scrollIntoView({ block: 'nearest' });
  });
}

/** The ways to start, in one order and with one name everywhere (welcome screen and Create menu). */
export const STARTS: readonly { id: 'shape' | 'draw' | 'picture' | 'photo' | 'name'; title: string; text: string; run: () => void }[] = [
  { id: 'shape', title: 'Pick a shape', text: 'Heart, star, gingerbread person and more.', run: () => openPage('studio') },
  { id: 'draw', title: 'Draw a shape', text: 'Put down corners and curves to make your own.', run: openCookieDrawing },
  { id: 'picture', title: 'Use a picture', text: 'A drawing or a logo from your computer.', run: () => openPage('picture') },
  { id: 'photo', title: 'Turn a photo into a cookie', text: 'ChatGPT redraws a cookie photo as a clean drawing.', run: openPhoto },
  { id: 'name', title: 'Write a name', text: 'A name or a short message on your cookie.', run: () => openPage('text') },
];

/** A hidden file field for saved projects, and for 3D models where they can be used, and the function that opens it. */
export function useOpenProject(testId: string): [React.ReactNode, () => void] {
  const input = useRef<HTMLInputElement>(null);
  const place = useAppTab(), editor = place === 'editor', splitter = place === 'splitter';
  return [
    <input
      key="open-project"
      ref={input}
      type="file"
      accept={editor ? EDITOR_ACCEPT : splitter ? `${MODEL_ACCEPT},.wcad,application/json` : '.wcad,application/json'}
      hidden
      multiple={editor}
      data-testid={testId}
      onChange={(e) => {
        const files = Array.from(e.target.files ?? []);
        const f = files.find(x => SHAPE_FILE.test(x.name) || /\.(wcad|json)$/i.test(x.name)) ?? files[0];
        if (editor && f && (SHAPE_FILE.test(f.name) || COMPANION_FILE.test(f.name))) window.dispatchEvent(new CustomEvent('open-shapes', { detail: files }));
        else if (splitter && f && SHAPE_FILE.test(f.name)) {
          closePages();
          void openModelFile(f);
        } else if (f) void A.openProjectFile(f);
        e.target.value = '';
      }}
    />,
    () => input.current?.click(),
  ];
}

/* ------------------------------------------------------------------ pictures */

const ring = (r: readonly (readonly [number, number])[]) => r.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${(-y).toFixed(1)}`).join('') + 'Z';
const shapePath = (id: CookieShape, size: number) => cookieShape(id, ...cookieShapeBox(id, size)).flatMap((g) => [g.outer, ...g.holes]).map(ring).join('');

/** A cookie: dough in the shape, with a pressed line inside the edge. */
function CookieShapeArt({ id, size, x, y, turn = 0, rim = true, children }: { id: CookieShape; size: number; x: number; y: number; turn?: number; rim?: boolean; children?: React.ReactNode }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn})`}>
      <path className="wa-dough" d={shapePath(id, size)} />
      {rim && <path className="wa-line" d={shapePath(id, size * 0.8)} />}
      {children}
    </g>
  );
}

const PETALS = [0, 72, 144, 216, 288];
const Flower = ({ className }: { className: string }) => (
  <g className={className}>
    {PETALS.map((a) => <ellipse key={a} cx="0" cy="-12" rx="7.5" ry="9.5" transform={`rotate(${a})`} />)}
    <circle r="6" />
  </g>
);

const ART: Record<(typeof STARTS)[number]['id'], React.ReactNode> = {
  shape: (
    <>
      <CookieShapeArt id="star" size={54} x={42} y={62} turn={-12} />
      <CookieShapeArt id="cloud" size={54} x={161} y={64} turn={8} />
      <path className="wa-cutter" d={shapePath('heart', 78)} transform="translate(101 52)" />
      <CookieShapeArt id="heart" size={62} x={101} y={52} />
    </>
  ),
  draw: (
    <>
      <path className="wa-dough" d="M66 92V52l34-32 34 32v40z" />
      <path className="wa-cutter" d="M66 52v40h68V52L100 20z" />
      {[[66, 52], [66, 92], [134, 92], [134, 52], [100, 20]].map(([x, y]) => <circle key={`${x},${y}`} className="wa-dot" cx={x} cy={y} r="4" />)}
    </>
  ),
  picture: (
    <>
      <g transform="translate(66 55) rotate(-7)">
        <rect className="wa-paper" x="-30" y="-38" width="60" height="76" rx="5" />
        <Flower className="wa-drawn" />
      </g>
      <path className="wa-arrow" d="M104 55h13m-5-5 5 5-5 5" />
      <CookieShapeArt id="flutedCircle" size={66} x={158} y={55}><Flower className="wa-line wa-solid" /></CookieShapeArt>
    </>
  ),
  photo: (
    <>
      <g transform="translate(66 55) rotate(-7)">
        <rect className="wa-paper" x="-34" y="-40" width="68" height="80" rx="5" />
        <rect className="wa-photo" x="-28" y="-34" width="56" height="54" rx="3" />
        <CookieShapeArt id="gingerbread" size={46} x={0} y={-7} turn={6} rim={false} />
      </g>
      <path className="wa-arrow" d="M106 55h13m-5-5 5 5-5 5" />
      <CookieShapeArt id="gingerbread" size={82} x={158} y={55} rim={false}>
        <g className="wa-line wa-ink"><circle cx="-5" cy="-28" r="1.5" /><circle cx="5" cy="-28" r="1.5" /><path d="M-5 -22q5 4.5 10 0M-31 -12q4 4 1 9M31 -12q-4 4 -1 9M-20 32q4 -5 9 -3M20 32q-4 -5 -9 -3" /><circle cy="-7" r="2" /><circle cy="3" r="2" /></g>
      </CookieShapeArt>
    </>
  ),
  name: (
    <CookieShapeArt id="plaque" size={124} x={100} y={55}><text className="wa-name" textAnchor="middle" y="9">Emma</text></CookieShapeArt>
  ),
};

/** The area a closed loop encloses (shoelace). */
const areaOf = (l: XY[]) => Math.abs(l.reduce((s, [x, y], i) => { const [u, v] = l[(i + 1) % l.length]!; return s + x * v - u * y; }, 0)) / 2;

/** A library shape drawn as a baked cookie: its outer loop is the dough, its lines are pressed in. */
function ShapeCookie({ id }: { id: string }) {
  const [loops, setLoops] = useState<XY[][]>(() => loadedLoops(id) ?? []);
  useEffect(() => {
    let live = true;
    void loadLoops(id).then((l) => { if (live) setLoops(l); });
    return () => { live = false; };
  }, [id]);
  // Until it is read (or if that fails) the plain drawing shows.
  if (!loops.length) return <img src={libraryUrl(id)} alt="" draggable={false} />;
  const outer = loops.reduce((a, b) => (areaOf(b) > areaOf(a) ? b : a));
  const reach = Math.max(...outer.flatMap(([x, y]) => [Math.abs(x), Math.abs(y)])) * 1.08;
  return (
    <svg viewBox={`${-reach} ${-reach} ${2 * reach} ${2 * reach}`} aria-hidden="true">
      <path className="wa-dough" d={ring(outer)} />
      <path className="wa-press" d={loops.map(ring).join('')} />
    </svg>
  );
}

/* ------------------------------------------------------------------ the screen */

/** The basic shapes that are used most: beside each other here, and at once in the tools of the 3D Editor. */
export const BASICS: readonly { kind: PrimitiveKind; word: string }[] = [{ kind: 'box', word: 'Box' }, { kind: 'cylinder', word: 'Cylinder' }, { kind: 'sphere', word: 'Ball' }, { kind: 'cone', word: 'Cone' }];

/** As many ready-made shapes as fit one row; the rest is in the Add panel. */
const SHOWN = 8;
/** And as many of the user's own, newest first. */
const MINE = 2;

export function Welcome() {
  const simple = useSimple();
  const booted = useWelcomeState((s) => s.booted);
  const [over, setOver] = useState(false), carried = useCarry((s) => s.item !== null);
  const [input, openProject] = useOpenProject('welcome-open-input');
  const cards = useDesigns(booted);
  const waiting = useWaiting('cookie'), titleOf = (s: (typeof STARTS)[number]) => (s.id === 'draw' && waiting ? GO_ON : s.title);

  // With all tools the 3D view takes drops, so the card is out of the way during any drag.
  useEffect(() => {
    if (simple) return;
    const on = () => setOver(true);
    const off = (e: DragEvent) => { if (e.type !== 'dragleave' || !e.relatedTarget) setOver(false); };
    window.addEventListener('dragenter', on, true);
    window.addEventListener('dragleave', off, true);
    window.addEventListener('dragend', off, true);
    window.addEventListener('drop', off, true);
    return () => {
      window.removeEventListener('dragenter', on, true);
      window.removeEventListener('dragleave', off, true);
      window.removeEventListener('dragend', off, true);
      window.removeEventListener('drop', off, true);
    };
  }, [simple]);

  const leave = () => useWelcomeState.setState({ leftFor: useApp.getState().project.id });

  if (!simple) {
    if (!booted || over || carried) return null;
    return (
      <section className="welcome-card" aria-labelledby="editor-start" data-testid="welcome">
        <h1 id="editor-start">What would you like to make?</h1>
        <div className="welcome-files">
          <button type="button" className="btn btn-primary welcome-file" data-testid="welcome-open" onClick={openProject}><FolderOpen aria-hidden /> Open a 3D file</button>
          <MakeFromPictures short />
        </div>
        <p>STL, OBJ, GLB, 3MF or STEP. You can also drop it anywhere here.</p>
        <h2>Or start with a shape</h2>
        <div className="welcome-quick">
          {BASICS.map((s) => <button key={s.kind} type="button" className="welcome-mini" data-testid={`start-${s.kind}`} onClick={() => void A.addPrimitive(s.kind)}><PrimitiveIcon kind={s.kind} size={30} /><span>{s.word}</span></button>)}
          <button type="button" className="welcome-mini" data-testid="start-text" onClick={() => openPage('text')}><Type aria-hidden /><span>Text</span></button>
          <button type="button" className="welcome-mini" data-testid="start-sketch" onClick={() => goToTab('sketch')}><PenTool aria-hidden /><span>Sketch</span></button>
        </div>
        {input}
        <div className="welcome-links">
          <button type="button" className="link-btn" data-testid="welcome-empty" onClick={leave}>Start with an empty plate</button>
        </div>
      </section>
    );
  }

  const drop = (e: React.DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files[0];
    if (!f) return;
    if (/\.(wcad|json)$/i.test(f.name)) void A.openProjectFile(f);
    else openImport({ file: f });
  };
  const more = libraryShapes.length > SHOWN;
  const mine = cards?.slice(0, MINE) ?? [];
  return (
    <section
      className={`welcome${over ? ' over' : ''}`}
      aria-labelledby="welcome-title"
      data-testid="welcome"
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
      onDrop={drop}
    >
      {booted && (
        <div className="welcome-in">
          <header>
            <h1 id="welcome-title">What cookie would you like to make?</h1>
            <p>Choose how to start. You get a cookie cutter and a matching stamp to print on your 3D printer. <LearnButton /></p>
          </header>

          <div className="welcome-starts">
            {STARTS.map((s) => (
              <button key={s.id} type="button" className="welcome-start" data-testid={`welcome-${s.id}`} onClick={s.run}>
                <span className="welcome-art"><svg viewBox="0 0 200 110" aria-hidden="true">{ART[s.id]}</svg></span>
                <strong>{titleOf(s)}</strong>
                <span>{s.text}</span>
              </button>
            ))}
          </div>

          <div className="welcome-more">
            <section aria-labelledby="welcome-ready">
              <div className="welcome-head">
                <h2 id="welcome-ready">Ready-made cookies</h2>
                {more && <button type="button" className="link-btn" data-testid="welcome-all" onClick={() => { leave(); openAddPanel(); }}>See all {libraryShapes.length}</button>}
              </div>
              <div className={`welcome-shapes${libraryShapes.length <= 3 ? ' few' : ''}`}>
                {featuredShapes.slice(0, SHOWN).map((s: LibraryShape) => (
                  <button key={s.id} type="button" className="welcome-shape" data-testid={`welcome-shape-${s.id}`} onClick={() => void newSetFromLibrary(s)}>
                    <ShapeCookie id={s.id} />
                    <span>{s.name}</span>
                    {libraryShapes.length <= 3 && <small>Make this one</small>}
                  </button>
                ))}
              </div>
            </section>
            <section aria-labelledby="welcome-back">
              <div className="welcome-head">
                <h2 id="welcome-back">{mine.length ? 'My designs' : 'Made one before?'}</h2>
                {mine.length > 0 && <button type="button" className="link-btn" data-testid="welcome-designs" onClick={() => openPage('designs')}>See all {cards!.length > 1 ? cards!.length : ''}</button>}
              </div>
              {mine.length > 0 && (
                <div className="welcome-mine">
                  {mine.map((c) => (
                    <button key={c.id} type="button" className="welcome-shape" data-testid="welcome-design" aria-label={`Open ${c.name}`} title={c.name} onClick={() => void A.openDesign(c.id)}>
                      <span className="design-picture"><DesignPictureView card={c} /></span>
                      <span>{c.name}</span>
                    </button>
                  ))}
                </div>
              )}
              <button type="button" className="btn welcome-open" data-testid="welcome-open" onClick={openProject}><FolderOpen aria-hidden /> Open a saved project</button>
              {input}
              <a className="link-btn" href="?stickers" target="_blank" rel="noopener">Photo &amp; Stickers</a>
              <button type="button" className="link-btn" data-testid="welcome-handles" onClick={() => goToTab('handles')}>Make handles only</button>
              <button type="button" className="link-btn" data-testid="welcome-empty" onClick={leave}>Start with an empty workspace</button>
            </section>
          </div>
        </div>
      )}
      {over && <p className="welcome-drop" role="status">Drop your picture here</p>}
    </section>
  );
}
