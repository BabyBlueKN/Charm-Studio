/**
 * American spelling in the words people read (owner's app language: "color", "center", "gray", "millimeters").
 *
 *   node tools/spelling.mjs            lists every British word left in a shown text, with file and line; exit code 1 when there is one
 *   node tools/spelling.mjs --write    puts them right
 *
 * Part of `npm run lint`. Only texts are changed: strings, templates and JSX text of the app, its packages and their tests, and change notes from 2026-12-31 on. Names stay as they are, since files and
 * settings people have saved use some of them: identifiers, keys, kinds, class names, test ids, imports, shaders. So `colour` in the code is no fault.
 * After a merge with clashes in texts: take either side, then run it with --write.
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/** [British, American], each in the case it was written in. */
const WORDS = [
  [/([Cc])olour(?=(s|ed|ing|ful|less|-coded)?\b)/g, '$1olor'], [/\b([Cc])entre(s?)\b/g, '$1enter$2'], [/\b([Cc])entred\b/g, '$1entered'], [/\b([Gg])rey(s|ish|er|scale)?\b/g, '$1ray$2'],
  [/\b(m|M|centim|Centim|millim|Millim)etre(s?)\b/g, '$1eter$2'], [/\b([Nn])eighbour/g, '$1eighbor'], [/\b([Cc])atalogue/g, '$1atalog'], [/\b(mis|Mis)?([Ll])abelled\b/g, '$1$2abeled'], [/\b([Mm])odell(ing|ed)\b/g, '$1odel$2'],
  [/\b([Cc])ancell(ed|ing)\b/g, '$1ancel$2'], [/\b([Tt])ravelling\b/g, '$1raveling'], [/\b([Rr])ecognis(e|ed|es|able|ing)\b/g, '$1ecogniz$2'], [/\b([Oo])rganis(e|ed|es|ing)\b/g, '$1rganiz$2'],
  [/\b([Oo])ptimis(e|ed|es|ing|ation|ations|er)\b/g, '$1ptimiz$2'], [/\b([Aa])nalys(e|ed|ing)\b/g, '$1nalyz$2'], [/\b([Mm])ould(s|ed|ing)?\b/g, '$1old$2'], [/\b([Ll])icence(s?)\b/g, '$1icense$2'],
  [/\b([Ff])avourite(s?)\b/g, '$1avorite$2'], [/\b([Bb])ehaviour(s?)\b/g, '$1ehavior$2'],
  [/\b([Ll])evell(ed|ing|er)\b/g, '$1evel$2'], [/\b([Bb])evell(ed|ing)\b/g, '$1evel$2'], [/\b(un|Un|re|Re)?([Mm])odeller(s?)\b/g, '$1$2odeler$3'], [/\b([Ll])earnt\b/g, '$1earned'], [/\b([Pp])ractis(e|ed|es|ing)\b/g, '$1ractic$2'],
  [/\b([Uu]til|[Nn]ormal|[Ii]nitial|[Rr]eal|[Mm]inim|[Mm]axim|[Cc]ustom|[Ss]ummar|[Vv]isual|[Pp]ersonal|[Ss]ynchron|[Aa]polog|[Pp]riorit|[Ee]qual|[Ss]tabil)is(e|ed|es|ing|ation)\b/g, '$1iz$2'],
  [/\b([Aa])luminium\b/g, '$1luminum'], [/\b([Ff])ibre(s?)\b/g, '$1iber$2'], [/\b([Mm])itre(s?)\b/g, '$1iter$2'], [/\b([Mm])itred\b/g, '$1itered'], [/\b([Ff])avour(s|ed)?\b/g, '$1avor$2'], [/\b([Ff])lavour(s|ed)?\b/g, '$1lavor$2'], [/\b([Jj])ewellery\b/g, '$1ewelry'],
];
export const american = (text) => WORDS.reduce((t, [british, us]) => t.replace(british, us), text);

/** Attributes and keys that hold a name, not words. */
const NAMES = new Set(['className', 'data-testid', 'testId', 'id', 'kind', 'key', 'htmlFor', 'data-kind', 'aria-labelledby', 'aria-describedby']);
/** Read by a program or by the assistant, not by a person; the first two read files with either spelling. */
const NOT_FOR_PEOPLE = /[\\/]fonts[\\/]|[\\/]ai[\\/]\w*Contract\.ts$|inventory[\\/]filaments\.ts$|printing[\\/]readList\.ts$/;
/** Code within a string: a selector, a shader, a storage key, a class list, a test id. */
const CODE = /\w_colou?r|colou?r_\w|\bvec[234]\b|\.rgb\b|spoolRange|spoolColours|void main|gl_|uniform |=>|\bfunction\b|^[\w-]*-?colou?rs?(-[\w]+)*( on)?$|-colou?r |colou?r-(?!coded)[\w]+|charm-studio:|data-testid|\[aria-|^\.{0,2}\/|^\.[\w]|querySelector|xmlns|\{"/;
/** "two-colour parts" is a word, not a class. */
const plain = (t) => t.replace(/\b(one|two|three|four|single|multi)-colou?r/gi, '');
const isWords = (t) => /\S\s+\S/.test(t.trim()) || /^\s*[A-Z]/.test(t) || /^\s*[“”.,:;(]/.test(t);

/** The places of `source` to change: [from, to, the new text]. */
export function british(source, fileName = 'x.tsx') {
  if (american(source) === source) return [];
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, fileName.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS), out = [], inTests = /\.(test|spec|perf)\.|[\\/]e2e[\\/]/.test(fileName);
  const isName = (node) => {
    for (let p = node.parent; p && !ts.isStatement(p) && !ts.isJsxElement(p); p = p.parent) {
      if (ts.isJsxAttribute(p)) return NAMES.has(p.name.getText());
      if (ts.isPropertyAssignment(p) && NAMES.has(p.name.getText())) return true;
    }
    return false;
  };
  // `n === 1 ? 'color' : 'colors'`
  const oneOrMany = ({ parent: p }) => ts.isConditionalExpression(p) && /(=== 1|\.length)\s*$/.test(p.condition.getText());
  const isPlace = ({ parent: p }) => ts.isLiteralTypeNode(p) || ts.isImportDeclaration(p) || ts.isExportDeclaration(p);
  const look = (node) => {
    const inTemplate = ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node), jsx = ts.isJsxText(node);
    if (jsx || inTemplate || ts.isStringLiteralLike(node)) {
      const raw = node.getText(), t = node.text, isKey = ts.isPropertyAssignment(node.parent) && node.parent.name === node;
      if (american(raw) !== raw && (jsx || (!isPlace(node) && !isKey && !isName(node) && (oneOrMany(node) || (!CODE.test(plain(t)) && (isWords(t) || (inTemplate && /\s/.test(t)))))))) out.push([node.getStart(), node.getEnd(), american(raw)]);
    } else if (ts.isRegularExpressionLiteral(node)) {
      // What a test looks for in the words on the page.
      const raw = node.getText();
      if (inTests && american(raw) !== raw && /[A-Z“ ]/.test(raw)) out.push([node.getStart(), node.getEnd(), american(raw)]);
    } else ts.forEachChild(node, look);
  };
  look(file);
  return out;
}

/** Change notes from this day on; those before stay as they were written. */
export const newNote = (name) => name.slice(0, 10) >= '2026-12-31';
/** The same for a change note: its words, not the names between backticks. */
export function britishNote(source) {
  const out = [];
  for (const m of source.matchAll(/`[^`\n]*`|[^`\n]+/g)) if (m[0][0] !== '`' && american(m[0]) !== m[0]) out.push([m.index, m.index + m[0].length, american(m[0])]);
  return out;
}

function sources(folder, out = []) {
  for (const name of readdirSync(folder)) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('test-results')) continue;
    const path = join(folder, name);
    if (statSync(path).isDirectory()) sources(path, out);
    else if (/\.tsx?$/.test(name) && !name.endsWith('.d.ts') && !NOT_FOR_PEOPLE.test(path)) out.push(path);
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..'), write = process.argv.includes('--write');
  let found = 0;
  const look = (path, places, source) => {
    found += places.length;
    if (write && places.length) writeFileSync(path, places.reduceRight((t, [from, to, text]) => t.slice(0, from) + text + t.slice(to), source));
    else for (const [from, , text] of places) console.log(`${relative(root, path).replaceAll('\\', '/')}:${source.slice(0, from).split('\n').length}  ${text.slice(0, 120)}`);
  };
  for (const path of ['apps/web/src', 'apps/web/e2e', 'packages'].flatMap((f) => sources(join(root, f))).concat(join(root, 'apps/web/redrawServer.ts'))) {
    const source = readFileSync(path, 'utf8'), places = british(source, path);
    look(path, places, source);
  }
  for (const name of readdirSync(join(root, 'docs/changes'))) {
    if (!name.endsWith('.md') || !newNote(name)) continue;
    const path = join(root, 'docs/changes', name), source = readFileSync(path, 'utf8');
    look(path, britishNote(source), source);
  }
  console.log(write ? `${found} texts put right.` : `${found} British words in shown texts.${found ? ' `node tools/spelling.mjs --write` puts them right.' : ''}`);
  if (!write && found) process.exitCode = 1;
}
