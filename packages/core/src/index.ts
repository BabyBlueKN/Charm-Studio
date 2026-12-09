export * from './math';
export * from './aabb';
export * from './ids';

/** Typed error for user-facing, recoverable failures. */
export class CadError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly detail?: unknown,
  ) {
    super(message);
    this.name = 'CadError';
  }
}
