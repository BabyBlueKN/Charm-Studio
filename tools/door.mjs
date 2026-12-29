/**
 * The way through Tailscale to the owner's own server (tools/host.mjs), with a key that only the two have (W-85, docs/DEPLOYMENT.md).
 *
 * `tailscale serve` names who asks in a header. The server listens on this computer, so another account or program here could write that
 * header itself. Therefore Tailscale is told to pass everything on to an address that begins with the key: what comes with it came
 * through Tailscale, whatever its headers say. The browser never gets the key. It is made once and is in the owner's user folder.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const DOOR_FILE = join(homedir(), '.charm-studio', 'door.key');

/** Null: there is none. Throws, without the key, when it is damaged. */
export async function readDoorKey(file = DOOR_FILE) {
  const said = await readFile(file, 'utf8').catch((e) => { if (e.code === 'ENOENT') return null; throw new Error('the key for Tailscale cannot be read'); });
  if (said === null) return null;
  const key = said.trim();
  if (!/^[\w-]{43}$/.test(key)) throw new Error('the key for Tailscale is damaged');
  return key;
}
/** True: a new one was made. One that is there stays. */
export async function makeDoorKey(file = DOOR_FILE) {
  await mkdir(dirname(file), { recursive: true });
  try {
    await writeFile(file, randomBytes(32).toString('base64url'), { flag: 'wx', mode: 0o600 });
    return true;
  } catch (e) {
    if (e.code === 'EEXIST') return false;
    throw e;
  }
}

/** Gives the address without the key for a request that came with it, and null for any other. */
export function doorOf(key) {
  const hash = (s) => createHash('sha256').update(s).digest(), mine = hash(key);
  return (url) => {
    const [, first, rest] = /^\/([\w-]{43})(?=[/?]|$)(.*)$/s.exec(url) ?? [];
    if (first === undefined || !timingSafeEqual(hash(first), mine)) return null;
    return rest.startsWith('/') ? rest : `/${rest}`;
  };
}
