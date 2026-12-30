/** The random orders of neverLost.test.ts, in a process of their own for the memory they take. */
Object.assign(globalThis, { neverLostOrders: true });
await import('./neverLost.test');
export {};
