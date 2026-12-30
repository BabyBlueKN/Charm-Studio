import { createElement, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { AtComputer, tapNode, tapText } from './Tap';

const textOf = (n: ReactNode): string => (Array.isArray(n) ? n.map(textOf).join('') : isValidElement(n) ? textOf((n as ReactElement<{ children?: ReactNode }>).props.children) : typeof n === 'string' ? n : '');

describe('the words for a finger', () => {
  it.each([
    ['Click the first dot to close the line.', 'Tap the first dot to close the line.'],
    ['Drag a dot to move the line. Click the line to add one.', 'Drag a dot to move the line. Tap the line to add one.'],
    ['Looking the model over. You can click already.', 'Looking the model over. You can tap already.'],
    ['Each click is one step. What was clicked lights up, all clicks can be undone.', 'Each tap is one step. What was tapped lights up, all taps can be undone.'],
    ['Move a part with one click.', 'Move a part with one tap.'],
    // What a finger cannot do is left out, or keeps its name where nothing else is said. Words that only contain it are left alone.
    ['Drag a dot to move it. Click the line to add one. Right-click a dot to take it away.', 'Drag a dot to move it. Tap the line to add one.'],
    ['To select several, turn on Select several. With a mouse you can hold Ctrl or Shift instead.', 'To select several, turn on Select several.'],
    ['Click what should stay. A right click takes the last such click back.', 'Tap what should stay.'],
    ['Paint roughly. Hold Alt to paint off.', 'Paint roughly.'],
    ['Right-click a dot, or choose it and press Delete, to take it away.', 'Right-click a dot, or choose it and press Delete, to take it away.'],
    ['Turn the model by dragging. Zoom with the wheel.', 'Turn the model by dragging. Zoom with two fingers.'],
    ['Click the object on the model. ', 'Tap the object on the model. '],
    ['Shift-click adds more.', 'Shift-click adds more.'],
    ['Hold Shift and click another piece.', 'Hold Shift and click another piece.'],
    ['Click / Shift+Click', 'Tap / Shift+Click'],
    ['Double-click it.', 'Double-click it.'],
    ['A clicker and a clip.', 'A clicker and a clip.'],
  ])('%s', (from, to) => expect(tapText(from)).toBe(to));

  it('are put into elements of the page, with their keys, and into nothing else', () => {
    const own = createElement(() => null, null, 'Click me');
    const all = createElement(Fragment, null, 'Click ', createElement('b', { key: 'k', className: 'x' }, 'Click here'), 7, null, own);
    const made = tapNode(all) as ReactElement<{ children: ReactNode[] }>;
    expect(textOf(made)).toBe('Tap Tap hereClick me');
    const b = made.props.children[1] as ReactElement<{ className: string }>;
    expect([b.key, b.props.className]).toEqual(['k', 'x']);
    expect(made.props.children.slice(2)).toEqual([7, null, own]);
  });

  it('leave what is done at the computer as it is', () => {
    const text = 'Find it in your Downloads folder and double-click it. Bambu Studio opens.';
    expect(textOf(tapNode(createElement('span', null, createElement(AtComputer, null, text))) as ReactElement<{ children: ReactNode }>)).toBe(text);
  });
});
