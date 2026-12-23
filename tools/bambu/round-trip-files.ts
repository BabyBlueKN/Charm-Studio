/** Writes one project of the round trip as it is made and as the app's own code saves it, for the browser tests: `node --import tsx tools/bambu/round-trip-files.ts NAME FOLDER`. */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openWithSettings, planFile } from '../../apps/web/src/printing/fileSettingsHarness';
import { caseFile, CASES } from './roundTripCases';

const [name, folder] = process.argv.slice(2), one = CASES.find((c) => c.name === name);
if (!one || !folder) throw new Error('Give the name of a project and a folder.');
const made = caseFile(one);
writeFileSync(join(folder, 'made.3mf'), made);
writeFileSync(join(folder, 'saved.3mf'), (await planFile(openWithSettings(made).project)).save().bytes);
