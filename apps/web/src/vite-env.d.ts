/// <reference types="vite/client" />

interface FileSystemFileHandleLike {
  name: string;
  createWritable(): Promise<{ write(data: Blob | string): Promise<void>; close(): Promise<void> }>;
  getFile(): Promise<File>;
  /** Whether both are the same file on the computer. A handle alone does not say so: every choice gives a new one. */
  isSameEntry?(other: FileSystemFileHandleLike): Promise<boolean>;
}

interface Window {
  showSaveFilePicker?: (opts: {
    suggestedName?: string;
    types?: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemFileHandleLike>;
  /** Test/benchmark hooks (development and e2e only). */
  __charmStudio?: Record<string, unknown>;
}
