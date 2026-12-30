/**
 * Step 1 on the phone: the ways to a cookie, with the names they have on the computer. The ready-made
 * shapes are in view at once; the rest of them, and the other ways, are one tap away.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Cookie, FolderOpen, Image as ImageIcon, Images, Type } from 'lucide-react';
import { addSavedCookie, defaultTextSpec } from '@charm-studio/document';
import type { ShapeCard } from '@charm-studio/persistence';
import type { Region } from '@charm-studio/contours';
import { docStore, toast } from '../state/app';
import { featuredShapes, findShapes, libraryFile, libraryGroups, libraryShapes, libraryUrl, mineId } from '../state/cookieLibrary';
import { keepDesign, openDesignId } from '../state/designs';
import { copyDesigns, useShared } from '../state/sharedDesigns';
import { useLists } from '../state/sharedLists';
import { openCookieShape, refreshShapes, shapeProblem, shapesFromFile, useShapeLibrary } from '../state/shapeLibrary';
import { plural } from '../state/wording';
import { fonts } from '../text/fonts';
import { DesignPictureView, onlyHere, useDesigns, whenKept } from '../ui/MyDesigns';
import { ShapePicture } from '../ui/MyShapes';
import { HelpMark } from '../ui/HelpMark';
import { SharedLine } from '../ui/SharedLine';
import { boundsOfRegions, regionsPath } from '../ui/StartParts';
import { useKept } from '../state/kept';
import { newDesign, openFile, openMine, source, type Source } from './cookie';
import { Fold } from './Fold';
import { kindOf, pictureName, readPicture } from './picture';

export type Way = 'shape' | 'picture' | 'name' | 'mine';
/** `title` as on the computer; `short` fits on one line beside the three others. */
const WAYS: readonly { id: Way; title: string; short: string; Icon: typeof Cookie }[] = [
  { id: 'shape', title: 'Pick a shape', short: 'Shape', Icon: Cookie },
  { id: 'picture', title: 'Use a picture', short: 'Picture', Icon: ImageIcon },
  { id: 'name', title: 'Write a name', short: 'Name', Icon: Type },
  { id: 'mine', title: 'My designs', short: 'Designs', Icon: Images },
];
/** So many tiles before "Show all". */
const SHAPES = 9, MINE = 4;
/** Named one by one, an iPhone hands its photos over as JPEG; with "any picture" it would send HEIC, which most programs cannot read. */
export const PICTURES = 'image/jpeg,image/png,image/svg+xml,.jpg,.jpeg,.png,.svg';

interface Chosen {
  /** Where the main button goes, at the bottom of the screen. */
  bar: HTMLElement | null;
  /** The cookie that is there already, to go on with. */
  goOn: ReactNode;
  /** A new cookie from here. */
  onChoose: (s: Source) => void;
  /** Show the design that is open. One that is loaded shows by itself. */
  onOpened: () => void;
}

/** `shown`: the person is choosing. What was typed and opened here stays for the next time. */
export function Choose({ shown, way, setWay, ...on }: Chosen & { shown: boolean; way: Way; setWay: (w: Way) => void }) {
  return <>
    <div className="phone-ways" role="group" aria-label="Ways to a cookie">
      {WAYS.map(({ id, title, short, Icon }) => <button key={id} type="button" aria-label={title} aria-pressed={way === id} onClick={() => setWay(id)}><Icon aria-hidden />{short}</button>)}
    </div>
    {way === 'shape' ? <Shapes {...on} /> : way === 'picture' ? <Picture {...on} /> : way === 'name' ? <Name {...on} /> : shown && <Mine {...on} />}
  </>;
}

const inBar = (bar: HTMLElement | null, button: ReactNode) => bar && createPortal(button, bar);

function Shapes({ onChoose, bar, goOn }: Chosen) {
  const [find, setFind] = useState(''), [group, setGroup] = useState(''), [all, setAll] = useState(false);
  const looking = !!find.trim() || !!group;
  const found = looking ? findShapes(find, group || null) : featuredShapes;
  const shown = looking || all ? found : found.slice(0, SHAPES);
  return <>
    <div className="phone-find">
      <input type="search" value={find} placeholder="Find a shape" aria-label="Find a shape" enterKeyHint="search" autoComplete="off" onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      <select value={group} aria-label="Kind of shape" onChange={(e) => setGroup(e.target.value)}>
        <option value="">All kinds</option>
        {libraryGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
    </div>
    <div className="phone-shapes" data-testid="phone-shapes">
      {shown.map((s) => <button key={s.id} type="button" onClick={() => onChoose(source({ name: s.name, picture: () => libraryFile(s.id), preview: libraryUrl(s.id) }))}>
        <img src={libraryUrl(s.id)} alt="" loading="lazy" draggable={false} />{s.name}
      </button>)}
    </div>
    {!found.length && <p role="status">No shape has that name. Try another word, or use a picture of your own.</p>}
    {found.length > shown.length && <button type="button" onClick={() => setAll(true)}>Show all {libraryShapes.length} shapes</button>}
    {inBar(bar, goOn)}
  </>;
}

/** Reads the photo once, however often the size changes. */
export function fromPicture(file: File): Source {
  let read: Promise<File> | undefined;
  return source({ name: pictureName(file.name), own: true, picture: () => (read ??= readPicture(file)), preview: URL.createObjectURL(file) });
}

/** A button that opens the phone's own way to choose a file. */
export function FileButton({ children, className, accept, testId, onFile }: { children: ReactNode; className?: string; accept?: string; testId: string; onFile: (f: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return <>
    <button type="button" className={className} onClick={() => input.current?.click()}>{children}</button>
    <input ref={input} type="file" hidden accept={accept} data-testid={testId} onChange={(e) => {
      const f = e.target.files?.[0];
      // The same file can be chosen again.
      e.target.value = '';
      if (f) onFile(f);
    }} />
  </>;
}

function Picture({ onChoose, bar }: Chosen) {
  return <>
    <div className="phone-tip">
      <svg viewBox="0 0 120 84" aria-hidden><rect x="22" y="6" width="76" height="72" rx="6" className="tip-paper" /><path d="M46 34C40 14 52 12 56 30h8c4-18 16-16 10 4 10 12 2 32-14 32S36 46 46 34Z" className="tip-line" /><circle cx="54" cy="46" r="2.4" className="tip-dot" /><circle cx="66" cy="46" r="2.4" className="tip-dot" /></svg>
      <p className="phone-line">Dark lines on white paper work best <HelpMark name="Which pictures work?">Take a photo of a drawing in even light, or choose a drawing that you have.</HelpMark></p>
    </div>
    {inBar(bar, <FileButton className="phone-primary" accept={PICTURES} testId="phone-picture" onFile={(f) => onChoose(fromPicture(f))}><ImageIcon aria-hidden />Choose a picture</FileButton>)}
    <Fold title="A person, a pet or a cookie?"><p>A photo of one has to be drawn first. ChatGPT does that, on your computer only: choose “Turn a photo into a cookie” there.</p></Fold>
  </>;
}

/** The name on its cookie, in the letters it will have, while it is typed. */
function NameCookie({ words, sample }: { words: string; sample: boolean }) {
  const [art, setArt] = useState<readonly Region[]>([]);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      const spec = defaultTextSpec(words);
      fonts().outlines(spec.fontId, spec).then((o) => { if (live) setArt(o.regions); }, () => undefined);
    }, 120);
    return () => { live = false; clearTimeout(timer); };
  }, [words]);
  const b = boundsOfRegions(art);
  if (!b) return <div className="phone-name-cookie" />;
  const edge = 0.42 * (b.y1 - b.y0), x = b.x0 - 1.6 * edge, y = -b.y1 - edge, w = b.x1 - b.x0 + 3.2 * edge, h = b.y1 - b.y0 + 2 * edge;
  return <svg className={`phone-name-cookie${sample ? ' sample' : ''}`} viewBox={`${x - 1} ${y - 1} ${w + 2} ${h + 2}`} aria-hidden data-testid="phone-name-cookie"><rect x={x} y={y} width={w} height={h} rx={h / 2} /><path d={regionsPath(art)} /></svg>;
}

function Name({ onChoose, bar }: Chosen) {
  const [words, setWords] = useKept('phone.name', () => '');
  // The letters are ready by the time the name is typed.
  useEffect(() => { const spec = defaultTextSpec('a'); void fonts().outlines(spec.fontId, spec).catch(() => undefined); }, []);
  return <form id="phone-name" onSubmit={(e) => {
    e.preventDefault();
    // Puts the keyboard away.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (words.trim()) onChoose(source({ name: words.trim() }));
  }}>
    <NameCookie words={words.trim() || 'Mia'} sample={!words.trim()} />
    <label>Name<input value={words} placeholder="Mia" maxLength={40} enterKeyHint="done" autoCapitalize="words" autoComplete="off" autoCorrect="off" spellCheck={false} onChange={(e) => setWords(e.target.value)} /></label>
    {inBar(bar, <button type="submit" form="phone-name" className="phone-primary" disabled={!words.trim()}>Use this name</button>)}
  </form>;
}

function Mine({ onChoose, onOpened, bar, goOn }: Chosen) {
  const [turn, setTurn] = useState(0), [all, setAll] = useState(false), [busy, setBusy] = useState(false);
  const designs = useDesigns(turn), shapes = useShapeLibrary((s) => s.cards), problem = useShapeLibrary((s) => s.problem), shared = useShared((s) => s.offered), away = useShared((s) => s.away);
  // Shapes that the folder has too are safe there.
  const shapesHere = useLists((s) => !s.offered || s.shapes !== null) && !!shapes?.length;
  useEffect(() => {
    // The open design as it is now, too.
    void keepDesign().then(() => { setTurn((t) => t + 1); void copyDesigns(); });
    void refreshShapes();
  }, []);
  const act = (work: () => Promise<void>) => {
    setBusy(true);
    void work().finally(() => setBusy(false));
  };
  const openDesign = (id: string) => (openDesignId() === id ? onOpened() : act(() => openMine(id)));
  const openShape = (c: ShapeCard) => act(async () => {
    if (c.kind === 'pieces') return onChoose(source({ name: c.name, picture: () => libraryFile(mineId(c.id)) }));
    try {
      const cookie = await openCookieShape(c.id);
      newDesign(c.name);
      addSavedCookie(docStore, cookie, c.name);
      onOpened();
    } catch (e) {
      toast(shapeProblem(`“${c.name}” did not open.`, e), 'error', 8000);
    }
  });
  const chosen = (f: File) => act(async () => {
    const kind = await kindOf(f);
    if (kind === 'design') await openFile(f);
    else if (kind === 'shapes') {
      try {
        const { added, skipped } = await shapesFromFile(f);
        toast(`${plural(added.length, 'shape')} added to My shapes.${skipped ? ` ${skipped} could not be read.` : ''}`, skipped ? 'warning' : 'success', 6000);
      } catch (e) {
        toast(shapeProblem('No shapes were added.', e), 'error', 9000);
      }
    } else if (kind === 'model') toast('This is a 3D model. 3D models open on a computer.', 'info', 7000);
    else if (kind === 'other') toast('This file cannot be opened here. Choose a design or a shapes file that you saved before, or a picture.', 'warning', 8000);
    else onChoose(fromPicture(f));
  });
  const open = openDesignId(), more = (designs?.length ?? 0) > MINE || (shapes?.length ?? 0) > MINE;
  const first = <T,>(list: readonly T[]) => (all ? list : list.slice(0, MINE));
  return <>
    {designs && !designs.length && !shapes?.length && <div className="phone-tip"><Cookie aria-hidden /><p>Every cookie you make is kept here by itself.</p></div>}
    {!!designs?.length && <div className="phone-mine" data-testid="phone-designs">
      {first(designs).map((c) => <button key={c.id} type="button" disabled={busy} onClick={() => openDesign(c.id)}>
        <span className="design-picture"><DesignPictureView card={c} /></span>{c.name}<small>{c.id === open ? 'Open now' : whenKept(c.savedAt)}</small>{shared && c.waiting && <small>{onlyHere()}</small>}
      </button>)}
    </div>}
    {!!shapes?.length && <>
      <h3>My shapes</h3>
      <SharedLine kind="shapes" />
      <div className="phone-mine" data-testid="phone-my-shapes">
        {first(shapes).map((c) => <button key={c.id} type="button" disabled={busy} onClick={() => openShape(c)}><ShapePicture picture={c.picture} />{c.name}</button>)}
      </div>
    </>}
    {problem && <p role="alert">{problem.split('\n')[0]}</p>}
    {more && !all && <button type="button" onClick={() => setAll(true)}>Show all</button>}
    {/* No list of types: an iPhone would grey out the design files, whose type it does not know. */}
    <FileButton testId="phone-file" onFile={chosen}><FolderOpen aria-hidden />Open a file</FileButton>
    {shared && <p>Your designs are the same here and on your computer.{away ? ' It cannot be reached now; this is tried again by itself.' : ''}</p>}
    {inBar(bar, goOn)}
    {!shared ? <Fold title="Kept on this phone only"><p>If you do not come back here for a week, the phone may delete them. Send the ones you want to keep to your computer.</p></Fold>
      : (designs?.some((c) => c.waiting) || shapesHere) && <p>{[designs?.some((c) => c.waiting) && `Designs marked “${onlyHere()}”`, shapesHere && 'My shapes'].filter(Boolean).join(' and ')} are kept on this phone only. If you do not come back here for a week, the phone may delete them.</p>}
  </>;
}
