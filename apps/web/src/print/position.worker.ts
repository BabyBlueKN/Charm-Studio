/** Looks for the best way up of one part (export/position.ts), beside the page and beside the worker that makes the plates. */
import * as Comlink from 'comlink';
import { positionOf } from '../export/position';

const api = { position: positionOf };
export type PositionApi = typeof api;
Comlink.expose(api);
