import { describe, expect, it } from 'vitest';
import type { ReliefArtwork, ReliefEntity, ReliefPreview } from '@charm-studio/document';
import { applyRepairs, inspectDraft } from './inspect';

type V = [number, number];
const rect = (x: number, y: number, w: number, h: number): V[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const contour = (id: string, pts: V[]) => ({ id, segments: pts.map((p, i) => ({ id: `${id}s${i}`, kind: 'line' as const, start: p, end: pts[(i + 1) % pts.length]! })) });
const entity = (id: string, outer: V[], holes: V[][] = [], o: Partial<ReliefEntity> = {}): ReliefEntity =>
  ({ id, treatmentId: 'raised', outer: contour(`${id}o`, outer), holes: holes.map((h, i) => contour(`${id}h${i}`, [...h].reverse())), ...o } as ReliefEntity);
const art = (...entities: ReliefEntity[]): ReliefArtwork => ({ version: 1, entities, treatments: [
  { id: 'raised', mode: 'raised', heightMm: 4, draftDeg: 5, crownMm: 0.58 },
  { id: 'fill', mode: 'hollow', heightMm: 2, draftDeg: 5, crownMm: 0.58, transfer: { colour: '#ff0000', floorMm: 0, fillThicknessMm: 2 } },
] } as ReliefArtwork);
const preview = (p: Partial<ReliefPreview>): ReliefPreview => ({ projectId: 'p', revision: 1, issues: [], contacts: [], ...p } as ReliefPreview);

describe('Inspect & Repair', () => {
  const body = entity('body', rect(0, 0, 40, 30));
  const specks = [entity('s1', rect(50, 0, 0.3, 0.3)), entity('s2', rect(52, 0, 0.4, 3))];
  const stitch = entity('stitch', rect(0, 40, 20, 0.4));
  const button = entity('button', rect(10, 10, 6, 6), [rect(12, 12, 2, 2)], { treatmentId: 'fill', source: { origin: 'trace', label: 'button', colour: '#ff0000' } });

  it('finds fragments, thin lines and hollow cavities with holes, and pre-checks only restorable fixes', () => {
    const f = inspectDraft(art(body, ...specks, stitch, button), { minCrownMm: 0.58 });
    const frag = f.find((x) => x.kind === 'fragment')!;
    expect(frag).toMatchObject({ entityIds: ['s1', 's2'], action: 'exclude', suggested: true, destructive: false });
    expect(f.find((x) => x.kind === 'thin')).toMatchObject({ entityIds: ['stitch'], action: 'select', suggested: false });
    expect(f.find((x) => x.kind === 'hollowHoles')).toMatchObject({ entityIds: ['button'], action: 'fillHoles', destructive: true, suggested: false });
    expect(f.find((x) => x.kind === 'hollowHoles')!.message).toMatch(/"button".*1 inner outline \(4\.00 mm²\).*erases/);
    expect(f.some((x) => x.entityIds.includes('body'))).toBe(false);
  });

  it('skips excluded features and routes locked or text features to their own commands', () => {
    const lockedSpeck = entity('s3', rect(60, 0, 0.3, 0.3), [], { locked: true });
    const gone = entity('s4', rect(62, 0, 0.3, 0.3), [], { excluded: true });
    const f = inspectDraft(art(body, lockedSpeck, gone, { ...button, locked: true }), { minCrownMm: 0.58 });
    expect(f.map((x) => [x.kind, x.action, x.entityIds.join()])).toEqual([['hollowHoles', 'select', 'button'], ['thin', 'select', 's3']]);
    expect(f[0]!.message).toMatch(/locked/);
  });

  it('reports kernel issues and wall runs from the preview of the same draft', () => {
    const p = preview({
      issues: [{ code: 'geometry', message: 'Draft conflicts.', entityId: 'body' }, { code: 'geometry', message: 'Again.', entityId: 'body' }],
      draftRuns: [
        { entityId: 'body', kind: 'reduced', fromFace: 1, toFace: 3, faces: 3, minDeg: 0.2, maxDeg: 2, at: [0, 0], cause: 'Intended opening would close (crown gap 0.300 mm)', decision: true },
        { entityId: 'stitch', kind: 'reduced', fromFace: 1, toFace: 2, faces: 2, minDeg: 0.4, maxDeg: 1, at: [0, 0], cause: 'Facing walls in a narrow concavity or counter', decision: true },
        { entityId: 'stitch', kind: 'reduced', fromFace: 5, toFace: 6, faces: 2, minDeg: 3, maxDeg: 4, at: [0, 0], cause: 'Facing walls in a narrow concavity or counter', decision: false },
      ],
    });
    const f = inspectDraft(art(body, stitch), { minCrownMm: 0.58, preview: p });
    expect(f.filter((x) => x.kind === 'geometry')).toHaveLength(1);
    expect(f.find((x) => x.kind === 'slit')).toMatchObject({ entityIds: ['body'], next: expect.stringMatching(/Clean outlines/) });
    expect(f.find((x) => x.kind === 'decision')).toMatchObject({ entityIds: ['stitch'], message: expect.stringMatching(/1 wall run /) });
  });

  it('applies accepted exclusions and fills as one change, and refuses stale or select-only findings', () => {
    const draft = art(body, ...specks, stitch, button);
    const f = inspectDraft(draft, { minCrownMm: 0.58 });
    const next = applyRepairs(draft, f.filter((x) => x.action !== 'select'));
    expect(next.entities.filter((e) => e.excluded).map((e) => e.id)).toEqual(['s1', 's2']);
    expect(next.entities.find((e) => e.id === 'button')!.holes).toEqual([]);
    expect(draft.entities.find((e) => e.id === 'button')!.holes).toHaveLength(1);
    expect(() => applyRepairs(draft, f.filter((x) => x.action === 'select'))).toThrow(/Reinforce/);
    expect(() => applyRepairs(next, f.filter((x) => x.kind === 'fragment'))).toThrow(/already excluded/);
    expect(() => applyRepairs(art(body), f.filter((x) => x.kind === 'fragment'))).toThrow(/no longer exists/);
  });
});
