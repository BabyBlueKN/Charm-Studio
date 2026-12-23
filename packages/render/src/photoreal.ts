import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

export type PhotorealBackground = 'studio-light' | 'studio-dark' | 'white' | 'plate';

export const PHOTOREAL_BACKGROUNDS: Record<PhotorealBackground, { label: string; color: string; ground: boolean }> = {
  'studio-light': { label: 'Light studio', color: '#e8ebf0', ground: true },
  'studio-dark': { label: 'Dark studio', color: '#2b2f37', ground: true },
  white: { label: 'White', color: '#ffffff', ground: true },
  plate: { label: 'Build plate', color: '#e9edf3', ground: false },
};

export interface PhotorealSettings {
  background: PhotorealBackground;
  /** Samples accumulated before the image is final and rendering stops. */
  samples: number;
}

export const DEFAULT_PHOTOREAL: PhotorealSettings = { background: 'studio-light', samples: 256 };

/**
 * Khronos PBR Neutral: colours up to about three quarters of white pass unchanged but for the few
 * percent of white light every plastic reflects, which it takes off again. Only brighter light is
 * compressed. A film curve instead shifts and washes out the colour of the filament.
 */
export const PHOTO_TONE = THREE.NeutralToneMapping;
/** Set on a grey card alone (#757575 facing up), never on a colour. */
export const PHOTO_EXPOSURE = 0.72;

/** Radical inverse in base b (Halton sequence), for well-spread sample positions. */
export function halton(i: number, b: number): number {
  let f = 1, r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
}

/** Cosine-weighted direction on the upper (+Z) hemisphere from two uniform numbers. */
export function cosineHemisphere(u1: number, u2: number): THREE.Vector3 {
  const r = Math.sqrt(u1);
  const phi = 2 * Math.PI * u2;
  return new THREE.Vector3(r * Math.cos(phi), r * Math.sin(phi), Math.sqrt(Math.max(0, 1 - u1)));
}

const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/**
 * Progressive photorealistic renderer. Each frame renders one sample of the scene with a
 * sub-pixel camera jitter (anti-aliasing), a jittered soft key light and one shadowed sky
 * direction (cosine-weighted, so the average is sky light with ambient occlusion), and blends it
 * into a float accumulation buffer. Environment lighting adds reflections. After `samples`
 * frames the image is final and nothing more is drawn until the view or scene changes.
 */
export class ProgressiveRenderer {
  readonly lights = new THREE.Group();
  private readonly key = new THREE.DirectionalLight('#fff6ec', 2.2);
  private readonly sky = new THREE.DirectionalLight('#eef3ff', 1.9);
  private readonly ground: THREE.Mesh;
  private sampleRT: THREE.WebGLRenderTarget;
  private accum: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly blend: FullScreenQuad;
  private readonly display: FullScreenQuad;
  private readonly blendMat: THREE.ShaderMaterial;
  private readonly displayMat: THREE.ShaderMaterial;
  private width = 1;
  private height = 1;
  /** Samples accumulated so far. */
  count = 0;
  settings: PhotorealSettings = { ...DEFAULT_PHOTOREAL };
  private center = new THREE.Vector3();
  private radius = 100;
  private static readonly KEY_DIR = new THREE.Vector3(150, -200, 300).normalize();
  /** Angular radius of the key light (soft shadow size), radians. */
  private static readonly KEY_SPREAD = 0.1;

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    for (const l of [this.key, this.sky]) {
      l.castShadow = true;
      l.shadow.mapSize.set(2048, 2048);
      l.shadow.bias = -0.0004;
      this.lights.add(l, l.target);
    }
    this.sky.shadow.mapSize.set(1024, 1024);
    this.ground = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.ShadowMaterial({ opacity: 0.5 }));
    this.ground.receiveShadow = true;
    this.ground.position.z = -0.01;
    this.lights.add(this.ground);
    this.lights.visible = false;
    const rt = (type: THREE.TextureDataType, depth: boolean) =>
      new THREE.WebGLRenderTarget(1, 1, { type, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: depth, colorSpace: THREE.LinearSRGBColorSpace });
    this.sampleRT = rt(THREE.HalfFloatType, true);
    this.accum = [rt(THREE.FloatType, false), rt(THREE.FloatType, false)];
    this.blendMat = new THREE.ShaderMaterial({
      uniforms: { tNew: { value: null }, tPrev: { value: null }, weight: { value: 1 } },
      vertexShader: VERT,
      fragmentShader: /* glsl */ `uniform sampler2D tNew; uniform sampler2D tPrev; uniform float weight; varying vec2 vUv;
        void main() { gl_FragColor = mix(texture2D(tPrev, vUv), texture2D(tNew, vUv), weight); }`,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    // Tone-map the lit scene, then composite it over the (not tone-mapped) background colour.
    this.displayMat = new THREE.ShaderMaterial({
      uniforms: { tAccum: { value: null }, background: { value: new THREE.Color() } },
      vertexShader: VERT,
      fragmentShader: /* glsl */ `uniform sampler2D tAccum; uniform vec3 background; varying vec2 vUv;
        void main() {
          vec4 c = texture2D(tAccum, vUv);
          float a = clamp(c.a, 0.0, 1.0);
          gl_FragColor = vec4(a > 1e-5 ? c.rgb / c.a : vec3(0.0), 1.0);
          #include <tonemapping_fragment>
          gl_FragColor.rgb = mix(background, gl_FragColor.rgb, a);
          #include <colorspace_fragment>
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.blend = new FullScreenQuad(this.blendMat);
    this.display = new FullScreenQuad(this.displayMat);
  }

  setSize(w: number, h: number): void {
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.sampleRT.setSize(w, h);
    this.accum[0].setSize(w, h);
    this.accum[1].setSize(w, h);
    this.reset();
  }

  /** World box of everything that casts shadows; sizes the shadow cameras and the ground. */
  setBounds(box: THREE.Box3): void {
    if (box.isEmpty()) box = new THREE.Box3(new THREE.Vector3(-50, -50, 0), new THREE.Vector3(50, 50, 20));
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    this.center.copy(sphere.center);
    this.radius = Math.max(10, sphere.radius);
    this.ground.scale.setScalar(this.radius * 60);
    this.ground.position.x = this.center.x;
    this.ground.position.y = this.center.y;
    this.reset();
  }

  get done(): boolean {
    return this.count >= this.settings.samples;
  }

  reset(): void {
    this.count = 0;
  }

  /** Ground shadow catcher on for studio backgrounds; off over the build plate. */
  get showGround(): boolean {
    return PHOTOREAL_BACKGROUNDS[this.settings.background].ground;
  }

  private aim(light: THREE.DirectionalLight, dir: THREE.Vector3, spread: number): void {
    const r = this.radius * spread;
    light.position.copy(this.center).addScaledVector(dir, this.radius * 4);
    light.target.position.copy(this.center);
    light.target.updateMatrixWorld();
    const cam = light.shadow.camera;
    cam.left = -r;
    cam.right = r;
    cam.top = r;
    cam.bottom = -r;
    cam.near = this.radius * 0.5;
    cam.far = this.radius * 8;
    cam.updateProjectionMatrix();
    light.shadow.normalBias = (2 * r) / light.shadow.mapSize.x * 1.5;
    light.shadow.needsUpdate = true;
  }

  /** Render and accumulate one sample. The caller sets scene visibility (lights on, helpers off). */
  step(scene: THREE.Scene, camera: THREE.PerspectiveCamera | THREE.OrthographicCamera): void {
    const i = this.count + 1;
    // Key light: a point in a small disc around the main direction (soft shadows).
    const kd = ProgressiveRenderer.KEY_DIR.clone();
    const u = new THREE.Vector3(1, 0, 0).cross(kd).normalize();
    const v = kd.clone().cross(u);
    const rr = ProgressiveRenderer.KEY_SPREAD * Math.sqrt(halton(i, 5));
    const ph = 2 * Math.PI * halton(i, 7);
    kd.addScaledVector(u, rr * Math.cos(ph)).addScaledVector(v, rr * Math.sin(ph)).normalize();
    this.aim(this.key, kd, 1.6);
    // Sky light: one cosine-weighted direction per sample.
    const sd = cosineHemisphere(halton(i, 11), halton(i, 13));
    if (sd.z < 0.05) sd.setZ(0.05).normalize();
    this.aim(this.sky, sd, 2.2);
    // Sub-pixel jitter (box filter over the pixel) for anti-aliasing.
    const jx = this.count === 0 ? 0 : halton(i, 2) - 0.5;
    const jy = this.count === 0 ? 0 : halton(i, 3) - 0.5;
    camera.setViewOffset(this.width, this.height, jx, jy, this.width, this.height);
    const bg = scene.background;
    const clear = this.renderer.getClearColor(new THREE.Color());
    const clearAlpha = this.renderer.getClearAlpha();
    scene.background = null;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setRenderTarget(this.sampleRT);
    this.renderer.clear();
    this.renderer.render(scene, camera);
    camera.clearViewOffset();
    scene.background = bg;
    this.renderer.setClearColor(clear, clearAlpha);
    // Running average: prev × (1 − 1/n) + new × 1/n.
    const [read, write] = this.accum;
    this.blendMat.uniforms.tNew!.value = this.sampleRT.texture;
    this.blendMat.uniforms.tPrev!.value = read.texture;
    this.blendMat.uniforms.weight!.value = 1 / i;
    this.renderer.setRenderTarget(write);
    this.blend.render(this.renderer);
    this.renderer.setRenderTarget(null);
    this.accum = [write, read];
    this.count = i;
  }

  /** Draw the accumulated image to the canvas. */
  present(): void {
    this.displayMat.uniforms.tAccum!.value = this.accum[0].texture;
    (this.displayMat.uniforms.background!.value as THREE.Color).set(PHOTOREAL_BACKGROUNDS[this.settings.background].color);
    this.renderer.setRenderTarget(null);
    this.display.render(this.renderer);
  }

  dispose(): void {
    this.sampleRT.dispose();
    this.accum.forEach((t) => t.dispose());
    this.blend.dispose();
    this.display.dispose();
    this.blendMat.dispose();
    this.displayMat.dispose();
    this.ground.geometry.dispose();
    (this.ground.material as THREE.Material).dispose();
    this.key.dispose();
    this.sky.dispose();
  }
}
