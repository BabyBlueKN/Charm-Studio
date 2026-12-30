/** The words typed in the Add window for a stamp. They stay while the window is closed, until they are on a stamp or another design is opened. */
import { useApp } from './app';
import { forgetKept, keptValue } from './kept';

export const ART_WORDS = 'art-words';
/** These words are on a stamp now. What was typed since stays. */
export const forgetArtWords = (placed: string): void => { if (keptValue<string>(ART_WORDS) === placed) forgetKept(ART_WORDS); };

useApp.subscribe((s, was) => { if (s.project.id !== was.project.id) forgetKept(ART_WORDS); });
