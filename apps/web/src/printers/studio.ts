/**
 * Hands the file that would be saved to the Bambu Studio on the owner's computer, where it opens in a window (W-85, tools/openStudio.ts).
 * Nothing here prints: a person presses Print there.
 */
import type { MadeFile } from '../printing/madeFiles';

export const STUDIO_AT = '/__charm_studio';
/** The largest project the server takes. Asked here first, as a connection that is cut off says nothing. */
const MOST = 64 * 2 ** 20;
type Fetch = typeof fetch;

/** Whether this is the owner, at the app's own address, with Bambu Studio on that computer. */
export async function studioThere(get: Fetch = fetch): Promise<boolean> {
  try {
    const r = await get('/__charm_status', { redirect: 'error', cache: 'no-store' });
    return r.ok && ((await r.json()) as { studio?: unknown } | null)?.studio === true;
  } catch {
    return false;
  }
}

const INSTEAD = 'Save the file and open it in Bambu Studio yourself.';
const WHY: Readonly<Record<string, string>> = {
  'too-big': `The file is too large to be opened from here. ${INSTEAD}`, 'too-long': `The file took too long to look through. ${INSTEAD}`, 'no-studio': `Bambu Studio is not on the computer any more, or the folder for the files is gone. ${INSTEAD}`,
  busy: 'The computer is still opening another file. Try again in a moment.', 'starts-programs': `The settings of this print start other programs, so it is not opened from here. ${INSTEAD}`,
};
export class NotOpened extends Error {}

/** One after another, each in a window of its own. Rejects with `NotOpened` and words for the page. */
export async function openInStudio(files: readonly Pick<MadeFile, 'file' | 'bytes'>[], get: Fetch = fetch): Promise<void> {
  if (files.some((f) => f.bytes.length > MOST)) throw new NotOpened(WHY['too-big']);
  for (const f of files) {
    let word: unknown;
    try {
      const r = await get(STUDIO_AT, { method: 'POST', redirect: 'error', cache: 'no-store', headers: { 'Content-Type': 'model/3mf', 'X-Charm-Studio': '1', 'X-Charm-Name': encodeURIComponent(f.file) }, body: f.bytes as Uint8Array<ArrayBuffer> });
      if (r.ok) continue;
      word = ((await r.json().catch(() => null)) as { error?: unknown } | null)?.error;
    } catch {
      throw new NotOpened('The computer does not answer. Is it on, with Charm Studio running?');
    }
    throw new NotOpened((typeof word === 'string' && WHY[word]) || `Bambu Studio could not be opened with this file. ${INSTEAD}`);
  }
}
/** Said when it is open. Bambu Studio cannot know whether the plate is empty, and numbers the filaments in its own way. */
export const openedWords = (files: number): string => `Open in Bambu Studio on the computer${files > 1 ? `, in ${files} windows` : ''}. Before you press Print there: is it the right printer, is its plate empty, and does each filament have the slot from What goes where?`;
