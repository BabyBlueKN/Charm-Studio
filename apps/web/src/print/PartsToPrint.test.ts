import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { PartsToPrint } from './PartsToPrint';

vi.mock('../inventory/NeedLine', () => ({}));
vi.mock('../ui/FilamentChoice', () => ({}));

it('labels only a hidden part that is still checked for printing', () => {
  const parts = [
    { key: 'a', name: 'Top', done: false, hidden: true },
    { key: 'b', name: 'Base', done: false, hidden: false },
    { key: 'c', name: 'Side', done: true, hidden: true },
  ];
  const html = renderToStaticMarkup(createElement(PartsToPrint, {
    parts, pegs: null, flat: null, others: [], disabled: false, onKeep: null, onSheet: null,
    onDone: vi.fn(), onPegs: vi.fn(), onFlat: vi.fn(), onLose: vi.fn(),
  }));
  const rows = html.split('</li>').filter((r) => r.includes('Hidden in the view, still printed'));
  expect(rows).toHaveLength(1);
  expect(rows[0]).toContain('Top');
});
