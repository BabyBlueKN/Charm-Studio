/** The tool Pose of 3D Imagine (docs/design/POSE_TOOL.md). Start values: nothing posed has been printed yet. */
export const poseDefaults = {
  sizes: {
    /** How far the joint reaches along the limb, in halves of its width: as it comes, and the ends of the slider. */
    soft: { usual: 2, least: 0.8, most: 5 },
    /** The joint ends where the limb gets this much wider, so that a chin or a chest keeps its shape. */
    widens: 1.3,
    /** The inside of a bend keeps at least this share of its length. */
    keepsInside: 0.15,
    /** The most it turns about its own length, degrees. */
    mostTurnDeg: 120,
  },
  /** How wide the brush of "What goes along" is, mm: as it comes and the ends of its slider. */
  brushMm: { usual: 8, least: 2, most: 40 },
  /** One press of an arrow key moves the end by this, degrees; with Shift by the second. */
  keyDeg: [2, 10],
} as const;
