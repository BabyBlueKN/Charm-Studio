/** How much the view shows, the same with and without perspective, so switching keeps the size of what is looked at. */
const tanHalf = (fovDeg: number) => Math.tan((fovDeg * Math.PI) / 360);

/** Half the height, in mm, that a camera with perspective shows at a distance. */
export const halfHeightAt = (distance: number, fovDeg: number): number => distance * tanHalf(fovDeg);
/** The distance from which a camera with perspective shows that half height. */
export const distanceFor = (halfHeight: number, fovDeg: number): number => halfHeight / tanHalf(fovDeg);
