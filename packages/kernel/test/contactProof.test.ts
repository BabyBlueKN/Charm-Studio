import { expect, test } from 'vitest';
import { rect } from '@charm-studio/contours';
import { commands, createProject, DocumentStore } from '@charm-studio/document';
import { contactProof } from '../src/occt/contactProof';

test.each(['deboss','emboss'] as const)('contact proof compares the actual %s face with an asymmetric master', mode => {
  const store = new DocumentStore(createProject());
  const ids = commands.addCookieSet(store,{ name: 'Proof', mode,
    artwork: { detail:[rect(5,5,10,12)], silhouette:[rect(-20,-20,20,20)], source:null },
    stampSettings: { detailMm: 1.25 } });
  const stamp = store.project.nodes[ids.stampId]!;
  const cutter = store.project.nodes[ids.cutterId!]!;
  if (stamp.kind !== 'stamp' || cutter.kind !== 'cutter') throw new Error();
  const proof = contactProof(stamp,[cutter]);
  expect(proof.registered).toBe(true);
  expect(proof.face).toContain('-10,');
  expect(proof.cutters[0]!.boreMm).toBeGreaterThan(proof.longestMm);
  expect(contactProof({ ...stamp, settings: { ...stamp.settings, mirror: false } },[]).registered).toBe(false);
});
