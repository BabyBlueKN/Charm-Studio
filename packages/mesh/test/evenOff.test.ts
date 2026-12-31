// The seams of a cut made even only as far as the cut still comes off (`evenOff`): which state of the parts is given back, and what is asked for it.
import { describe, expect, it } from 'vitest';
import { evenOff, type Vec3 } from '../src/index';

const sizes = { reachMm: 1.5, rounds: 2, share: 0.5 };
type Part = { name: string };
/** A cut whose parts come off or catch by their names, with all that is asked of it written down. */
function scene(comesOff: (name: string) => boolean, places: (name: string) => Vec3[] = () => [[1, 2, 3]]) {
  const asCut: Part[] = [{ name: 'cut' }, { name: 'rest' }], asked: string[] = [], made: string[] = [];
  const steps = {
    even: (hold?: readonly Vec3[], share?: number): Part[] => { const name = hold ? `held ${hold.length}` : share ? `share ${share}` : 'even'; made.push(name); return [{ name }, asCut[1]!]; },
    comes: (parts: readonly Part[]): boolean => { asked.push(parts[0]!.name); return comesOff(parts[0]!.name); },
    caught: (parts: readonly Part[]): Vec3[] => places(parts[0]!.name),
  };
  return { asCut, asked, made, steps, out: evenOff(asCut, steps, sizes) };
}

describe('the seams of a cut made even as far as it still comes off', () => {
  it('keeps them even all the way where the cut comes off so, and asks and makes nothing more', () => {
    const { out, asked, made } = scene(() => true);
    expect(out).toMatchObject({ off: true, back: 'none' });
    expect(out.parts[0]).toEqual({ name: 'even' });
    expect(asked).toEqual(['even']);
    expect(made).toEqual(['even']);
  });
  it('keeps them even too where the cut caught as it was made: the seam is not what is in the way there', () => {
    const { out, asked, made } = scene(() => false);
    expect(out).toMatchObject({ off: false, back: 'none' });
    expect(out.parts[0]).toEqual({ name: 'even' });
    expect(asked).toEqual(['even', 'cut']);
    expect(made).toEqual(['even']);
  });
  it('asks nothing of the cut as it was made where no seam was moved', () => {
    const asCut: Part[] = [{ name: 'cut' }], asked: string[] = [];
    const out = evenOff(asCut, { even: () => asCut, comes: (p) => { asked.push(p[0]!.name); return false; }, caught: () => [] }, sizes);
    expect(out).toEqual({ parts: asCut, off: false, back: 'none' });
    expect(asked).toEqual(['cut']);
  });
  it('gives the seam back round the places where a cut catches that came off as it was made, and weighs it so', () => {
    const { out, asked, made } = scene((name) => name === 'cut' || name === 'held 1');
    expect(out).toMatchObject({ off: true, back: 'places' });
    expect(out.parts[0]).toEqual({ name: 'held 1' });
    // Asked of the even seam, of the cut as made, and of the seam held: the last answer is of what is given back.
    expect(asked).toEqual(['even', 'cut', 'held 1']);
    expect(made).toEqual(['even', 'held 1']);
  });
  it('holds what still catches after that too, so often and no more', () => {
    const twice = scene((name) => name === 'cut' || name === 'held 3', (name) => (name === 'even' ? [[1, 2, 3]] : [[4, 5, 6], [7, 8, 9]]));
    expect(twice.out).toMatchObject({ off: true, back: 'places' });
    expect(twice.made).toEqual(['even', 'held 1', 'held 3']);
    // A third time it is not tried: then all of the seam goes part of its way.
    const more = scene((name) => name === 'cut' || name === 'share 0.5');
    expect(more.out).toMatchObject({ off: true, back: 'share' });
    expect(more.out.parts[0]).toEqual({ name: 'share 0.5' });
    expect(more.made).toEqual(['even', 'held 1', 'held 2', 'share 0.5']);
  });
  it('goes on to part of the way at once where no place is found', () => {
    const { out, made } = scene((name) => name === 'cut' || name === 'share 0.5', () => []);
    expect(out).toMatchObject({ off: true, back: 'share' });
    expect(made).toEqual(['even', 'share 0.5']);
  });
  it('gives the cut back as it was made where nothing less lets it come off, asked last so that its way is that of these parts', () => {
    const { out, asCut, asked } = scene((name) => name === 'cut');
    expect(out).toEqual({ parts: asCut, off: true, back: 'all' });
    expect(asked).toEqual(['even', 'cut', 'held 1', 'held 2', 'share 0.5', 'cut']);
  });
});
