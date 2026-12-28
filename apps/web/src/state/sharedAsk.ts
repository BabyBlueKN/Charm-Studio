/** Asking the folder on the owner's computer (tools/designFolder.ts), for the designs and for the two lists. */
import { modelingDefaults } from '@charm-studio/defaults';

const AT = '/__charm_designs';

export class Told extends Error { constructor(readonly code: number) { super('The folder on the computer did not take it.'); } }
/** Ends with an error when nothing comes for too long: one that waited for ever would keep all windows from copying. What is sent or comes slowly has its time. */
export async function ask<T>(path: string, body?: object): Promise<T> {
  const { folderAnswerMs, folderSlowestPerMs } = modelingDefaults, sent = body && JSON.stringify(body), stop = new AbortController();
  let wait: ReturnType<typeof setTimeout> | undefined, giveUp = (): void => undefined;
  const late = new Promise<never>((_, no) => { giveUp = () => { no(new Error('The folder on the computer did not answer.')); stop.abort(); }; });
  const within = (ms: number): void => { clearTimeout(wait); wait = setTimeout(giveUp, ms); };
  const answer = async (): Promise<T> => {
    const r = await fetch(`${AT}${path}`, {
      redirect: 'error', cache: 'no-store', signal: stop.signal, headers: { 'X-Charm-Designs': '1', ...(sent !== undefined && { 'Content-Type': 'application/json' }) }, ...(sent !== undefined && { method: 'POST', body: sent }),
    });
    if (!r.ok) throw new Told(r.status);
    within(folderAnswerMs);
    if (!r.body) return (await r.json()) as T;
    const from = r.body.getReader(), words = new TextDecoder();
    let text = '';
    for (let part = await from.read(); !part.done; part = await from.read()) {
      within(folderAnswerMs);
      text += words.decode(part.value, { stream: true });
    }
    return JSON.parse(text + words.decode()) as T;
  };
  within(folderAnswerMs + (sent?.length ?? 0) / folderSlowestPerMs);
  try { return await Promise.race([answer(), late]); } finally { clearTimeout(wait); }
}
