/**
 * Builds the assistant's make_cookie proposal the way the Make a cookie cutter page does: a basic
 * shape sized by the kernel (as CookieStudio), or a name cookie (as the phone page), each with the
 * standard set parts. Words on a shape go into the stamp's artwork before the set is made, so the
 * whole cookie is one undo step. The draft is checked on a copy; `commit` adds it to the document.
 */
import { solveSize } from '@charm-studio/kernel/browser';
import { cutterDefaults, handleSizes, setPartDefaults, studioDefaults } from '@charm-studio/defaults';
import { COOKIE_SHAPES, designArtwork, type Region } from '@charm-studio/contours';
import { commands, createProject, DocumentStore, type CookieSetOptions, type CookieDesign, type StampNode } from '@charm-studio/document';
import { designOf } from '../state/designOf';
import { replaceProject } from './modelCommands';
import { fitWords, wordArea } from './wordFit';
import { kernel } from '../state/app';
import { prepare } from '../phone/prepare';
import { mountOf } from '../ui/artworkImport';
import { boundsOfRegions } from '../ui/StartParts';
import { parseCookie, type CookieRequest } from './cookieContract';
import { applyDesignOps, parseDesignOps, textKey, type MakeText } from './designCommands';

const f = (v: number) => String(Math.round(v * 10) / 10);
type Pieces = { design: CookieDesign; generated: { detail: Region[]; silhouette: Region[]; detailHeights: number[] } };

/**
 * The shape's artwork with the words added as editable, thickened lettering pieces, exactly as the
 * assistant's add_text edit would add them to the finished stamp.
 */
async function withWords(options: CookieSetOptions, text: string, makeText: MakeText): Promise<Pieces> {
  const where = wordArea(options.artwork.detail, options.artwork.silhouette);
  const probe = boundsOfRegions(await makeText(text, 10));
  if (!where || !probe) throw new Error('Try words with letters or numbers.');
  const fit = fitWords(where.ring, [probe.x1 - probe.x0, probe.y1 - probe.y0], where.marginMm);
  if (!fit) throw new Error(`"${text}" does not fit on this cookie. Try a bigger cookie or fewer letters.`);
  const scratch = new DocumentStore(createProject());
  const { stampId } = commands.addCookieSet(scratch, options);
  const stamp = scratch.project.nodes[stampId] as StampNode;
  const base = designOf(stamp);
  const blank = { pieces: [], text: null, centerXMm: null, centerYMm: null, heightMm: null, dxMm: null, dyMm: null, widthMm: null, rotateDeg: null, raisedMm: null, longestMm: null,
    shape: null, axis: null, x1Mm: null, y1Mm: null, x2Mm: null, y2Mm: null, side: null, savedShape: null };
  const add = { ...blank, op: 'add_text', text, centerXMm: fit.centre[0], centerYMm: fit.centre[1], heightMm: fit.capMm };
  const texts = new Map([[textKey(text, fit.capMm), await makeText(text, fit.capMm)]]);
  const run = (operations: object[]) => applyDesignOps(base, parseDesignOps(base, { operations }), stamp.settings.detailMm, [], texts).design;
  // Script letters have hairlines: grow them to the printable width, as Make thicker does. Nothing thin: keep them as made.
  let design: CookieDesign;
  try { design = run([add, { ...blank, op: 'thicken_thin' }]); } catch { design = run([add]); }
  const gen = designArtwork(design);
  const errors = gen.issues.filter((i) => i.severity === 'error');
  if (errors.length) throw new Error(errors.map((e) => e.message).join(' '));
  return { design, generated: { detail: gen.detail, silhouette: gen.silhouette, detailHeights: gen.detailHeights } };
}

export async function draftCookie(store: DocumentStore, revision: number, input: unknown, makeText: MakeText) {
  const check = () => {
    if (store.revision !== revision) throw new Error('Design changed. Ask again.');
  };
  const req: CookieRequest = parseCookie(input);
  const mm = req.sizeMm ?? studioDefaults.stampFootprintMm;
  let options: CookieSetOptions;
  let line: string;
  let pieces: Pieces | null = null;
  if (req.shape) {
    const shape = req.shape;
    const label = COOKIE_SHAPES.find((s) => s.id === shape)!.label;
    const trial = await solveSize('stamp', mm, (m) => kernel.shapeTrial(shape, m, mountOf(setPartDefaults.hole, setPartDefaults.lock),
      { heightMm: cutterDefaults.heightMm, cuttingEdgeMm: cutterDefaults.cuttingEdgeMm }, handleSizes.standard));
    if (!trial) throw new Error('Could not size the cookie.');
    const border: CookieSetOptions['artwork'] = { ...trial.artwork, source: null };
    const name = req.text ? `${label} ${req.text}` : label;
    options = {
      name, artwork: border,
      backing: { shape: 'auto' },
      stampSettings: { backingClearanceMm: studioDefaults.shapeBackingClearanceMm },
      hole: setPartDefaults.hole, handle: setPartDefaults.handle, lock: setPartDefaults.lock, handleSizeMm: handleSizes.standard,
      cutterSettings: { heightMm: cutterDefaults.heightMm, cuttingEdgeMm: cutterDefaults.cuttingEdgeMm },
    };
    if (req.text) pieces = await withWords(options, req.text, makeText);
    line = `Make a ${f(mm)} mm ${label.toLowerCase()} cookie${req.text ? ` with "${req.text}" on it` : ''}`;
  } else {
    const made = await prepare({ shape: null, name: req.text!, mm }, new AbortController().signal);
    if (!made) throw new Error('Could not make the name cookie.');
    options = { name: req.text!, artwork: made.artwork, backing: { shape: made.settings.backing.shape }, ...setPartDefaults };
    line = `Make a ${f(mm)} mm name cookie "${req.text}"`;
  }
  check();
  // Apply the validated preview once, so rejected lettering cannot leave a blank set in history.
  const before = store.project;
  const draft = new DocumentStore(before);
  const ids = commands.addCookieSet(draft, options);
  if (pieces) {
    const issues = commands.setStampDesign(draft, ids.stampId, pieces.design, { generated: pieces.generated, amendLast: true });
    if (issues.length) throw new Error(issues.map((i) => i.message).join(' '));
  }
  return {
    project: draft.project, lines: [line], target: ids.stampId,
    commit: () => {
      check();
      replaceProject(store, before, draft.project, draft.undoLabel()!);
      return ids;
    },
  };
}
