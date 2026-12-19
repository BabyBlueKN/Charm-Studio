/** One stamp shape for a list of names (W-32): every stamp builds, and one cutter fits them all. */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { bounds, difference, offset, stampBacking, type Region } from '@charm-studio/contours';
import { commands, createProject, defaultCutterSettings, defaultTextSpec, DocumentStore, stampSettingsForMount, type BackingSettings, type StampNode } from '@charm-studio/document';
import { loadFont, textArtwork } from '@charm-studio/typography';
import { buildStampNode, stampParams } from '../src/occt/stampNodes';
import { sharedShapeSize } from '../src/occt/sizing';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);
const font = loadFont(new Uint8Array(readFileSync('apps/web/public/fonts/but-lua/ButLua-Regular.ttf')));
const letters = (content: string): Region[] => textArtwork(font, defaultTextSpec(content), { check: false }).regions;
const NAMES = ['Al', 'Mia', 'Giang', 'Christopher'];

describe('one shape for several names', () => {
  it.each(['pill', 'circle', 'heart', 'rectangle'] as BackingSettings['shape'][])('%s: every stamp holds its name and the handle, and all outlines are the same', (shape) => {
    const arts = NAMES.map((n) => { const r = letters(n); return { detail: r, silhouette: r }; });
    const settings = stampSettingsForMount('deboss', 'lock');
    const size = sharedShapeSize(arts, { ...settings, backing: { ...settings.backing, shape } });
    const s = new DocumentStore(createProject('Names'));
    const ids = commands.addCookieSets(s, arts.map((a, i) => ({ name: NAMES[i]!, artwork: { ...a, source: null }, backing: { shape, sizing: 'manual' as const, ...size } })), { cutter: true, handle: true });
    const stamps = ids.map((x) => s.project.nodes[x.stampId] as StampNode);
    const centred = stamps.map((n) => {
      const built = buildStampNode(n, true); // throws when a name or the handle does not fit
      expect(built.issues.filter((i) => i.severity !== 'info')).toEqual([]);
      const b = stampBacking(n.artwork.detail, n.artwork.silhouette, stampParams(n.settings, n.artwork));
      const bb = bounds(b)!, cx = (bb.min[0] + bb.max[0]) / 2, cy = (bb.min[1] + bb.max[1]) / 2;
      return b.map((g) => ({ outer: g.outer.map(([x, y]) => [x - cx, y - cy] as [number, number]), holes: [] }));
    });
    // Each stamp fits in the first one's cutter, and the gap is the same all round.
    const bore = offset(centred[0]!, defaultCutterSettings().clearanceMm, 0.005);
    for (const c of centred) {
      expect(difference(offset(c, defaultCutterSettings().clearanceMm - 0.01, 0.005), bore)).toEqual([]);
      expect(difference(bore, offset(c, defaultCutterSettings().clearanceMm + 0.01, 0.005))).toEqual([]);
    }
  });

  it('refuses a shape that follows the letters', () => {
    const r = letters('Mia');
    expect(() => sharedShapeSize([{ detail: r, silhouette: r }], stampSettingsForMount('deboss', 'lock'))).toThrow(/cannot be shared/);
  });
});
