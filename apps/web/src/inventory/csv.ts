/**
 * A table as a CSV file that people open in Excel or a text editor and change by hand (W-71, docs/design/INVENTORY.md). Reads comma,
 * semicolon and tab, writes back with what it found, and keeps every line that was not changed as it stood. Pure; the app and the server
 * on the owner's computer (tools/designFolder.ts) use the same code.
 */

export interface CsvRow { /** In the file, from 1. */ line: number; cells: string[]; /** As it stood in the file, without its line break. */ raw: string }
export interface Csv { sep: string; /** The file began with "sep=;", for Excel. */ said: boolean; head: string[]; rows: CsvRow[] }
/** Why a file is not a table, and where. */
export interface CsvFault { fault: 'empty' | 'quote'; line: number }

const SEPS = [',', ';', '\t'];
/** What Excel would run as a formula, at the start of a cell; also in the wide letters of East Asian keyboards. */
const RUNS = /^'*[=+\-@\t\r＝＋－＠]/;
export const wouldRun = (cell: string): boolean => RUNS.test(cell) && !cell.startsWith("'");
/** With one ' in front Excel takes it as text. Taken away again when it is read. */
export const guard = (s: string): string => (RUNS.test(s) ? `'${s}` : s);
export const unguard = (s: string): string => (s.startsWith("'") && RUNS.test(s.slice(1)) ? s.slice(1) : s);

/** Excel saves a table in UTF-8, in the old letters of Windows or, as "Unicode text", in UTF-16. */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** The separator that stands most often in the first line, outside quotes. */
function sepOf(text: string): string {
  const n = new Map(SEPS.map((s) => [s, 0]));
  let quoted = false;
  for (const c of text) {
    if (c === '"') quoted = !quoted;
    else if (!quoted && (c === '\n' || c === '\r')) break;
    else if (!quoted && n.has(c)) n.set(c, n.get(c)! + 1);
  }
  return SEPS.reduce((best, s) => (n.get(s)! > n.get(best)! ? s : best));
}

export function parseCsv(given: string): Csv | CsvFault {
  let text = given.replace(/^\uFEFF/, ''), line = 1;
  const told = /^sep=(.)(\r\n|\r|\n|$)/i.exec(text);
  if (told) { text = text.slice(told[0].length); line++; }
  const blank = /^(?:[ \t]*(?:\r\n|\r|\n))+/.exec(text);
  if (blank) { line += blank[0].split(/\r\n|\r|\n/).length - 1; text = text.slice(blank[0].length); }
  if (!text.trim()) return { fault: 'empty', line };
  const sep = told ? told[1]! : sepOf(text), rows: CsvRow[] = [];
  for (let i = 0; i < text.length;) {
    const from = i, at = line, cells: string[] = [];
    for (let end = false; !end;) {
      let cell = '', k = i;
      while (text[k] === ' ') k++;
      if (text[k] === '"') {
        for (k++; ; k++) {
          if (k >= text.length) return { fault: 'quote', line: at };
          if (text[k] === '"' && text[k + 1] === '"') { cell += '"'; k++; }
          else if (text[k] === '"') break;
          else {
            if (text[k] === '\n' || (text[k] === '\r' && text[k + 1] !== '\n')) line++;
            cell += text[k];
          }
        }
        i = k + 1;
      }
      while (i < text.length && text[i] !== sep && text[i] !== '\n' && text[i] !== '\r') cell += text[i++];
      cells.push(cell);
      if (text[i] === sep) i++;
      else end = true;
    }
    rows.push({ line: at, cells, raw: text.slice(from, i) });
    if (text[i] === '\r' && text[i + 1] === '\n') i++;
    i++;
    line++;
  }
  const [head, ...rest] = rows;
  return { sep, said: !!told, head: head!.cells.map((c) => c.trim()), rows: rest };
}

/** Quoted when any of the three separators is in it, so that it is one cell whichever Excel expects. */
export const csvCell = (s: string): string => { const t = guard(s); return /[",;\t\r\n]|^\s|\s$/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
export const csvLine = (cells: readonly string[], sep: string): string => cells.map(csvCell).join(sep);
/** With the mark that lets Excel show accents, and the line breaks of Windows. */
export const csvText = (sep: string, said: boolean, lines: readonly string[]): string => `\uFEFF${said ? `sep=${sep}\r\n` : ''}${lines.map((l) => `${l}\r\n`).join('')}`;
