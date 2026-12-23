/**
 * The Cookie Cutter tab on a phone (W-27): choose a cookie, its size, look at it in 3D, save. One step
 * under the other, and each is there only when it can be done. The page shows the cookie of the open
 * design, so after a reload, or with a design or a file that is opened again, it goes on where it was.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Cookie, Maximize, Smartphone } from 'lucide-react';
import { studioDefaults } from '@charm-studio/defaults';
import { docStore, toast, useApp, viewportRef } from '../state/app';
import { designName } from '../state/designs';
import { flowIssues } from '../state/flow';
import { regionsFor, useCookieOutline } from '../ui/cookiePreview';
import { MainButton } from '../ui/MainButton';
import { Problem } from '../ui/Problem';
import { boundsOfRegions, COOKIE_SIZES, CookiePicture, PlainNotes } from '../ui/StartParts';
import { ViewportPanel } from '../ui/ViewportPanel';
import { RecoveryDialog, Toasts } from '../ui/Overlays';
import { Choose } from './Choose';
import { asItIs, changeCookie, cookieSize, draw, makeCookie, near, onlyCookie, sorry, source, type Draft, type Quick, type Source } from './cookie';
import { FileReady, SaveFor, type Ready } from './Save';
import './phone.css';

const preference = 'charm-studio:computer-layout';
const [min, max] = studioDefaults.shapeLongestRangeMm;
/** A size that is dragged or typed is drawn once it has been still for this long (ms). */
const STILL = 250;
/** After this long (ms) the page says why it takes so long. */
const LONG = 12_000;

/** The phone page is for phones, upright or on their side, until the person asks for the computer layout. */
export function usePhone(): { small: boolean; phone: boolean; choose: (layout: 'phone' | 'computer') => void } {
  // A phone on its side is as wide as a small window, but no window worked with a mouse counts for being low.
  const [query] = useState(() => window.matchMedia('(width < 768px), (height < 500px) and (pointer: coarse)'));
  const [small, setSmall] = useState(query.matches);
  const [computer, setComputer] = useState(() => {
    try { return localStorage.getItem(preference) === 'yes'; } catch { return false; }
  });
  useEffect(() => {
    const resize = () => setSmall(query.matches);
    query.addEventListener('change', resize);
    return () => query.removeEventListener('change', resize);
  }, [query]);
  return { small, phone: small && !computer, choose: (layout) => {
    setComputer(layout === 'computer');
    try { localStorage.setItem(preference, layout === 'computer' ? 'yes' : 'no'); } catch { /* This visit only. */ }
  } };
}

/** The way back from the computer layout, on a small screen only. */
export function ToPhone({ onPress }: { onPress: () => void }) {
  return <button type="button" className="btn to-phone" onClick={onPress}><Smartphone aria-hidden />Phone layout</button>;
}

/** The work on a cookie at one size. `last`: how it looked before this size, to show meanwhile. */
interface Drawn { from: Source; mm: number; quick?: Quick; draft?: Draft; last?: Draft | undefined; error?: string }
/** What is in the open design: this cookie at this size (`typed` as the person gave it), and its stamp. No size yet: an opened one is being measured. */
interface There { from: Source; mm: number | null; typed: string | null; epoch: number; stampId: string | null }
const same = (a: Source, b: Source) => a.key === b.key && !!a.removeThin === !!b.removeThin;

/** Everything in the 3D view as large as it fits, once the view has its size. */
const showAll = () => { requestAnimationFrame(() => viewportRef.current?.fitShown()); };

export function Phone({ computer }: { computer: () => void }) {
  const [from, setFrom] = useState<Source | null>(null);
  const [choosing, setChoosing] = useState(true);
  /** The size as it was typed; null until somebody does. */
  const [typed, setTyped] = useState<string | null>(null);
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const [there, setThere] = useState<There | null>(null);
  const [slow, setSlow] = useState(false);
  const [file, setFile] = useState<Ready | null>(null);
  const project = useApp((s) => s.project), results = useApp((s) => s.results);
  const current = useApp((s) => s.resultsProject === s.project);

  const opened = from?.opened;
  const mm = typed !== null ? Number(typed) : opened ? (there?.from === from ? there.mm : null) : studioDefaults.stampFootprintMm;
  const valid = mm !== null && (typed === null || (mm >= min && mm <= max));
  /** The open design has this cookie at this size. */
  const shown = !!from && !!there && there.epoch === docStore.loadEpoch && same(there.from, from) && ((!!opened && typed === null) || near(there.mm, mm));

  // An opened cookie is there already. While it is made in another size, the picture from before stays.
  const asOpened = useMemo(() => (opened?.stamp ? asItIs(opened.stamp) : undefined), [opened]);
  const mine = from && drawn && same(drawn.from, from) ? drawn : null, now = mine && near(mine.mm, mm) ? mine : null;
  const draft = opened && typed === null ? asOpened : now?.draft;
  const picture = draft ?? mine?.draft ?? mine?.last ?? asOpened;
  const working = !!from && !choosing && valid && !draft && !now?.error;
  /** Why this cookie cannot be made. */
  const problem = now?.error ?? draft?.notes.find((n) => n.tone === 'stop')?.text;
  const notes = draft?.notes.filter((n) => n.tone !== 'stop') ?? [];

  /** Where to go once the page is ready for it. */
  const [goal, setGoal] = useState<{ step: RefObject<HTMLElement | null> } | null>(null);
  const top = useRef<HTMLElement>(null), size = useRef<HTMLElement>(null), look = useRef<HTMLElement>(null), done = useRef<HTMLElement>(null);
  const go = (step: RefObject<HTMLElement | null>) => setGoal({ step });
  useEffect(() => {
    const at = goal?.step.current;
    at?.scrollIntoView();
    at?.querySelector<HTMLElement>('h2[tabindex]')?.focus({ preventScroll: true });
  }, [goal]);

  const choose = useCallback((next: Source, size: string | null = null) => {
    setFrom(next);
    setTyped(size);
    setChoosing(false);
  }, []);
  /** Show the design that is open now. */
  const inDesign = useRef(there);
  useEffect(() => { inDesign.current = there; }, [there]);
  const openHere = useCallback((): boolean => {
    const p = docStore.project, epoch = docStore.loadEpoch, was = inDesign.current;
    if (!p.rootIds.length) return false;
    // It was made or opened here: go on with it.
    if (was?.epoch === epoch) {
      choose(was.from, was.typed);
      return true;
    }
    const stamp = onlyCookie(p), next = source({ name: designName(p), opened: { stamp } });
    setThere({ from: next, mm: null, typed: null, epoch, stampId: stamp?.id ?? null });
    choose(next);
    if (stamp) cookieSize(stamp).then((mm) => setThere((t) => (t?.from === next ? { ...t, mm } : t)), () => {
      // It can be looked at and saved, like a design with several cookies.
      const only = { ...next, opened: { stamp: null } };
      setThere((t) => (t?.from === next ? { ...t, from: only } : t));
      setFrom((f) => (f === next ? only : f));
    });
    return true;
  }, [choose]);
  useEffect(() => {
    openHere();
    return docStore.subscribe((_, kind) => { if (kind === 'load' && openHere()) setGoal({ step: top }); });
  }, [openHere]);

  // Draw the cookie at the size that is asked for. Another choice or another size stops the work.
  const begun = useRef<number | null>(null);
  useEffect(() => {
    if (!from || mm === null || !valid || (from.opened && (typed === null || !from.opened.stamp))) return;
    const work = new AbortController(), here = () => !work.signal.aborted;
    const timer = setTimeout(() => {
      begun.current = from.key;
      draw(from, mm, work.signal, (quick) => { if (here()) setDrawn((d) => ({ from, mm, quick, last: d && same(d.from, from) ? d.draft ?? d.last : undefined })); })
        .then((draft) => { if (here() && draft) setDrawn({ from, mm, draft }); })
        .catch((e: unknown) => { if (here()) setDrawn({ from, mm, error: sorry(from, e) }); });
    }, begun.current === from.key ? STILL : 0);
    return () => { clearTimeout(timer); work.abort(); };
  }, [from, mm, valid, typed]);
  useEffect(() => {
    setSlow(false);
    if (!working) return;
    const timer = setTimeout(() => setSlow(true), LONG);
    return () => clearTimeout(timer);
  }, [working, from, mm]);

  const build = () => {
    if (!from || !draft || problem || mm === null) return;
    const id = there && there.from.key === from.key && there.epoch === docStore.loadEpoch && there.stampId && docStore.project.nodes[there.stampId] ? there.stampId : null;
    try {
      // Another size of the same cookie takes its place, so trying sizes does not fill My designs.
      if (id) changeCookie(id, draft);
      const stampId = id ?? makeCookie(from.name, draft);
      setThere({ from, mm, typed, epoch: docStore.loadEpoch, stampId });
      go(look);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Try another size.', 'error', 7000);
    }
  };

  const art = picture?.artwork ?? mine?.quick ?? null;
  const outline = useCookieOutline(art, picture?.settings ?? mine?.quick?.settings ?? null);
  const inView = shown && !choosing;
  const parts = project.rootIds.filter((id) => project.nodes[id]?.visible && project.nodes[id]?.role === 'solid');
  const ready = inView && current && parts.length > 0 && parts.every((id) => results.get(id)?.bounds && !results.get(id)?.error);
  const issues = inView && current ? flowIssues(project, results, project.rootIds) : [];
  const readyFile = inView && file?.project === project ? file : null;

  // The 3D view is made once and then only hidden: each new one takes a phone's memory and time.
  const [seen, setSeen] = useState(false), view = useRef<HTMLDivElement>(null);
  if (inView && !seen) setSeen(true);
  useEffect(() => {
    const v = viewportRef.current, box = view.current;
    if (!seen || !v || !box) return;
    // Only to look at. A finger also counts as a click there; a mouse turns with its left button.
    v.onPick = v.onBoxSelect = () => undefined;
    v.controls.mouseButtons.LEFT = v.controls.mouseButtons.RIGHT;
    // Shown again, or the phone was turned: everything is in view.
    let width = 0;
    const watch = new ResizeObserver(() => {
      if (box.clientWidth && box.clientWidth !== width) showAll();
      width = box.clientWidth;
    });
    watch.observe(box);
    return () => watch.disconnect();
  }, [seen]);
  useEffect(() => {
    if (!inView || !current) return;
    showAll();
    // The cookie beside the parts comes a moment later.
    let live = true;
    const cookies = Object.values(project.nodes).flatMap((n) => {
      const stamp = n.kind === 'cutter' && n.visible && n.stampId ? project.nodes[n.stampId] : undefined;
      return n.kind === 'cutter' && stamp?.kind === 'stamp' ? [regionsFor(stamp, n.settings.clearanceMm)] : [];
    });
    if (cookies.length) void Promise.allSettled(cookies).then(() => setTimeout(() => { if (live) showAll(); }));
    return () => { live = false; };
  }, [inView, current, project]);

  const status = opened?.stamp && mm === null ? 'Opening your cookie…' : !working ? '' : !slow ? (art ? 'Getting the lines and the size ready…' : 'Drawing your cookie…')
    : from?.own ? 'Still working. Shadows in a photo make this slow. A photo in even light is quicker.' : 'Still working…';
  return <div className="phone" data-testid="phone">
    <header><Cookie aria-hidden /><h1>{from && !choosing ? from.name : 'Cookie Cutter'}</h1></header>
    <main>
      <section ref={top}>
        <div hidden={!choosing} className="phone-rest">
          <h2>Choose a cookie</h2>
          {from && <button type="button" onClick={() => { setChoosing(false); go(size); }}>Back to {from.name}</button>}
          <Choose shown={choosing} onChoose={(s) => { choose(s); go(size); }} onOpened={() => { openHere(); go(top); }} />
        </div>
        {!choosing && <>
          <div className="phone-chosen"><h2 tabIndex={-1}>{from?.name}</h2><button type="button" onClick={() => setChoosing(true)}>Choose another</button></div>
          {opened && !opened.stamp && <p>You can look at this design here and save it. To change it, open it on a computer.</p>}
        </>}
      </section>

      {!choosing && from && (!opened || opened.stamp) && <section ref={size} className="phone-beside">
        <h2 tabIndex={-1}>Cookie size</h2>
        <div className="phone-picture" aria-busy={!!status}>
          {problem ? <div role="alert"><Problem severity="error" message={problem} testId="phone-error" /></div> : !art ? from.preview && <img src={from.preview} alt="" /> : <CookiePicture art={art.detail} outline={outline ?? []} label={`${from.name} cookie`} testId="phone-cookie">
            {draft?.thin.map((g, i) => {
              const b = boundsOfRegions([g])!;
              return <circle key={i} className="phone-thin" cx={(b.x0 + b.x1) / 2} cy={-(b.y0 + b.y1) / 2} r={Math.hypot(b.x1 - b.x0, b.y1 - b.y0) / 2 + 1} />;
            })}
          </CookiePicture>}
          <span role="status">{status}</span>
        </div>
        <div className="phone-rest">
          <label>Cookie size (mm)<input type="number" inputMode="numeric" min={min} max={max} step="any" value={typed ?? (mm === null ? '' : String(Math.round(mm * 10) / 10))} disabled={mm === null}
            onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></label>
          {mm !== null && !valid && <p role="alert">Choose a size from {min} to {max} mm.</p>}
          <input type="range" aria-label="Cookie size" min={min} max={max} value={mm ?? min} disabled={mm === null} onChange={(e) => setTyped(e.target.value)} />
          <div className="phone-sizes">{COOKIE_SIZES.map((s) => <button key={s.id} type="button" aria-pressed={near(mm, s.mm)} disabled={mm === null} onClick={() => setTyped(String(s.mm))}>{s.label}<small>{s.mm} mm</small></button>)}</div>
          {shown ? <button type="button" onClick={() => go(look)}>See in 3D</button>
            : <MainButton ready={!!draft && !problem} waiting={working} onPress={build} testId="phone-3d">See in 3D</MainButton>}
          {!!notes.length && <PlainNotes testId="phone-notes" notes={notes} details={[]} action={() => <button type="button" onClick={() => setFrom({ ...from, removeThin: true })}>Leave them out</button>} />}
        </div>
      </section>}

      {seen && <section ref={look} hidden={!inView} className="phone-beside">
        <h2 tabIndex={-1}>Look at it in 3D</h2>
        <div className="phone-view" ref={view}><ViewportPanel /><button type="button" onClick={showAll}><Maximize aria-hidden />Show everything</button>
          <span role="status">{!current ? 'Making your parts…' : ready ? '' : 'Something is not right yet. Try another size.'}</span></div>
        <div className="phone-rest">
          <p>Turn with one finger, zoom and move with two.</p>
          {issues.map((i, k) => <Problem key={k} message={i.message} severity={i.severity} />)}
          <SaveFor ready={ready} making={!current} done={!!readyFile} onReady={(r) => { setFile(r); go(done); }} />
        </div>
      </section>}

      {readyFile && <section ref={done} data-testid="phone-ready">
        <h2 tabIndex={-1}>{readyFile.files.length > 1 ? 'Your files are ready' : 'Your file is ready'}</h2>
        <FileReady key={readyFile.files.map((f) => f.name).join()} ready={readyFile} />
      </section>}

      <footer>The 3D Editor and the Splitter need a bigger screen.
        <button type="button" onClick={computer}>Use the computer layout</button>
      </footer>
    </main>
    <Toasts /><RecoveryDialog device="phone" />
  </div>;
}
