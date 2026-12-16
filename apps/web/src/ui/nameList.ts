/** Reading a typed or pasted list of names (W-32). */
import { textDefaults } from '@charm-studio/defaults';

/** A practical limit for one go; more can be added afterwards. */
export const MAX_NAMES = 30;
export const MAX_NAME_LETTERS = Math.min(40, textDefaults.limits.maxChars);

export interface NameList { names: string[]; /** Written more than once; kept once. */ repeated: string[]; /** How many names over the limit were left out. */ tooMany: number; tooLong: string[] }

/** One name per line; commas, semicolons and tabs also separate names. */
export function readNames(typed: string): NameList {
  const names: string[] = [], repeated: string[] = [], tooLong: string[] = [];
  for (const part of typed.split(/[\n\r\t,;]+/)) {
    const name = part.trim().replace(/\s+/g, ' ').normalize('NFC');
    if (!name) continue;
    if ([...name].length > MAX_NAME_LETTERS) tooLong.push(name);
    else if (!names.includes(name)) names.push(name);
    else if (!repeated.includes(name)) repeated.push(name);
  }
  return { names: names.slice(0, MAX_NAMES), repeated, tooMany: Math.max(0, names.length - MAX_NAMES), tooLong };
}
