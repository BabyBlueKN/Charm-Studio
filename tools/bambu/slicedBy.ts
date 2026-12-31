/** Which Bambu Studio really sliced a file: read from the head of the G-code of every plate, never from the version the file was made for. */
export type SlicedBy = { version: string } | { problem: string };

/** `files`: the texts in the 3MF that Bambu Studio saved, by their names in it. */
export function slicedBy(files: Readonly<Record<string, string>>): SlicedBy {
  const plates = Object.keys(files).filter((k) => /^Metadata\/plate_\d+\.gcode$/.test(k)).sort();
  if (!plates.length) return { problem: 'no G-code in the file, so nothing says which Bambu Studio sliced it' };
  const said = plates.map((k) => /^; BambuStudio (\S+)/m.exec(files[k]!.slice(0, 4096))?.[1]), all = [...new Set(said)];
  const none = plates.filter((_, i) => !said[i]);
  if (none.length) return { problem: `no version in ${none.join(', ')}` };
  return all.length === 1 ? { version: all[0]! } : { problem: `the plates name different versions: ${all.join(', ')}` };
}
