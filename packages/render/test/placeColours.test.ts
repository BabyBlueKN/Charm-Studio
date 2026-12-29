import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MOST_BOXES, placeUniforms, setPlaces, shadePlaces } from '../src/placeColours';

const hex = (c: THREE.Color): string => c.getHexString(THREE.SRGBColorSpace), F = Infinity;
describe('places of a part in colours of their own', () => {
  it('go to the graphics card as boxes, open ends as far away, and no more than it looks through', () => {
    const u = placeUniforms();
    setPlaces(u, { rest: [255, 255, 0], boxes: Array.from({ length: MOST_BOXES + 3 }, (_, i) => ({ lo: [-F, -F, i] as const, hi: [F, F, i + 1] as const, colour: [255, 0, i] as const })) });
    expect(u.placeKind.value).toBe(1);
    expect(u.placeCount.value).toBe(MOST_BOXES);
    expect(hex(u.placeRest.value)).toBe('ffff00');
    expect(hex(u.placeColour.value[7]!)).toBe('ff0007');
    expect([...u.placeLo.value, ...u.placeHi.value].every((v) => v.toArray().every(Number.isFinite))).toBe(true);
    expect(u.placeHi.value[2]!.z).toBe(3);
  });
  it('by height keep their picture while a slider is dragged, and only its colours change', () => {
    const u = placeUniforms();
    setPlaces(u, { low: 2, high: 12, colours: Uint8Array.from([1, 2, 3, 4, 5, 6]) });
    const map = u.placeRamp.value!, was = map.version;
    expect(u.placeSpan.value.toArray()).toEqual([2, 10]);
    setPlaces(u, { low: 2, high: 12, colours: Uint8Array.from([9, 9, 9, 4, 5, 6]) });
    expect(u.placeRamp.value).toBe(map);
    expect(map.version).toBeGreaterThan(was);
    expect([...(map.image.data as Uint8Array)]).toEqual([9, 9, 9, 255, 4, 5, 6, 255]);
  });
  it('find their places in the shader of three', () => {
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard, shader = { uniforms: {}, vertexShader, fragmentShader }, u = placeUniforms();
    shadePlaces(shader, u);
    expect(shader.vertexShader).toContain('vOwnWay = normal');
    expect(shader.fragmentShader).toContain('diffuseColor.rgb = placeRest');
    expect(shader.uniforms).toHaveProperty('placeLo', u.placeLo);
  });
});
