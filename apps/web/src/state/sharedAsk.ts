/** Asking the folder on the owner's computer (tools/designFolder.ts), for the designs and for the two lists. */
const AT = '/__charm_designs';

export class Told extends Error { constructor(readonly code: number) { super('The folder on the computer did not take it.'); } }
/** `limitMs`: for a short question. Copying a large design can take long. */
export async function ask<T>(path: string, body?: object, limitMs?: number): Promise<T> {
  if (limitMs !== undefined) {
    let wait: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, no) => { wait = setTimeout(() => no(new Error('The folder on the computer did not answer.')), limitMs); });
    return Promise.race([ask<T>(path, body), late]).finally(() => clearTimeout(wait));
  }
  const r = await fetch(`${AT}${path}`, {
    redirect: 'error', cache: 'no-store', headers: { 'X-Charm-Designs': '1', ...(body && { 'Content-Type': 'application/json' }) }, ...(body && { method: 'POST', body: JSON.stringify(body) }),
  });
  if (!r.ok) throw new Told(r.status);
  return (await r.json()) as T;
}
