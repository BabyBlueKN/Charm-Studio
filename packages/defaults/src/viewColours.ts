/**
 * The colours of the 3D views that go with the light and the dark interface theme (W-78 b, display only): never those of a model, and never its
 * light, so that a filament looks the same in both. The ground of the dark one is a calm grey, not black: black hair has to stand out from it as
 * well as white and skin. Measured in packages/render/test/viewColours.test.ts.
 */
export interface ViewColours {
  ground: string;
  /** What is in use or measured: the active plate, a workplane, a measure. */
  accent: string;
  /** The line round the part that is chosen among several, px; with 0 it glows in `glow` instead. */
  chosenPx: number;
  glow: string;
  /** `minor` each mm, `major` each cm, and how strongly the two are drawn, 0 to 1; `minorBelow`: the small ones seen from below, where they lie over the model. */
  plate: { surface: string; minor: string; major: string; outline: string; label: string; minorShare: number; majorShare: number; minorBelow: number };
  /** Plates that parts are laid on: the lines on them, those round them, and the surface. */
  laid: { thin: string; thick: string; bed: string };
  axes: { x: string; y: string; z: string };
  /** The edges of a part; `onDark` on one whose colour has less light than `darkBelow`, 0 (black) to 1 (white). */
  edge: { line: string; onDark: string; darkBelow: number };
  /** The edges of a chosen part, and of one pointed at in a list; and what each lays over it. */
  selected: string;
  pointed: string;
  selectedTint: string;
  pointedTint: string;
  /** From each part to where it came from, and the lines of a size. */
  link: string;
  overlay: string;
  /** The guides of a snap, as `--guide` in workspace.css. */
  guide: string;
  /** The writing on a size box, and the paper under it. */
  ink: string;
  paper: string;
  /** The plane of a cut and a place that will be cut, as `--cut-line` in workspace.css; a place that will not; and the marks of an edit. */
  cut: string;
  left: string;
  marks: string;
  /** The line of a seam on a part, and the thin rim it has where it is lighter than on the light ground: that keeps it apart from skin. */
  seam: string;
  seamRim: string | null;
  /** Where something that is dragged in will land, and the lines that say why there. */
  drop: { place: string; guide: string; grid: string };
}

export const viewColours: Readonly<Record<'light' | 'dark', ViewColours>> = {
  light: {
    ground: '#e9edf3', accent: '#2f6fed', chosenPx: 0, glow: '#2f6fed',
    plate: { surface: '#f7f9fc', minor: '#d3dae5', major: '#a9b4c4', outline: '#56657d', label: '#56657d', minorShare: 0.35, majorShare: 0.8, minorBelow: 0.35 },
    laid: { thin: '#c5ccd8', thick: '#5b6577', bed: '#f6f8fb' },
    axes: { x: '#e5484d', y: '#30a46c', z: '#2f6fed' },
    edge: { line: '#1d2330', onDark: '#1d2330', darkBelow: 0 },
    selected: '#ffb020', pointed: '#2f6bff', selectedTint: '#4a3200', pointedTint: '#16264f',
    link: '#3d4656', overlay: '#33415c', guide: '#e0457b', ink: '#1d2433', paper: '#ffffff',
    cut: '#e02424', left: '#8a94a6', marks: '#d43b3b', seam: '#ff3b6b', seamRim: null,
    drop: { place: '#0f9d4f', guide: '#d6336c', grid: '#2f4a86' },
  },
  dark: {
    ground: '#484e52', accent: '#45e685', chosenPx: 2.5, glow: '#1c9c50',
    plate: { surface: '#4b5155', minor: '#565d61', major: '#9fa5a9', outline: '#b9bfc2', label: '#d0d4d6', minorShare: 0.55, majorShare: 1, minorBelow: 0.12 },
    laid: { thin: '#9fa5a9', thick: '#d0d4d6', bed: '#4b5155' },
    axes: { x: '#ff7a7e', y: '#4cc38a', z: '#7fb0ff' },
    edge: { line: '#1d2330', onDark: '#8f969b', darkBelow: 0.06 },
    selected: '#45e685', pointed: '#c9f7da', selectedTint: '#0f3d24', pointedTint: '#0f3d24',
    link: '#d0d4d6', overlay: '#d0d4d6', guide: '#ff7aa8', ink: '#f3f4f4', paper: '#1b1d1e',
    cut: '#ff7373', left: '#a9b0b5', marks: '#ff7373', seam: '#ff6f91', seamRim: '#2a0a14',
    drop: { place: '#45e685', guide: '#ff7aa8', grid: '#e6e8e8' },
  },
};
