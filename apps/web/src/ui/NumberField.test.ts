import { expect, it, vi } from 'vitest';
import { NumberField } from './NumberField';

// Run the first input event between layout and passive effects, without relying on browser timing.
const mount = vi.hoisted(() => ({ after: [] as (() => void)[], text: '' }));
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useLayoutEffect: (run: () => void) => run(),
  useEffect: (run: () => void) => mount.after.push(run),
  useRef: (current: boolean) => ({ current }),
  useState: (value: string | null) => [value, (next: string) => { if (value !== null) mount.text = next; }],
}));
vi.mock('../state/workspace', () => ({ useWorkspace: () => 'mm' }));

it('keeps a number typed as soon as the field appears', () => {
  const field = NumberField({ label: 'Width', value: 10, onCommit: vi.fn() });
  const input = field.props.children[1].props.children[0];
  input.props.onChange({ target: { value: '23' } });
  for (const effect of mount.after) effect();
  expect(mount.text).toBe('23');
});
