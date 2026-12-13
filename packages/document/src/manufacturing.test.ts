import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { manufacturingProfile as profile, studioDefaults, contourDefaults, reliefTargets, stampDefaults } from '@charm-studio/defaults';
import { defaultCutterSettings, defaultStampSettings } from './stamp';

const spec = (file: string) => readFileSync(new URL('../../../reference/charm-cookie-cutter/' + file, import.meta.url), 'utf8');
const mm = (n: number) => n.toFixed(2) + ' mm';

test('installed offline profile agrees with active engineering instructions and creation paths', () => {
  const current = spec('CURRENT_STANDARD.md');
  expect(current).toContain('**' + profile.revision + ' with Handle ' + profile.capabilities.handleTarget);
  expect(current).toContain('(' + profile.revision + '/STANDARD.md)');
  const standard = spec(profile.revision + '/STANDARD.md');
  const s = defaultStampSettings();
  const c = defaultCutterSettings();
  expect(standard).toContain(contourDefaults.targetLongestMm + ' mm stamp footprint default');
  expect(standard).toContain(mm(s.backingMm) + ' closed CAD backing with section 5 infill and ' + mm(s.detailMm) + ' relief');
  expect(standard).toContain(mm(stampDefaults.debossing.minTopWidthMm) + ' outline crowns');
  expect(standard).toContain('at ' + s.draftDeg + String.fromCharCode(176) + ' per side');
  expect(standard).toContain(mm(s.minRemainingMm) + ' continuous backing');
  expect(standard).toContain(mm(c.clearanceMm) + ' per side');
  expect(standard).toContain('Wall thickness is ' + mm(c.baseWallMm) + ' through Z' + c.lipHeightMm);
  expect(standard).toContain('Overall cutter height is **' + mm(c.heightMm));
  expect(standard).toContain(mm(c.cuttingEdgeMm) + ' cutting edge at Z' + c.heightMm);
  expect(standard).toContain(mm(c.lipExtensionMm) + ' beyond the wall, with ' + mm(c.lipFlangeMm) + ' outer thickness');
  expect(standard).toContain(profile.process.infillPercent + '% infill on all objects');
  expect(standard).toContain(profile.process.supports ? 'supports on' : 'supports off');
  expect(studioDefaults.shapeLongestMm).toBe(contourDefaults.targetLongestMm);
  const { hardware, X2D, A1 } = profile.plates;
  for (const material of [X2D.backing, X2D.artwork, A1.material,hardware.material]) {
    expect(standard).toContain(material.match(/GF[A-Z]\d+/)![0]);
  }
  expect(standard).toContain(hardware.firstLayerMm.toFixed(2) + ' first, ' + hardware.layerMm.toFixed(2) + ' subsequent');
  expect(s.mirror).toBe(true);
  expect(profile.capabilities.transferPreviewOnly).toBe(true);
});

test('trial heights match the pending proposal without activating it', () => {
  const proposal = spec('R24.0/PROPOSED_STANDARD.md');
  expect(proposal).toContain('Primary raised debossing | ' + mm(reliefTargets.primaryMm));
  expect(proposal).toContain('Short transfer perimeter | ' + mm(reliefTargets.transferMm));
  expect(spec('GENERATE_COOKIE_CUTTER.md')).toContain('R24.0/PROPOSED_STANDARD.md');
  expect(profile.revision).not.toBe('R24.0');
});
