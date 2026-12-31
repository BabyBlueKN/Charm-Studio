/**
 * Making a 3D model from pictures (W-74, docs/design/MODEL_GENERATOR.md). None of these is stored in a project.
 *
 * `usual`: what one model on our own rented computer took, measured 2026-12-20 on an A40 at 0.59 dollars an hour (docs/research/IMAGE_TO_3D.md):
 * 12 minutes until a new computer is ready and about 5 for the model; the whole test with 22 minutes cost 0.21 dollars. An estimate, never a receipt.
 * `limitUsd`: the most a run may cost. `reserveSeconds`: so long before the limit the computer is removed, as that takes a moment too.
 * `finishedReserveSeconds`: with a finished model that is not fetched yet it stays until so long before the limit, for a line that comes back in time; the worker does the same by itself (HOLD in workers/image-to-3d/server.py).
 * `staleMinutes`: a computer that was started longer ago and does not answer is one of before. `silentMinutes`: one that worked and says nothing for so long is given up.
 * `idleMinutes`: after so long without work the computer removes itself (CHARM_IDLE_MINUTES in workers/image-to-3d), counted from when its models are loaded.
 * `loadMinutes`: so long it may take until then at most, from its start; `modelMinutes`: and never so long that no model with its removal fits into the amount any more (tools/image-to-3d.mjs has the same two).
 * `pollSeconds.missing`: so often the app looks again where it has no server of its own to ask.
 * `lookHours`: so long after a run has stopped the app looks for one without its page.
 * `described`: the most parts and pieces of text that a look at the pictures gives back, and how long each may be.
 * `wishStepMinutes`: the longest one picture may take to be changed. `pictureSide`: larger pictures are made smaller, the worker takes 4096 points.
 */
export const generateDefaults = {
  heightMm: 100,
  usual: { usd: 0.2, minutes: 20, measured: '2026-12-20', gpu: 'A40', pricePerHour: 0.59 },
  limitUsd: { start: 0.5, min: 0.25, max: 3, step: 0.05 },
  reserveSeconds: 90,
  finishedReserveSeconds: 45,
  staleMinutes: 45,
  silentMinutes: 5,
  idleMinutes: 20,
  loadMinutes: 45,
  modelMinutes: 7,
  lookHours: 24,
  pollSeconds: { computer: 10, model: 3, wishes: 2, missing: 60 },
  wishStepMinutes: 6,
  described: { parts: 12, letters: 60, about: 200, hidden: 3 },
  mostWishes: 8,
  wishLetters: 200,
  pictureBytes: 15_000_000,
  pictureSide: 4096,
  /** Runs kept in the browser, the newest. Those that hold something that is paid for and nowhere else stay beside them (`mustStay` in apps/web/src/generate/run.ts). */
  keptRuns: 20,
  /** A picture has a plain ground when this share of its edge points is within `ground` (0 to 255) of their middle colour. */
  figure: { side: 256, ground: 24, plainShare: 0.9, leastShare: 0.05 },
} as const;
