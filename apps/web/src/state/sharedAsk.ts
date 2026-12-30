/** Asking the folder on the owner's computer (tools/designFolder.ts), for the designs and for the two lists. */
import { modelingDefaults } from '@charm-studio/defaults';

const AT = '/__charm_designs', MARK = { 'X-Charm-Designs': '1' };

export class Told extends Error { constructor(readonly code: number) { super('The folder on the computer did not take it.'); } }
/** `alive`: something came or went; how much longer than usual the next may take (ms). */
type Way = (url: string, sent: string, stop: AbortSignal, alive: (moreMs?: number) => void) => Promise<string>;

const get: Way = async (url, _, signal, alive) => {
  const r = await fetch(url, { redirect: 'error', cache: 'no-store', signal, headers: MARK });
  if (!r.ok) throw new Told(r.status);
  alive();
  if (!r.body) return JSON.stringify(await r.json());
  const from = r.body.getReader(), words = new TextDecoder();
  let text = '';
  for (let part = await from.read(); !part.done; part = await from.read()) {
    alive();
    text += words.decode(part.value, { stream: true });
  }
  return text + words.decode();
};
/** `fetch` does not tell how much of a large design went so far; this does. */
const post: Way = (url, sent, stop, alive) => new Promise((done, no) => {
  const x = new XMLHttpRequest(), lost = (): void => no(new TypeError('The folder on the computer cannot be reached.'));
  x.open('POST', url);
  for (const [name, value] of Object.entries({ ...MARK, 'Content-Type': 'application/json' })) x.setRequestHeader(name, value);
  x.upload.onprogress = x.onprogress = () => alive();
  // All of it is there now. A large design is read and checked before the answer comes: 1 s more for each 5 MB.
  x.upload.onload = () => alive(sent.length / 5000);
  x.onerror = lost;
  // Sent on to another address, such as a page to sign in: that is not the folder.
  x.onload = () => (x.responseURL && new URL(x.responseURL).pathname !== url ? lost() : x.status >= 200 && x.status < 300 ? done(x.responseText) : no(new Told(x.status)));
  stop.addEventListener('abort', () => x.abort());
  x.send(sent);
});

/** Ends with an error when nothing comes or goes for too long: one that waited for ever would keep all windows from copying. What is only slow goes on. */
export async function ask<T>(path: string, body?: object): Promise<T> {
  const stop = new AbortController();
  let wait: ReturnType<typeof setTimeout> | undefined, giveUp = (): void => undefined;
  const late = new Promise<never>((_, no) => { giveUp = () => { no(new Error('The folder on the computer did not answer.')); stop.abort(); }; });
  const sent = body ? JSON.stringify(body) : '';
  const alive = (moreMs = 0): void => { clearTimeout(wait); if (!stop.signal.aborted) wait = setTimeout(giveUp, modelingDefaults.folderAnswerMs + moreMs); };
  alive();
  try { return JSON.parse(await Promise.race([(body ? post : get)(`${AT}${path}`, sent, stop.signal, alive), late])) as T; } finally { clearTimeout(wait); }
}
