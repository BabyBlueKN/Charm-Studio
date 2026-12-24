import { expect, it, vi } from 'vitest';
import { resting } from './restEngine';

it('rests when the last running call has ended, also after one that failed, and changes no answer', async () => {
  let go!: () => void;
  const rest = vi.fn(), api = resting({ n: 3, now: (v: number) => v + 1, bad: (): number => { throw new Error('no'); }, slow: () => new Promise<string>((ok) => { go = () => ok('done'); }), late: async (): Promise<number> => { throw new Error('late'); } }, rest);
  expect([api.n, api.now(1)]).toEqual([3, 2]);
  expect(rest).toHaveBeenCalledTimes(1);
  const slow = api.slow();
  expect(() => api.bad()).toThrow('no');
  await expect(api.late()).rejects.toThrow('late');
  expect(api.now(4)).toBe(5);
  expect(rest).toHaveBeenCalledTimes(1);
  go();
  expect(await slow).toBe('done');
  expect(rest).toHaveBeenCalledTimes(2);
});
