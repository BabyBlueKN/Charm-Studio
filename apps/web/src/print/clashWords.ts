import type { Clash } from '@charm-studio/bambu3mf';

/** What is wrong, in words. `nameOf`: of a part by its place among those on the plates. */
export const clashWords = ({ parts: [a, b], why }: Clash, nameOf: (i: number) => string): string =>
  why === 'room' ? `${nameOf(a)} has no room on that plate. It got another one.` : why === 'left' ? `${nameOf(a)} made room and went to another plate.` : why === 'load' ? 'A plate has more filaments than can be loaded at once. Move a part to another plate.' : why === 'tall' ? `${nameOf(a)} and ${nameOf(b)} are both tall: the printer would hit one while it prints the other. Move one to another plate.` : `${nameOf(a)} and ${nameOf(b)} are too close to each other. Move one of them.`;
