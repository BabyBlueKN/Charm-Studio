/** "Bambu PLA Basic", "Jade White" as "PLA Basic, Jade White": short enough for a button. */
export const shortSpool = (product: string, colour: string): string => `${product.replace(/^Bambu /, '')}, ${colour}`;
/** "3 parts, 2 colours". */
export const plateWords = (parts: number, filaments: number): string => (parts ? `${parts} ${parts === 1 ? 'part' : 'parts'}, ${filaments} ${filaments === 1 ? 'colour' : 'colours'}` : 'empty');
