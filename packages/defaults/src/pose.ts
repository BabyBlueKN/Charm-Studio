/** The tool Pose of 3D Imagine (docs/design/POSE_TOOL.md). Start values: nothing posed has been printed yet. */
export const poseDefaults = {
  sizes: {
    /** How far the joint reaches along the limb, in halves of its width: as it comes, and the ends of the slider. */
    soft: { usual: 2, least: 0.8, most: 5 },
    /** The joint ends where the limb gets this much wider, so that a chin or a chest keeps its shape. */
    widens: 1.3,
    /** Pieces of their own in the same file. In halves of the width of the limb: closer than `touch` such a piece lies on the skin, such as an eye; one that hangs in the air no further off than `hangs` belongs to the limb as well, such as a thing in a hand; one that stays although it is closer than `tells` is named. One `stands` by itself when it comes so near to the plate (share of the height). On both sides, with less than `share` of it on the limb, it is named only when it is no larger than the limb. */
    loose: { touch: 0.25, hangs: 1, tells: 2, stands: 0.01, share: 0.2, fine: 0.003 },
    /** The inside of a bend keeps at least this share of its length. */
    keepsInside: 0.15,
    /** A ring round what was clicked, this much narrower than the one that parts it and at most 45 degrees (its cosine) from the way to the end, tells an arm whose hand is joined to the other. */
    loop: { narrower: 0.7, along: 0.7, /** A ring that runs along the limb (more than 60 degrees from the way) and is this much longer than a circle of its size takes some of the body as well. */ across: 0.5, ragged: 1.4 },
    /** A shoulder, in halves of the width of the limb: so much skin of the body follows and so much of the limb is soft; the slider makes both `least` to `most` times that. Skin beside the limb counts as further away by `flank` a mm, so that the chest stays while the top of the shoulder follows. It turns about a place so far inside the body; a limb shorter than `long` is none, such as a neck; a click up to `click` from the root, along the limb, means the root. A limb is about as wide for `steady` before its root (measured: 1.4 and more; a cap cut off a head 1.0). It comes out of something that stays, such as a skirt, when the skin round it faces along the limb by more than `flat` (measured: 0.67 and more under a skirt, 0.55 and less at a shoulder or a hip); then it takes at most `alone` of its own skin. A leg with another beside it, at most `twin` times as wide, bends below the hip: that keeps the fold narrower and the other leg still. It is tried by `tryDeg` in each direction: hair that would touch the back at once bends like a tube instead. A limb that has grown to something else within `hand` of its end is held there; further off it is joined to another limb. The arm stops when skin is squeezed to less than `squeezed` over an area of `notch` (halves of the width, squared). */
    root: { body: 3, limb: 0.8, least: 0.6, most: 1.3, flank: 0.7, inside: 1, long: 2, click: 1.5, steady: 1.25, flat: 0.6, alone: 3, twin: 1.6, tryDeg: 8, hand: 5, squeezed: 0.5, notch: 0.5 },
    /** A limb that has grown to the dress: its ring lies at most 60 degrees (its cosine, `along`) off the way to the end, or up to `aslant` where it is so many `times` shorter, as on a curl that winds; what is its own, in halves of its width. All within `round` of its middle line, and `beyond` that along the skin; an edge that goes inwards by more than `even` (radians) counts `crease` for each radian. Of four small turns, about its length and to one side, both ways, `room` must be free, or it does not move. */
    held: { along: 0.5, aslant: 0.3, times: 2, round: 1.25, beyond: 1.2, crease: 1.5, even: 0.15, room: 2 },
    /** The most it turns about its own length, degrees. */
    mostTurnDeg: 120,
  },
  /** How wide the brush of "What goes along" is, mm: as it comes and the ends of its slider. */
  brushMm: { usual: 8, least: 2, most: 40 },
  /** One press of an arrow key moves the end by this, degrees; with Shift by the second. */
  keyDeg: [2, 10],
} as const;
