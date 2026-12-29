/** What is said where something shows, hangs and gets no support by itself (packages/bambu3mf/src/hiddenOnly.ts). */
import type { Bare } from '@charm-studio/bambu3mf';

const MOST = 3;
export const bareWords = (names: readonly string[]): string => `${names.length === 1 ? 'One part has' : `${names.length} parts have`} an overhang that shows and gets no support: ${names.slice(0, MOST).join(', ')}${names.length > MOST ? ` and ${names.length - MOST} more` : ''}.`;
export const bareWhy = ({ tips }: Bare): string => (tips ? 'A place that shows begins in the air and gets no support. It may not print.' : 'An overhang that shows gets no support. It may come out rough.');
