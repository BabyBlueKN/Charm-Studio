import { describe, expect, it } from 'vitest';
import { isPicture } from './fileKinds';

describe('a picture', () => {
  it.each([
    // Windows gives no kind for the photos of an iPhone.
    ['IMG_0042.HEIC', '', true], ['photo.heif', '', true], ['Logo.PNG', '', true], ['scan.tif', '', true],
    ['blob', 'image/png', true],
    ['Tetra.stl', '', false], ['Block.step', '', false], ['heic', '', false], ['Heart.heic.wcad', '', false],
  ])('%s of the kind “%s”: %s', (name, type, yes) => expect(isPicture({ name, type })).toBe(yes));
});
