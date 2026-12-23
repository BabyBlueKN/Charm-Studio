/**
 * What the geometry kernel cannot tell us about a STEP file (ISO 10303-21): the names of its parts and its
 * units. The kernel build here has no reader for them, so they are read from the text. The shapes themselves
 * are only ever read by the kernel.
 */

/** Files above this are refused before they are read. */
export const STEP_LIMITS = { bytes: 100e6, parts: 1000 } as const;

export const isStepFile = (name: string): boolean => /\.(step|stp)$/i.test(name);

export interface StepText {
  /** Length unit of the shapes in plain words ("millimetres"), or null when the file does not say. */
  unit: string | null;
  /** Names by the number of the solid's own line in the file (#41 → 41). Empty names are left out. */
  names: Map<number, string>;
  /** The file only points to other files, which hold the shapes. */
  elsewhere: boolean;
}

/** One statement: its keyword (null for a "( A() B() )" one) and its raw text after "#n =". */
interface Line { type: string | null; body: string }

const WANTED = new Set([
  'PRODUCT', 'PRODUCT_DEFINITION', 'PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS', 'PRODUCT_DEFINITION_FORMATION',
  'PRODUCT_DEFINITION_FORMATION_WITH_SPECIFIED_SOURCE', 'PRODUCT_DEFINITION_SHAPE', 'SHAPE_DEFINITION_REPRESENTATION',
  'SHAPE_REPRESENTATION_RELATIONSHIP', 'REPRESENTATION_MAP', 'MAPPED_ITEM', 'MANIFOLD_SOLID_BREP', 'BREP_WITH_VOIDS', 'FACETED_BREP',
]);
const SOLIDS = new Set(['MANIFOLD_SOLID_BREP', 'BREP_WITH_VOIDS', 'FACETED_BREP']);
const isRepresentation = (t: string) => t.endsWith('SHAPE_REPRESENTATION');

/** Names that programs write when nobody gave one. */
const NO_NAME = /^\s*$|^(none|unnamed|solid|body|part|product|shape|design|\$)$|^open cascade step translator|^=>/i;

/** The text of a STEP string: doubled quotes, and the \X2\, \X\ and \S\ ways to write other letters. */
export function stepString(raw: string): string {
  return raw
    .replace(/''/g, "'")
    .replace(/\\X2\\((?:[0-9A-F]{4})+)\\X0\\/gi, (_m, hex: string) => String.fromCharCode(...hex.match(/.{4}/g)!.map((h) => parseInt(h, 16))))
    .replace(/\\X4\\((?:[0-9A-F]{8})+)\\X0\\/gi, (_m, hex: string) => hex.match(/.{8}/g)!.map((h) => parseInt(h, 16)).map((c) => (c <= 0x10ffff ? String.fromCodePoint(c) : '')).join(''))
    .replace(/\\X\\([0-9A-F]{2})/gi, (_m, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\S\\(.)/g, (_m, c: string) => String.fromCharCode(c.charCodeAt(0) + 128))
    .replace(/\\P[A-I]\\/g, '')
    .replace(/\\\\/g, '\\')
    // eslint-disable-next-line no-control-regex -- line breaks and control characters are not part of a name
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .trim();
}

/** The arguments of "KEYWORD(a, b, (c, d))" at its first level. */
function args(body: string): string[] {
  const out: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === "'") {
      i = body.indexOf("'", i + 1);
      if (i < 0) return out;
    } else if (c === '(') {
      if (depth++ === 0) from = i + 1;
    } else if (c === ')') {
      if (--depth === 0) {
        out.push(body.slice(from, i).trim());
        return out;
      }
    } else if (c === ',' && depth === 1) {
      out.push(body.slice(from, i).trim());
      from = i + 1;
    }
  }
  return out;
}
const text = (a: string | undefined): string => (a && a.startsWith("'") ? stepString(a.slice(1, -1)) : '');
const ref = (a: string | undefined): number => Number(/^#(\d+)$/.exec(a ?? '')?.[1] ?? 0);
const refs = (a: string | undefined): number[] => Array.from((a ?? '').matchAll(/#(\d+)/g), (m) => Number(m[1]));

/** The statements that say something about names and units; everything else (the shapes) is passed over. */
function statements(source: string): Map<number, Line> {
  const lines = new Map<number, Line>();
  // Strings and comments are matched first, so that nothing inside them is taken for a statement (a string with '' in it counts as two).
  const start = /'[^']*'|\/\*[\s\S]*?\*\/|#(\d+)\s*=\s*([A-Z0-9_]*)\s*\(/g;
  const end = /'[^']*'|;/g;
  for (let m = start.exec(source); m; m = start.exec(source)) {
    if (!m[1]) continue;
    const type = m[2]!;
    // A statement without a keyword is a combined one: units and their context are written like that.
    if (type && !WANTED.has(type) && !isRepresentation(type)) continue;
    const from = start.lastIndex - 1;
    end.lastIndex = from;
    let e = end.exec(source);
    while (e && e[0] !== ';') e = end.exec(source);
    if (!e) break;
    lines.set(Number(m[1]), { type: type || null, body: source.slice(from, e.index) });
    start.lastIndex = e.index;
  }
  return lines;
}

const PREFIX: Record<string, string> = { '.MILLI.': 'millimetres', '.CENTI.': 'centimetres', '.DECI.': 'decimetres', '.MICRO.': 'micrometres', '.KILO.': 'kilometres', $: 'metres' };

function unitOf(lines: Map<number, Line>): string | null {
  const said = new Set<string>();
  for (const { type, body } of lines.values()) {
    if (type || !body.includes('GLOBAL_UNIT_ASSIGNED_CONTEXT')) continue;
    for (const id of refs(/GLOBAL_UNIT_ASSIGNED_CONTEXT\s*\(\s*\(([^)]*)\)/.exec(body)?.[1])) {
      const u = lines.get(id)?.body;
      if (!u || !/\bLENGTH_UNIT\b/.test(u)) continue;
      const own = /CONVERSION_BASED_UNIT\s*\(\s*'((?:[^']|'')*)'/.exec(u)?.[1];
      const si = /SI_UNIT\s*\(\s*([^,\s]+)\s*,\s*\.METRE\./.exec(u)?.[1];
      if (own !== undefined) {
        const name = own.trim().toLowerCase();
        said.add(/^inch(es)?$|^in$/.test(name) ? 'inches' : /^(foot|feet|ft)$/.test(name) ? 'feet' : /^(millimet(re|er)s?|mm)$/.test(name) ? 'millimetres' : stepString(name).slice(0, 40) || 'another unit');
      } else if (si) said.add(PREFIX[si] ?? 'metres');
    }
  }
  return said.size === 0 ? null : said.size === 1 ? [...said][0]! : 'different units';
}

export function readStepText(source: string): StepText {
  const lines = statements(source);
  const of = (id: number, ...types: string[]) => {
    const l = lines.get(id);
    return l?.type && types.includes(l.type) ? args(l.body) : null;
  };
  /** The name of the product a definition belongs to. */
  const productName = (definition: number): string => {
    const d = of(definition, 'PRODUCT_DEFINITION', 'PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS');
    const f = d && of(ref(d[2]), 'PRODUCT_DEFINITION_FORMATION', 'PRODUCT_DEFINITION_FORMATION_WITH_SPECIFIED_SOURCE');
    const p = f && of(ref(f[2]), 'PRODUCT');
    return p ? [text(p[1]), text(p[0])].find((n) => !NO_NAME.test(n)) ?? '' : '';
  };
  // Which product each representation (a list of shapes) belongs to; related ones belong to the same.
  const named = new Map<number, string>(), beside = new Map<number, number[]>(), solidsIn = new Map<number, number[]>();
  const link = (a: number, b: number) => beside.set(a, [...(beside.get(a) ?? []), b]);
  for (const [id, { type, body }] of lines) {
    if (!type) continue;
    if (type === 'SHAPE_DEFINITION_REPRESENTATION') {
      const [shape, rep] = args(body).map(ref);
      const owner = of(shape!, 'PRODUCT_DEFINITION_SHAPE');
      const name = owner ? productName(ref(owner[2])) : '';
      if (rep && name) named.set(rep, name);
    } else if (type === 'SHAPE_REPRESENTATION_RELATIONSHIP') {
      const a = args(body), one = ref(a[2]), two = ref(a[3]);
      link(one, two);
      link(two, one);
    } else if (isRepresentation(type)) {
      for (const item of refs(args(body)[1])) {
        const kind = lines.get(item)?.type;
        if (kind && SOLIDS.has(kind)) solidsIn.set(id, [...(solidsIn.get(id) ?? []), item]);
        else if (kind === 'MAPPED_ITEM') {
          const map = of(ref(args(lines.get(item)!.body)[1]), 'REPRESENTATION_MAP');
          if (map) link(id, ref(map[1]));
        }
      }
    }
  }
  for (const queue = [...named.keys()]; queue.length;) {
    const rep = queue.pop()!;
    for (const next of beside.get(rep) ?? []) if (!named.has(next)) {
      named.set(next, named.get(rep)!);
      queue.push(next);
    }
  }
  const names = new Map<number, string>();
  for (const [rep, solids] of solidsIn) for (const id of solids) {
    // Several solids in one product: each has a name of its own in most programs.
    const own = text(args(lines.get(id)!.body)[0]), product = named.get(rep) ?? '';
    const name = (solids.length > 1 || !product) && !NO_NAME.test(own) ? own : product;
    if (name) names.set(id, name.slice(0, 120));
  }
  let solids = false;
  for (const { type } of lines.values()) if (type && SOLIDS.has(type)) solids = true;
  return { unit: unitOf(lines), names, elsewhere: !solids && /\bDOCUMENT_FILE\s*\(/.test(source) };
}
