import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { MIN_PIXEL_RATIO } from '../quality';

const HorrorFinishShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uGrainAmount: { value: 0.025 },
    uVignetteDarkness: { value: 0.68 },
    uChromaticAmount: { value: 0.0005 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrainAmount;
    uniform float uVignetteDarkness;
    uniform float uChromaticAmount;

    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float radialDist = length(centered);

      vec3 color;
      if (uChromaticAmount > 0.00001) {
        vec2 offset = centered * (radialDist * uChromaticAmount * 3.2);
        float r = texture2D(tDiffuse, clamp(vUv + offset, 0.001, 0.999)).r;
        float g = texture2D(tDiffuse, vUv).g;
        float b = texture2D(tDiffuse, clamp(vUv - offset, 0.001, 0.999)).b;
        color = vec3(r, g, b);
      } else {
        color = texture2D(tDiffuse, vUv).rgb;
      }

      // Soft horror vignette matching the dark 80s palette
      float vig = smoothstep(0.36, 0.92, radialDist);
      color *= 1.0 - vig * uVignetteDarkness;

      // Subtle animated 35mm film grain (halved in dark zones so shadows stay clean)
      float grain = hash12(vUv * 1024.0 + fract(uTime * 17.3) * 100.0) - 0.5;
      float luma = dot(color, vec3(0.299, 0.587, 0.114));
      float darkGrainScale = mix(0.45, 0.72, smoothstep(0.0, 0.35, luma)) * (1.0 - 0.35 * smoothstep(0.5, 1.0, luma));
      color += grain * uGrainAmount * darkGrainScale;

      gl_FragColor = vec4(max(color, vec3(0.0)), 1.0);
    }
  `,
};

/**
 * Horror post-processing pipeline using EffectComposer + MSAA HalfFloat render target:
 * RenderPass -> Selective UnrealBloomPass -> Combined Grain/Vignette/Chromatic Pass -> OutputPass.
 */
export class HorrorPostProcess {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;

  private renderTarget: THREE.WebGLRenderTarget;
  private composer: EffectComposer;
  private renderPass: RenderPass;
  private bloomPass: UnrealBloomPass;
  private finishPass: ShaderPass;
  private outputPass: OutputPass;

  private enabled = true;
  private samples = 4;
  private bloomResScale = 1.0;
  private width: number;
  private height: number;
  private pixelRatio: number;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    pixelRatio: number,
    samples = 4,
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.pixelRatio = Math.max(MIN_PIXEL_RATIO, pixelRatio);
    this.samples = samples;

    this.renderTarget = this.createRenderTarget(this.width, this.height, this.pixelRatio, this.samples);
    this.composer = new EffectComposer(this.renderer, this.renderTarget);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(this.width, this.height);

    this.renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(this.width, this.height),
      0.30, // subtle selective glow strength
      0.40, // soft radius
      1.15, // above capped fur luminance (<=1.02) so only genuinely luminous materials bloom
    );
    this.finishPass = new ShaderPass(HorrorFinishShader);
    this.outputPass = new OutputPass();

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.finishPass);
    this.composer.addPass(this.outputPass);
  }

  private createRenderTarget(
    width: number,
    height: number,
    pixelRatio: number,
    samples: number,
  ): THREE.WebGLRenderTarget {
    const rtW = Math.max(1, Math.floor(width * pixelRatio));
    const rtH = Math.max(1, Math.floor(height * pixelRatio));
    return new THREE.WebGLRenderTarget(rtW, rtH, {
      type: THREE.HalfFloatType,
      samples,
    });
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  /**
   * Activates the EffectComposer scene render target, invokes `fn`, and always restores
   * the previous render target synchronously in a finally block (matching compileAsync behavior).
   */
  public withSceneRenderTarget<T>(fn: () => T): T {
    const prev = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.renderTarget);
    try {
      return fn();
    } finally {
      this.renderer.setRenderTarget(prev);
    }
  }

  public setQualityMode(samples: number, bloomResScale: number): void {
    const clampedSamples = Math.max(0, Math.min(4, samples));
    const clampedScale = THREE.MathUtils.clamp(bloomResScale, 0.4, 1.0);
    const needsRebuild = clampedSamples !== this.samples;

    this.samples = clampedSamples;
    this.bloomResScale = clampedScale;

    if (needsRebuild) {
      const prevRt = this.renderTarget;
      this.renderTarget = this.createRenderTarget(this.width, this.height, this.pixelRatio, this.samples);
      this.composer.reset(this.renderTarget);
      prevRt.dispose();
    }

    this.applyBloomResolution();
  }

  private applyBloomResolution(): void {
    const bw = Math.max(1, Math.floor(this.width * this.pixelRatio * this.bloomResScale));
    const bh = Math.max(1, Math.floor(this.height * this.pixelRatio * this.bloomResScale));
    this.bloomPass.setSize(bw, bh);
  }

  public setSize(width: number, height: number, pixelRatio: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.pixelRatio = Math.max(MIN_PIXEL_RATIO, pixelRatio);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(this.width, this.height);
    this.applyBloomResolution();
  }

  public render(elapsed: number, dangerLevel: number, reducedMotion: boolean, daylight = false): void {
    const u = this.finishPass.uniforms;
    u.uTime.value = reducedMotion ? 0 : elapsed;
    u.uVignetteDarkness.value = daylight ? 0.22 : 0.68;
    u.uGrainAmount.value = daylight
      ? reducedMotion
        ? 0.006
        : 0.011
      : reducedMotion
        ? 0.012
        : 0.025;
    // Chromatic aberration increases subtly with danger and is forced to 0 under reduced-motion
    u.uChromaticAmount.value = reducedMotion
      ? 0.0
      : (daylight ? 0.00015 : 0.0005) + THREE.MathUtils.clamp(dangerLevel, 0, 1) * 0.0024;

    this.composer.render();
  }

  public warmUp(): void {
    if (!this.enabled) return;
    this.render(0, 0.35, false);
  }

  public dispose(): void {
    this.bloomPass.dispose();
    this.finishPass.dispose();
    this.outputPass.dispose();
    this.renderTarget.dispose();
    this.composer.dispose();
  }
}
