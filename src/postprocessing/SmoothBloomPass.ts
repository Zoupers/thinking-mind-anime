import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';

const FULLSCREEN_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * 13-tap Jimenez (CoD:AW) overlapping filter + C1 soft-knee threshold.
 * Applying the soft-knee threshold per tap before the 5 overlapping 2x2 boxes
 * eliminates sub-pixel Moire beading ("pulsing bloom balls") on thin lines.
 */
const PREFILTER_DOWNSAMPLE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uTexelSize;
  uniform float uThreshold;
  uniform float uKnee;

  varying vec2 vUv;

  vec3 prefilter(vec3 c) {
    vec3 safe = max(c, vec3(0.0));
    float lum = dot(safe, vec3(0.2126, 0.7152, 0.0722));
    float soft = clamp(lum - uThreshold + uKnee, 0.0, 2.0 * uKnee);
    soft = (soft * soft) / (4.0 * uKnee + 1e-5);
    float contrib = max(soft, lum - uThreshold) / max(lum, 1e-5);
    return safe * contrib;
  }

  vec3 tap(vec2 offset) {
    return prefilter(texture2D(tDiffuse, vUv + offset * uTexelSize).rgb);
  }

  void main() {
    vec3 a = tap(vec2(-2.0,  2.0));
    vec3 b = tap(vec2( 0.0,  2.0));
    vec3 c = tap(vec2( 2.0,  2.0));

    vec3 d = tap(vec2(-2.0,  0.0));
    vec3 e = tap(vec2( 0.0,  0.0));
    vec3 f = tap(vec2( 2.0,  0.0));

    vec3 g = tap(vec2(-2.0, -2.0));
    vec3 h = tap(vec2( 0.0, -2.0));
    vec3 i = tap(vec2( 2.0, -2.0));

    vec3 j = tap(vec2(-1.0,  1.0));
    vec3 k = tap(vec2( 1.0,  1.0));
    vec3 l = tap(vec2(-1.0, -1.0));
    vec3 m = tap(vec2( 1.0, -1.0));

    vec3 outCol = e * 0.125;
    outCol += (a + c + g + i) * 0.03125;
    outCol += (b + d + f + h) * 0.0625;
    outCol += (j + k + l + m) * 0.125;

    gl_FragColor = vec4(outCol, 1.0);
  }
`;

const DOWNSAMPLE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uTexelSize;

  varying vec2 vUv;

  vec3 tap(vec2 offset) {
    return texture2D(tDiffuse, vUv + offset * uTexelSize).rgb;
  }

  void main() {
    vec3 a = tap(vec2(-2.0,  2.0));
    vec3 b = tap(vec2( 0.0,  2.0));
    vec3 c = tap(vec2( 2.0,  2.0));

    vec3 d = tap(vec2(-2.0,  0.0));
    vec3 e = tap(vec2( 0.0,  0.0));
    vec3 f = tap(vec2( 2.0,  0.0));

    vec3 g = tap(vec2(-2.0, -2.0));
    vec3 h = tap(vec2( 0.0, -2.0));
    vec3 i = tap(vec2( 2.0, -2.0));

    vec3 j = tap(vec2(-1.0,  1.0));
    vec3 k = tap(vec2( 1.0,  1.0));
    vec3 l = tap(vec2(-1.0, -1.0));
    vec3 m = tap(vec2( 1.0, -1.0));

    vec3 outCol = e * 0.125;
    outCol += (a + c + g + i) * 0.03125;
    outCol += (b + d + f + h) * 0.0625;
    outCol += (j + k + l + m) * 0.125;

    gl_FragColor = vec4(outCol, 1.0);
  }
`;

/**
 * 9-tap 3x3 tent filter for silky isotropic upsampling without grid/box artifacts.
 */
const TENT_UPSAMPLE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uTexelSize;
  uniform float uFilterRadius;
  uniform float uWeight;

  varying vec2 vUv;

  void main() {
    vec2 d = uTexelSize * uFilterRadius;

    vec3 s = vec3(0.0);
    s += texture2D(tDiffuse, vUv + vec2(-d.x,  d.y)).rgb * 1.0;
    s += texture2D(tDiffuse, vUv + vec2( 0.0,  d.y)).rgb * 2.0;
    s += texture2D(tDiffuse, vUv + vec2( d.x,  d.y)).rgb * 1.0;

    s += texture2D(tDiffuse, vUv + vec2(-d.x,  0.0)).rgb * 2.0;
    s += texture2D(tDiffuse, vUv).rgb                    * 4.0;
    s += texture2D(tDiffuse, vUv + vec2( d.x,  0.0)).rgb * 2.0;

    s += texture2D(tDiffuse, vUv + vec2(-d.x, -d.y)).rgb * 1.0;
    s += texture2D(tDiffuse, vUv + vec2( 0.0, -d.y)).rgb * 2.0;
    s += texture2D(tDiffuse, vUv + vec2( d.x, -d.y)).rgb * 1.0;

    vec3 bloom = (s / 16.0) * uWeight;
    float alpha = clamp(max(bloom.r, max(bloom.g, bloom.b)), 0.0, 1.0);
    gl_FragColor = vec4(bloom, alpha);
  }
`;

/**
 * Anti-aliased physically-based mipmap bloom pass (13-tap Jimenez downsample +
 * 9-tap tent upsample + C1 soft-knee prefilter).
 *
 * Eliminates the classic UnrealBloomPass subsampling Moire ("glowing balls"
 * pulsing along thin shallow-angle ribbons) while using less VRAM and fewer passes.
 */
export class SmoothBloomPass extends Pass {
  public strength: number;
  public radius: number;
  public threshold: number;

  private readonly nMips = 6;
  private mips: THREE.WebGLRenderTarget[] = [];

  private prefilterMat: THREE.ShaderMaterial;
  private downsampleMat: THREE.ShaderMaterial;
  private upsampleMat: THREE.ShaderMaterial;
  private copyMat: THREE.MeshBasicMaterial;
  private fsQuad: FullScreenQuad;

  private oldClearColor = new THREE.Color();
  private oldClearAlpha = 1;
  private clearColor = new THREE.Color(0, 0, 0);

  constructor(
    resolution: THREE.Vector2,
    strength = 0.58,
    radius = 0.52,
    threshold = 0.38
  ) {
    super();
    this.strength = strength;
    this.radius = radius;
    this.threshold = threshold;
    this.needsSwap = false;

    let w = Math.max(2, Math.round(resolution.x / 2));
    let h = Math.max(2, Math.round(resolution.y / 2));
    for (let i = 0; i < this.nMips; i++) {
      const rt = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        wrapS: THREE.ClampToEdgeWrapping,
        wrapT: THREE.ClampToEdgeWrapping,
        depthBuffer: false,
        stencilBuffer: false,
      });
      rt.texture.name = `SmoothBloomPass.mip${i}`;
      rt.texture.generateMipmaps = false;
      this.mips.push(rt);
      w = Math.max(2, Math.round(w / 2));
      h = Math.max(2, Math.round(h / 2));
    }

    this.prefilterMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / Math.max(1, resolution.x), 1 / Math.max(1, resolution.y)) },
        uThreshold: { value: threshold },
        uKnee: { value: Math.max(threshold * 0.5, 0.12) },
      },
      vertexShader: FULLSCREEN_VERTEX_SHADER,
      fragmentShader: PREFILTER_DOWNSAMPLE_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
    });

    this.downsampleMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uTexelSize: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: FULLSCREEN_VERTEX_SHADER,
      fragmentShader: DOWNSAMPLE_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
    });

    this.upsampleMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uTexelSize: { value: new THREE.Vector2(1, 1) },
        uFilterRadius: { value: 1.0 },
        uWeight: { value: 0.65 },
      },
      vertexShader: FULLSCREEN_VERTEX_SHADER,
      fragmentShader: TENT_UPSAMPLE_FRAGMENT_SHADER,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendEquationAlpha: THREE.AddEquation,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneFactor,
    });

    this.copyMat = new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false });
    this.fsQuad = new FullScreenQuad(this.prefilterMat);
  }

  public override setSize(width: number, height: number): void {
    let w = Math.max(2, Math.round(width / 2));
    let h = Math.max(2, Math.round(height / 2));
    for (let i = 0; i < this.nMips; i++) {
      this.mips[i].setSize(w, h);
      w = Math.max(2, Math.round(w / 2));
      h = Math.max(2, Math.round(h / 2));
    }
  }

  public override render(
    renderer: THREE.WebGLRenderer,
    _writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
    _deltaTime: number,
    maskActive: boolean
  ): void {
    if (this.strength <= 0.0005) {
      if (this.renderToScreen) {
        this.fsQuad.material = this.copyMat;
        this.copyMat.map = readBuffer.texture;
        renderer.setRenderTarget(null);
        this.fsQuad.render(renderer);
      }
      return;
    }

    renderer.getClearColor(this.oldClearColor);
    this.oldClearAlpha = renderer.getClearAlpha();
    const oldAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setClearColor(this.clearColor, 0);

    if (maskActive) renderer.state.buffers.stencil.setTest(false);

    if (this.renderToScreen) {
      this.fsQuad.material = this.copyMat;
      this.copyMat.map = readBuffer.texture;
      renderer.setRenderTarget(null);
      renderer.clear();
      this.fsQuad.render(renderer);
    }

    // 1. Prefilter + 13-tap anti-aliased downsample: readBuffer -> mip[0]
    this.prefilterMat.uniforms.tDiffuse.value = readBuffer.texture;
    (this.prefilterMat.uniforms.uTexelSize.value as THREE.Vector2).set(
      1 / Math.max(1, readBuffer.width),
      1 / Math.max(1, readBuffer.height)
    );
    this.prefilterMat.uniforms.uThreshold.value = this.threshold;
    this.prefilterMat.uniforms.uKnee.value = Math.max(this.threshold * 0.5, 0.12);

    this.fsQuad.material = this.prefilterMat;
    renderer.setRenderTarget(this.mips[0]);
    renderer.clear();
    this.fsQuad.render(renderer);

    // 2. Progressive 13-tap anti-aliased downsample: mip[i-1] -> mip[i]
    this.fsQuad.material = this.downsampleMat;
    for (let i = 1; i < this.nMips; i++) {
      const src = this.mips[i - 1];
      const dst = this.mips[i];
      this.downsampleMat.uniforms.tDiffuse.value = src.texture;
      (this.downsampleMat.uniforms.uTexelSize.value as THREE.Vector2).set(
        1 / Math.max(1, src.width),
        1 / Math.max(1, src.height)
      );
      renderer.setRenderTarget(dst);
      renderer.clear();
      this.fsQuad.render(renderer);
    }

    // 3. Progressive 9-tap tent upsample (additive in-place): mip[i] -> mip[i-1]
    const scatterWeight = THREE.MathUtils.clamp(0.42 + this.radius * 0.44, 0.12, 0.92);
    const tentRadius = 0.72 + this.radius * 0.56;

    this.fsQuad.material = this.upsampleMat;
    this.upsampleMat.uniforms.uFilterRadius.value = tentRadius;
    this.upsampleMat.uniforms.uWeight.value = scatterWeight;

    for (let i = this.nMips - 1; i >= 1; i--) {
      const src = this.mips[i];
      const dst = this.mips[i - 1];
      this.upsampleMat.uniforms.tDiffuse.value = src.texture;
      (this.upsampleMat.uniforms.uTexelSize.value as THREE.Vector2).set(
        1 / Math.max(1, src.width),
        1 / Math.max(1, src.height)
      );
      renderer.setRenderTarget(dst);
      this.fsQuad.render(renderer);
    }

    // 4. Final 9-tap tent upsample additively blended onto readBuffer (or screen)
    const mip0 = this.mips[0];
    this.upsampleMat.uniforms.tDiffuse.value = mip0.texture;
    (this.upsampleMat.uniforms.uTexelSize.value as THREE.Vector2).set(
      1 / Math.max(1, mip0.width),
      1 / Math.max(1, mip0.height)
    );
    this.upsampleMat.uniforms.uFilterRadius.value = 0.85;
    // Calibrated so default bloomStrength (0.58) with soft-knee prefilter feels lush & balanced
    this.upsampleMat.uniforms.uWeight.value = this.strength * 0.82;

    if (maskActive) renderer.state.buffers.stencil.setTest(true);
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    this.fsQuad.render(renderer);

    renderer.setClearColor(this.oldClearColor, this.oldClearAlpha);
    renderer.autoClear = oldAutoClear;
  }

  public override dispose(): void {
    for (let i = 0; i < this.mips.length; i++) {
      this.mips[i].dispose();
    }
    this.prefilterMat.dispose();
    this.downsampleMat.dispose();
    this.upsampleMat.dispose();
    this.copyMat.dispose();
    this.fsQuad.dispose();
  }
}
