/** Strokes that were accepted are painted, whatever is pressed next; and the views of the colours. */
import { beforeEach, expect, it, vi } from 'vitest';

const at = vi.hoisted(() => ({ model: { phase: 'open', busy: null, info: { coloured: true }, health: { ready: true }, now: {}, byPart: false } as Record<string, unknown>, heard: [] as ((s: object, was: object) => void)[], wait: [] as ((said: string) => void)[], panel: true }));
vi.mock('../printing/printing', () => ({ loadVendorCatalog: () => undefined }));
vi.mock('./inkChoice', () => ({ useInks: { getState: () => ({ panel: at.panel, most: 12 }), setState: (s: { panel?: boolean }) => { if (s.panel !== undefined) at.panel = s.panel; } } }));
vi.mock('./model', () => ({ askModel: () => undefined, beforeGoing: [], clearWork: () => undefined, endPaint: { now: null }, handOf: () => ({}), useModel: { getState: () => at.model, setState: (s: object) => { at.model = { ...at.model, ...s }; }, subscribe: (f: (s: object, was: object) => void) => { at.heard.push(f); } } }));
vi.mock('./paintPart', () => ({ paintParts: () => new Promise((go, no) => { at.wait.push((said) => (said === 'broken' ? no(new Error('no')) : go(said))); }) }));
vi.mock('./recipe', () => ({ touchSizes: () => ({}) }));
vi.mock('./free', () => ({ closeFree: () => undefined }));
vi.mock('./touch', () => ({ closeTouch: () => undefined, useTouch: { subscribe: () => undefined } }));
const { closePaint, finishPaint, paintNow, setHand, showOriginal, useByHand } = await import('./byHand');
const soon = () => new Promise((r) => setTimeout(r)), stroke = () => paintNow(['0'], { tool: 'part' }), h = useByHand.getState;

beforeEach(() => { at.wait.length = 0; at.panel = true; at.model = { ...at.model, byPart: false, phase: 'open' }; setHand({ tool: 'brush', spool: { productId: 'p', colour: 'Red', hex: '#cc0000' } }); });
it('finishes all strokes before Done or Print it goes on, and takes no more meanwhile', async () => {
  stroke(); stroke(); stroke();
  let gone = false;
  const end = finishPaint().then((r) => { gone = r; });
  await soon();
  expect(h()).toMatchObject({ ending: true, waiting: 3 });
  stroke();
  expect(h().waiting).toBe(3);
  for (let i = 1; i <= 3; i++) { expect(at.wait).toHaveLength(i); expect(gone).toBe(false); expect(at.panel).toBe(true); at.wait[i - 1]!('done'); await soon(); }
  await end;
  expect(gone).toBe(true);
  expect(at.panel).toBe(false);
  expect(at.wait).toHaveLength(3);
  expect(h()).toMatchObject({ ending: false, waiting: 0, tool: null });
});
it('finishes them too when the tool is put away with Stop or Escape', async () => {
  stroke(); stroke();
  closePaint();
  await soon();
  at.wait[0]!('done');
  await soon();
  expect(at.wait).toHaveLength(2);
  at.wait[1]!('done');
  await soon();
  expect(h().waiting).toBe(0);
});
it('lets go of strokes for a model that was closed', async () => {
  stroke(); stroke();
  await soon();
  for (const f of at.heard) f({ ...at.model, phase: 'none' }, at.model);
  at.wait[0]!('done');
  await soon();
  expect(at.wait).toHaveLength(1);
  expect(h().waiting).toBe(0);
});
it('shows the filaments or the parts in colours of their own, never both', async () => {
  at.model.byPart = true;
  showOriginal(false);
  expect(at.model.byPart).toBe(false);
  at.model.byPart = true;
  stroke();
  expect(at.model.byPart).toBe(false);
  await soon();
  at.wait[0]!('done');
  await soon();
});
it.each(['gone', 'broken'])('stays on the page when a stroke was %s, also when the next one worked, and says so', async (how) => {
  stroke(); stroke();
  const end = finishPaint();
  await soon();
  expect(at.wait).toHaveLength(1);
  at.wait[0]!(how);
  await soon();
  at.wait[1]!('done');
  expect(await end).toBe(false);
  expect(at.panel).toBe(true);
  expect(h()).toMatchObject({ ending: false, waiting: 0, missing: 1 });
  // It was said: whoever goes on now does so knowingly.
  expect(await finishPaint()).toBe(true);
  expect(h().missing).toBe(0);
});
