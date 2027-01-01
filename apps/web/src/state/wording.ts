/**
 * Plain words for what the app tells the user (W-16d, docs/design/FRIENDLY_UI.md): what happened,
 * why it matters and how to put it right. The engine, the printer catalog and the file reader keep
 * their technical messages; `plainMessage` turns them into words a baker would use and keeps the
 * original for "Details". A message without a rule is shown as it is, never hidden.
 *
 * Export and print wording makes manufacturing claims: "not done" always stays "not done" here.
 */
import { charmProcessTargets } from '@charm-studio/defaults';

export interface Plain {
  text: string;
  /** The technical original, when the plain text leaves something out. */
  details?: string;
}

type Rule = [RegExp, string | ((m: RegExpMatchArray) => string)];

const UNDO = 'Press Undo to go back to the version that worked.';
const spots = (n: string) => `${n} ${n === '1' ? 'spot is' : 'spots are'}`;

const RULES: Rule[] = [
  // The shape builder (kernel) itself.
  [/geometry kernel stopped twice/i, 'The app stopped twice while building this design. Reload the page, then undo your last change.'],
  [/could not load the geometry kernel/i, 'The part of the app that builds your shapes did not load. Reload the page to try again.'],
  [/geometry evaluation keeps timing out/i, 'This design takes too long to build. Undo your last change to continue.'],
  [/timed out after/i, 'This took too long, so it was stopped. Try again, or undo your last change.'],
  [/geometry kernel (restarted|is unavailable)/i, 'The app had to restart the part that builds your shapes. Please try again.'],
  [/^no geometry was built for this part/i, `This part could not be built. ${UNDO}`],
  [/^group contains no solid objects/i, 'This group only holds cut-outs, so there is nothing solid to print. Change one part to Solid.'],
  [/cutter has no stamp to fit/i, 'This cutter has lost its stamp. Press Undo to bring the stamp back, or delete the cutter.'],

  // Stamp, handle and cutter.
  [/handle must sit on the stamp's pressing balance point.*clear Ø([\d.]+) mm/i, (m) => `The stamp is too small for its handle. The handle needs a free circle of ${m[1]} mm at the stamp's balance point. Make the cookie bigger, or leave the handle off.`],
  [/needs a clear Ø([\d.]+) mm area on the backing/i, (m) => `The stamp is too small for its handle, which needs a free circle of ${m[1]} mm. Make the stamp bigger, move the handle, or leave it off.`],
  [/^Only ([\d.]+) mm (?:of material )?would remain.*?(?:at least|minimum) ([\d.]+) mm/i, (m) => `The stamp would be too thin: ${m[1]} mm left where it needs at least ${m[2]} mm. Make the stamp thicker, or press the picture less deep.`],
  [/^Artwork has features below ([\d.]+) mm\. Try a ([\d.]+) mm engraving/i, (m) => `Some lines are thinner than ${m[1]} mm and dough may stick in them. Try a depth of ${m[2]} mm and test it on a piece of dough. Your depth has not been changed.`],
  [/^(\d+) parts? (?:is|are) thinner than the ([\d.]+) mm minimum \(thinnest strokes about ([\d.]+) mm/i, (m) => `${spots(m[1]!)} too thin to print well: about ${m[3]} mm wide, and ${m[2]} mm is needed.`],
  [/^(\d+) gaps? (?:is|are) narrower than ([\d.]+) mm \(narrowest about ([\d.]+) mm/i, (m) => `${m[1]} ${m[1] === '1' ? 'gap is' : 'gaps are'} very narrow (about ${m[3]} mm) and may close up in the print. ${m[2]} mm is needed.`],
  [/^Features narrower than ([\d.]+) mm/i, (m) => `Lines narrower than ${m[1]} mm may print weakly or be left out.`],
  [/^In tight inside corners the blade top is thicker/i, 'The cutting edge is a little thicker in tight corners. The cookie shape itself stays the same.'],
  [/^The cutter follows the outside of the stamp only/i, 'The cutter cuts the outside of the cookie only. Holes inside the shape are not cut out.'],
  [/^(\d+) parts? of the cookie (?:is|are) narrower than/i, 'Part of the cookie is very thin, and the dough may tear there. Open the cutter to make it wider.'],
  [/^A pocket of the outline is closed off/i, 'A narrow notch in the shape is too tight for the cutter, so it is filled in.'],
  [/backing is too small for the design.*at least ([\d.]+) × ([\d.]+) mm/i, (m) => `The stamp is too small for this picture. It needs at least ${m[1]} × ${m[2]} mm. Make the stamp bigger or the picture smaller.`],
  [/^The handle recess does not fit at the chosen position/i, 'There is no room for the handle where you put it, so its socket was left out. Move it, or make the stamp bigger.'],
  [/handle recess does not fit inside the backing/i, 'There is no room for the handle on this stamp, so its socket was left out. Make the stamp bigger.'],
  [/^The handle recess .* as deep as the backing/i, 'The stamp is too thin for the handle, so its socket was left out. Make the stamp thicker.'],
  [/^The handle recess cuts into the engravings/i, 'The handle socket would cut into the picture. Make the stamp thicker, or press the picture less deep.'],
  [/^Artwork pieces with different heights/i, 'Two pieces that press to different depths overlap. Move them apart, or give them the same depth.'],
  [/^Part of the detail lies outside the backing/i, 'Part of the picture goes over the edge of the stamp. Make the stamp bigger, or move the picture.'],
  [/^Insufficient continuous backing under the recess/i, 'The stamp would be too thin under its handle. Make the stamp thicker, or leave the handle off.'],
  [/^The engraving must be shallower than the backing/i, 'The picture would press deeper than the stamp is thick. Make the stamp thicker, or press the picture less deep.'],
  [/^The handle recess must be shallower than the backing/i, 'The stamp is too thin for the handle. Make the stamp thicker, or leave the handle off.'],
  [/^Backing width and height must be between ([\d.]+) and ([\d.]+) mm/i, (m) => `The stamp can be ${m[1]} to ${m[2]} mm wide and tall.`],
  [/^Unlock protected artwork/i, 'Part of this picture is locked. Unlock it first, then change it.'],
  [/^Separate parts of the design were joined into one backing/i, 'The pieces are apart, so they were joined onto one stamp.'],
  [/^The artwork is empty|^The design has no artwork to build|^The design is empty/i, 'There is nothing on this stamp yet. Add a shape, text or a picture.'],
  [/^No letters could be drawn with (.+)\.$/i, (m) => `The font ${m[1]} cannot draw these letters. Choose another font.`],

  // Project files.
  [/saved by a newer version/i, 'This project was saved by a newer version of Charm Studio. Reload the page to get the latest version, then open it again.'],
  [/^Project file is not valid JSON|^Not a Charm Studio project file/i, 'This is not a Charm Studio project, or the file is damaged. Look for a file that ends in .wcad.'],
  [/^Invalid project file|^Unknown project version|^No migration from schema/i, 'This project file is damaged and could not be opened. The design you have open has not changed.'],

  // Where the parts stand on the printer.
  [/^(.+) is not on a plate\.(?: Move it.*)?$/i, (m) => `${m[1]} is outside the printing area. Press “Arrange for me”, or move it back.`],
  [/^(.+) reaches outside the printable area of plate (\d+)/i, (m) => `${m[1]} goes over the edge of the printing area. Press “Arrange for me”, or choose a bigger printer.`],
  [/^(.+) is in an area of plate \d+ the printer keeps clear/i, (m) => `${m[1]} is on a spot your printer needs to keep free. Press “Arrange for me”.`],
  [/^(.+) is ([\d.]+) mm tall; this printer prints up to ([\d.]+) mm/i, (m) => `${m[1]} is too tall: ${m[2]} mm, and this printer can print up to ${m[3]} mm.`],
  [/^(.+) goes ([\d.]+) mm below the plate/i, (m) => `${m[1]} is ${m[2]} mm below the printing surface. Select it and put it down on the surface.`],

  // Printers and filaments.
  [/cannot slice (.+) with different nozzle sizes/i, (m) => `The ${m[1]} needs the same nozzle size on both sides. Choose one size for both.`],
  [/lists rules for mixing nozzle sizes on (.+?), but/i, (m) => `Two different nozzle sizes on the ${m[1]} have not been tested with this app. Use the same size on both sides to be safe.`],
  [/^Bambu Studio [\d.]+ cannot use .+? in one (.+?) job: .*prints everything with ([\d./ ]+) mm nozzles/i, (m) => `Bambu Studio cannot use two nozzle sizes in one file for the ${m[1]}, so every part prints with the ${m[2]} mm nozzle.`],
  [/^Bambu Studio has no (.+) profile for a ([\d.]+) mm nozzle/i, (m) => `Bambu Studio has no settings for the ${m[1]} with a ${m[2]} mm nozzle. Choose another nozzle size.`],
  [/^(.+) is not in the printer catalog/i, (m) => `This app does not know the printer ${m[1]}. Choose another printer.`],
  [/^Choose a printer before exporting/i, 'Choose your printer first, so the file is made for it.'],
  [/^Nothing to export/i, 'There is nothing to save yet. Make a cookie cutter, or show a part you have hidden.'],
];

const DETAILS = '\nDetails: ';

/** Words that only mean something to the people who build the app. */
const JARGON = /\b(kernel|B-rep|tessellat\w*|topolog\w*|OCCT|wasm|undefined|is not a function|BRep\w*|Standard_\w+|TypeError|RangeError|memory access|IndexedDB|null)\b/i;

/** The plain version of any message the app can raise; `details` keeps the original. */
export function plainMessage(raw: string): Plain {
  const msg = raw.trim();
  if (!msg) return { text: 'Something went wrong. Your design has not changed.' };
  const cut = msg.indexOf(DETAILS);
  if (cut >= 0) return { text: msg.slice(0, cut), details: msg.slice(cut + DETAILS.length) };
  const action = msg.match(/^(.+? did not work\. )([^]+)$/);
  if (action) {
    const rest = plainMessage(action[2]!);
    return { text: action[1]! + rest.text, ...(rest.details ? { details: rest.details } : {}) };
  }
  // "Cat stamp" has a problem: <what the engine said>
  const part = msg.match(/^("[^"]+") has a geometry problem: ([^]+)$/);
  if (part) {
    const rest = plainMessage(part[2]!);
    return { text: `${part[1]} cannot be made yet. ${rest.text}`, ...(rest.details ? { details: rest.details } : {}) };
  }
  for (const [test, say] of RULES) {
    const m = msg.match(test);
    if (m) return { text: typeof say === 'string' ? say : say(m), details: msg };
  }
  return JARGON.test(msg) ? { text: 'Something went wrong while building your design. Press Undo, then try again.', details: msg } : { text: msg };
}

const reason = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** A plain sentence with the technical reason kept for "Details". */
/** A design that is more than a file can hold: the message says what to do, and trying again does not help. */
export const tooLargeWords = (e: unknown): string | null => ((e as { code?: string } | null)?.code === 'project/too-large' ? (e as Error).message : null);
export const withDetails = (text: string, e: unknown): string => (e === null || e === undefined || e === '' ? text : text + DETAILS + reason(e));

/** "Resize did not work. <why>": raised by actions; `plainMessage` words the reason when it is shown. */
export const didNotWork = (action: string, e?: unknown): string => `${action} did not work. ${e === undefined ? '' : reason(e)}`.trimEnd();

/** An action needs sizes of parts that are not built, or failed. */
export const partsNotReady = (action: string, why?: string | null): string =>
  withDetails(`${action} did not work. Some parts are not ready. Fix the parts with a problem and try again.`, why);

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

// ---------------------------------------------------------------- the Check step

/** The note of the stamp's panel and of the check, for a picture with such lines. `full`: they were made thicker, and there is no room for more. */
export const thinLinesNote = (pieces: number, full = false): string => `${pieces === 1 ? 'One piece of the picture has lines' : `${pieces} pieces of the picture have lines`} too thin to print${full ? ', and there is no room to make them thicker. Leave them out' : '. Make them thicker'}, or make the cookie bigger.`;

/** One line for the check: errors must be fixed, warnings are worth a look. */
export function checkSummary(s: { building: boolean; errors: number; warnings: number }): string {
  if (s.building) return 'Working…';
  if (s.errors) return `${plural(s.errors, 'thing')} to fix`;
  return s.warnings ? `${plural(s.warnings, 'thing')} to look at` : 'No problems found';
}

/** The check's list in simple mode. */
export const CHECK_WORDS = {
  working: 'Still working on your cookie cutter…',
  working_sr: 'Checking your parts…',
  clean: 'No problems found. Print one set first and try it on dough before you print more.',
  error: 'This part cannot be made as it is. Change it, or undo your last step.',
  warning: 'You can print this, but look at it first.',
  /** The full modeller: the same check in its own words. */
  building: 'The geometry is still being built.',
} as const;

/** Always shown with a clean check: looking at the shapes is not a print test. */
export const CHECK_LIMIT = 'This looks at the shapes only. It is not a test print.';

// ---------------------------------------------------------------- saving for printing

/** One release gate of the manufacturing standard (P1 section 2), in both vocabularies. */
export interface Gate {
  technical: string;
  plain: string;
}

/**
 * The gates of a new set, in the order of the standard. None of them has been run for a file this
 * app saves, so every list that shows them says so.
 */
export const GATES: readonly Gate[] = [
  { technical: 'Geometry qualification', plain: 'All sizes checked and approved' },
  { technical: 'Configuration audit', plain: 'Print settings checked' },
  { technical: 'Native reimport', plain: 'Opened and checked in Bambu Studio' },
  { technical: 'Slicing', plain: 'Print prepared (sliced)' },
  { technical: 'Physical qualification', plain: 'Printed, and the parts fit together' },
];

export const NOT_TESTED = {
  title: 'Not tested in print yet',
  hold: 'Printing is on hold: these parts have not been printed as a full set and checked yet, so we do not know if they all fit together.',
  saveAnyway: 'You can save the file and look at it in Bambu Studio.',
} as const;

/** Handles alone: the file has its settings, and nobody has printed handles with them. */
export const HANDLES_NOT_TESTED = {
  title: NOT_TESTED.title,
  body: 'Nobody has printed handles with these settings yet. Look the file over in Bambu Studio, then print one handle and glue it in its stamp before you print more.',
} as const;

/** For designs saved as a full Bambu Studio project: complete, but still not sliced. */
export const NOT_SLICED = {
  title: 'Not checked in Bambu Studio yet',
  body: 'This app looked for problems it can see. Only Bambu Studio can show how the file will print, so look it over there first. Then print one set to see that the parts fit.',
} as const;

export interface Step {
  title: string;
  body: string;
  /** The way to the page that makes handles belongs under it. */
  handles?: true;
}

/** Why a file can be called X2D or A1 when you have another printer. */
const PLANNED = ' X2D and A1 are the printers we plan to test these parts on; yours can be a different one.';

/** Shown beside the chosen printer when a set is saved as shapes only. */
export const SHAPES_ONLY = 'The file is not made for this printer: it holds the shapes only, with no print settings. Here, the printer is used only to check that your parts fit.';

/** Handles alone are saved ready to slice (owner, 2026-12-16). */
export const HANDLE_SETTINGS = 'The file has its own settings: a 0.4 mm nozzle and Bambu PLA Tough+. The part that goes into the stamp prints in fine layers, the rest in normal ones.';

const list = (words: readonly string[]) => (words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

/** "Bambu PLA Tough+", or which part has which: "Bambu PLA Tough+ White for the stamp, and Bambu PETG HF Black for the cookie cutter". A figure with many of them gets a short answer. */
export function filamentWords(parts: readonly { part: string; filament: string }[]): string {
  const of = new Map<string, Set<string>>();
  for (const p of parts) of.set(p.filament, (of.get(p.filament) ?? new Set()).add(p.part));
  if (of.size > 3) return `${of.size} filaments`;
  if (of.size < 2 || [...of.values()].some((on) => on.size > 3)) return list([...of.keys()]);
  const each = [...of].map(([name, on]) => `${name} for the ${list([...on])}`);
  return `${each.slice(0, -1).join(', ')}, and ${each.at(-1)}`;
}

/** What to compare with the real printer before printing: the wrong nozzle, plate or filament spoils a print. */
export const madeFor = (m: { printer: string; nozzle: string; plate: string; filament: string }): string => `${m.printer} with a ${m.nozzle} mm nozzle and the ${m.plate}. Filament: ${m.filament}`;
const CHECK = 'Check printer and filament';
const compare = (made: string | undefined, files: string): string =>
  made ? `${files} made for ${made}. If your printer has something else in it, change that here and save again.` : 'Make sure they match your printer and the filament you have loaded.';

/** What to do after saving, step by step. `shapesOnly`: the ZIP of a new set, which is on hold. `glue`: how a handle goes on these stamps later; `handles`: the file has handles in it. */
const FULL = `${charmProcessTargets.common.infillPercent}%`;
export function nextSteps(file: string, o: { /** Stamps and cutters apart: every saved file, for a print each. */ apart?: readonly string[];  shapesOnly: boolean; /** The design is a plate of handles, saved with its settings. */ handlesOnly?: boolean; glue?: 'in' | 'on' | 'both'; handles?: boolean; files?: readonly { file: string; parts: string }[]; /** `madeFor` of a file with settings. */ made?: string }): Step[] {
  const glue = o.glue ? [{ title: o.glue === 'both' ? 'Later: glue the handles' : `Later: glue the handle ${o.glue}`, body: `Once the parts are printed${o.glue === 'both' ? ', for a stamp with a hole' : ''}${o.glue === 'on' ? '' : ', put a little glue in the hole at the back of the stamp, push the handle in with its grip slanted and turn it until it stops. Do not try it without glue first: the first turn can make it fit looser'}${o.glue === 'both' ? '. For a stamp with a flat back' : ''}${o.glue === 'in' ? '' : ', put a little glue on the flat side of the handle and press it onto the back of the stamp, in the middle of the picture'}. ${o.handles ? 'Each stamp needs its own handle.' : 'This file has no handle in it. Make handles many at once on the Handles page.'}`, ...(!o.handles && { handles: true as const }) }] : [];
  if (o.apart)
    return [
      { title: o.apart.length === 1 ? 'Open the file' : 'Open one file at a time', body: `Find ${list(o.apart)} in your Downloads folder. Double-click ${o.apart.length === 1 ? 'it' : 'the one you want to print first'} and Bambu Studio opens.${o.apart.length === 1 ? '' : ' Each file is a print of its own.'}` },
      o.shapesOnly
        ? { title: 'Choose your printer and arrange', body: `The files named GeometryOnly hold shapes only, with no print settings. Choose your printer and filament (we plan these parts in Bambu PLA Tough+), then press “Arrange” to place the parts; what does not fit goes on a second plate.${o.handles ? ' The handles have their settings already: a 0.4 mm nozzle and Bambu PLA Tough+.' : ''}` }
        : { title: CHECK, body: compare(o.made, o.apart.length === 1 ? 'The file is' : 'The files are') },
      ...(o.shapesOnly ? [{ title: `Fill the parts: ${FULL}`, body: `Under “Strength”, set “Sparse infill density” to ${FULL} for every part. Bambu Studio starts lower.` }] : []),
      { title: 'Press “Slice plate” and look', body: `Look through the layers and read any warning.${o.apart.length > 1 ? ' Then do the same with the next file.' : ''}${o.shapesOnly ? ' Print one set first and check that the parts fit before you print them all: these parts have not been tested as a full set yet.' : ''}` },
      ...glue,
    ];
  if (o.handlesOnly)
    return [
      { title: 'Open the file', body: `Find ${file} in your Downloads folder and double-click it. Bambu Studio opens with the handles in place.` },
      { title: CHECK, body: 'The file is set to a 0.4 mm nozzle and Bambu PLA Tough+, on the Textured PEI Plate. If you have another plate or filament, choose yours. Handles need the 0.4 mm nozzle.' },
      { title: 'Press “Slice plate”', body: 'Look through the layers: fine at the bottom of a twist-in handle, normal above. Read any warning before you print. Print one handle and glue it in its stamp before you print many.' },
      ...glue,
    ];
  if (!o.shapesOnly)
    return [
      { title: 'Open the file', body: `Find ${file} in your Downloads folder and double-click it. Bambu Studio opens.` },
      { title: CHECK, body: compare(o.made, 'The file is') },
      { title: 'Press “Slice plate”', body: 'Look through the layers and read any warning before you print.' },
      ...glue,
    ];
  const inside = (o.files ?? []).map((f) => `${f.file} has ${f.parts}`).join(', and ');
  return [
    { title: 'Unpack and open', body: `Find ${file} in your Downloads folder, right-click it and choose “Extract all” (on a Mac, double-click it). Then open each 3MF file inside in Bambu Studio.${inside ? ` ${inside}.` : ''}${/X2D|A1/.test(inside) ? PLANNED : ''}` },
    { title: 'Choose your printer and arrange', body: `The files${/A1-Handles/.test(inside) ? ' named GeometryOnly' : ''} hold shapes only, with no print settings. In Bambu Studio, choose your printer and filament${/X2D|A1/.test(inside) ? ' (we plan these parts in Bambu PLA Tough+)' : ''}, then press “Arrange” to place the parts.${/A1-Handles/.test(inside) ? ' A1-Handles has its settings already.' : ''}` },
    // The files hold no settings, so Bambu Studio starts with its own, much lower filling.
    ...(/X2D|A1/.test(inside) ? [{ title: `Fill the parts: ${FULL}`, body: `Under “Strength”, set “Sparse infill density” to ${FULL} for every part. Bambu Studio starts lower, and the handle is a lot stronger when it is solid.` }] : []),
    { title: 'Press “Slice plate” and look', body: 'Look through the layers for warnings. Please wait with printing: these parts have not been tested as a full set yet.' },
    ...glue,
  ];
}

/** The name of a copy: "Bunny copy", then "Bunny copy 2", also for a copy of a copy. */
export function copyName(name: string, taken: readonly string[]): string {
  const first = `${name.replace(/ copy(?: \d+)?$/, '')} copy`;
  let n = 1, made = first;
  while (taken.includes(made)) made = `${first} ${++n}`;
  return made;
}
