import { expect, it } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { named, sameRoll } from './place';

it('knows every filament of the catalogue again when it is loaded under its own name', () => {
  const lost: string[] = [];
  let tried = 0;
  for (const f of cat.filaments) {
    const base = { ams: 1, slot: 1, filled: true, hex: '#000000', type: f.type };
    for (const roll of [{ ...base, line: f.name.replace(/^Bambu /, '') }, { ...base, line: null, code: (f as { code?: string }).code ?? f.id }]) {
      const known = named([roll as never], cat)[0]!;
      if (!known.line) continue;
      tried++;
      if (!sameRoll({ name: f.name, hex: '#000000' } as never, known)) lost.push(f.name);
    }
  }
  expect(tried).toBeGreaterThan(50);
  expect(lost).toEqual([]);
});
