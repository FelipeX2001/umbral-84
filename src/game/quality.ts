import { QualityLevel } from './types';

export interface QualityPreset {
  /** Maximum total rendered pixels (width * height * pixelRatio^2). */
  readonly maxTotalPixels: number;
  /** Maximum pixelRatio before total-pixel capping and adaptive scaling. */
  readonly maxPixelRatio: number;
  /** Whether the post-processing pipeline (bloom + finish pass) is enabled. */
  readonly enablePost: boolean;
  /** MSAA sample count for the post-processing HalfFloat render target. */
  readonly msaaSamples: number;
  /** Bloom internal resolution multiplier (relative to composer render target). */
  readonly bloomScale: number;
  /** Ambient particle density scale. */
  readonly particleScale: number;
  /** Whether the moon directional light casts shadows. */
  readonly moonShadow: boolean;
  /** Shadow map width/height for the moon directional light. */
  readonly moonShadowSize: number;
  /** Whether the player flashlight spotlight casts shadows. */
  readonly flashShadow: boolean;
  /** Whether the character-select spotlight casts shadows. */
  readonly selectShadow: boolean;
  /** Maximum solid-prop/tree draw distance in El Otro Lado (meters). */
  readonly drawDistance: number;
  /** Distance at which trees swap from near mesh to _lejos LOD (meters). */
  readonly lodSwitchDist: number;
  /** Maximum distance at which instanced forest props/trees cast shadows (meters). */
  readonly shadowCastDist: number;
  /** Maximum number of monsters synced/drawn simultaneously in multiplayer. */
  readonly maxMonsters: number;
}

/** Adaptive extra resolution scale steps (ordered from sharpest to fastest). */
export const RESOLUTION_SCALE_STEPS: readonly number[] = [1, 0.92, 0.84, 0.76];

/** Minimum pixelRatio allowed for renderer and post-processing targets. */
export const MIN_PIXEL_RATIO = 0.4;

/** Adaptive resolution timing & FPS thresholds. */
export const ADAPTIVE_RES = {
  downFpsThreshold: 27,
  downHoldSeconds: 3,
  upFpsThreshold: 50,
  upHoldSeconds: 12,
  changeCooldownSeconds: 5,
  upscaleBlockAfterDropSeconds: 60,
  tierDownFpsThreshold: 25,
  tierDownHoldSeconds: 4,
  sceneSettleSeconds: 3,
} as const;

export const QUALITY_TABLE_DESKTOP: Readonly<Record<QualityLevel, QualityPreset>> = {
  low: {
    maxTotalPixels: 2_200_000,
    maxPixelRatio: 1,
    enablePost: false,
    msaaSamples: 2,
    bloomScale: 0.55,
    particleScale: 0.35,
    moonShadow: false,
    moonShadowSize: 1024,
    flashShadow: false,
    selectShadow: false,
    drawDistance: 38,
    lodSwitchDist: 28,
    shadowCastDist: 28,
    maxMonsters: Number.POSITIVE_INFINITY,
  },
  medium: {
    maxTotalPixels: 2_200_000,
    maxPixelRatio: 1.35,
    enablePost: true,
    msaaSamples: 2,
    bloomScale: 0.55,
    particleScale: 0.68,
    moonShadow: true,
    moonShadowSize: 1024,
    flashShadow: true,
    selectShadow: true,
    drawDistance: 50,
    lodSwitchDist: 28,
    shadowCastDist: 28,
    maxMonsters: Number.POSITIVE_INFINITY,
  },
  high: {
    maxTotalPixels: 3_700_000,
    maxPixelRatio: 2,
    enablePost: true,
    msaaSamples: 4,
    bloomScale: 1.0,
    particleScale: 1.0,
    moonShadow: true,
    moonShadowSize: 2048,
    flashShadow: true,
    selectShadow: true,
    drawDistance: 65,
    lodSwitchDist: 28,
    shadowCastDist: 28,
    maxMonsters: Number.POSITIVE_INFINITY,
  },
};

export const QUALITY_TABLE_TOUCH: Readonly<Record<QualityLevel, QualityPreset>> = {
  low: {
    maxTotalPixels: 1_500_000,
    maxPixelRatio: 1,
    enablePost: false,
    msaaSamples: 2,
    bloomScale: 0.55,
    particleScale: 0.35,
    moonShadow: false,
    moonShadowSize: 1024,
    flashShadow: false,
    selectShadow: false,
    drawDistance: 38,
    lodSwitchDist: 28,
    shadowCastDist: 28,
    maxMonsters: 6,
  },
  medium: {
    maxTotalPixels: 1_500_000,
    maxPixelRatio: 1.35,
    enablePost: true,
    msaaSamples: 2,
    bloomScale: 0.55,
    particleScale: 0.68,
    moonShadow: true,
    moonShadowSize: 1024,
    flashShadow: false,
    selectShadow: true,
    drawDistance: 50,
    lodSwitchDist: 28,
    shadowCastDist: 28,
    maxMonsters: 6,
  },
  high: {
    maxTotalPixels: 1_500_000,
    maxPixelRatio: 2,
    enablePost: true,
    msaaSamples: 4,
    bloomScale: 1.0,
    particleScale: 1.0,
    moonShadow: true,
    moonShadowSize: 1024,
    flashShadow: true,
    selectShadow: true,
    drawDistance: 65,
    lodSwitchDist: 28,
    shadowCastDist: 28,
    maxMonsters: 6,
  },
};

/** Returns a direct reference to the static preset (zero allocation). */
export function getQualityPreset(quality: QualityLevel, isTouchDevice: boolean): QualityPreset {
  return isTouchDevice ? QUALITY_TABLE_TOUCH[quality] : QUALITY_TABLE_DESKTOP[quality];
}

/**
 * Computes effective renderer/post-process pixelRatio applying:
 * 1) preset maxPixelRatio,
 * 2) total pixel cap (width * height * pixelRatio^2 <= maxTotalPixels),
 * 3) adaptive extra scale multiplier,
 * clamped from MIN_PIXEL_RATIO (0.6). Returns 1 on software WebGL.
 */
export function computeEffectivePixelRatio(
  width: number,
  height: number,
  deviceDpr: number,
  preset: QualityPreset,
  extraScale: number,
  isSoftwareGl: boolean,
): number {
  if (isSoftwareGl) return 1;
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const safeDpr = Math.max(1, deviceDpr || 1);
  let basePr = Math.min(safeDpr, preset.maxPixelRatio);
  const area = safeW * safeH;
  if (area * basePr * basePr > preset.maxTotalPixels) {
    basePr = Math.sqrt(preset.maxTotalPixels / area);
  }
  return Math.max(MIN_PIXEL_RATIO, basePr * extraScale);
}
