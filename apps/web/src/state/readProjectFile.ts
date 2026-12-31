import { CadError } from '@charm-studio/core';
import { parseProject, type Project } from '@charm-studio/document';

/** Keep the reader's advice for known file errors. A disk error can contain system details. */
export async function readProjectFile(file: File): Promise<Project> {
  try {
    return parseProject(await file.text());
  } catch (error) {
    if (error instanceof CadError) throw error;
    throw new Error('Could not read this file. Choose it again or try another copy.', { cause: error });
  }
}
