/** Colour codes as people type and paste them, and the colours they used last. */
const KEY = 'charm-studio:recent-colours';
const KEEP = 6;

/** `#RRGGBB`, `RRGGBB` or `#RGB` (any case, spaces around it) as `#rrggbb`; null when it is not a colour code. */
export function parseHex(text: string): string | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(text.trim()) ?? /^#([0-9a-f]{3})$/i.exec(text.trim());
  if (!m) return null;
  const hex = m[1]!.toLowerCase();
  return `#${hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex}`;
}

export function recentColours(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((c): c is string => typeof c === 'string' && parseHex(c) === c).slice(0, KEEP) : [];
  } catch {
    return [];
  }
}

/** Newest first, each colour once. */
export function rememberColour(colour: string): string[] {
  const list = [colour, ...recentColours().filter((c) => c !== colour)].slice(0, KEEP);
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* private mode: recent colours just aren't remembered */
  }
  return list;
}
