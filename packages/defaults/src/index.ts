/**
 * Central, versioned defaults. Every manufacturing and modelling default lives here.
 * Algorithms receive these values as parameters; they never hard-code them.
 * Source of truth for meanings: docs/GEOMETRY_SPECIFICATIONS.md.
 */

export const DEFAULTS_VERSION = 1;

export const modelingDefaults = {
  /** Build plate shown when no printer is selected (Bambu A1/X1/X2D class: 256 mm). */
  buildPlate: { width: 256, depth: 256 },
  gridMinorMm: 1,
  gridMajorMm: 10,
  snapIncrementsMm: [0.01, 0.1, 0.25, 0.5, 1, 2, 5, 10] as const,
  defaultSnapMm: 1,
  rotationSnapDeg: [1, 5, 15, 22.5, 45, 90] as const,
  defaultRotationSnapDeg: 15,
  /** Offset applied when duplicating, in mm. */
  duplicateOffsetMm: 5,
  historyDepth: 200,
  autosaveDebounceMs: 1000,
  /** Display tessellation (chordal deviation mm, angular rad) per render mode. */
  displayTessellation: {
    performance: { tolerance: 0.1, angularTolerance: 0.35 },
    quality: { tolerance: 0.02, angularTolerance: 0.12 },
  },
  /** Manufacturing export tessellation. Never used for display. */
  exportTessellation: { tolerance: 0.005, angularTolerance: 0.1 },
  /**
   * Largest |coordinate| (mm) allowed in a float32 mesh export (STL/3MF store float32). At
   * 65,536 mm float32 spacing is ~0.004 mm, already close to the 0.01 mm tolerance budget.
   */
  maxExportCoordinateMm: 65536,
} as const;

/** Initial parameters of new primitives (mm). The tube wall is a printable 5 perimeters at 0.4 mm. */
export const primitiveDefaults = {
  box: { width: 20, depth: 20, height: 20 },
  roundedBox: { width: 20, depth: 20, height: 20, radius: 3 },
  cylinder: { width: 20, depth: 20, height: 20 },
  tube: { diameter: 20, wall: 2, height: 20 },
  sphere: { width: 20, depth: 20, height: 20 },
  cone: { bottomDiameter: 20, topDiameter: 0, height: 20 },
  pyramid: { width: 20, depth: 20, height: 20 },
  torus: { majorRadius: 10, minorRadius: 3 },
  wedge: { width: 20, depth: 20, height: 20 },
  polygon: { sides: 6, diameter: 20, height: 20 },
} as const;

export const stampDefaults = {
  nominalLongestMm: 65,
  debossing: {
    backingThicknessMm: 4.0,
    detailHeightMm: 3.0,
    draftDeg: 3,
    minTopWidthMm: 1.0,
    rootFillet: { enabled: true, autoRadius: true, maxAutoRadiusMm: 0.6 },
  },
  embossing: {
    backingThicknessMm: 6.5,
    engravingDepthMm: 3.0,
    draftDeg: 3,
    minDetailWidthMm: 1.0,
    bottomFillet: { enabled: true },
    minRemainingThicknessMm: 1.2,
    /** Least stamp material kept between neighbouring engravings at the stamp face (Interp; matches the 0.6 mm minimum gap). */
    minFaceWallMm: 0.6,
    /** Engraving floor fillet radius cap (Interp), clamped locally like the root fillet. */
    maxBottomFilletMm: 0.6,
  },
  handleRecess: { enabled: true, widthMm: 15.5, lengthMm: 15.5, depthMm: 1.6, minWallMarginMm: 2.0 },
  backingEdgeClearanceMm: 2.0,
} as const;

export const handleDefaults = {
  base: { widthMm: 15.0, lengthMm: 15.0, thicknessMm: 1.5 },
  /**
   * Interp: the spec leaves the body open, so it is a parametric knob, every size editable: a
   * stem, a 45° flare (printable without support) and a grip with a rounded top.
   */
  body: { stemDiameterMm: 10, stemHeightMm: 10, gripDiameterMm: 24, gripHeightMm: 8, topRoundMm: 3 },
} as const;

export const cutterDefaults = {
  clearancePerSideMm: 1.0,
  heightMm: 20.0,
  baseWallMm: 3.0,
  cuttingEdgeMm: 1.0,
  lipExtensionMm: 4.0,
  lipHeightMm: 3.0,
  /** Interp: the lip is a flat flange this thick, joined to the main wall by a fillet within the lip height. */
  lipFlangeMm: 1.5,
  lipFilletMm: 1.5,
} as const;

export const textDefaults = {
  fontFamily: 'Bút Lụa',
  capHeightMm: 10.0,
} as const;

/**
 * Artwork import and contour processing (Phase 2). See docs/GEOMETRY_SPECIFICATIONS.md §Contours.
 * Widths are physical sizes after scaling to the nominal footprint.
 */
export const contourDefaults = {
  /** Longest side of the imported artwork's footprint (transparent margins ignored). */
  targetLongestMm: 65,
  /** Pixels with colour distance (0..441) below this from the border colour count as background. */
  backgroundTolerance: 48,
  /** Luminance threshold 0..255 for dark detail; null = automatic (Otsu). */
  threshold: null as number | null,
  /** Alpha (0..255) at which a pixel counts as opaque. */
  alphaThreshold: 128,
  /** Contour smoothing strength 0..1 (0 = none). Corners sharper than cornerAngleDeg are kept. */
  smoothing: 0.5,
  cornerAngleDeg: 35,
  /** Simplification tolerance for traced raster contours (mm). Raster edges are only accurate to about half a pixel anyway. */
  simplifyMm: 0.02,
  /** Islands and holes smaller than this are noise (mm²). */
  noiseAreaMm2: 0.25,
  /** Minimum printable feature width (mm); matches the default minimum raised top width. */
  minFeatureWidthMm: 1.0,
  /**
   * Minimum gap kept between separate features and inside counters while thickening (mm).
   * Interp: two 0.2 mm nozzle lines plus margin; exposed and overridable.
   */
  minGapMm: 0.6,
  /** Growth step of intelligent thickening (mm per side per iteration). */
  thickenStepMm: 0.05,
  /** Curve flattening tolerance for SVG paths (mm). */
  svgFlatteningMm: 0.005,
  /** Hard limits for hostile input. */
  limits: { maxPixels: 16_000_000, maxSvgBytes: 20_000_000, maxSvgElements: 50_000, maxPoints: 2_000_000 },
} as const;

export const toleranceDefaults = {
  criticalLinearMm: 0.01,
  offsetArcToleranceMm: 0.005,
} as const;
