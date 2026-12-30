import 'fake-indexeddb/auto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { useLookFixes as Fixes } from './lookFixes';
import type { LookKind, LookRow } from './looks';

vi.stubGlobal('Worker', class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} });
const { useLookFixes } = await import('./lookFixes'), { SHEET } = await import('./sheet');
type Said = ReturnType<ReturnType<typeof Fixes>>;

/** What is offered for a row of this kind, with the design in view as it is at the start: no support. */
function offered(subject: string, kind: LookKind) {
  let said: Said = null;
  const Ask = () => { said = useLookFixes(subject)({ key: kind, kind, grade: 3, line: '', help: [], places: [] } satisfies LookRow, {} as never); return null; };
  renderToStaticMarkup(createElement(Ask));
  return said as Said;
}

describe('what the app offers for a line of the sliced layers', () => {
  it('for several files never the slicer’s support, and nothing that would change the design beside them', () => {
    for (const kind of ['air', 'sags', 'floating', 'leans-out', 'unsupported'] as const) expect(offered(SHEET, kind), kind).toEqual({ none: 'Turn the part, or cut it.' });
    for (const kind of ['waste', 'falls', 'wobbles', 'bare'] as const) expect(offered(SHEET, kind), kind).toBeNull();
  });
});
