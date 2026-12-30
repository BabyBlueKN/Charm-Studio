/** Which object a line of the sliced G-code belongs to. Bambu Studio marks the lines with the number that a project gives each object on its plates (`identify_id`), and counts for itself where there is none. */
import { strFromU8, unzipSync } from 'fflate';

const SETTINGS = 'Metadata/model_settings.config';
/** The number of the first object in a file; far above those Bambu Studio counts itself, so that the two are never taken for each other. */
export const FIRST_LABEL = 1001;

/** Of each number the names it goes by: of the object, then of the parts in it. */
export type Labels = ReadonlyMap<number, readonly string[]>;
const CHARS: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (t: string): string => t.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex?: string, ten?: string, name?: string) => {
  if (name) return CHARS[name] ?? all;
  const n = hex ? parseInt(hex, 16) : Number(ten);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
});
/** What is said in a tag, in whatever order. */
const said = (tag: string): Record<string, string> => Object.fromEntries([...tag.matchAll(/\s([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((m) => [m[1]!, m[2] ?? m[3]!]));

export function readLabels(settings: string): Map<number, string[]> {
  const value = (t: string, key: string): string | undefined => { for (const [tag] of t.matchAll(/<metadata\s(?:"[^"]*"|'[^']*'|[^"'>])*>/g)) { const a = said(tag); if (a['key'] === key && a['value'] !== undefined) return a['value']; } return undefined; };
  const names = new Map([...settings.matchAll(/<object(\s(?:"[^"]*"|'[^']*'|[^"'>])*)>([\s\S]*?)<\/object>/g)].map(([, tag, t]) => [said(tag!)['id'] ?? '', [...new Set(t!.split(/<part /).flatMap((q) => { const n = value(q, 'name'); return n === undefined ? [] : [plain(n)]; }))]]));
  return new Map([...settings.matchAll(/<model_instance>([\s\S]*?)<\/model_instance>/g)].flatMap(([, t]) => {
    const label = Number(value(t!, 'identify_id')), of = names.get(value(t!, 'object_id') ?? '');
    return label > 0 && of?.length ? [[label, of] as [number, string[]]] : [];
  }));
}
/** Of a project. Empty when it cannot be read: then no part is named, rather than a wrong one. */
export function labelsOf(project: Uint8Array): Map<number, string[]> {
  try {
    const t = unzipSync(project, { filter: (f) => f.name === SETTINGS })[SETTINGS];
    return t ? readLabels(strFromU8(t)) : new Map();
  } catch {
    return new Map();
  }
}
