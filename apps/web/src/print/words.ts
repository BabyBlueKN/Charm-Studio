/** "Bambu PLA Basic", "Jade White" as "PLA Basic, Jade White": short enough for a button. */
export const shortSpool = (product: string, colour: string): string => `${product.replace(/^Bambu /, '')}, ${colour}`;
/** "5 parts on 2 plates": before the layers are known. */
export function allWords(plates: readonly { parts: readonly unknown[]; filaments: number }[]): string {
  const parts = plates.reduce((n, p) => n + p.parts.length, 0);
  return plates.length === 1 ? plateWords(parts, plates[0]!.filaments) : `${parts} ${parts === 1 ? 'part' : 'parts'} on ${plates.length} plates`;
}
/** "3 parts, 2 colours". */
export const plateWords = (parts: number, filaments: number): string => (parts ? `${parts} ${parts === 1 ? 'part' : 'parts'}, ${filaments} ${filaments === 1 ? 'colour' : 'colours'}` : 'empty');
