/** Editable paper-work starting points. No machine profile is implied. */
export const papers = {
  Letter: [215.9, 279.4], A4: [210, 297], Legal: [215.9, 355.6], Tabloid: [279.4, 431.8],
};
export const stickerSheet = { paper: 'Letter', width: 215.9, height: 279.4, margin: 6, rotate: true };
export const stickerItem = { longest: 50, quantity: 1, rotation: 0, dpi: 300, tolerance: 32 };

function preset(name: string, border: number, cut: string, material = 'Sticker paper', color = '#ffffff') {
  return {
    name, material, cut, border, color, offset: 0, bleed: 0, smoothing: 0.08, spacing: 2,
    minArea: 0.1, minWidth: 0, holes: false, printer: 'Default', setting: 'Choose in Design Space',
    pressure: 'Default', passes: 1,
  };
}
export const stickerPresets = [
  preset('Die Cut with Thin Border', 1, 'Die'),
  preset('Borderless Contour Cut', 0, 'Die'),
  preset('Kiss Cut', 1, 'Kiss'),
  preset('Easy Peel', 3, 'Kiss'),
  preset('White Offset', 2, 'Die'),
  preset('Custom Color Offset', 2, 'Die', 'Sticker paper', '#ffbbcc'),
  preset('Photo Paper Cake Topper', 1.5, 'Die', 'Photo paper'),
  preset('Custom', 0, 'Custom'),
];
