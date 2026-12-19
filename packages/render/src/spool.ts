import * as THREE from 'three';

import type { MaterialFinish } from './materials';

export interface SpoolPattern {
  kind: 'gradient' | 'multicolour';
  hex: readonly string[];
}

/** Local Z follows the part. Coextrusion is approximated by adjacent bands across local X.
 * Interpolate per fragment so even a face with only two triangles shows every colour. */
export function decorateSpool(material: THREE.Material, bounds: THREE.Box3, pattern: SpoolPattern | undefined, finish?: MaterialFinish) {
  const flecks = finish === 'sparkle' || finish === 'marble';
  if (!pattern && !flecks) return;
  const count = pattern?.hex.length ?? 0;
  const axis = pattern?.kind === 'gradient' ? 'z' : 'x';
  material.customProgramCacheKey = () => `spool-${axis}-${count}-${finish}`;
  material.onBeforeCompile = (shader) => {
    const varying = 'varying vec3 spoolPosition;\n';
    shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nspoolPosition = position;');
    let declarations = varying;
    let colour = '';
    if (pattern) {
      shader.uniforms.spoolColours = { value: pattern.hex.map((hex) => new THREE.Color(hex.slice(0, 7))) };
      shader.uniforms.spoolRange = { value: new THREE.Vector2(bounds.min[axis], 1 / Math.max(1e-6, bounds.max[axis] - bounds.min[axis])) };
      declarations += `uniform vec3 spoolColours[${count}]; uniform vec2 spoolRange;\n`;
      colour = `float uSpool = clamp((spoolPosition.${axis} - spoolRange.x) * spoolRange.y, 0.0, 1.0);
        diffuseColor.rgb = spoolColours[0];`;
      for (let i = 1; i < count; i++) {
        const weight = axis === 'z' ? `clamp(uSpool * ${count - 1}.0 - ${i - 1}.0, 0.0, 1.0)` : `step(${i}.0, uSpool * ${count}.0)`;
        colour += `\ndiffuseColor.rgb = mix(diffuseColor.rgb, spoolColours[${i}], ${weight});`;
      }
    }
    if (flecks) colour += `
      vec3 cell = floor(spoolPosition * 3.0);
      float grain = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${finish === 'marble' ? '0.05' : '1.0'}), 0.85 * step(0.96, grain));`;
    shader.fragmentShader = declarations + shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + colour);
  };
}
