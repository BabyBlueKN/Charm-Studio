import { describe, expect, it } from 'vitest';
import { commands, createProject, DocumentStore, serializeProject } from '@charm-studio/document';
import { shapesFileText } from '../state/shapesFile';
import { kindOf, LONGEST_DOTS, pictureName, readPicture, tracedSize } from './picture';

const bytes = (...parts: (string | number[])[]) => new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));
const box = (brand: string) => bytes([0, 0, 0, 24], 'ftyp', brand, [0, 0, 0, 0], 'mif1');

describe('what a phone hands over', () => {
  it.each([
    ['photo.jpg', bytes([0xff, 0xd8, 0xff, 0xe1, 0, 24], 'Exif'), 'picture'],
    // An iPhone calls a converted photo by its old name now and then: the content counts.
    ['IMG_0042.HEIC', bytes([0xff, 0xd8, 0xff, 0xe0]), 'picture'],
    ['drawing', bytes([0x89], 'PNG', [13, 10, 26, 10]), 'png'],
    ['a.gif', bytes('GIF89a'), 'picture'],
    ['a.webp', bytes('RIFF', [1, 2, 3, 4], 'WEBPVP8 '), 'picture'],
    ['a.avif', box('avif'), 'picture'],
    ['photo.jpg', box('heic'), 'heic'],
    ['a.heif', box('mif1'), 'heic'],
    ['a.svg', bytes([0xef, 0xbb, 0xbf], '<?xml version="1.0"?>\n<!-- made by hand -->\n<svg xmlns="http://www.w3.org/2000/svg"/>'), 'svg'],
    ['page.html', bytes('<!doctype html><p>'), 'other'],
    ['bear.stl', bytes('solid bear'), 'model'],
    ['bear.3mf', bytes('PK', [3, 4]), 'model'],
    ['letter.pdf', bytes('%PDF-1.7'), 'other'],
    ['empty', bytes(''), 'other'],
  ])('%s', async (name, content, kind) => {
    expect(await kindOf(new File([content], name))).toBe(kind);
  });

  it('knows designs and shapes files, whatever the phone calls them', async () => {
    const store = new DocumentStore(createProject('Mia'));
    commands.addPrimitive(store, 'box');
    const design = serializeProject(store.project);
    expect(await kindOf(new File([design], 'Mia.wcad'))).toBe('design');
    expect(await kindOf(new File([design], 'Mia.wcad.txt'))).toBe('design');
    expect(await kindOf(new File([shapesFileText([], new Date())], 'shapes.json'))).toBe('shapes');
    expect(await kindOf(new File(['{"a": 1}'], 'other.json'))).toBe('other');
  });

  it('says in plain words what is not a picture', async () => {
    await expect(readPicture(new File([bytes('%PDF-1.7')], 'letter.pdf'))).rejects.toThrow('This file is not a picture.');
    await expect(readPicture(new File([bytes('solid bear')], 'bear.stl'))).rejects.toThrow('3D models open on a computer.');
  });

  it('leaves a drawing in lines as it is, with a name the tracer knows', async () => {
    const svg = await readPicture(new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'drawing'));
    expect(svg.name).toBe('drawing.svg');
    expect(svg.type).toBe('image/svg+xml');
  });
});

it.each([
  ['image.jpg', 'My picture'], ['IMG_0042.HEIC', 'My picture'], ['IMG_E0042.JPG', 'My picture'], ['DSC01234.JPG', 'My picture'], ['PXL_20261222_101112345.jpg', 'My picture'],
  ['Screenshot 2026-12-22 at 10.11.12.png', 'My picture'], ['Photo 22.12.26, 10 11 12.jpg', 'My picture'], ['7C9E6679-7425-40DE-944B-E07FC1F90AE7.jpeg', 'My picture'], ['.png', 'My picture'], ['', 'My picture'],
  ['goat.png', 'goat'], ["Mia's_drawing.jpeg", "Mia's drawing"], ['Image of a cat.png', 'Image of a cat'], ['Dino 2.png', 'Dino 2'],
])('%s is called %s', (file, name) => expect(pictureName(file)).toBe(name));

it('makes photos small enough to trace and leaves small ones as they are', () => {
  // 24 and 48 megapixels, the way an iPhone takes them; the tracer takes 16.
  expect(tracedSize(5712, 4284)).toEqual([LONGEST_DOTS, 1500]);
  expect(tracedSize(6048, 8064)).toEqual([1500, LONGEST_DOTS]);
  expect(tracedSize(800, 600)).toEqual([800, 600]);
  expect(tracedSize(40000, 3)).toEqual([LONGEST_DOTS, 1]);
});
