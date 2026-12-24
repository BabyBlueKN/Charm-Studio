/** The display-only cookie preview mesh (never exported). */
import * as THREE from 'three';
import type { CookieView, Poly2 } from './viewport';

function toShapes(polys: readonly Poly2[]): THREE.Shape[] {
  return polys.map((p) => {
    const shape = new THREE.Shape(p.outer.map(([x, y]) => new THREE.Vector2(x, y)));
    for (const h of p.holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
    return shape;
  });
}

/** Dough: a slab rounded at its upper edge, with the stamp's raised areas on top. */
export function buildCookie(c: CookieView): THREE.Group {
  const g = new THREE.Group();
  g.userData.cookie = c.id;
  const mat = new THREE.MeshStandardMaterial({ color: c.colour, roughness: 0.85, metalness: 0 });
  const dark = new THREE.MeshStandardMaterial({ color: c.imprintColour, roughness: 0.9, metalness: 0 });
  const base = Math.max(0.5, c.thicknessMm - c.imprintDepthMm);
  Object.assign(g.userData, { base, height: base + c.imprintDepthMm });
  const bevel = Math.min(1.2, base / 3);
  const slab = new THREE.ExtrudeGeometry(toShapes(c.outline), { depth: base - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelOffset: -bevel * 0.8, bevelSegments: 3, curveSegments: 4 });
  slab.translate(0, 0, bevel);
  // Extrude groups: 0 = caps (the slab's top is the pressed floor: dark), 1 = sides (dough).
  const slabMesh = new THREE.Mesh(slab, [dark, mat]);
  slabMesh.name = 'cookie-dough';
  g.add(slabMesh);
  if (c.top.length) {
    // No bevel here (2026-12-11, owner report): Three.js bevels by moving each outline point inward,
    // and script letters' hairline strokes (down to 0.02 mm) folded over, so the dough covered most
    // of a name. Square edges show the imprint exactly; the slab below keeps its rounded rim.
    const top = new THREE.ExtrudeGeometry(toShapes(c.top), { depth: c.imprintDepthMm, bevelEnabled: false, curveSegments: 4 });
    top.translate(0, 0, base);
    // The raised dough's top is light; its walls (the imprint's edges) are dark.
    const topMesh = new THREE.Mesh(top, [mat, dark]);
    topMesh.name = 'cookie-dough';
    g.add(topMesh);
  }
  if (c.thin?.length) {
    // A coat over the thin part, a hair larger than the dough so it shows from every side.
    const coat = new THREE.ExtrudeGeometry(toShapes(c.thin), { depth: c.thicknessMm + 0.2, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.3, bevelSegments: 1, curveSegments: 4 });
    const red = new THREE.Mesh(coat, new THREE.MeshStandardMaterial({ color: c.thinColour ?? '#d92d20', roughness: 0.7, metalness: 0, transparent: true, opacity: 0.85 }));
    red.name = 'thin-dough';
    g.add(red);
  }
  for (const m of g.children as THREE.Mesh[]) {
    m.castShadow = true;
    m.receiveShadow = true;
    m.raycast = () => {}; // display only: never picked
  }
  return g;
}
