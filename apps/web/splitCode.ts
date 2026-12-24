/** Gives the app a sum over all code that works out a split, so that nothing kept by another version of it is ever used (W-12). */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const here = dirname(fileURLToPath(import.meta.url)), SPLIT = join(here, 'src/split'), VERSION = join(SPLIT, 'codeVersion.ts');
/** The workers that make something: what they are made of is followed from here. */
const STARTS = ['worker.ts', 'pegs.worker.ts', 'ready.worker.ts', 'lighten.worker.ts'].map((f) => join(SPLIT, f));
/** What is brought in for more than its types. */
const FROM = /(?:^|[;\n])\s*(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s*)?['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]|new URL\(\s*['"](\.[^'"]+)['"]/g;

/** All files behind the splits, and the packages of others with their versions. */
export function splitFiles(starts: readonly string[] = STARTS): { files: string[]; others: string[] } {
  const files = new Set<string>(), others = new Map<string, string>(), open = [...starts];
  for (let file = open.pop(); file; file = open.pop()) {
    if (files.has(file)) continue;
    files.add(file);
    if (!/\.tsx?$/.test(file)) continue;
    for (const [, a, b, c] of readFileSync(file, 'utf8').matchAll(FROM)) {
      const from = (a ?? b ?? c)!.replace(/\?.*$/, '');
      if (from.startsWith('.')) {
        const at = resolve(dirname(file), from), found = ['', '.ts', '.tsx', '/index.ts'].map((e) => at + e).find((p) => /\.\w+$/.test(p) && existsSync(p));
        if (found && found !== VERSION) open.push(found);
      } else if (!from.startsWith('node:')) {
        const [scope, name] = from.split('/'), pack = scope!.startsWith('@') ? `${scope}/${name}` : scope!;
        let folder = dirname(file);
        while (!existsSync(join(folder, 'node_modules', pack, 'package.json')) && dirname(folder) !== folder) folder = dirname(folder);
        const about = join(folder, 'node_modules', pack, 'package.json');
        if (!existsSync(about)) throw new Error(`The version of the splitter's code: ${pack} was not found from ${file}`);
        const { version } = JSON.parse(readFileSync(about, 'utf8')) as { version: string };
        if (pack.startsWith('@charm-studio/')) open.push(createRequire(file).resolve(from));
        else others.set(pack, version);
      }
    }
  }
  return { files: [...files].sort(), others: [...others].map(([k, v]) => `${k} ${v}`).sort() };
}
/** The sum over them. Line ends do not count: they are another on another computer. */
export function splitVersion(starts?: readonly string[]): string {
  const { files, others } = splitFiles(starts), sum = createHash('sha256');
  for (const f of files) sum.update(readFileSync(f, 'utf8').replace(/\r\n/g, '\n')).update('\0');
  return sum.update(others.join('\n')).digest('hex').slice(0, 32);
}

export function splitCode(): Plugin {
  const mine = (id: string): boolean => id.replace(/\?.*$/, '').replace(/\\/g, '/').endsWith('/src/split/codeVersion.ts');
  return {
    name: 'charm-studio-split-code',
    enforce: 'pre',
    load: (id) => (mine(id) ? `export const codeVersion = '${splitVersion()}';` : null),
    // While developing, a change of any code asks for the sum anew.
    handleHotUpdate({ server }) {
      for (const m of server.moduleGraph.getModulesByFile(VERSION.replace(/\\/g, '/')) ?? []) server.moduleGraph.invalidateModule(m);
    },
  };
}
