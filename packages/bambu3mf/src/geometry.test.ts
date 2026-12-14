import { strFromU8, unzipSync } from 'fflate';
import { expect, test } from 'vitest';
import { commands, createProject, DocumentStore, type ProfileRegion } from '@charm-studio/document';
import { geometryPackage } from './geometry';

test('geometry-only report preserves actual part revisions and overrides without granting native gates', () => {
  const s = new DocumentStore(createProject());
  const outline: ProfileRegion = { outer: [[0,0],[40,0],[40,40],[0,40]], holes: [] };
  const ids = commands.addCookieSet(s, { name: 'Job', handle: false,
    artwork: { detail: [outline], silhouette: [outline], source: null }, cutterSettings: { heightMm: 19 } });
  const mesh = { positions: [0,0,0,1,0,0,0,1,0], indices: [0,1,2] };
  const pkg = geometryPackage(s.project, [[ids.stampId,mesh],[ids.cutterId!,mesh]]);
  const report = JSON.parse(strFromU8(unzipSync(pkg)['Targets.json']!));
  expect(report.manufacturing).toEqual(s.project.manufacturing);
  expect(report.parts[1]).toMatchObject({ overrideKeys: ['heightMm'], settings: { heightMm: 19, standard: 'R23.5' } });
  expect(report.gates.slicing).toBe('NOT RUN');
  expect(report.targets.hardware.printer).toBe('X2D MAIN 0.2');
});
