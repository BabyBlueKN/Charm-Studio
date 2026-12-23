import { describe, expect, it } from 'vitest';
import { placeIn, type Room } from './viewRoom';

const room = (over: Room['over'] = []): Room => ({ left: 100, top: 50, right: 480, bottom: 500, over });
const button = { left: 400, top: 60, right: 470, bottom: 100 };

describe('placeIn', () => {
  it('keeps to the free part of the view', () => {
    expect(placeIn(room(), 0, 0, 270, 80)).toEqual({ left: 100, top: 50 });
    expect(placeIn(room(), 900, 900, 270, 80)).toEqual({ left: 210, top: 420 });
  });
  it('goes beside a floating button, or below it where there is no room beside it', () => {
    expect(placeIn(room([button]), 200, 60, 270, 80)).toEqual({ left: 124, top: 60 });
    expect(placeIn(room([{ ...button, left: 300 }]), 200, 60, 270, 80)).toEqual({ left: 200, top: 106 });
    expect(placeIn(room([button]), 200, 200, 270, 80)).toEqual({ left: 200, top: 200 });
  });
  it('has no place in a view that is too narrow', () => {
    expect(placeIn({ ...room(), right: 300 }, 0, 0, 270, 80)).toBeNull();
    expect(placeIn({ ...room([{ ...button, left: 300 }]), bottom: 150 }, 200, 60, 270, 80)).toBeNull();
  });
});
