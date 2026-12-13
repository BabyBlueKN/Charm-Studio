import type { P3 } from '@charm-studio/contours';

/** Signed angle of a CAD side plane from vertical, before reversing a recess. */
export function wallDraft(face: P3[]) {
  let x = 0, y = 0, z = 0;
  for (const [i,a] of face.entries()) {
    const b = face[(i+1)%face.length]!;
    x += (a[1]-b[1])*(a[2]+b[2]);
    y += (a[2]-b[2])*(a[0]+b[0]);
    z += (a[0]-b[0])*(a[1]+b[1]);
  }
  return Math.atan2(z,Math.hypot(x,y))*180/Math.PI;
}
