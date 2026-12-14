import { describe, expect, it } from 'vitest';
import type { ReliefArtwork, ReliefPreview } from '@charm-studio/document';
import { fondantGuideHtml, fondantSummary, fondantSvg, paintFeatures, signedHeight } from './reliefMaps';

const sq = (x: number, s: number): [number, number][] => [[x, 0], [x + s, 0], [x + s, s], [x, s]];
const entity = (id: string, x: number, size: number, treatmentId: string, excluded = false) => ({ id, treatmentId, ...(excluded ? { excluded } : {}),
  outer: { id: `${id}c`, segments: sq(x, size).map((start, i) => ({ id: `${id}s${i}`, start })) }, holes: [] });
const draft: ReliefArtwork = { version: 1, treatments: [
  { id: 'line', mode: 'raised', heightMm: 4, draftDeg: 5, crownMm: 0.5 },
  { id: 'tan', mode: 'hollow', heightMm: 2, draftDeg: 5, crownMm: 0.5, transfer: { floorMm: 0, fillThicknessMm: 2, colour: '#f7d6b2' } },
  { id: 'dark', mode: 'hollow', heightMm: 2, draftDeg: 5, crownMm: 0.5, transfer: { floorMm: 0, fillThicknessMm: 2, colour: '#3f1c02' } },
  { id: 'pocket', mode: 'recessed', heightMm: 1, draftDeg: 5, crownMm: 0.5 }],
entities: [entity('outline', 0, 10, 'line'), entity('face', 12, 4, 'tan'), entity('button', 18, 2, 'tan'), entity('eye', 22, 1, 'dark'),
  entity('dent', 25, 1, 'pocket'), entity('cheek', 28, 3, 'tan', true)] };

describe('relief maps', () => {
  it('orders heights on one ramp, recessed below the backing in the opposite colour', () => {
    const { paint, legend } = paintFeatures(draft, 'height');
    expect(signedHeight(draft.treatments[3]!)).toBe(-1);
    expect(paint.has('cheek')).toBe(false); // excluded features are drawn by the caller
    expect(paint.get('face')!.fill).toBe(paint.get('eye')!.fill); // same height, same colour
    expect(paint.get('outline')!.fill).not.toBe(paint.get('face')!.fill);
    expect(paint.get('face')!.detail).toMatch(/rim 2 mm, cavity floor at the backing/);
    expect(paint.get('dent')!.detail).toMatch(/1 mm below the backing/);
    expect(legend.map((l) => l.label)).toEqual(['1 mm pocket', '2 mm', '4 mm']);
  });

  it('paints transfer cavities with their fondant and lines without fill', () => {
    const { paint, legend } = paintFeatures(draft, 'fondant');
    expect(paint.get('face')).toMatchObject({ fill: '#f7d6b2', fillOpacity: 1 });
    expect(paint.get('outline')).toMatchObject({ fill: 'none', outline: '#1d2330' });
    expect(legend.map((l) => l.label)).toEqual(['#f7d6b2 · 2 cavities', '#3f1c02 · 1 cavity', 'Impression line, no fondant']);
  });

  it('summarises fondant per colour, with capacity only from a passing whole-design preview', () => {
    const labels = new Map([['face', 'Bear face'], ['button', 'Button']]);
    const none = fondantSummary(draft, labels, null);
    expect(none.map((c) => [c.colour, c.features.length, Number(c.areaMm2.toFixed(1)), c.capacityMm3])).toEqual([['#f7d6b2', 2, 20, undefined], ['#3f1c02', 1, 1, undefined]]);
    const contact = (entityId: string, capacityMm3: number) => ({ entityId, geometryId: `relief/${entityId}`, penetrationMm: 0,
      transfer: { contactTravelMm: 2, signedOverlapMm: 0.5, capacityMm3, opening: [], floor: [] } });
    const ok: ReliefPreview = { projectId: 'p', revision: 1, issues: [], contacts: [contact('face', 20), contact('button', 4), contact('eye', 1)] };
    expect(fondantSummary(draft, labels, ok).map((c) => c.capacityMm3)).toEqual([24, 1]);
    const failing = { ...ok, issues: [{ code: 'geometry' as const, message: 'Draft conflicts' }] };
    expect(fondantSummary(draft, labels, failing).map((c) => c.capacityMm3)).toEqual([undefined, undefined]);
    // A preview that misses a cavity (e.g. a single-feature check) gives no colour total.
    expect(fondantSummary(draft, labels, { ...ok, contacts: [contact('face', 20)] })[0]!.capacityMm3).toBeUndefined();
  });

  it('writes a printable guide that escapes labels and states what is not computed or tested', () => {
    const summary = fondantSummary(draft, new Map([['face', '<b>Bear</b> face']]), null);
    const html = fondantGuideHtml({ title: 'Teddy & co', draft, summary, date: '2026-12-13', travelMm: 2.5 });
    expect(html).toContain('Teddy &amp; co: fondant filling guide');
    expect(html).toContain('&lt;b&gt;Bear&lt;/b&gt; face');
    expect(html).not.toContain('<b>Bear');
    expect(html).toContain('not computed');
    expect(html).toContain('nominal travel 2.5 mm');
    expect(html).toMatch(/None of these steps or settings has been physically tested/);
    expect(html).toMatch(/food contact independently/);
    expect(fondantSvg(draft)).toContain('fill="#f7d6b2"');
    expect(fondantSvg(draft)).not.toContain('28,0'); // excluded cheek is not drawn
  });
});
