/**
 * Skin that goes part of a way (CX-82): how far each point goes and how its face turns are sent to the graphics card once, and a slider then sets
 * one number. Moving the points on the page took a tenth of a second for each step of the slider on a model of half a million points.
 */
import * as THREE from 'three';

/** The whole way of each point, mm, and what is added to the way its surface faces: three numbers each. `share`: how much of it is shown, 0 to 1. */
export interface Goes { by: Float32Array; turn: Float32Array; share: { value: number } }
/** A shape without such a way stays where it is: what is missing counts as nothing. */
const STAYS = { value: 0 };
export function sendGoes(g: THREE.BufferGeometry, { by, turn }: Goes): void {
  g.setAttribute('goesBy', new THREE.BufferAttribute(by, 3));
  g.setAttribute('goesTurn', new THREE.BufferAttribute(turn, 3));
}
/** Adds it to a shader. */
export function goesOn(shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string }, goes: Goes | undefined): void {
  shader.uniforms['goesShare'] = goes?.share ?? STAYS;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 goesBy;\nattribute vec3 goesTurn;\nuniform float goesShare;')
    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nif (goesShare > 0.0) objectNormal = normalize(objectNormal + goesShare * goesTurn);')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nif (goesShare > 0.0) transformed += goesShare * goesBy;');
}
