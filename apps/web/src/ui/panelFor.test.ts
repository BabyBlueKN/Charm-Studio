import { describe, expect, it } from 'vitest';
import type { NodeKind } from './panelFor';
import { canBeHole, panelFor } from './panelFor';

const part = (id: string, kind: NodeKind = 'primitive') => ({ id, kind });

describe('which panel the properties show', () => {
  it('shows nothing, the part, or what several parts share', () => {
    expect(panelFor({ parts: [], pieces: 0 })).toBe('none');
    expect(panelFor({ parts: [part('a')], pieces: 0 })).toBe('part');
    expect(panelFor({ parts: [part('a'), part('b')], pieces: 0 })).toBe('several');
  });
  it('lets the smallest chosen thing win, and never shows a thing of another part', () => {
    expect(panelFor({ parts: [part('s', 'stamp')], pieces: 2 })).toBe('pieces');
    expect(panelFor({ parts: [part('s', 'stamp')], pieces: 1, faceOf: 's' })).toBe('pieces');
    expect(panelFor({ parts: [part('a')], pieces: 0, faceOf: 'a' })).toBe('face');
    expect(panelFor({ parts: [part('a')], pieces: 0, faceOf: 'b' })).toBe('part');
    expect(panelFor({ parts: [part('c', 'cutter')], pieces: 2 })).toBe('part');
    expect(panelFor({ parts: [part('a'), part('s', 'stamp')], pieces: 2, faceOf: 'a' })).toBe('several');
  });
  it('keeps the Splitter to the part or its cut', () => {
    expect(panelFor({ parts: [part('s', 'stamp')], pieces: 2, splitter: true })).toBe('part');
    expect(panelFor({ parts: [part('a')], pieces: 0, faceOf: 'a', splitter: true, cutting: true })).toBe('cut');
  });
  it('offers solid or hole only when every part can be both', () => {
    expect(canBeHole([part('a'), part('b', 'text')])).toBe(true);
    expect(canBeHole([part('a'), part('s', 'stamp')])).toBe(false);
    expect(canBeHole([part('m', 'mesh')])).toBe(false);
  });
});
