import { expect, it } from 'vitest';
import { defaultStampSettings, type StampArtwork } from '@charm-studio/document';
import { stampPreview } from './stampPreview';

it('previews mirrored tops at individual heights and drops deleted pieces without changing artwork', () => {
  const settings = defaultStampSettings();
  const square = (x: number, size: number): StampArtwork['detail'][number] => ({
    outer: [[x, 0], [x + size, 0], [x + size, size], [x, size]], holes: [],
  });
  const artwork: StampArtwork = {
    detail: [square(2, 3), square(9, 4)], silhouette: [square(-15, 30)],
    detailHeights: [2.25, 3.75], source: { kind: 'svg', fileName: 'pieces.svg' }, text: null,
  };
  const before = structuredClone(artwork);
  const tops = () => {
    const mesh = stampPreview({ settings, artwork });
    expect(mesh.faceGroups).toHaveLength(0);
    const points = new Set<string>();
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const [x, , z] = mesh.positions.slice(i, i + 3);
      if (z! > settings.backingMm) points.add([x, z! - settings.backingMm].join(','));
    }
    return points;
  };
  expect(tops()).toEqual(new Set(['-2,2.25', '-5,2.25', '-9,3.75', '-13,3.75']));
  expect(artwork).toEqual(before);
  artwork.detail.pop();
  artwork.detailHeights!.pop();
  artwork.detail[0] = square(3, 3);
  expect(tops()).toEqual(new Set(['-3,2.25', '-6,2.25']));
});
