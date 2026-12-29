/**
 * What the SHORT run of a draft tests, and whether a change is of documents only (docs/development/CHECKS.md).
 *   node tools/ci-plan.mjs short 2/4   what the second of four machines does
 *   node tools/ci-plan.mjs kind        documents=true when nothing but documents changed
 * It reads the change from the merge commit GitHub makes for a pull request: what the branch adds to main, compared with its first parent.
 *
 * Unit tests: those that reach a changed file through what they import or read, the nearest first. Browser tests: those that changed or use a
 * changed helper, then those the table in ci-areas.mjs names for the changed files. Four machines have about seven minutes of tests each; what
 * does not fit is named in the summary of the run and left to the full run, which has everything. When unsure, more is taken, not less.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AREAS, WHOLE } from './ci-areas.mjs';
import { KINDS } from './ci-share.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').filter(Boolean);

const E2E = 'apps/web/e2e/', CODE = /\.(m|c)?[tj]sx?$/, SPEC = /\.spec\.ts$/, TEST = /\.(test|spec)\.ts$/;
/** Need the finished build and its own server (playwright.preview.config.ts). */
const BUILT = /\/shared-(folder|lists)\.spec\.ts$/;
/** Long files whose tests do not depend on each other: every machine takes a part of them (as the job "splitter" of the full run). */
const IN_PARTS = /\/((model|clean)-split|quick-reopen)[^/]*\.spec\.ts$/;
/** Everything may depend on these. */
const SHARED = /^(package(-lock)?\.json|tsconfig[^/]*\.json|apps\/web\/tsconfig\.json|vitest\.config\.ts|apps\/web\/vite\.config\.ts)$/;
/** Look at the files of the whole project, so any change may concern them. They take seconds. */
const EVERYWHERE = ['tools/ci-plan.test.ts', 'tools/ci-share.test.ts', 'apps/web/src/ui/keyLabels.test.ts'];
/** Names files only as examples. */
const EXAMPLES = 'tools/ci-plan.test.ts';
/** What it opens to others: types and build check that. A new library also changes package-lock.json, which counts as shared. */
const PACKAGE = /^(packages|apps)\/[^/]+\/package\.json$/;
/** One file with every number of the app, changed by nearly every branch: followed number by number, as "file#NAME". */
const NUMBERS = 'packages/defaults/src/index.ts';
const DOCUMENT = /^(docs\/.+\.(md|png|jpe?g|webp|svg|pdf|txt)|reference\/.+\.(md|png|jpe?g|webp|pdf)|[^/]+\.md|LICENSE|THIRD_PARTY_LICENSES)$/;

/** Seconds, from runs on GitHub: lint, types and build on the first machine; Chrome and the server; how many unit tests a machine does at once. */
const CHECKS_S = 110, BROWSER_S = 40, AT_ONCE = 2.9, UNKNOWN_S = 40;
/** The tests of one machine, by the table of times. With checkout and installing, and a slow machine now and then, that stays under ten minutes. */
const ROOM_S = 420;
/** Tests that changed themselves may take a machine this far. */
const OWN_ROOM_S = 840;

/** The first line of each exported name of a file, and the lines up to the next: [name, first, last], counted from 1. */
export function blocksOf(text) {
  const lines = text.split('\n'), out = [];
  lines.forEach((l, i) => { const m = /^(?:export\s+)?(?:const|let|function|type|interface)\s+([\w$]+)/.exec(l); if (m) out.push([m[1], i + 1, lines.length]); });
  // What is written above a name (its comment) is counted to the one before it; that only ever takes more.
  out.forEach((b, i) => { if (out[i + 1]) b[2] = out[i + 1][1] - 1; });
  return out;
}

/** For each file, the files it imports, starts as a worker or reads. Names taken from a package lead to the file that has them, not to all of it. */
export function linksOf(files, read) {
  const all = new Set(files), texts = new Map(), out = new Map(), has = new Map();
  const text = (f) => texts.get(f) ?? texts.set(f, /\.(css|html)$/.test(f) || CODE.test(f) ? read(f) : '').get(f);
  const exportsOf = new Map(files.filter((f) => /^packages\/[^/]+\/package\.json$/.test(f)).map((f) => {
    const p = JSON.parse(read(f)), at = posix.dirname(f);
    return [p.name, Object.entries(typeof p.exports === 'object' ? p.exports : { '.': p.main ?? './src/index.ts' }).map(([k, v]) => [p.name + k.slice(1), posix.join(at, typeof v === 'string' ? v : v.import ?? v.default)])];
  }).flatMap(([, list]) => list));
  const find = (from, said) => {
    if (exportsOf.has(said)) return exportsOf.get(said);
    const bases = said.startsWith('.') ? [posix.join(posix.dirname(from), said)] : said.startsWith('/') ? [`apps/web${said}`, `apps/web/public${said}`] : said.includes('/') || /\.\w+$/.test(said) ? [said] : [];
    for (const b of bases) for (const end of ['', '.ts', '.tsx', '.mts', '.mjs', '.js', '/index.ts']) if (all.has(b + end)) return b + end;
    return undefined;
  };
  const FROM = /\b(import|export)\s+(type\s+)?([^'"`;]*?)\s*\bfrom\s*['"]([^'"\n]+)['"]/g;
  /** Where a module has a name from: name -> file. */
  const namesOf = (f) => {
    const known = has.get(f);
    if (known) return known;
    const names = new Map();
    has.set(f, names);
    for (const [, name] of text(f).matchAll(/^export\s+(?:declare\s+|default\s+|abstract\s+|async\s+)*(?:const|let|function\*?|class|interface|type|enum)\s+([\w$]+)/gm)) names.set(name, f);
    for (const [, what, , clause, said] of text(f).matchAll(FROM)) {
      const to = what === 'export' && find(f, said);
      if (!to) continue;
      if (clause.trim() === '*') for (const [n, at] of namesOf(to)) names.has(n) || names.set(n, at);
      else for (const [n, as] of inClause(clause) ?? []) names.set(as, namesOf(to).get(n) ?? to);
    }
    return names;
  };
  const inClause = (clause) => /^\{[^{}]*\}$/.test(clause.trim())
    ? clause.replace(/\/\/.*|[{}]/g, '').split(',').map((s) => s.trim()).filter((s) => s && !s.startsWith('type ')).map((s) => { const [n, as] = s.split(/\s+as\s+/); return [n, as ?? n]; }) : undefined;

  /** Files that are no code (pictures, lists, documents), by name: for a path that is put together from pieces. */
  const byName = new Map();
  for (const f of files) if (!CODE.test(f)) byName.set(posix.basename(f), [...(byName.get(posix.basename(f)) ?? []), f]);

  for (const f of files) {
    const to = new Set(), t = text(f);
    out.set(f, to);
    if (!t) continue;
    const rest = t.replace(FROM, (_whole, _what, type, clause, said) => {
      const at = find(f, said), names = inClause(clause);
      if (type || !at) return ' ';
      if (names) for (const [n] of names) { const g = namesOf(at).get(n) ?? at; to.add(g === NUMBERS ? `${g}#${n}` : g); }
      else to.add(at);
      return ' ';
    });
    if (f !== EXAMPLES) for (const [, , said] of rest.matchAll(/(['"`])([^'"`\n]{2,200})\1/g)) {
      const at = find(f, said);
      if (at) to.add(at);
      else for (const g of byName.get(posix.basename(said)) ?? []) to.add(g);
    }
    if (f.endsWith('.css')) for (const [, said] of t.matchAll(/url\(\s*['"]?([^'")]+)/g)) if (find(f, said)) to.add(find(f, said));
    to.delete(f);
  }
  if (all.has(NUMBERS)) {
    const blocks = blocksOf(text(NUMBERS)), lines = text(NUMBERS).split('\n'), names = new Set(blocks.map(([n]) => n));
    for (const [n, a, b] of blocks) {
      const said = new Set(lines.slice(a - 1, b).filter((l) => !/^\s*(\*|\/[/*])/.test(l)).join('\n').match(/[\w$]+/g));
      out.set(`${NUMBERS}#${n}`, new Set([...said].filter((w) => w !== n && names.has(w)).map((w) => `${NUMBERS}#${w}`)));
      out.get(NUMBERS).add(`${NUMBERS}#${n}`);
    }
  }
  return out;
}

/** Who uses a file, kept for each set of links. */
const USERS = new WeakMap();
function usersIn(links) {
  if (!USERS.has(links)) {
    const users = new Map();
    for (const [f, to] of links) for (const t of to) if (users.has(t)) users.get(t).push(f); else users.set(t, [f]);
    USERS.set(links, users);
  }
  return USERS.get(links);
}

/** How far each file is from the changed ones: 0 changed itself, 1 uses one of them, and so on. */
export function reachOf(changed, links) {
  const users = usersIn(links);
  // The whole file with the numbers is all of them.
  const far = new Map(changed.flatMap((f) => (f === NUMBERS ? [f, ...links.get(f) ?? []].filter((g) => g.startsWith(NUMBERS)) : [f])).map((f) => [f, 0]));
  for (const f of far.keys()) for (const u of users.get(f) ?? []) if (!far.has(u)) far.set(u, far.get(f) + 1);
  return far;
}

const specFile = (name) => `${E2E}${name}.spec.ts`;
const LISTED = new Set([...WHOLE, ...Object.values(AREAS).flatMap((a) => a.specs)].map(specFile));
const areasOf = (f) => Object.keys(AREAS).filter((a) => AREAS[a].files.some((r) => r.test(f)));
/** The rows of the table for a changed file, else those of the nearest files that use it. */
export function belongs(file, links) {
  const far = reachOf([file], links), near = new Map();
  for (const [f, d] of far) if (!f.startsWith(E2E) && !TEST.test(f)) for (const a of areasOf(f)) near.set(d, (near.get(d) ?? new Set()).add(a));
  return near.size ? [...near.get(Math.min(...near.keys()))] : [];
}

/** A document that neither the program nor a browser test reads. Scripts in tools may (they have unit tests, which run). */
const isDocument = (f, links) => DOCUMENT.test(f) && [...reachOf([f], links).keys()].every((g) => DOCUMENT.test(g) || KINDS.unit.test(g) || g.startsWith('tools/'));
export const documentsOnly = (changed, links) => changed.length > 0 && changed.every((f) => isDocument(f, links));

/** What each machine of the short run does, and what is left to the full run. */
export function planOf({ changed, files, links, times, machines }) {
  const far = reachOf(changed, links), took = (f) => times[f] ?? UNKNOWN_S, onlyDocuments = documentsOnly(changed, links);
  const code = changed.filter((f) => !isDocument(f, links));
  const lone = code.filter((f) => !TEST.test(f) && !PACKAGE.test(f) && !f.startsWith(E2E) && !SHARED.test(f)), rows = lone.map((f) => belongs(f, links));
  const unsure = [...code.filter((f) => SHARED.test(f)), ...lone.filter((f, i) => !rows[i].length && ![...links.keys()].some((g) => g !== f && links.get(g).has(f)))];

  const units = files.filter((f) => KINDS.unit.test(f) && (unsure.length || far.has(f) || (code.length && EVERYWHERE.includes(f)))), near = (f) => far.get(f) ?? (EVERYWHERE.includes(f) ? 1 : 99);
  units.sort((a, b) => near(a) - near(b) || took(a) - took(b) || (a < b ? -1 : 1));

  // The rows most of the changed files lead to come first; a file many parts use counts less for each. The first test of each row, then the
  // second of each: a change in several places is looked at in all of them.
  const weight = new Map();
  for (const r of rows) for (const a of r) weight.set(a, (weight.get(a) ?? 0) + 1 / r.length);
  const areas = [...weight.keys()].sort((a, b) => weight.get(b) - weight.get(a)), lists = areas.map((a) => AREAS[a].specs), named = [];
  for (let i = 0; i < Math.max(0, ...lists.map((l) => l.length)); i++) for (const l of lists) if (l[i]) named.push(specFile(l[i]));
  const specs = files.filter((f) => f.startsWith(E2E) && SPEC.test(f)), ownFar = reachOf(changed.filter((f) => f.startsWith(E2E)), links);
  const own = specs.filter((f) => ownFar.has(f)).sort((a, b) => ownFar.get(a) - ownFar.get(b) || took(a) - took(b));
  const direct = specs.filter((f) => far.get(f) === 1 && !ownFar.has(f));
  // A browser test nobody has put in the table yet may look at anything: it belongs to every change of the app, after the others.
  const unlisted = rows.flat().length ? specs.filter((f) => !LISTED.has(f)) : [];
  const browser = [...new Set([...own, ...named, ...direct, ...unlisted, ...(unsure.length ? WHOLE.map(specFile) : []), ...(rows.flat().length ? [specFile('smoke')] : [])])].filter((f) => files.includes(f));

  const work = [...units, ...browser].reduce((s, f) => s + (KINDS.unit.test(f) ? took(f) / AT_ONCE : took(f)), CHECKS_S);
  const used = onlyDocuments ? 1 : Math.min(machines, Math.max(1, Math.ceil(work / 240)));
  const each = Array.from({ length: machines }, (_, i) => ({ checks: i === 0, unit: [], browser: [], built: [], parts: [], seconds: 0 }));
  const cost = (m) => (m.checks ? CHECKS_S : 0) + Math.max(0, ...m.unit.map(took), m.unit.reduce((s, f) => s + took(f), 0) / AT_ONCE) +
    [...m.browser, ...m.built].reduce((s, f) => s + took(f), 0) + m.parts.reduce((s, f) => s + took(f) / used, 0) + (m.browser.length + m.built.length + m.parts.length ? BROWSER_S : 0);
  const left = [], add = (f, kind, always) => {
    if (kind === 'parts') {
      const all = each.slice(0, used).map((m) => ({ ...m, parts: [...m.parts, f] }));
      if (all.some((m) => cost(m) > (always ? OWN_ROOM_S : ROOM_S))) return left.push(f), 0;
      all.forEach((m, i) => { each[i] = m; });
      return took(f);
    }
    const tries = each.slice(0, kind === 'built' ? 1 : used).map((m) => ({ ...m, [kind]: [...m[kind], f] })), costs = tries.map(cost), best = costs.indexOf(Math.min(...costs));
    if (costs[best] > (always ? OWN_ROOM_S : ROOM_S)) return left.push(f), 0;
    each[best] = tries[best];
    return kind === 'unit' ? took(f) / AT_ONCE : took(f);
  };
  const kindOf = (f) => (KINDS.unit.test(f) ? 'unit' : BUILT.test(f) ? 'built' : IN_PARTS.test(f) ? 'parts' : 'browser');
  // What changed itself always runs. Then the unit tests up to half of the time, the browser tests, and the other unit tests.
  for (const f of [...units, ...browser].filter((g) => far.get(g) === 0)) add(f, kindOf(f), true);
  const rest = units.filter((f) => far.get(f) !== 0);
  let spent = 0;
  while (rest.length && spent < (used * ROOM_S - CHECKS_S) / 2) spent += add(rest[0], 'unit') || 0, rest.shift();
  for (const f of browser) if (far.get(f) !== 0) add(f, kindOf(f));
  for (const f of rest) add(f, 'unit');
  for (const m of each) m.seconds = Math.round(cost(m));
  return { documents: onlyDocuments, used, unsure, areas, each, left };
}

/** The changed lines of a file with every number, as the names they belong to; the whole file when a line belongs to none. */
export function numbersOf(diff, text) {
  const blocks = blocksOf(text), names = new Set();
  for (const [, at, count] of diff.matchAll(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm)) {
    const from = Math.max(1, +at), to = Math.max(from, +at + +(count ?? 1) - 1), hit = blocks.filter(([, a, b]) => a <= to && b >= from);
    if (!hit.length || from < blocks[0][1]) return [NUMBERS];
    for (const [n] of hit) names.add(`${NUMBERS}#${n}`);
  }
  return names.size ? [...names] : [NUMBERS];
}

/** What changed between two versions: files, and names in the file with the numbers. */
export const changesOf = (base, head, read) => git('diff', '--name-only', '--no-renames', base, head).flatMap((f) =>
  f === NUMBERS ? numbersOf(execFileSync('git', ['diff', '-U0', base, head, '--', f], { cwd: root, encoding: 'utf8' }), read(f)) : [f]);

/** The pull request's own changes, and the files with their links. A file that was taken away still counts for those that name it. */
function here() {
  const read = (f) => (existsSync(root + f) ? readFileSync(root + f, 'utf8') : f.endsWith('package.json') ? '{}' : '');
  const changed = changesOf('HEAD^1', 'HEAD', read), now = git('ls-files'), files = [...new Set([...now, ...changed.filter((f) => !f.includes('#'))])];
  const links = linksOf(files, read);
  return { changed, files: now, links, times: JSON.parse(readFileSync(new URL('ci-times.json', import.meta.url), 'utf8')) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [what, part = ''] = process.argv.slice(2), say = (lines) => {
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join('\n')}\n`);
    console.log(lines.join('\n'));
  };
  if (what === 'kind') {
    const { changed, links } = here();
    say([`documents=${documentsOnly(changed, links)}`]);
  } else if (what === 'short') {
    const [n, of] = part.split('/').map(Number);
    if (!(n >= 1 && n <= of)) throw new Error('Usage: ci-plan.mjs short <machine>/<machines>');
    const all = here(), plan = planOf({ ...all, machines: of }), mine = plan.each[n - 1], short = (f) => f.replace('apps/web/', '');
    say([`idle=${n > plan.used}`, `shard=${n}/${plan.used}`, `unit=${mine.unit.join(' ')}`, `browser=${mine.browser.map(short).join(' ')}`, `built=${mine.built.map(short).join(' ')}`, `parts=${mine.parts.map(short).join(' ')}`]);
    const list = (title, l) => (l.length ? [`<details><summary>${title}: ${l.length}</summary>`, '', ...l.map((f) => `- ${f}`), '', '</details>', ''] : []);
    const lines = [of === 1 ? '## Checks for documents' : '## SHORT run of a draft: not enough to merge', '', `${new Set(all.changed.map((f) => f.split('#')[0])).size} files changed; looked at: ${plan.documents ? 'documents only' : plan.areas.join(', ') || 'no part of the app'}. Machine ${n} of ${plan.used}, about ${Math.ceil(mine.seconds / 60)} min of tests.`, '',
      ...list('Not sure what these do, so tests of the whole program', plan.unsure), ...list('Unit tests here', mine.unit), ...list('Browser tests here', [...mine.browser, ...mine.built, ...mine.parts]),
      ...(n === 1 ? list('Would belong, but only the full run has time for them', plan.left) : [])];
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
    console.log(lines.join('\n'));
  } else throw new Error('Usage: ci-plan.mjs short <machine>/<machines> | kind');
}
