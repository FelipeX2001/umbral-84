import { EnemyArchetype } from './types';

export interface EnemyArchetypeStats {
  maxHealth: number;
  patrolSpeed: number;
  chaseSpeed: number;
  searchSpeed: number;
  attackRange: number;
  attackHitRange: number;
  attackDamage: number;
  stunThreshold: number;
  stunDuration: number;
  actorRadius: number;
}

export const PLAYER_BALANCE = {
  maxHealth: 100,
  walkSpeed: 4.25,
  sprintSpeed: 6.1,
  crouchSpeed: 2.25,
  proneSpeed: 1.1,
  focusSpeedMultiplier: 0.78,
  actorRadius: 0.42,
  postureTransitionDuration: 0.25,
  postureMaxHeight: {
    de_pie: 1.4,
    agachado: 0.8,
    acostado: 0.33,
  },
  firstPersonEyeHeight: {
    de_pie: 1.1,
    agachado: 0.6,
    acostado: 0.22,
  },
  maxStamina: 100,
  staminaDrainPerSec: 28,
  staminaRegenWalkPerSec: 15,
  staminaRegenIdlePerSec: 24,
  staminaExhaustedRecovery: 24,
  agitatedBreathIntervalSec: 0.74,
  crouchCameraDrop: 0.48,
} as const;

export const FLASHLIGHT_BALANCE = {
  maxBattery: 100,
  normalDrainPerSec: 1.35,
  focusedDrainPerSec: 9.5,
  emergencyRechargeCap: 12,
  emergencyRechargeRate: 2.2,
  /** Niveles sin pilas para recoger: unos 4 minutos de luz y 20 s apagada para llenarla */
  sinPilasDrainPerSec: 0.42,
  sinPilasFocusedDrainPerSec: 7,
  sinPilasRechargeRate: 5,
  batteryPickupRestore: 45,
  stunRange: 19.5,
  stunHalfAngleRad: Math.PI / 7.5,
  lowBatteryFlickerThreshold: 18,
  checkpointHealAmount: 30,
} as const;

export const BAT_BALANCE = {
  swingDuration: 0.42,
  hitWindowNormalized: 0.48, // Damage applies at midpoint of swing, not on press
  cooldown: 0.88,
  range: 2.65,
  arcDegrees: 100,
  arcHalfCos: Math.cos(((100 / 2) * Math.PI) / 180), // 50 deg half-angle => 100 deg frontal arc
  damageStunned: 55,
  damageUnstunned: 16,
  knockbackStunned: 1.15,
  knockbackUnstunned: 0.42,
} as const;

export const MODEL_SCALES = {
  cat: 1.3,
  wolf: 1.35,
  demon: 1.35,
  bossDemon: 1.85,
  phantom: 1.3,
} as const;

export const CAMERA_BALANCE = {
  distNormal: 4.15,
  distCrouch: 3.65,
  distProne: 3.15,
  distFocus: 3.15,
  heightRatio: 1.25, // Multiplier over cat model height + pitch offset
  heightMin: 1.55,
  pitchHeightScale: 1.75,
  lookHeightRatio: 0.78, // Aim near cat head/shoulders
  crouchDropRatio: 0.28,
  proneDropRatio: 0.54,
  shoulderOffset: 0.48,
  thirdPersonFov: 62,
  thirdPersonNear: 0.1,
  thirdPersonPitchMin: -0.05,
  thirdPersonPitchMax: 0.62,
  firstPersonFov: 75,
  firstPersonNear: 0.05,
  firstPersonPitchMin: (-75 * Math.PI) / 180,
  firstPersonPitchMax: (75 * Math.PI) / 180,
  viewTransitionDuration: 0.3,
} as const;

export const PHANTOM_BALANCE = {
  darkOpacity: 0.14,
  litOpacity: 0.94,
  opacityLerpSpeed: 6.5,
  floatHeight: 0.26,
  floatAmplitude: 0.15,
  floatSpeed: 2.3,
  flashlightRevealRange: 23.0,
  flashlightRevealHalfAngleRad: Math.PI / 4.2,
} as const;

export const ENEMY_ARCHETYPE_BALANCE: Record<EnemyArchetype, EnemyArchetypeStats> = {
  slow_heavy: {
    maxHealth: 100,
    patrolSpeed: 1.5,
    chaseSpeed: 2.85,
    searchSpeed: 1.95,
    attackRange: 1.9,
    attackHitRange: 2.15,
    attackDamage: 24,
    stunThreshold: 0.72,
    stunDuration: 4.8,
    actorRadius: 0.56,
  },
  fast_weak: {
    maxHealth: 55,
    patrolSpeed: 2.35,
    chaseSpeed: 4.45,
    searchSpeed: 2.9,
    attackRange: 1.65,
    attackHitRange: 1.9,
    attackDamage: 15,
    stunThreshold: 0.45,
    stunDuration: 3.6,
    actorRadius: 0.44,
  },
  phantom: {
    maxHealth: 65,
    patrolSpeed: 1.15,
    chaseSpeed: 1.95,
    searchSpeed: 1.45,
    attackRange: 1.75,
    attackHitRange: 2.0,
    attackDamage: 12,
    stunThreshold: 0.65,
    stunDuration: 4.5,
    actorRadius: 0.48,
  },
  boss_portal: {
    maxHealth: 320,
    patrolSpeed: 1.8,
    chaseSpeed: 3.3,
    searchSpeed: 2.2,
    attackRange: 2.4,
    attackHitRange: 2.7,
    attackDamage: 32,
    stunThreshold: 1.25,
    stunDuration: 3.2,
    actorRadius: 0.75,
  },
};

export const ENEMY_AI_BALANCE = {
  alertDuration: 0.8, // Stops, turns head, growls before chasing
  attackWindup: 0.5, // Visible telegraph before hit frame
  attackRecovery: 0.7, // Recovery pause after hit frame
  lightResistanceDuration: 3.0, // Immunity to flashlight stun after recovering
  searchDuration: 4.4, // Investigates last known player position before patrolling
  searchArriveRadius: 1.15,
  stunDecayRate: 0.45,
  visionFovHalfCos: Math.cos((72 * Math.PI) / 180), // 144 deg frontal sight cone
  proximityDetectRadius: 2.15, // Very close bump awareness
  visionRangeFlashlightFocused: 20.0,
  visionRangeFlashlightOn: 15.5,
  visionRangeDarkStanding: 6.8,
  visionRangeDarkCrouched: 3.1,
  visionRangeDarkProne: 1.75,
  hearingRangeSprint: 14.0,
  hearingRangeWalk: 5.0,
  hearingRangeCrouchMove: 1.6,
  hearingRangeProneMove: 0.85,
} as const;

export const ALLY_BALANCE = {
  distractCooldown: 14.0,
  flareDuration: 6.2,
  flareLureRadius: 22.0,
  minSpeed: 2.8,
  maxSpeed: 7.6,
  speedDistanceSlope: 0.95,
  warpDistance: 14.0,
  stuckWarpTime: 1.6,
  warpBehindDistance: 6.8,
  autoDistractEnemyDist: 4.8,
  autoDistractHealthThreshold: 55,
} as const;

export const PACING_BALANCE = {
  silhouetteTriggerZ: -10,
  silhouetteZ: -28,
  silhouetteDuration: 1.9,
  silhouetteStartOffsetX: -7.5,
  silhouetteEndOffsetX: 7.8,

  blackoutTriggerZ: -41,
  blackoutStepInterval: 0.52,
  blackoutRestoreDelay: 10.5,

  silenceTriggerZ: -72,
  silenceDuration: 5.5,
} as const;
