/**
 * What only the photo view adds to a printed surface: layer lines at the height the part is
 * printed with, and flakes that catch the light. Appearance only, never geometry.
 */
import * as THREE from 'three';
import type { MaterialFinish } from './materials';

/** Layer heights of one part, in mm above its underside. */
export interface PrintLayers {
  heightMm: number;
  /** Bands printed with another height. */
  ranges: readonly { minZ: number; maxZ: number; heightMm: number }[];
}

/** Bands beside the normal height that are drawn; a cookie set has at most a handful. */
const MAX_BANDS = 12;

/** Up to `MAX_BANDS` bands as [from, to, layer height]; heights that make no sense are left out. */
export function layerBands(l: PrintLayers): [number, number, number][] {
  return l.ranges.filter((r) => r.heightMm > 0 && r.maxZ > r.minZ).slice(0, MAX_BANDS).map((r) => [r.minZ, r.maxZ, r.heightMm]);
}

const FLAKES = /* glsl */ `
  vec3 photoHash(vec3 c) {
    return fract(sin(vec3(dot(c, vec3(12.9898, 78.233, 37.719)), dot(c, vec3(39.346, 11.135, 83.155)), dot(c, vec3(73.156, 52.235, 9.151)))) * 43758.5453);
  }
  // Round flakes in the plastic, cut by the surface: xyz is the way a flake lies, w how much of it is here.
  // The grid is turned so that no flat face runs along it. Flakes smaller than a pixel fade out.
  vec4 photoFlakes(float perMm, float share) {
    const mat3 turned = mat3(2.0, 2.0, -1.0, -1.0, 2.0, 2.0, 2.0, -1.0, 2.0) / 3.0;
    vec3 p = turned * photoPosition * perMm + 0.37;
    vec3 cell = floor(p);
    vec3 a = photoHash(cell), b = photoHash(cell + 17.0);
    float size = 0.3 + 0.15 * b.x;
    float here = 1.0 - smoothstep(size - 0.08, size, length(p - cell - 0.5 - (a - 0.5) * 0.1));
    float pixel = length(fwidth(photoPosition)) * perMm;
    return vec4(a * 2.0 - 1.0, here * step(1.0 - share, b.y) * (1.0 - smoothstep(1.0, 2.0, pixel)));
  }
`;

/** Adds to what the material's shader already does. `bottomZ` is the world height of the part's underside. */
export function decoratePhoto(material: THREE.Material, finish: MaterialFinish | undefined, layers: PrintLayers | undefined, bottomZ: number): void {
  const sparkle = finish === 'sparkle', marble = finish === 'marble';
  const bands = layers && layers.heightMm > 0 ? layerBands(layers) : null;
  if (!sparkle && !marble && !bands) return;
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => `${key}|photo-${sparkle ? 'sparkle' : marble ? 'marble' : ''}-${bands ? bands.length : 'none'}`;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    const varying = 'varying vec3 photoPosition; varying float photoZ;\n';
    shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nphotoPosition = position; photoZ = (modelMatrix * vec4(position, 1.0)).z;');
    let declare = varying, colour = '', surface = '', bend = '';
    if (sparkle || marble) declare += FLAKES;
    if (marble) colour += '\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05), 0.85 * photoFlakes(3.0, 0.12).w);';
    if (sparkle) {
      // Each flake is a small mirror lying its own way, so which ones flash depends on light and view.
      colour += `
        vec4 photoFlake = photoFlakes(2.4, 0.12), photoFine = photoFlakes(6.0, 0.2);
        if (photoFine.w > photoFlake.w) photoFlake = photoFine;
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, vec3(1.0), 0.35), photoFlake.w);`;
      surface = '\nroughnessFactor = mix(roughnessFactor, 0.2, photoFlake.w); metalnessFactor = mix(metalnessFactor, 1.0, photoFlake.w);';
      bend += '\nnormal = normalize(normal + 0.45 * photoFlake.xyz * photoFlake.w);';
    }
    if (bands) {
      shader.uniforms.photoBottom = { value: bottomZ };
      shader.uniforms.photoLayer = { value: layers!.heightMm };
      declare += 'uniform float photoBottom; uniform float photoLayer;\n';
      if (bands.length) {
        shader.uniforms.photoBands = { value: bands.map((b) => new THREE.Vector3(...b)) };
        declare += `uniform vec3 photoBands[${bands.length}];\n`;
      }
      // A layer is a rounded bead: it leans down below its middle and up above it, and is a little
      // darker where two meet. Both average to nothing, so lines never change the colour. They are
      // gone on level faces, which are one layer, and fade before two pixels per layer, where
      // evenly spaced lines would turn into false patterns.
      bend = `
        float photoUp = photoZ - photoBottom, photoFrom = 0.0, photoHigh = photoLayer;
        ${bands.map((_, i) => `if (photoUp >= photoBands[${i}].x && photoUp < photoBands[${i}].y) { photoFrom = photoBands[${i}].x; photoHigh = photoBands[${i}].z; }`).join('\n')}
        vec3 photoSky = normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
        vec3 photoAlong = photoSky - nonPerturbedNormal * dot(photoSky, nonPerturbedNormal);
        float photoSteep = length(photoAlong);
        float photoLines = smoothstep(0.03, 0.12, photoSteep) * (1.0 - smoothstep(0.25, 0.5, fwidth(photoZ) / photoHigh));
        float photoTurn = 6.2831853 * fract((photoUp - photoFrom) / photoHigh);
        vec3 photoLean = photoAlong / max(photoSteep, 1e-4) * (-0.2 * sin(photoTurn) * photoLines);
        normal = normalize(normal + photoLean);
        #ifdef USE_CLEARCOAT
          clearcoatNormal = normalize(clearcoatNormal + photoLean);
        #endif
        diffuseColor.rgb *= 1.0 - 0.07 * cos(photoTurn) * photoLines;` + bend;
    }
    const add = (chunk: string, code: string) => { shader.fragmentShader = shader.fragmentShader.replace(`#include <${chunk}>`, `#include <${chunk}>${code}`); };
    shader.fragmentShader = declare + shader.fragmentShader;
    add('color_fragment', colour);
    add('metalnessmap_fragment', surface);
    add('clearcoat_normal_fragment_maps', bend);
  };
}
