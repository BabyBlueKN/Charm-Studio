import { afterEach, describe, expect, it, vi } from 'vitest';
import { collectFiles, downloadBytes } from '../src/index';

afterEach(() => vi.unstubAllGlobals());

/** A page that counts downloads. */
function page() {
  const clicks: string[] = [];
  vi.stubGlobal('document', { createElement: () => { const a = { href: '', download: '', click: () => clicks.push(a.download), remove: () => undefined }; return a; }, body: { appendChild: () => undefined } });
  return clicks;
}

describe('files for the share menu of a phone', () => {
  it('hands over what would have been downloaded, in order', async () => {
    const clicks = page();
    const files = await collectFiles(async () => {
      downloadBytes(new Uint8Array([1]), 'a.3mf', 'model/3mf');
      await Promise.resolve();
      downloadBytes(new Uint8Array([2]), 'b.wcad');
    });
    expect(files).toEqual([{ name: 'a.3mf', bytes: new Uint8Array([1]), type: 'model/3mf' }, { name: 'b.wcad', bytes: new Uint8Array([2]), type: 'application/octet-stream' }]);
    expect(clicks).toEqual([]);
  });

  it('downloads again afterwards, also when making the file failed', async () => {
    const clicks = page();
    await expect(collectFiles(async () => { throw new Error('no'); })).rejects.toThrow('no');
    downloadBytes(new Uint8Array([3]), 'c.stl');
    expect(clicks).toEqual(['c.stl']);
  });
});
