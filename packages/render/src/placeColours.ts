/**
 * Places of a part in colours of their own, for looking at how thick its layers or how full its inside will be. The graphics card picks the colour of each point by where it is, so
 * that a slider can be dragged over a model of any size: nothing of the shape is worked out again.
 */
import * as THREE from 'three';

export type PlaceColour = readonly [number, number, number];
/** All in the coordinates of the shape. */
export type PartPlaces =
  /** By height alone: so many colours from `low` up to `high`, evenly, red, green and blue one after another. */
  | { low: number; high: number; colours: Uint8Array }
  /** Boxes, of which the first one that holds a point counts, and the colour of the rest. */
  | { boxes: readonly { lo: readonly [number, number, number]; hi: readonly [number, number, number]; colour: PlaceColour }[]; rest: PlaceColour };
/** Boxes that the graphics card looks through; more are left out. */
export const MOST_BOXES = 24;
/** A point counts by what lies this deep under the surface, mm: a level top belongs to what is below it. */
const UNDER_MM = 0.02, FAR = 1e6;

const own = { placeKind: () => ({ value: 0 }), placeSpan: () => ({ value: new THREE.Vector2(0, 1) }), placeRamp: () => ({ value: null as THREE.DataTexture | null }), placeCount: () => ({ value: 0 }), placeRest: () => ({ value: new THREE.Color() }) };
const many = <T>(make: () => T): { value: T[] } => ({ value: Array.from({ length: MOST_BOXES }, make) });
export const placeUniforms = () => ({ placeKind: own.placeKind(), placeSpan: own.placeSpan(), placeRamp: own.placeRamp(), placeCount: own.placeCount(), placeRest: own.placeRest(), placeLo: many(() => new THREE.Vector3()), placeHi: many(() => new THREE.Vector3()), placeColour: many(() => new THREE.Color()) });
export type PlaceUniforms = ReturnType<typeof placeUniforms>;
const inColour = (c: THREE.Color, [r, g, b]: PlaceColour): THREE.Color => c.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);

export function setPlaces(u: PlaceUniforms, places: PartPlaces): void {
  if ('boxes' in places) {
    const boxes = places.boxes.slice(0, MOST_BOXES), near = (v: number): number => Math.max(-FAR, Math.min(FAR, v));
    u.placeKind.value = 1;
    u.placeCount.value = boxes.length;
    inColour(u.placeRest.value, places.rest);
    boxes.forEach((b, i) => { u.placeLo.value[i]!.set(near(b.lo[0]), near(b.lo[1]), near(b.lo[2])); u.placeHi.value[i]!.set(near(b.hi[0]), near(b.hi[1]), near(b.hi[2])); inColour(u.placeColour.value[i]!, b.colour); });
    return;
  }
  const { low, high, colours } = places, n = colours.length / 3, was = u.placeRamp.value, data = was && was.image.width === n ? (was.image.data as Uint8Array) : new Uint8Array(4 * n);
  for (let i = 0; i < n; i++) data.set([colours[3 * i]!, colours[3 * i + 1]!, colours[3 * i + 2]!, 255], 4 * i);
  if (!was || was.image.data !== data) {
    was?.dispose();
    u.placeRamp.value = Object.assign(new THREE.DataTexture(data, n, 1), { colorSpace: THREE.SRGBColorSpace });
  }
  u.placeRamp.value!.needsUpdate = true;
  u.placeKind.value = 0;
  u.placeSpan.value.set(low, Math.max(1e-6, high - low));
}

/** Added to the shader of a skin that already hands on its own coordinates as `vOwn`; in use where the material defines `IN_PLACES`. */
export function shadePlaces(shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }, u: PlaceUniforms): void {
  Object.assign(shader.uniforms, u);
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n#ifdef IN_PLACES\nvarying vec3 vOwnWay;\n#endif').replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef IN_PLACES\nvOwnWay = normal;\n#endif');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
#ifdef IN_PLACES
varying vec3 vOwnWay;
uniform int placeKind;
uniform int placeCount;
uniform vec2 placeSpan;
uniform sampler2D placeRamp;
uniform vec3 placeRest;
uniform vec3 placeLo[${MOST_BOXES}];
uniform vec3 placeHi[${MOST_BOXES}];
uniform vec3 placeColour[${MOST_BOXES}];
#endif`)
    .replace('#include <color_fragment>', `#include <color_fragment>
#ifdef IN_PLACES
{
  vec3 inside = vOwn - ${UNDER_MM} * normalize(vOwnWay + vec3(1e-6));
  if (placeKind == 0) diffuseColor.rgb = texture2D(placeRamp, vec2(clamp((inside.z - placeSpan.x) / placeSpan.y, 0.0, 1.0), 0.5)).rgb;
  else {
    diffuseColor.rgb = placeRest;
    for (int i = 0; i < ${MOST_BOXES}; i++) {
      if (i >= placeCount) break;
      if (all(greaterThanEqual(inside, placeLo[i])) && all(lessThan(inside, placeHi[i]))) { diffuseColor.rgb = placeColour[i]; break; }
    }
  }
}
#endif`);
}
