import type { FileHelper } from '@charm-studio/document';

/** What each kind of helper shape does, after "it". */
export const HELPS: Readonly<Record<FileHelper, string>> = { modifier: 'changes the settings inside it', negative: 'cuts a hole into the part', blocker: 'keeps supports away', enforcer: 'asks for supports' };
