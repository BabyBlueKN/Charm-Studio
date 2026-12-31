import 'fake-indexeddb/auto';
import { expect, test, vi } from 'vitest';

vi.stubGlobal('Worker', class { addEventListener() {} postMessage() {} terminate() {} });
const { passedToasts, toast, useApp } = await import('./app');

test('at the next step what was said of the one before goes, but no warning, no error and nothing with a button', () => {
  toast('Cut into 10 parts.');
  toast('Look at the seam of the arm.', 'warning');
  toast('It could not be saved.', 'error');
  toast('One part was left out.', 'info', 4000, { label: 'Undo', run: () => undefined });
  passedToasts();
  expect(useApp.getState().toasts.map((t) => t.text)).toEqual(['Look at the seam of the arm.', 'It could not be saved.', 'One part was left out.']);
});
