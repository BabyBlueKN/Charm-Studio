/**
 * "Dough" (W-34): how thick the dough is rolled and what that means for this cutter, and, when it is
 * turned on, the size of the cookie after baking from one measured test cookie. It only says and
 * offers: a size changes when its button is pressed.
 */
import { useEffect, useRef, useState } from 'react';
import { Check, Cookie, Ellipsis, Plus, TextCursorInput, Trash2, TriangleAlert } from 'lucide-react';
import { doughHelp, type DoughId } from '@charm-studio/defaults';
import { setPartsOf, type CutterNode, type StampNode } from '@charm-studio/document';
import { toast, useApp } from '../state/app';
import { designChecks } from '../state/artworkSources';
import { addRecipe, bakedMm, chooseRecipe, cutMmFor, cutterReach, deleteRecipe, doughMm, editRecipe, growthOf, leastLineMm, pictureFits, recipeInUse, setBaking, setThickness, testIsFar, useDough, type Recipe } from '../state/dough';
import { useLengths } from '../state/units';
import { Fold } from '../phone/Fold';
import { MenuButton } from './ContextMenu';
import { regionsFor } from './cookiePreview';
import { lettersSetSize, resizeWords, useCookieSize } from './cookieSize';
import { HelpMark, helpLines } from './HelpMark';
import { NumberField } from './NumberField';
import { Section } from './Section';
import { pictureDepth } from './simpleParts';
import { boundsOfRegions } from './StartParts';
import './dough.css';

const HELP = 'How thick you roll your dough, and what that means for this cutter. It changes nothing by itself.';
const kept = (ok: boolean) => { if (!ok) toast('This browser could not keep that. It is there until you close the app.', 'warning', 7000); };

/** Dough on the board, seen from the side. The three are drawn to one scale. */
function DoughPicture({ mm }: { mm: number }) {
  const h = mm * 2.2;
  return (
    <svg viewBox="0 0 60 32" aria-hidden>
      <rect className="dough-slab" x={7} y={28 - h} width={46} height={h} rx={Math.min(4, h / 2)} />
      <path className="dough-board" d="M2 29.2H58" />
    </svg>
  );
}

// ---------------------------------------------------------------- what the thickness means

interface Finding { ok: boolean; text: string }
/** With a cutter alone, the stamp is there but not made. */
const pictured = (stamp: StampNode) => stamp.visible && stamp.artwork.detail.length > 0;
const calls = (all: readonly Finding[]) => all.some((f) => !f.ok);
/** Whether the picture has lines that may fade; null while it is looked at. */
function useFaintLines(stamp: StampNode, widthMm: number): boolean | null {
  const art = stamp.artwork.detail, on = pictured(stamp);
  const [found, setFound] = useState<{ art: unknown; widthMm: number; faint: boolean } | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const t = setTimeout(() => { designChecks().hasLinesUnder(art, widthMm).then((faint) => { if (live) setFound({ art, widthMm, faint }); }, () => undefined); }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [art, widthMm, on]);
  return found?.art === art && found.widthMm === widthMm ? found.faint : null;
}

/** What the sizes say at once. */
function useFindings(stamp: StampNode, cutter: CutterNode): Finding[] {
  const L = useLengths(), mm = doughMm(useDough((s) => s.thickness)), reach = cutterReach(mm, cutter.settings), raised = stamp.settings.mode === 'emboss';
  return [
    { ok: reach.ok, text: reach.ok ? 'The cutter reaches through.' : `The cutter is too low. It needs ${L.len(reach.needMm)}.` },
    ...(pictured(stamp) ? [pictureFits(mm, pictureDepth(stamp).max)
      ? { ok: true, text: raised ? 'Enough dough to fill the picture.' : 'Enough dough stays under the picture.' }
      : { ok: false, text: raised ? 'Too little dough to fill the picture. Roll it thicker.' : 'The picture could press through. Press lightly, or roll it thicker.' }] : []),
  ];
}
/** The lines have to be looked for, so only where they are shown; the closed card does not call for them. */
function useLineFinding(stamp: StampNode): Finding[] {
  const L = useLengths(), line = leastLineMm(doughMm(useDough((s) => s.thickness))), faint = useFaintLines(stamp, line);
  return faint === null ? [] : [faint ? { ok: false, text: `Lines thinner than ${L.len(line, 2)} may fade.` } : { ok: true, text: 'Fine lines should show.' }];
}

// ---------------------------------------------------------------- the recipes

/** The first recipe is there to be filled in; it is kept from its first size or its name on. */
const BLANK: Omit<Recipe, 'id'> & { id: null } = { id: null, name: 'My recipe', beforeMm: null, afterMm: null };

function RecipeName({ value, onDone }: { value: string; onDone: (name: string | null) => void }) {
  const [text, setText] = useState(value), over = useRef(false);
  const done = (name: string | null) => { if (!over.current) { over.current = true; onDone(name); } };
  return <input type="text" className="text-input" autoFocus aria-label="Name of the recipe" value={text} maxLength={doughHelp.nameMax} autoComplete="off" enterKeyHint="done" data-testid="dough-name"
    onFocus={(e) => e.currentTarget.select()} onChange={(e) => setText(e.target.value)} onBlur={() => done(text)}
    onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') done(text); else if (e.key === 'Escape') done(null); }} />;
}

function Recipes({ recipe }: { recipe: Recipe | typeof BLANK }) {
  const recipes = useDough((s) => s.recipes), [naming, setNaming] = useState(false);
  const rename = (name: string | null) => {
    setNaming(false);
    if (name?.trim() && name.trim() !== recipe.name) kept(recipe.id ? editRecipe(recipe.id, { name }) : addRecipe(name));
  };
  const remove = () => {
    const back = recipe.id && deleteRecipe(recipe.id);
    if (back) toast(`“${recipe.name}” is deleted.`, 'info', 12000, { label: 'Undo', run: () => kept(back()) });
  };
  return (
    <div className="dough-recipe">
      {naming ? <RecipeName key={recipe.id} value={recipe.name} onDone={rename} /> : (
        <select aria-label="Recipe" value={recipe.id ?? ''} data-testid="dough-recipe" onChange={(e) => kept(chooseRecipe(e.target.value))}>
          {recipe.id === null && <option value="">{recipe.name}</option>}
          {recipes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      )}
      <MenuButton label={<Ellipsis size={16} aria-hidden />} title="More for this recipe" menu="Recipe" words={false} className="icon-btn" testId="dough-more" entries={() => [
        { label: 'Change the name', icon: TextCursorInput, testId: 'dough-rename', run: () => setNaming(true) },
        { label: 'New recipe', icon: Plus, disabled: recipe.id === null || recipes.length >= doughHelp.recipesMax, testId: 'dough-new', run: () => { kept(addRecipe('My recipe')); setNaming(true); } },
        { label: 'Delete', icon: Trash2, danger: true, disabled: recipe.id === null, testId: 'dough-delete', run: remove },
      ]} />
    </div>
  );
}

// ---------------------------------------------------------------- the size after baking

/**
 * What the cutter cuts, across the longer way: the inside of the cutter. `mm` is the last one while the next is worked out; `now` says
 * whether it belongs to the stamp as it is: only then may a new size be worked out from it.
 */
function useCutMm(stamp: StampNode, cutter: CutterNode): { mm: number | null; now: boolean } {
  const [found, setFound] = useState<{ mm: number | null; stamp: StampNode; settings: CutterNode['settings'] } | null>(null);
  const { settings } = cutter;
  useEffect(() => {
    let live = true;
    regionsFor(stamp, settings).then((r) => {
      const b = boundsOfRegions(r.outline);
      if (live) setFound({ mm: b && Math.max(b.x1 - b.x0, b.y1 - b.y0), stamp, settings });
    }, () => { if (live) setFound({ mm: null, stamp, settings }); });
    return () => { live = false; };
  }, [stamp, settings]);
  return { mm: found?.mm ?? null, now: found?.stamp === stamp && found.settings === settings };
}

/** How a cookie gets another size where the dough helper stands. */
interface Sizing {
  /** The size as the Size card says it (the stamp), mm. */
  mm: number;
  busy: boolean;
  locked: boolean;
  /** Not possible here: what to do instead. */
  instead?: string | undefined;
  resize: (mm: number) => string | void | Promise<string | void>;
  range: readonly [number, number];
}

function AfterBaking({ stamp, cutter, sizing }: { stamp: StampNode; cutter: CutterNode; sizing: Sizing }) {
  const L = useLengths(), recipe = useDough((s) => recipeInUse(s)) ?? BLANK, { mm: cut, now } = useCutMm(stamp, cutter);
  const [wanted, setWanted] = useState<number | null>(null), [error, setError] = useState<string | null>(null), [working, setWorking] = useState(false);
  const put = (sizes: Partial<Pick<Recipe, 'beforeMm' | 'afterMm'>>) => kept(recipe.id ? editRecipe(recipe.id, sizes) : addRecipe(recipe.name, sizes));
  const growth = growthOf(recipe), typed = recipe.beforeMm !== null && recipe.afterMm !== null, baked = growth !== null && cut !== null ? bakedMm(cut, growth) : null;
  const far = growth !== null && cut !== null ? testIsFar(recipe.beforeMm!, cut) : null;
  const want = wanted ?? (baked === null ? null : Math.round(baked)), other = baked !== null && wanted !== null && Math.abs(wanted - baked) >= 0.5;
  const cutFor = other ? cutMmFor(wanted, growth!) : null;
  // The stamp is smaller than what the cutter cuts by the gap, which stays the same.
  const next = cutFor === null || cut === null ? null : Math.round((sizing.mm + cutFor - cut) * 10) / 10, possible = next !== null && next >= sizing.range[0] && next <= sizing.range[1];
  const apply = async () => {
    if (next === null || !now) return;
    setError(null);
    setWorking(true);
    try { setError((await sizing.resize(next)) || null); } finally { setWorking(false); }
  };
  const [least, most] = doughHelp.testMm;
  return (
    <div className="dough-baking" data-testid="dough-baking">
      <Recipes recipe={recipe} />
      <div className="field-pair">
        <NumberField key={`b${recipe.id}`} label="Before" value={recipe.beforeMm} min={least} max={most} testId="dough-before" onCommit={(v) => put({ beforeMm: v })} />
        <NumberField key={`a${recipe.id}`} label="After" value={recipe.afterMm} min={least} max={most} testId="dough-after" onCommit={(v) => put({ afterMm: v })} />
      </div>
      {!typed && <p className="dough-line" data-testid="dough-unknown">Bake one cookie and type its size before and after. Until then nobody knows how much your dough grows.</p>}
      {typed && growth === null && <p className="dough-line look" role="alert" data-testid="dough-odd"><TriangleAlert aria-hidden /><span>These two sizes are very far apart. Please measure again.</span></p>}
      {baked !== null && <>
        <p className="dough-result" role="status" data-testid="dough-result">Your cookie will be about <b>{L.len(baked, 0)}</b></p>
        <p className="dough-line" data-testid="dough-estimate">{far ? `Only a rough estimate: your test cookie was much ${far}. Bake one of about this size.` : 'An estimate from your test cookie, until you bake this one and measure it.'}</p>
        <NumberField label="Size you want" description="The longer way across, after baking." value={want} min={least} max={most} disabled={sizing.locked} testId="dough-wanted" onCommit={(v) => { setError(null); setWanted(v); }} />
        {other && (sizing.instead ? <p className="dough-line" data-testid="dough-instead">For that the cutter has to cut {L.len(cutFor!, 0)}. {sizing.instead}</p>
          : !possible ? <p className="dough-line look" role="alert" data-testid="dough-impossible"><TriangleAlert aria-hidden /><span>For that the cutter has to cut {L.len(cutFor!, 0)}. That size cannot be made here.</span></p>
            : <button type="button" className="btn dough-apply" disabled={sizing.locked || sizing.busy || working || !now} data-testid="dough-apply" onClick={() => void apply()}>Make the cutter {L.len(cutFor!, 0)}</button>)}
        {error && <p className="dough-line look" role="alert" data-testid="dough-error"><TriangleAlert aria-hidden /><span>{L.text(error)}</span></p>}
      </>}
    </div>
  );
}

// ---------------------------------------------------------------- the two places

function Body({ stamp, cutter, findings, sizing }: { stamp: StampNode; cutter: CutterNode; findings: readonly Finding[]; sizing: Sizing }) {
  const L = useLengths(), thickness = useDough((s) => s.thickness), baking = useDough((s) => s.baking), all = [...findings, ...useLineFinding(stamp)];
  const pick = (id: DoughId) => kept(setThickness(id));
  return (
    <div className="dough">
      <div className="dough-picks" role="radiogroup" aria-label="How thick is your dough?" data-testid="dough-thickness">
        {doughHelp.thicknesses.map((t) => (
          <button key={t.id} type="button" role="radio" aria-checked={t.id === thickness} data-testid={`dough-${t.id}`} onClick={() => pick(t.id)}>
            <DoughPicture mm={t.mm} /><b>{t.name}</b><small>{L.len(t.mm, 0)}</small>
          </button>
        ))}
      </div>
      <ul className="dough-findings" aria-live="polite" data-testid="dough-findings">
        {all.map((f) => <li key={f.text} className={f.ok ? 'fine' : 'look'}>{f.ok ? <Check aria-hidden /> : <TriangleAlert aria-hidden />}<span>{f.text}</span></li>)}
      </ul>
      <p className="dough-line" data-testid="dough-rules">Rules of thumb, not tested with real cookies yet.</p>
      <label className="check">
        <input type="checkbox" checked={baking} data-testid="dough-baking-on" onChange={(e) => kept(setBaking(e.target.checked))} /> Size after baking
        <HelpMark name="What does Size after baking do?" testId="dough-baking-help">{helpLines(
          'Many doughs grow in the oven. Bake one cookie, measure it before and after, and the app says how large this cookie will be.',
          'Before: the longer way across the cut cookie, as large as the inside of its cutter. After: the same way across, when it is baked and cold.',
          'Use the same recipe, thickness and oven each time. A test cookie of about the same size gives the best estimate.',
          'Your recipes stay on this computer only.')}</HelpMark>
      </label>
      {baking && <AfterBaking stamp={stamp} cutter={cutter} sizing={sizing} />}
    </div>
  );
}

/** The set's own cutter: without one there is nothing to cut dough with. */
function useOwnCutter(stamp: StampNode): CutterNode | null {
  const cutter = useApp((s) => s.project.nodes[setPartsOf(s.project, stamp.id).cutterIds[0] ?? '']);
  return cutter?.kind === 'cutter' ? cutter : null;
}

/** The card in the properties of the Cookie Cutter tab. */
export function DoughSection({ stamp, locked }: { stamp: StampNode; locked: boolean }) {
  const cutter = useOwnCutter(stamp);
  return cutter && <Card stamp={stamp} cutter={cutter} locked={locked} />;
}
function Card({ stamp, cutter, locked }: { stamp: StampNode; cutter: CutterNode; locked: boolean }) {
  const L = useLengths(), t = useDough((s) => doughHelp.thicknesses.find((x) => x.id === s.thickness)!), size = useCookieSize(stamp);
  const findings = useFindings(stamp, cutter), looks = calls(findings);
  const letters = lettersSetSize(stamp);
  const sizing: Sizing = {
    mm: size.mm, busy: size.measuring, locked, range: [5, 1000],
    instead: size.fixed && !letters ? 'This stamp has a shape of its own: change its size under Stamp.' : undefined,
    resize: letters ? (mm) => resizeWords(stamp, mm) : size.resize,
  };
  return (
    <Section kind="more" icon={Cookie} title="Dough" id="simple-dough" defaultOpen={false} help={HELP} hint={<span className={looks ? 'dough-hint look' : 'dough-hint'}>{looks && <TriangleAlert aria-label="Something to look at" />}{t.name}, {L.len(t.mm, 0)}</span>}>
      <Body stamp={stamp} cutter={cutter} findings={findings} sizing={sizing} />
    </Section>
  );
}

/** The same on the phone, one line that opens. */
export function PhoneDough({ stamp, mm, busy, resize, range }: { stamp: StampNode; mm: number; busy: boolean; resize: (mm: number) => void; range: readonly [number, number] }) {
  const cutter = useOwnCutter(stamp);
  return cutter && <PhoneFold stamp={stamp} cutter={cutter} sizing={{ mm, busy, locked: false, resize, range }} />;
}
function PhoneFold({ stamp, cutter, sizing }: { stamp: StampNode; cutter: CutterNode; sizing: Sizing }) {
  const L = useLengths(), t = useDough((s) => doughHelp.thicknesses.find((x) => x.id === s.thickness)!), findings = useFindings(stamp, cutter);
  return <Fold tone={calls(findings) ? 'look' : 'more'} testId="phone-dough" title={`Dough: ${t.name.toLowerCase()}, ${L.len(t.mm, 0)}`}><Body stamp={stamp} cutter={cutter} findings={findings} sizing={sizing} /></Fold>;
}
