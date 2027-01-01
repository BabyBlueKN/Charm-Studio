/** The profile of a figure that was chosen before there were four. */
import { describe, expect, it } from 'vitest';
import { BALANCED, FIGURE_QUALITIES, profileName, splitProfile, SPLIT_PROFILES } from './plates';

describe('the profiles of a figure', () => {
  it('finds the one that was kept, and keeps it under the name it had', () => {
    expect([splitProfile('max-speed'), splitProfile('quick'), splitProfile('balanced'), splitProfile('max-detail')]).toEqual(['figure-speed', 'figure-speed', BALANCED, 'figure-ultra']);
    expect([splitProfile('intelligent'), splitProfile(undefined)]).toEqual([undefined, undefined]);
    expect(SPLIT_PROFILES.map(profileName)).toEqual(['max-speed', 'balanced', 'figure-quality', 'max-detail']);
    for (const s of SPLIT_PROFILES) expect(splitProfile(profileName(s))).toBe(s);
  });
  it('offers each of them on the page', () => expect(FIGURE_QUALITIES.map((q) => q.name)).toEqual(['Speed', 'Balanced', 'Quality', 'Ultra']));
});
