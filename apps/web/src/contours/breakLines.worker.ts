/** Takes line drawings apart (W-68), beside the worker for other checks so a choice never waits for a long measurement. */
import * as Comlink from 'comlink';
import { breakLines, type Region } from '@charm-studio/contours';

const api = {
  /** The lines in a shape, or null when there is nothing to take apart. */
  lines(shape: Region): Region[] | null {
    const all = breakLines(shape);
    return all.length > 1 ? all : null;
  },
};
export type BreakLinesApi = typeof api;
Comlink.expose(api);
