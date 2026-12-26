import * as THREE from 'three';
import {
  animateCatRig,
  CharacterRig,
  resetCharacterRigPose,
  setCharacterRigCastShadow,
} from '../assets/characterLibrary';
import { setBeamMaterialOpacity } from '../assets/fxShaders';
import { RetroSynthAudio } from '../audio/synthAudio';
import { AllyAgent } from '../entities/allyAgent';
import { Level1PoolScene } from '../levels/level1Pool';
import { Level2ForestScene } from '../levels/level2Forest';
import { CinematicShot, easeInOutCubic, easeOutCubic, smoothstep } from './cinematicPlayer';

export type IntroSceneMode = 'pool' | 'underwater' | 'forest';

export interface IntroCinematicContext {
  camera: THREE.PerspectiveCamera;
  audio: RetroSynthAudio;
  level1: Level1PoolScene;
  level2: Level2ForestScene;
  getPlayerRig: () => CharacterRig;
  ally: AllyAgent;
  flashlight: THREE.SpotLight;
  flashlightTarget: THREE.Object3D;
  flashlightBeamCone: THREE.Mesh;
  playerStart: THREE.Vector3;
  getPlayerName: () => string;
  getAllyName: () => string;
  isReducedMotion: () => boolean;
  setSceneMode: (mode: IntroSceneMode) => void;
  computeGameplayChaseCamera: (outPos: THREE.Vector3, outLook: THREE.Vector3) => void;
  setFade: (alpha: number) => void;
  setDanger: (level: number) => void;
}

const _tipWorld = new THREE.Vector3();
const _beamDir = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _camGoalPos = new THREE.Vector3();
const _camGoalLook = new THREE.Vector3();
const _shot6EndCamPos = new THREE.Vector3();
const _shot6EndCamLook = new THREE.Vector3();
const _curLook = new THREE.Vector3();
const _shot6BeamDir = new THREE.Vector3();
const _gameplayBeamDir = new THREE.Vector3();

function aimSharedFlashlight(
  ctx: IntroCinematicContext,
  holderRig: CharacterRig,
  targetWorld: THREE.Vector3,
  intensity: number,
  angle: number,
  beamOpacity: number,
  distance = 28,
  coneScaleX = 1,
  coneScaleY = 1,
  coneScaleZ = 1,
  dirOverride?: THREE.Vector3,
): void {
  holderRig.root.updateMatrixWorld(true);
  if (holderRig.flashlightTip) {
    holderRig.flashlightTip.getWorldPosition(_tipWorld);
  } else {
    _tipWorld.copy(holderRig.root.position);
    _tipWorld.y += holderRig.height * 0.65;
  }

  if (dirOverride) {
    _beamDir.copy(dirOverride).normalize();
  } else {
    _beamDir.subVectors(targetWorld, _tipWorld);
    if (_beamDir.lengthSq() < 0.0001) {
      _beamDir.set(0, 0, -1);
    } else {
      _beamDir.normalize();
    }
  }

  ctx.flashlight.color.setHex(0xdbeafe);
  ctx.flashlight.position.copy(_tipWorld);
  ctx.flashlightTarget.position.copy(_tipWorld).addScaledVector(_beamDir, 12);
  ctx.flashlight.intensity = intensity;
  ctx.flashlight.angle = angle;
  ctx.flashlight.distance = distance;

  ctx.flashlightBeamCone.visible = intensity > 0.5 && beamOpacity > 0.005;
  ctx.flashlightBeamCone.position.copy(_tipWorld);
  ctx.flashlightBeamCone.lookAt(ctx.flashlightTarget.position);
  ctx.flashlightBeamCone.scale.set(coneScaleX, coneScaleY, coneScaleZ);
  setBeamMaterialOpacity(ctx.flashlightBeamCone.material, beamOpacity * 1.9);
}

function turnOffSharedFlashlight(ctx: IntroCinematicContext): void {
  ctx.flashlight.intensity = 0;
  ctx.flashlightBeamCone.visible = false;
}

function animateHorizontalSwim(rig: CharacterRig, t: number, strokeRate: number): void {
  const rest = rig.rest;
  rig.body.position.copy(rest.body.position);
  rig.body.rotation.set(rest.body.rotation.x, rest.body.rotation.y, Math.sin(t * strokeRate) * 0.08);
  // Lift chin slightly so face stays at waterline while swimming horizontally face-down
  rig.head.rotation.set(
    rest.head.rotation.x - 0.62,
    rest.head.rotation.y + Math.sin(t * strokeRate * 0.5) * 0.14,
    rest.head.rotation.z,
  );
  rig.leftArm.rotation.set(
    rest.leftArm.rotation.x - 2.35 + Math.sin(t * strokeRate) * 0.85,
    rest.leftArm.rotation.y,
    rest.leftArm.rotation.z + 0.16,
  );
  rig.rightArm.rotation.set(
    rest.rightArm.rotation.x - 2.35 - Math.sin(t * strokeRate) * 0.85,
    rest.rightArm.rotation.y,
    rest.rightArm.rotation.z - 0.16,
  );
  rig.leftLeg.rotation.set(
    rest.leftLeg.rotation.x + Math.sin(t * strokeRate * 1.6) * 0.44,
    rest.leftLeg.rotation.y,
    rest.leftLeg.rotation.z,
  );
  rig.rightLeg.rotation.set(
    rest.rightLeg.rotation.x - Math.sin(t * strokeRate * 1.6) * 0.44,
    rest.rightLeg.rotation.y,
    rest.rightLeg.rotation.z,
  );
  rig.tail.rotation.set(
    rest.tail.rotation.x - 0.08,
    rest.tail.rotation.y + Math.sin(t * strokeRate * 0.85) * 0.34,
    rest.tail.rotation.z,
  );
}

/**
 * 7-shot (~42 s) intro & lair rescue sequence.
 * Uses only existing lights in Level 1 & Level 2 (never adds/removes lights)
 * and ends on Shot 7 at the exact gameplay chase camera for a seamless handoff.
 */
export function createIntroShots(): CinematicShot<IntroCinematicContext>[] {
  let lairElapsed = 0;

  return [
    // =========================================================================
    // SHOT 1: LA PISCINA (0–8 s)
    // =========================================================================
    {
      id: 'pool_swim',
      phaseLabel: 'La Piscina · Valdeluna, 1984',
      duration: 8.0,
      onEnter: (ctx) => {
        ctx.setSceneMode('pool');
        ctx.audio.setUnderwaterFilter(false);
        ctx.audio.setMode('pool');
        ctx.level1.reset();
        ctx.level1.setCastVisible(true);
        ctx.level1.hideDemonInAbyss(-2.18, -1.6);
        ctx.level1.setDemonGlow(0);
        turnOffSharedFlashlight(ctx);
        ctx.setFade(0);
        ctx.setDanger(0.05);

        ctx.level1.swimContainer.rotation.order = 'YXZ';
        ctx.level1.swimContainer.rotation.set(Math.PI * 0.47, Math.PI, 0);
      },
      cues: [
        {
          at: 1.8,
          run: (ctx) => ctx.audio.playWaterSplash(false),
        },
        {
          at: 5.4,
          run: (ctx) => ctx.audio.playWaterSplash(false),
        },
      ],
      subtitles: [
        {
          start: 0.6,
          end: 3.4,
          get: () => ({
            speaker: 'Valdeluna, 1984',
            text: 'Piscina municipal. Última hora de la noche.',
            tone: 'system',
          }),
        },
        {
          start: 4.1,
          end: 7.4,
          get: (ctx) => ({
            speaker: ctx.getPlayerName(),
            text: 'Una vuelta más y me voy.',
            tone: 'normal',
          }),
        },
      ],
      onUpdate: (ctx, t, dt, globalTime) => {
        const p = t / 8.0;
        ctx.level1.updateWater(globalTime, 0.72);
        ctx.level1.updateSpores(dt, globalTime, 0);
        ctx.level1.setAllLamps(7.5, 2.6);
        ctx.level1.setUnderwaterLight(5.5);
        ctx.level1.setEmergencyLight(0.18, 0.2);

        const swimZ = THREE.MathUtils.lerp(4.4, 0.6, easeInOutCubic(p));
        const swimX = Math.sin(t * 0.9) * 0.22;
        ctx.level1.swimContainer.rotation.order = 'YXZ';
        ctx.level1.swimContainer.rotation.set(Math.PI * 0.47, Math.PI, 0);
        ctx.level1.swimContainer.position.set(
          swimX,
          ctx.level1.waterSurfaceY - 0.14 + Math.sin(t * 3.6) * 0.03,
          swimZ,
        );
        animateHorizontalSwim(ctx.level1.protagonist, t, 4.4);

        // Wide establishing orbital sweep closing softly onto the swimmer
        const orbitAngle = THREE.MathUtils.lerp(0.62, 0.98, easeInOutCubic(p));
        const radius = THREE.MathUtils.lerp(11.4, 7.6, easeInOutCubic(p));
        const camY = THREE.MathUtils.lerp(4.6, 2.55, easeInOutCubic(p));
        ctx.camera.position.set(
          Math.sin(orbitAngle) * radius,
          camY,
          swimZ + Math.cos(orbitAngle) * radius * 0.72,
        );
        ctx.camera.lookAt(swimX, -0.1, swimZ - 0.6);
      },
    },

    // =========================================================================
    // SHOT 2: EL APAGÓN (8–15 s)
    // =========================================================================
    {
      id: 'pool_blackout',
      phaseLabel: 'El Apagón',
      duration: 7.0,
      onEnter: (ctx) => {
        ctx.setSceneMode('pool');
        ctx.setFade(0);
        ctx.setDanger(0.32);
      },
      cues: [
        { at: 0.55, run: (ctx) => ctx.audio.playPolePowerDown() },
        { at: 1.85, run: (ctx) => ctx.audio.playPolePowerDown() },
        { at: 3.15, run: (ctx) => ctx.audio.playPolePowerDown() },
        { at: 4.0, run: (ctx) => ctx.audio.playFlickerBuzz(0.8) },
        { at: 4.85, run: (ctx) => ctx.audio.playPolePowerDown() },
      ],
      subtitles: [
        {
          start: 2.3,
          end: 6.1,
          get: (ctx) => ({
            speaker: ctx.getPlayerName(),
            text: '¿Hay alguien ahí?',
            tone: 'normal',
          }),
        },
      ],
      onUpdate: (ctx, t, dt, globalTime) => {
        const p = t / 7.0;
        ctx.level1.updateWater(globalTime, THREE.MathUtils.lerp(0.75, 1.15, p));
        ctx.level1.updateSpores(dt, globalTime, smoothstep(2.2, 6.8, t) * 0.45);

        // Shut off 4 lamps one by one approaching protagonist (0 -> 1 -> 2 -> 3)
        const offTimes = [0.55, 1.85, 3.15, 4.85];
        for (let i = 0; i < 4; i++) {
          if (t < offTimes[i] - 0.35) {
            ctx.level1.setLampState(i, 7.2, 2.5);
          } else if (t < offTimes[i]) {
            const flick = Math.sin(globalTime * 46 + i * 3) > -0.1 ? 5.0 : 0.3;
            ctx.level1.setLampState(i, flick, flick > 1 ? 1.9 : 0.12);
          } else {
            ctx.level1.setLampState(i, 0, 0.04);
          }
        }

        // Water & pool floor darken into pitch-black abyss; shack red light ignites
        const darkAmount = smoothstep(0.9, 6.2, t);
        ctx.level1.setWaterDarkness(darkAmount);
        ctx.level1.setUnderwaterLight(Math.max(0.18, 5.5 * (1 - darkAmount)));
        const redOn = smoothstep(2.1, 3.4, t);
        const redPulse = redOn * (4.4 + Math.sin(globalTime * 6.5) * 1.6);
        ctx.level1.setEmergencyLight(0.18 + redPulse, 0.2 + redOn * 3.1);
        ctx.setDanger(THREE.MathUtils.lerp(0.24, 0.58, p));

        // Protagonist stops swimming, turns upright treading water, looks around, raises tail
        const uprightT = easeOutCubic(Math.min(1, t / 1.45));
        const treadY = ctx.level1.getTreadWaterY();
        ctx.level1.swimContainer.rotation.order = 'YXZ';
        ctx.level1.swimContainer.rotation.set(
          THREE.MathUtils.lerp(Math.PI * 0.47, 0, uprightT),
          Math.PI + Math.sin(t * 0.75) * 0.22 * uprightT,
          0,
        );
        ctx.level1.swimContainer.position.set(
          0,
          THREE.MathUtils.lerp(ctx.level1.waterSurfaceY - 0.14, treadY, uprightT) +
            Math.sin(globalTime * 3.8) * 0.04,
          0.6,
        );

        const rig = ctx.level1.protagonist;
        const rest = rig.rest;
        rig.body.rotation.set(rest.body.rotation.x + 0.05, rest.body.rotation.y, 0);
        rig.head.rotation.set(
          rest.head.rotation.x - 0.05,
          rest.head.rotation.y + Math.sin(t * 2.15) * 0.72 * uprightT,
          rest.head.rotation.z,
        );
        rig.leftArm.rotation.set(
          rest.leftArm.rotation.x - 0.45 + Math.sin(globalTime * 5.2) * 0.26,
          rest.leftArm.rotation.y,
          rest.leftArm.rotation.z + 0.22,
        );
        rig.rightArm.rotation.set(
          rest.rightArm.rotation.x - 0.45 - Math.sin(globalTime * 5.2) * 0.26,
          rest.rightArm.rotation.y,
          rest.rightArm.rotation.z - 0.22,
        );
        rig.leftLeg.rotation.set(rest.leftLeg.rotation.x + Math.sin(globalTime * 5.6) * 0.28, 0, 0);
        rig.rightLeg.rotation.set(rest.rightLeg.rotation.x - Math.sin(globalTime * 5.6) * 0.28, 0, 0);
        // Raised alarmed tail
        rig.tail.rotation.set(
          rest.tail.rotation.x + 0.58 * uprightT,
          rest.tail.rotation.y + Math.sin(globalTime * 12) * 0.08,
          rest.tail.rotation.z,
        );

        // Keep demon safely hidden below y = -0.9; once water is black, hide pool floor & stand demon upright
        if (darkAmount >= 0.96) {
          ctx.level1.setPoolFloorVisible(false);
          ctx.level1.positionDemonUprightSubmerged(-3.45, -1.25);
        } else {
          ctx.level1.setPoolFloorVisible(true);
          ctx.level1.hideDemonInAbyss(-2.18, -1.6);
        }
        ctx.level1.setDemonGlow(0);

        // Slow push-in across darkening pool
        ctx.camera.position.set(
          THREE.MathUtils.lerp(6.4, 4.1, easeInOutCubic(p)),
          THREE.MathUtils.lerp(2.5, 1.55, easeInOutCubic(p)),
          THREE.MathUtils.lerp(5.2, 4.3, easeInOutCubic(p)),
        );
        ctx.camera.lookAt(0, 0.18, 0.35);
      },
    },

    // =========================================================================
    // SHOT 3: BAJO EL AGUA (15–19 s)
    // =========================================================================
    {
      id: 'pool_underwater',
      phaseLabel: 'Bajo el agua',
      duration: 4.0,
      onEnter: (ctx) => {
        ctx.setSceneMode('underwater');
        ctx.audio.setUnderwaterFilter(true);
        ctx.level1.setAllLamps(0, 0.04);
        ctx.level1.setWaterDarkness(1.0);
        ctx.level1.setPoolFloorVisible(false);
        ctx.level1.setUnderwaterLight(1.15);
        ctx.level1.setEmergencyLight(4.8, 3.2);
        ctx.level1.positionDemonUprightSubmerged(-3.45, -1.25);
        ctx.level1.setDemonGlow(0);
        ctx.setDanger(0.75);
      },
      cues: [
        {
          at: 1.35,
          run: (ctx) => ctx.audio.playDistantGrowl(),
        },
      ],
      onUpdate: (ctx, t, dt, globalTime) => {
        const p = t / 4.0;
        ctx.level1.updateWater(globalTime, 1.25);
        ctx.level1.updateSpores(dt, globalTime, 0.35);

        // Protagonist treading water above, kicking paws visible from underneath
        const treadY = ctx.level1.getTreadWaterY();
        ctx.level1.swimContainer.rotation.set(0, Math.PI, 0);
        ctx.level1.swimContainer.position.set(0, treadY + Math.sin(globalTime * 4.2) * 0.04, 0.6);

        const rig = ctx.level1.protagonist;
        const rest = rig.rest;
        rig.leftLeg.rotation.x = rest.leftLeg.rotation.x + Math.sin(globalTime * 6.8) * 0.42;
        rig.rightLeg.rotation.x = rest.rightLeg.rotation.x - Math.sin(globalTime * 6.8) * 0.42;
        rig.leftArm.rotation.x = rest.leftArm.rotation.x - 0.4 + Math.sin(globalTime * 5.5) * 0.28;
        rig.rightArm.rotation.x = rest.rightArm.rotation.x - 0.4 - Math.sin(globalTime * 5.5) * 0.28;

        // Demon stands upright facing +Z in the black abyss (max Y stays strictly below -0.9)
        const demonY = THREE.MathUtils.lerp(-3.45, -3.36, easeInOutCubic(p));
        ctx.level1.positionDemonUprightSubmerged(demonY, -1.25);
        const eyeGlow = smoothstep(0.95, 3.2, t) * 4.4;
        ctx.level1.setDemonGlow(eyeGlow);

        // Underwater camera looks up at silhouetted paws, then tilts down to meet the upright demon's eyes
        ctx.camera.position.set(
          THREE.MathUtils.lerp(1.45, 0.55, easeInOutCubic(p)),
          THREE.MathUtils.lerp(-1.58, -1.32, easeInOutCubic(p)),
          THREE.MathUtils.lerp(2.45, 2.05, easeInOutCubic(p)),
        );
        const lookTilt = smoothstep(1.35, 3.35, t);
        _curLook.set(
          0,
          THREE.MathUtils.lerp(-0.22, -1.48, lookTilt),
          THREE.MathUtils.lerp(0.55, -1.25, lookTilt),
        );
        ctx.camera.lookAt(_curLook);
      },
    },

    // =========================================================================
    // SHOT 4: LA CRIATURA (19–25 s) — ONLY shot with camera shake
    // =========================================================================
    {
      id: 'pool_creature',
      phaseLabel: 'La Criatura',
      duration: 6.0,
      onEnter: (ctx) => {
        ctx.setSceneMode('pool');
        ctx.audio.setUnderwaterFilter(false);
        ctx.level1.setAllLamps(0, 0.04);
        ctx.level1.setWaterDarkness(1.0);
        ctx.level1.setPoolFloorVisible(false);
        ctx.level1.setUnderwaterLight(0.15);
        ctx.level1.positionDemonUprightSubmerged(-3.36, -1.25);
        ctx.level1.setDemonGlow(4.2);
        ctx.setDanger(1.0);
      },
      cues: [
        {
          at: 0.05,
          run: (ctx) => {
            ctx.audio.playWaterSplash(true);
            ctx.audio.playMonsterGrowl();
          },
        },
        {
          at: 2.75,
          run: (ctx) => {
            ctx.audio.playWaterSplash(true);
          },
        },
      ],
      subtitles: [
        {
          start: 0.45,
          end: 2.75,
          get: (ctx) => ({
            speaker: ctx.getPlayerName(),
            text: '¡La escalera... no llego!',
            tone: 'warning',
          }),
        },
      ],
      onUpdate: (ctx, t, dt, globalTime) => {
        const churn = t < 3.6 ? 2.3 : THREE.MathUtils.lerp(2.3, 0.3, smoothstep(3.6, 5.8, t));
        ctx.level1.updateWater(globalTime, churn);
        ctx.level1.updateSpores(dt, globalTime, 0.72);
        ctx.level1.setEmergencyLight(5.8 + Math.sin(globalTime * 13) * 2.2, 3.6);

        const ladder = ctx.level1.ladderWorldPos;
        const swimYaw = Math.atan2(ladder.x - 0, ladder.z - 0.6);
        const rig = ctx.level1.protagonist;
        const pRest = rig.rest;
        const demon = ctx.level1.creature;
        const cRest = demon.rest;

        if (t < 2.75) {
          // Demon surges upright directly from its Shot 3 position (0, -3.36, -1.25)
          const u = t / 2.75;
          const rise = easeOutCubic(Math.min(1, u * 1.15));

          const px = THREE.MathUtils.lerp(0.0, 2.95, easeOutCubic(u));
          const pz = THREE.MathUtils.lerp(0.6, 1.92, easeOutCubic(u));
          ctx.level1.swimContainer.rotation.order = 'YXZ';
          ctx.level1.swimContainer.rotation.set(Math.PI * 0.44, swimYaw, 0);
          ctx.level1.swimContainer.position.set(px, ctx.level1.waterSurfaceY - 0.14, pz);
          animateHorizontalSwim(rig, globalTime, 7.6);

          const dx = THREE.MathUtils.lerp(0.0, 2.15, easeInOutCubic(u));
          const dz = THREE.MathUtils.lerp(-1.25, 1.28, easeInOutCubic(u));
          const dy = THREE.MathUtils.lerp(-3.36, -0.25, rise);
          demon.root.position.set(dx, dy, dz);
          const chaseYaw = Math.atan2(px - dx, pz - dz);
          demon.root.rotation.set(
            THREE.MathUtils.lerp(0, 0.06, rise),
            THREE.MathUtils.lerp(0, chaseYaw, easeInOutCubic(u)),
            0,
          );
          demon.jaw.rotation.x = cRest.jaw.rotation.x + 0.68 * rise;
          demon.leftArm.rotation.x = cRest.leftArm.rotation.x - 1.45 * rise;
          demon.rightArm.rotation.x = cRest.rightArm.rotation.x - 1.45 * rise;
        } else if (t < 4.35) {
          // Pulled straight down into the black pool before reaching the ladder
          const drag = easeInOutCubic((t - 2.75) / 1.6);
          const px = THREE.MathUtils.lerp(2.95, 2.65, drag);
          const pz = THREE.MathUtils.lerp(1.92, 1.7, drag);
          ctx.level1.swimContainer.rotation.order = 'YXZ';
          ctx.level1.swimContainer.rotation.set(
            THREE.MathUtils.lerp(Math.PI * 0.44, 0, drag),
            swimYaw,
            0,
          );
          ctx.level1.swimContainer.position.set(
            px,
            THREE.MathUtils.lerp(ctx.level1.waterSurfaceY - 0.14, -3.1, drag),
            pz,
          );
          rig.leftArm.rotation.x = pRest.leftArm.rotation.x - 2.25;
          rig.rightArm.rotation.x = pRest.rightArm.rotation.x - 2.15;

          demon.root.position.set(
            THREE.MathUtils.lerp(2.15, 2.55, drag),
            THREE.MathUtils.lerp(-0.25, -3.25, drag),
            THREE.MathUtils.lerp(1.28, 1.62, drag),
          );
          demon.jaw.rotation.x = cRest.jaw.rotation.x + 0.55;
        } else {
          // Water closes & calms over the empty dark pool
          ctx.level1.swimContainer.position.y = -3.4;
          demon.root.position.y = -3.6;
          ctx.level1.setDemonGlow(0);
          ctx.setDanger(THREE.MathUtils.lerp(1.0, 0.3, smoothstep(4.35, 5.9, t)));
        }

        // Camera shake ONLY in Shot 4 (disabled under prefers-reduced-motion)
        const shakeAmt =
          !ctx.isReducedMotion() && t < 4.2 ? (1 - t / 4.2) * 0.1 : 0;
        const sx = Math.sin(globalTime * 47) * shakeAmt;
        const sy = Math.cos(globalTime * 53) * shakeAmt * 0.8;

        const pCam = easeInOutCubic(Math.min(1, t / 5.4));
        ctx.camera.position.set(
          THREE.MathUtils.lerp(5.8, 4.6, pCam) + sx,
          THREE.MathUtils.lerp(1.85, 2.2, pCam) + sy,
          THREE.MathUtils.lerp(5.8, 4.7, pCam),
        );
        ctx.camera.lookAt(
          THREE.MathUtils.lerp(1.6, 2.5, pCam),
          THREE.MathUtils.lerp(0.15, -0.35, pCam),
          THREE.MathUtils.lerp(0.8, 1.75, pCam),
        );

        // Fade to black at end of Shot 4
        ctx.setFade(smoothstep(4.65, 5.9, t));
      },
    },

    // =========================================================================
    // SHOT 5: LA GUARIDA (25–34 s) — Level 2 start arches, roots, companion approaches
    // =========================================================================
    {
      id: 'lair_wake',
      phaseLabel: 'La Guarida · Dimensión Oscura',
      duration: 9.0,
      onEnter: (ctx) => {
        lairElapsed = 0;
        ctx.setSceneMode('forest');
        ctx.audio.setUnderwaterFilter(false);
        ctx.audio.setMode('forest');
        ctx.setDanger(0.28);

        // Show roots pinning protagonist at exact playerStart
        ctx.level2.setLairRootsState(true, 0, 0);

        const playerRig = ctx.getPlayerRig();
        resetCharacterRigPose(playerRig);
        setCharacterRigCastShadow(playerRig, true);
        if (playerRig.flashlightPivot) playerRig.flashlightPivot.visible = false;
        if (playerRig.flashlightLensMat) playerRig.flashlightLensMat.emissiveIntensity = 0;
        playerRig.root.position.set(
          ctx.playerStart.x,
          ctx.playerStart.y - 0.24,
          ctx.playerStart.z,
        );
        playerRig.root.rotation.set(0, Math.PI, 0);

        // Companion approaches down the foggy -Z trail carrying the flashlight
        resetCharacterRigPose(ctx.ally.rig);
        ctx.ally.setFlashlightVisible(true, 3.4);
        const startAx = ctx.playerStart.x - 1.65;
        const startAz = ctx.playerStart.z - 10.2;
        ctx.ally.rig.root.position.set(
          startAx,
          ctx.level2.world.floorHeightAt(startAx, startAz),
          startAz,
        );
        ctx.ally.rig.root.rotation.set(0, 0.15, 0);
      },
      cues: [
        {
          at: 2.5,
          run: (ctx) => ctx.audio.playDistantGrowl(),
        },
        {
          at: 5.5,
          run: (ctx) => ctx.audio.playWalkieCue(),
        },
      ],
      subtitles: [
        {
          start: 1.5,
          end: 4.3,
          get: () => ({
            speaker: 'Dimensión Oscura',
            text: 'Raíces frías. Ceniza suspendida en el aire.',
            tone: 'system',
          }),
        },
        {
          start: 5.6,
          end: 8.7,
          get: (ctx) => ({
            speaker: ctx.getAllyName(),
            text: `¡${ctx.getPlayerName()}! ¡Aguanta, ya te encontré!`,
            tone: 'ally',
          }),
        },
      ],
      onUpdate: (ctx, t, dt, globalTime) => {
        lairElapsed += dt;
        const p = t / 9.0;

        // Fade in from black
        ctx.setFade(1 - smoothstep(0, 1.35, t));

        // Spores only (no enemies, pacing, hints, or battery drain)
        ctx.level2.updateSporesOnly(dt, globalTime, ctx.playerStart);

        // Protagonist pinned in roots, waking up & turning toward incoming light
        const playerRig = ctx.getPlayerRig();
        const pRest = playerRig.rest;
        const wake = smoothstep(0.9, 3.6, t);
        playerRig.root.position.set(
          ctx.playerStart.x,
          ctx.playerStart.y - 0.24,
          ctx.playerStart.z,
        );
        playerRig.root.rotation.set(0, Math.PI, 0);
        playerRig.body.rotation.set(
          pRest.body.rotation.x - 0.24 + wake * 0.1,
          pRest.body.rotation.y,
          Math.sin(t * 2.2) * 0.04,
        );
        playerRig.head.rotation.set(
          pRest.head.rotation.x + (1 - wake) * 0.35 - 0.08,
          pRest.head.rotation.y + Math.sin(t * 1.4) * 0.18,
          0,
        );
        playerRig.leftArm.rotation.set(
          pRest.leftArm.rotation.x - 0.55 + Math.sin(t * 3.1) * 0.12,
          0,
          pRest.leftArm.rotation.z + 0.3,
        );
        playerRig.rightArm.rotation.set(
          pRest.rightArm.rotation.x - 0.55 - Math.sin(t * 3.1) * 0.12,
          0,
          pRest.rightArm.rotation.z - 0.3,
        );
        playerRig.leftLeg.rotation.x = pRest.leftLeg.rotation.x - 0.52;
        playerRig.rightLeg.rotation.x = pRest.rightLeg.rotation.x - 0.45;
        playerRig.tail.rotation.x = pRest.tail.rotation.x + 0.18;

        // Companion walks in from foggy -Z trail carrying the flashlight
        const walkProgress = easeInOutCubic(smoothstep(1.2, 8.2, t));
        const ax = THREE.MathUtils.lerp(ctx.playerStart.x - 1.65, ctx.playerStart.x - 0.9, walkProgress);
        const az = THREE.MathUtils.lerp(ctx.playerStart.z - 10.2, ctx.playerStart.z - 2.35, walkProgress);
        const ay = ctx.level2.world.floorHeightAt(ax, az);
        ctx.ally.rig.root.position.set(ax, ay, az);
        ctx.ally.rig.root.rotation.set(
          0,
          Math.atan2(ctx.playerStart.x - ax, ctx.playerStart.z - az),
          0,
        );

        const moving = t > 1.2 && t < 8.1 ? 0.72 : 0;
        animateCatRig(ctx.ally.rig, {
          dt,
          elapsed: lairElapsed,
          animPhase: lairElapsed * (moving > 0 ? 7.2 : 1.8),
          moveMag: moving,
          isSprinting: false,
          postura: 'de_pie',
          dangerLevel: 0.35,
          holdingFlashlight: true,
          flashlightOn: true,
          flashlightFocused: false,
          aimTwistYaw: 0,
          aimPitch: 0.08,
        });

        // Aim the game's shared SpotLight from companion's flashlight, sweeping mist then locking on protagonist
        const sweepX = (1 - smoothstep(4.5, 7.6, t)) * Math.sin(t * 1.9) * 2.8;
        _targetPos.set(
          ctx.playerStart.x + sweepX,
          ctx.playerStart.y + 0.55,
          ctx.playerStart.z,
        );
        aimSharedFlashlight(ctx, ctx.ally.rig, _targetPos, 18, 0.48, 0.085);

        // Camera starts low behind lair arches looking toward approaching beam, then drifts to two-shot
        ctx.camera.position.set(
          THREE.MathUtils.lerp(ctx.playerStart.x + 1.9, ctx.playerStart.x + 2.55, easeInOutCubic(p)),
          THREE.MathUtils.lerp(ctx.playerStart.y + 1.05, ctx.playerStart.y + 1.55, easeInOutCubic(p)),
          THREE.MathUtils.lerp(ctx.playerStart.z + 2.8, ctx.playerStart.z + 1.9, easeInOutCubic(p)),
        );
        ctx.camera.lookAt(
          THREE.MathUtils.lerp(ctx.playerStart.x - 0.6, ctx.playerStart.x - 0.25, easeInOutCubic(p)),
          ctx.playerStart.y + 0.65,
          THREE.MathUtils.lerp(ctx.playerStart.z - 4.2, ctx.playerStart.z - 0.9, easeInOutCubic(p)),
        );
      },
    },

    // =========================================================================
    // SHOT 6: EL RESCATE (34–41 s) — Beam shrinks roots, stand up, handoff flashlight, close roar
    // =========================================================================
    {
      id: 'lair_rescue',
      phaseLabel: 'El Rescate',
      duration: 7.0,
      onEnter: (ctx) => {
        ctx.setFade(0);
        ctx.setDanger(0.25);
      },
      cues: [
        {
          at: 0.15,
          run: (ctx) => {
            ctx.audio.playFlashlightClick(true);
            ctx.audio.playMonsterStun();
          },
        },
        {
          at: 3.85,
          run: (ctx) => {
            ctx.audio.playFlashlightClick(true);
          },
        },
        {
          at: 5.3,
          run: (ctx) => {
            ctx.audio.playMonsterGrowl();
          },
        },
      ],
      subtitles: [
        {
          start: 3.55,
          end: 6.85,
          get: (ctx) => ({
            speaker: ctx.getAllyName(),
            text: 'Esta luz los paraliza. No la sueltes.',
            tone: 'ally',
          }),
        },
      ],
      onUpdate: (ctx, t, dt, globalTime) => {
        lairElapsed += dt;
        ctx.level2.updateSporesOnly(dt, globalTime, ctx.playerStart);

        const playerRig = ctx.getPlayerRig();
        const handedOver = t >= 3.85;

        // 1. Roots retract under companion's intense beam (0..2.35s)
        const retractP = easeInOutCubic(Math.min(1, t / 2.35));
        const rootsVisible = retractP < 0.99;
        const beamReact = t < 2.35 ? 1 - retractP * 0.4 : 0;
        ctx.level2.setLairRootsState(rootsVisible, retractP, beamReact);

        // 2. Protagonist rises cleanly to standing at exact playerStart (1.7..3.4s)
        const standT = easeOutCubic(smoothstep(1.65, 3.35, t));
        playerRig.root.position.set(
          ctx.playerStart.x,
          THREE.MathUtils.lerp(ctx.playerStart.y - 0.24, ctx.playerStart.y, standT),
          ctx.playerStart.z,
        );
        // Face companion slightly during handoff, then turn down -Z trail (Math.PI)
        const faceTrailT = easeInOutCubic(smoothstep(4.5, 6.2, t));
        const playerYaw = THREE.MathUtils.lerp(Math.PI + 0.28, Math.PI, faceTrailT);
        playerRig.root.rotation.set(0, playerYaw, 0);

        // 3. Companion steps closer to help up (2.2..3.9s), then moves to exact ally.resetNear spot (4.4..6.8s)
        const resetAx = ctx.playerStart.x - 1.7;
        const resetAz = ctx.playerStart.z + 1.2;
        let ax: number;
        let az: number;
        let allyMoving = 0;
        if (t < 3.9) {
          const stepIn = easeInOutCubic(smoothstep(2.0, 3.6, t));
          ax = THREE.MathUtils.lerp(ctx.playerStart.x - 0.9, ctx.playerStart.x - 0.78, stepIn);
          az = THREE.MathUtils.lerp(ctx.playerStart.z - 2.35, ctx.playerStart.z - 1.25, stepIn);
          allyMoving = t > 2.0 && t < 3.55 ? 0.45 : 0;
        } else {
          const toSpot = easeInOutCubic(smoothstep(4.3, 6.75, t));
          ax = THREE.MathUtils.lerp(ctx.playerStart.x - 0.78, resetAx, toSpot);
          az = THREE.MathUtils.lerp(ctx.playerStart.z - 1.25, resetAz, toSpot);
          allyMoving = t > 4.3 && t < 6.7 ? 0.58 : 0;
        }
        ctx.ally.rig.root.position.set(ax, ctx.level2.world.floorHeightAt(ax, az), az);
        const yawToPlayer = Math.atan2(ctx.playerStart.x - ax, ctx.playerStart.z - az);
        const allyLookTrail = easeInOutCubic(smoothstep(4.9, 6.5, t));
        ctx.ally.rig.root.rotation.set(
          0,
          THREE.MathUtils.lerp(yawToPlayer, Math.PI, allyLookTrail),
          0,
        );

        // 4. Flashlight ownership transfer (same SpotLight moves from ally -> player)
        if (!handedOver) {
          if (playerRig.flashlightPivot) playerRig.flashlightPivot.visible = false;
          if (playerRig.flashlightLensMat) playerRig.flashlightLensMat.emissiveIntensity = 0;
          ctx.ally.setFlashlightVisible(true, 3.8);
          setCharacterRigCastShadow(playerRig, true);
        } else {
          ctx.ally.setFlashlightVisible(false, 0);
          if (playerRig.flashlightPivot) playerRig.flashlightPivot.visible = true;
          if (playerRig.flashlightLensMat) playerRig.flashlightLensMat.emissiveIntensity = 3.2;
          setCharacterRigCastShadow(playerRig, false);
        }

        // Animate both cats
        const danger = t > 5.3 ? 0.65 : 0.25;
        ctx.setDanger(danger);

        if (standT < 0.95) {
          const pRest = playerRig.rest;
          playerRig.body.rotation.set(
            pRest.body.rotation.x - 0.14 * (1 - standT),
            pRest.body.rotation.y,
            0,
          );
          playerRig.head.rotation.set(pRest.head.rotation.x, pRest.head.rotation.y, 0);
          playerRig.leftArm.rotation.set(pRest.leftArm.rotation.x - 0.4 * (1 - standT), 0, 0);
          playerRig.rightArm.rotation.set(pRest.rightArm.rotation.x - 0.4 * (1 - standT), 0, 0);
          playerRig.leftLeg.rotation.set(pRest.leftLeg.rotation.x - 0.45 * (1 - standT), 0, 0);
          playerRig.rightLeg.rotation.set(pRest.rightLeg.rotation.x - 0.4 * (1 - standT), 0, 0);
          playerRig.tail.rotation.set(pRest.tail.rotation.x + 0.15, 0, 0);
        } else {
          animateCatRig(playerRig, {
            dt,
            elapsed: lairElapsed,
            animPhase: lairElapsed * 1.8,
            moveMag: 0,
            isSprinting: false,
            postura: 'de_pie',
            dangerLevel: danger,
            holdingFlashlight: handedOver,
            flashlightOn: handedOver,
            flashlightFocused: false,
            aimTwistYaw: 0,
            aimPitch: 0.12,
          });
        }

        animateCatRig(ctx.ally.rig, {
          dt,
          elapsed: lairElapsed,
          animPhase: lairElapsed * (allyMoving > 0 ? 6.8 : 1.8),
          moveMag: allyMoving,
          isSprinting: false,
          postura: 'de_pie',
          dangerLevel: danger,
          holdingFlashlight: !handedOver,
          flashlightOn: !handedOver,
          flashlightFocused: t < 2.35,
          aimTwistYaw: 0,
          aimPitch: t < 2.35 ? 0.24 : 0.08,
        });

        // Shared SpotLight placement
        if (!handedOver) {
          _targetPos.set(ctx.playerStart.x, ctx.playerStart.y + 0.35, ctx.playerStart.z);
          const focused = t < 2.4;
          aimSharedFlashlight(
            ctx,
            ctx.ally.rig,
            _targetPos,
            focused ? 32 : 16,
            focused ? 0.28 : 0.5,
            focused ? 0.16 : 0.08,
          );
        } else {
          _targetPos.set(ctx.playerStart.x, ctx.playerStart.y + 1.0, ctx.playerStart.z - 14);
          aimSharedFlashlight(ctx, playerRig, _targetPos, 17, 0.56, 0.06);
        }

        // Camera swings from two-shot around behind protagonist's right shoulder looking down -Z trail
        const camP = easeInOutCubic(t / 7.0);
        ctx.camera.position.set(
          THREE.MathUtils.lerp(ctx.playerStart.x + 2.55, ctx.playerStart.x + 0.95, camP),
          THREE.MathUtils.lerp(ctx.playerStart.y + 1.55, ctx.playerStart.y + 2.1, camP),
          THREE.MathUtils.lerp(ctx.playerStart.z + 1.9, ctx.playerStart.z + 4.35, camP),
        );
        _curLook.set(
          THREE.MathUtils.lerp(ctx.playerStart.x - 0.25, ctx.playerStart.x, camP),
          THREE.MathUtils.lerp(ctx.playerStart.y + 0.65, ctx.playerStart.y + 1.05, camP),
          THREE.MathUtils.lerp(ctx.playerStart.z - 0.9, ctx.playerStart.z - 3.6, camP),
        );
        ctx.camera.lookAt(_curLook);
      },
    },

    // =========================================================================
    // SHOT 7: EMPALME (41–42 s) — Seamless glide to exact gameplay chase camera
    // =========================================================================
    {
      id: 'handoff_blend',
      phaseLabel: 'Bosque Invertido',
      duration: 1.0,
      onEnter: (ctx) => {
        ctx.setFade(0);
        ctx.setDanger(0.2);
        ctx.level2.setLairRootsState(false, 1, 0);

        // Lock exact gameplay start transforms so no cut/pop happens when Shot 7 completes
        const playerRig = ctx.getPlayerRig();
        playerRig.root.position.copy(ctx.playerStart);
        playerRig.root.rotation.set(0, Math.PI, 0);
        if (playerRig.flashlightPivot) playerRig.flashlightPivot.visible = true;
        if (playerRig.flashlightLensMat) playerRig.flashlightLensMat.emissiveIntensity = 3.2;
        setCharacterRigCastShadow(playerRig, false);

        ctx.ally.resetNear(ctx.playerStart, ctx.level2.world, true);

        _shot6EndCamPos.copy(ctx.camera.position);
        _shot6EndCamLook.copy(_curLook);
      },
      onUpdate: (ctx, t, dt, globalTime) => {
        lairElapsed += dt;
        const p = easeInOutCubic(Math.min(1, t / 1.0));
        ctx.level2.updateSporesOnly(dt, globalTime, ctx.playerStart);

        const playerRig = ctx.getPlayerRig();
        const aimPitch = THREE.MathUtils.lerp(0.12, 0.24, p);
        animateCatRig(playerRig, {
          dt,
          elapsed: lairElapsed,
          animPhase: lairElapsed * 1.8,
          moveMag: 0,
          isSprinting: false,
          postura: 'de_pie',
          dangerLevel: 0.18,
          holdingFlashlight: true,
          flashlightOn: true,
          flashlightFocused: false,
          aimTwistYaw: 0,
          aimPitch,
        });
        animateCatRig(ctx.ally.rig, {
          dt,
          elapsed: lairElapsed,
          animPhase: lairElapsed * 1.8,
          moveMag: 0,
          isSprinting: false,
          postura: 'de_pie',
          dangerLevel: 0.18,
          holdingFlashlight: false,
          flashlightOn: false,
          flashlightFocused: false,
        });

        // Smoothly transition flashlight from Shot 6 values to exact gameplay frame-1 values
        playerRig.root.updateMatrixWorld(true);
        if (playerRig.flashlightTip) {
          playerRig.flashlightTip.getWorldPosition(_tipWorld);
        } else {
          _tipWorld.copy(playerRig.root.position);
          _tipWorld.y += playerRig.height * 0.65;
        }
        _targetPos.set(ctx.playerStart.x, ctx.playerStart.y + 1.0, ctx.playerStart.z - 14);
        _shot6BeamDir.subVectors(_targetPos, _tipWorld).normalize();
        _gameplayBeamDir
          .set(0, -Math.sin(0.24) * 0.42 - 0.04, -1)
          .normalize();
        _beamDir.lerpVectors(_shot6BeamDir, _gameplayBeamDir, p).normalize();

        const blendIntensity = THREE.MathUtils.lerp(17, 22, p);
        const blendAngle = THREE.MathUtils.lerp(0.56, Math.PI / 5.1, p);
        const blendDistance = THREE.MathUtils.lerp(28, 26, p);
        const blendConeXY = THREE.MathUtils.lerp(1.0, 1.05, p);
        const blendConeZ = THREE.MathUtils.lerp(1.0, 0.95, p);
        if (playerRig.flashlightLensMat) {
          playerRig.flashlightLensMat.emissiveIntensity = THREE.MathUtils.lerp(3.2, 2.0, p);
        }
        aimSharedFlashlight(
          ctx,
          playerRig,
          _targetPos,
          blendIntensity,
          blendAngle,
          0.06,
          blendDistance,
          blendConeXY,
          blendConeXY,
          blendConeZ,
          _beamDir,
        );

        // Blend smoothly to the exact gameplay chase camera
        ctx.computeGameplayChaseCamera(_camGoalPos, _camGoalLook);
        ctx.camera.position.lerpVectors(_shot6EndCamPos, _camGoalPos, p);
        _curLook.lerpVectors(_shot6EndCamLook, _camGoalLook, p);
        ctx.camera.lookAt(_curLook);
      },
    },
  ];
}
