/**
 * Builds the assistant's make_cookie proposal the way the Make a cookie cutter page does: a basic
 * shape sized by the kernel (as CookieStudio), or a name cookie (as the phone page), each with the
 * standard set parts. Words on a shape go into the stamp's artwork before the set is made, so the
 * whole cookie is one undo step. The draft is checked on a copy; `commit` adds it to the document.
 */
import { solveSize } from '@charm-studio/kernel/browser';
import { cutterDefaults, handleSizes, setPartDefaults, studioDefaults } from '@charm-studio/defaults';
import { COOKIE_SHAPES, type Region } from '@charm-studio/contours';
import { commands, DocumentStore, type CookieSetOptions } from '@charm-studio/document';
import { kernel } from '../state/app';
import { prepare } from '../phone/prepare';
import { mountOf } from '../ui/artworkImport';
import { boundsOfRegions } from '../ui/StartParts';
import { parseCookie, type CookieRequest } from './cookieContract';
import type { MakeText } from './designCommands';

const f = (v: number) => String(Math.round(v * 10) / 10);
type Box = NonNullable<ReturnType<typeof boundsOfRegions>>;
const size = (b: Box) => [b.x1 - b.x0, b.y1 - b.y0] as const;
const centre = (b: Box) => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2] as const;
const shift = (rs: Region[], dx: number, dy: number): Region[] => rs.map((r) => ({
  outer: r.outer.map(([x, y]) => [x + dx, y + dy] as [number, number]),
  holes: r.holes.map((h) => h.map(([x, y]) => [x + dx, y + dy] as [number, number])),
}));

/** Lettering centred on `inside`, as large as fits 60 % of its width and 40 % of its height. */
export async function wordsOn(inside: Box, text: string, makeText: MakeText): Promise<Region[]> {
  const probeCap = 10;
  const probe = boundsOfRegions(await makeText(text, probeCap));
  if (!probe) throw new Error('Try words with letters or numbers.');
  const [w, h] = size(inside), [tw, th] = size(probe);
  const cap = Math.max(3, Math.min(20, probeCap * Math.min((0.6 * w) / tw, (0.4 * h) / th)));
  const letters = await makeText(text, cap);
  const b = boundsOfRegions(letters)!;
  const [cx, cy] = centre(inside), [lx, ly] = centre(b);
  return shift(letters, cx - lx, cy - ly);
}

export async function draftCookie(store: DocumentStore, revision: number, input: unknown, makeText: MakeText) {
  const check = () => {
    if (store.revision !== revision) throw new Error('Design changed. Ask again.');
  };
  const req: CookieRequest = parseCookie(input);
  const mm = req.sizeMm ?? studioDefaults.stampFootprintMm;
  let options: CookieSetOptions;
  let line: string;
  if (req.shape) {
    const shape = req.shape;
    const label = COOKIE_SHAPES.find((s) => s.id === shape)!.label;
    const trial = await solveSize('stamp', mm, (m) => kernel.shapeTrial(shape, m, mountOf(setPartDefaults.hole, setPartDefaults.lock),
      { heightMm: cutterDefaults.heightMm, cuttingEdgeMm: cutterDefaults.cuttingEdgeMm }, handleSizes.standard));
    if (!trial) throw new Error('Could not size the cookie.');
    let detail = trial.artwork.detail;
    if (req.text) {
      const inside = boundsOfRegions(trial.artwork.silhouette);
      if (!inside) throw new Error('Could not size the cookie.');
      detail = [...detail, ...await wordsOn(inside, req.text, makeText)];
    }
    options = {
      name: req.text ? `${label} ${req.text}` : label,
      artwork: { ...trial.artwork, detail, source: null },
      backing: { shape: 'auto' },
      stampSettings: { backingClearanceMm: studioDefaults.shapeBackingClearanceMm },
      hole: setPartDefaults.hole, handle: setPartDefaults.handle, lock: setPartDefaults.lock, handleSizeMm: handleSizes.standard,
      cutterSettings: { heightMm: cutterDefaults.heightMm, cuttingEdgeMm: cutterDefaults.cuttingEdgeMm },
    };
    line = `Make a ${f(mm)} mm ${label.toLowerCase()} cookie${req.text ? ` with "${req.text}" on it` : ''}`;
  } else {
    const made = await prepare({ shape: null, name: req.text!, mm }, new AbortController().signal);
    if (!made) throw new Error('Could not make the name cookie.');
    options = { name: req.text!, artwork: made.artwork, backing: { shape: made.settings.backing.shape }, ...setPartDefaults };
    line = `Make a ${f(mm)} mm name cookie "${req.text}"`;
  }
  check();
  const draft = new DocumentStore(store.project);
  const { stampId } = commands.addCookieSet(draft, options);
  return {
    project: draft.project, lines: [line], target: stampId,
    commit: () => { check(); return commands.addCookieSet(store, options); },
  };
}
