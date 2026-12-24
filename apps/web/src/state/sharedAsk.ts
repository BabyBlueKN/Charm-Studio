/** Asking the folder on the owner's computer (tools/designFolder.ts), for the designs and for the two lists. */
const AT = '/__charm_designs';

export class Told extends Error { constructor(readonly code: number) { super('The folder on the computer did not take it.'); } }
export async function ask<T>(path: string, body?: object): Promise<T> {
  const r = await fetch(`${AT}${path}`, {
    redirect: 'error', cache: 'no-store', headers: { 'X-Charm-Designs': '1', ...(body && { 'Content-Type': 'application/json' }) }, ...(body && { method: 'POST', body: JSON.stringify(body) }),
  });
  if (!r.ok) throw new Told(r.status);
  return (await r.json()) as T;
}
