/** A file that is saved for printing never has the name of a file that was opened: the two are easily mixed up, and the original could be written over. Names are known until the page closes. */
const opened = new Set<string>();
export const noteOpened = (fileName: string): void => void opened.add(fileName.toLowerCase());
export const notTheOriginal = (file: string): string => (opened.has(file.toLowerCase()) ? file.replace(/(\.[^.]+)$/, ', to print$1') : file);
