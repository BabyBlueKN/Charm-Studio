/** The tool "Part two hands" of 3D Imagine (docs/design/PART_HANDS.md). Lengths are shares of the width of the wrist. Start values: no parted hand has been printed yet. */
export const partHandsDefaults = {
  sizes: {
    /** Finding both arms from the click. A ring round an arm is at most `ragged` times as long as a circle of its size, one arm at most `alike` times as wide as the other, the wrists at least `apart` widths from each other, and the hands reach at most `handLong` beyond the rings. The narrowest place within `wristWithin` is the wrist, and `armLong` of the arm above it is looked at too. Arms straight against each other go on for `goesOn` widths: fingers do not. */
    ragged: 1.35, alike: 1.5, apart: 0.9, handLong: 3, wristWithin: 1, armLong: 1.4, goesOn: 3.3,
    /** How hard it is for the skin of one hand to go on over a crease. Measured on two figures and a made-up one: 60 leaves some fingertips to the wrong hand, 1000 none. */
    crease: 1000,
    /** Skin on both sides of the border, looked at `beside` from it, that turns inwards by less than `flatDeg` has no crease. When that goes on for more than `flatLong` (measured: 2.5 and more where hands lay on a dress, 0.5 and less elsewhere), all skin round it that faces the same way, by the cosine `flatTurn`, is nobody's. */
    beside: 0.15, flatDeg: 10, flatLong: 1.2, flatTurn: 0.3,
    /** The new skin: the grid, how stiff the skin is, how much it may miss a place that is known, and how fine the known skin is read. */
    step: 0.06, stiff: 0.1, miss: 0.026, cell: 0.032,
    /** Skin nearer to the crease than `trust` is not believed; from there on it is believed more and more over `fade`. */
    trust: 0.065, fade: 0.14,
    /** A hand is so thick where its palm is not known. The wish for it counts less than skin that is known: `palmPlace` for where, `palmWay` for which way. */
    thick: 0.5, palmPlace: 0.13, palmWay: 0.6,
    /** The copy is joined to the arm over so much skin that is made anew, half above and half below the wrist, which keeps close to the skin at both ends (`seamStiff`, `seamMiss`). It is as large as the hand: a person's hands are alike. */
    seam: 0.6, seamStiff: 0.06, seamMiss: 0.005,
  },
  /** The arms are turned apart by themselves until there is `air` between the hands (widths of the wrist), in steps of `stepDeg`, at most `mostDeg` each. An arm ends where it is `widens` times as wide as its wrist. They may go forward or back by one of `tiltsDeg` as well. `root`, `costs`: what counts against a turn, see `OpenSizes`. */
  open: { air: 0.35, stepDeg: 5, mostDeg: 70, widens: 2, tiltsDeg: [0, 25, -25, 50, -50, 75, -75], root: 2, costs: { tilt: 0.01, hides: 30, touch: 30, inside: 5 } },
  /** While one looks at it: the hand that stays, the one that gets its mirror image, what is made new, and the rest of the part. */
  colours: { keep: '#2f7de1', copy: '#ff8a00', made: '#a14fd0', rest: '#d9d4cd' },
  /** The brush, mm. */
  brushMm: { usual: 3, least: 0.5, most: 15 },
} as const;
