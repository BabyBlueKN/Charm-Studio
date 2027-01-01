/**
 * AI assist on the automatic split (docs/design/AI_ASSIST.md). `rounds`: pictures and questions at most; `minutes`: for all of it, `roundMinutes`: for one
 * answer. `lineMm`: how far the edge of a part may be moved in one step. `closeUps`: doubtful places shown close up in a round. `cases`: finished runs kept
 * on this computer. `seam`: a stretch of an edge lies in plain skin when it has one color on both sides and the skin within `aroundMm` turns by less than
 * `bendDeg` across it; more of it than `slackMm` or `slackShare` of what there was makes a plan worse, and from `tellMm` on it is told of. `sameColour`: two
 * colors this near, in RGB, count as one when a part goes to another. `cut`: the same once the parts are cut, where each round cuts parts again. First guesses, for the eye only: no manufacturing dimension.
 */
export const assistDefaults = {
  rounds: 3, minutes: 10, roundMinutes: 4, lineMm: 3, closeUps: 4, picturePx: 768, labels: 40, cases: 200,
  seam: { aroundMm: 1.2, bendDeg: 25, slackMm: 5, slackShare: 0.1, tellMm: 5 }, sameColour: 60, cut: { rounds: 2, minutes: 20 },
} as const;
