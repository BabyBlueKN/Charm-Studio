/** Work of a tab with a store of its own (the 3D Splitter) that would be lost if the page closed now. Asked by `wouldLose`. */
export const outstanding: (() => boolean)[] = [];
/** Writes at once what a store of its own still waits with. Asked when the page is hidden or closes. */
export const flushes: (() => void)[] = [];
