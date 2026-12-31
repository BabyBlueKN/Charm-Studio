/** The tool Pose of 3D Imagine (docs/design/POSE_TOOL.md). Start values: nothing posed has been printed yet. */
export const poseDefaults = {
  sizes: {
    /** How far the joint reaches along the limb, in halves of its width: as it comes, and the ends of the slider. */
    soft: { usual: 2, least: 0.8, most: 5 },
    /** The joint ends where the limb gets this much wider, so that a chin or a chest keeps its shape. */
    widens: 1.3,
    /** The inside of a bend keeps at least this share of its length. */
    keepsInside: 0.15,
    /** A ring round what was clicked, this much narrower than the one that parts it and at most 45 degrees (its cosine) from the way to the end, tells an arm whose hand is joined to the other. */
    loop: { narrower: 0.7, along: 0.7, /** A ring that runs along the limb (more than 60 degrees from the way) and is this much longer than a circle of its size takes some of the body as well. */ across: 0.5, ragged: 1.4 },
    /** A shoulder or a hip, in halves of the width of the limb: so much skin of the body follows as it comes and at most, and so much of the limb is soft; it turns about a place so far inside the body; a limb shorter than `long` is none, such as a neck; a click up to `click` from the root means the root. It comes out of something that stays, such as a skirt, when the skin round it faces along the limb by more than `flat` (measured: 0.66 and more under a skirt, 0.33 and less at a shoulder or a hip), or when less than `same` of it has the colors of the limb. */
    root: { body: 1.2, most: 2.4, limb: 1.5, inside: 1, long: 2, click: 1, flat: 0.5, same: 0.5 },
    /** The most it turns about its own length, degrees. */
    mostTurnDeg: 120,
  },
  /** How wide the brush of "What goes along" is, mm: as it comes and the ends of its slider. */
  brushMm: { usual: 8, least: 2, most: 40 },
  /** One press of an arrow key moves the end by this, degrees; with Shift by the second. */
  keyDeg: [2, 10],
} as const;
