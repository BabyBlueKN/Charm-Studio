import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { GridPanel } from './GridPanel';
import type { ModelPart } from './model';

vi.mock('./model', () => ({}));
vi.mock('./PrintSection', () => ({ PrinterField: () => null }));
vi.mock('../ui/NumberField', () => ({ NumberField: () => null }));
vi.mock('../state/units', () => ({ useLengths: () => ({}) }));
vi.mock('../printing/printing', () => ({ usePrinting: () => null }));
vi.mock('./plates', () => ({ useSplitPrinter: () => null, plateOf: () => ({ widthMm: 200, depthMm: 200, heightMm: 200 }) }));

it('checks the printer when all three counts are set to one', () => {
  const show = (width: number) => renderToStaticMarkup(createElement(GridPanel, {
    part: { min: [0, 0, 0], max: [width, 100, 100] } as ModelPart, blocked: false,
    grid: { part: '0', counts: [1, 1, 1], fits: false, room: [190, 190, 190], cuts: null, span: null, face: [], picked: null, moved: false },
  }));
  expect(show(100)).toContain('It fits this printer in one piece.');
  expect(show(300)).toContain('It does not fit this printer in one piece.');
});
