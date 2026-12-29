/**
 * Asks for one printer at home and writes it into the file that Charm Studio reads (W-85, docs/DEPLOYMENT.md):
 *
 *     npm run printers:add
 *
 * The file is in the folder of the user, never in the one of the app, or where CHARM_PRINTERS says. The access code is not shown while it is
 * typed. Nothing is sent anywhere, and the printer is not asked.
 * For a printer that is there already it asks whether its certificate is to be forgotten: the only way to have another one taken.
 */
import { mkdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { tsImport } from 'tsx/esm/api';

const { certificateKept, homeAddress, outside, printerEntries, printersSettings, savePrinter } = await tsImport('./printers.ts', import.meta.url);
const named = process.env.CHARM_PRINTERS?.trim() || join(homedir(), '.charm-studio', 'printers.json');
// The same rules as for the server: a full path, and really not in the folder of the app.
const { file } = printersSettings({ CHARM_PRINTERS: named, CHARM_PRINTERS_LOGIN: 'x', CHARM_PRINTERS_SITE: 'https://x.example' });

let hidden = false;
const out = new Writable({ write(piece, _, done) { if (!hidden) process.stdout.write(piece); done(); } });
const line = createInterface({ input: process.stdin, output: out, terminal: !!process.stdin.isTTY }), lines = line[Symbol.asyncIterator]();
async function ask(question, ok, secret = false) {
  for (;;) {
    process.stdout.write(`${question} `);
    hidden = secret;
    const { value, done } = await lines.next();
    hidden = false;
    if (done) process.exit(1);
    const said = value.trim();
    if (secret) process.stdout.write('\n');
    if (ok(said)) return said;
    process.stdout.write('That does not look right. Please try again.\n');
  }
}

const raw = await readFile(file, 'utf8').catch((e) => { if (e.code === 'ENOENT') return null; throw e; });
const old = raw === null ? [] : printerEntries(raw);
console.info('All of this is on the screen of the printer, in the settings of the network and of the device.\n');
const entry = {
  name: await ask('What do you call it?', (s) => s.length > 0 && s.length <= 40),
  model: await ask('Which model is it (A1, X2D)?', (s) => /^[A-Za-z0-9 ]{2,20}$/.test(s)),
  address: await ask('IP address (such as 192.168.1.20)?', homeAddress),
  serial: (await ask('Serial number?', (s) => /^[A-Za-z0-9]{8,32}$/.test(s))).toUpperCase(),
  code: await ask('Access code (not shown while you type)?', (s) => /^[\x21-\x7e]{4,64}$/.test(s), true),
};
while (old.some((p) => p.serial !== entry.serial && p.name.toLowerCase() === entry.name.toLowerCase())) entry.name = await ask('Another printer has this name already. What do you call this one?', (s) => s.length > 0 && s.length <= 40);
const again = await certificateKept(file, entry.serial) && /^y/i.test(await ask('This printer is known. Only for a new printer or mainboard: forget its certificate and take the next one it shows (yes or no)?', (s) => /^(yes|no|y|n)$/i.test(s)));
line.close();
await mkdir(dirname(file), { recursive: true });
// Now that the folder is there: still the same place.
if (outside(file) !== file) throw new Error('the folder for the file of the printers has changed');
const n = await savePrinter(file, entry, again);
console.info(`\nSaved: ${n} ${n === 1 ? 'printer' : 'printers'}. Start Charm Studio again so that it reads them.`);
