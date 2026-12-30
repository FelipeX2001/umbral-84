import * as THREE from 'three';
import {
  animateCatRig,
  CharacterRig,
} from '../assets/characterLibrary';
import { RetroSynthAudio } from '../audio/synthAudio';
import { CatModelId } from '../characters';
import { IntroCatActor, Level1PoolScene } from '../levels/level1Pool';
import { CinematicShot, easeInOutCubic, easeOutCubic, smoothstep } from './cinematicPlayer';

export type IntroSceneMode = 'pool' | 'pool_day' | 'underwater' | 'underwater_day';

export interface IntroCastConfig {
  catIds: CatModelId[];
  capturedCatId: CatModelId;
  customNames?: Partial<Record<CatModelId, string>>;
}

export interface IntroCinematicContext {
  camera: THREE.PerspectiveCamera;
  audio: RetroSynthAudio;
  level1: Level1PoolScene;
  getPlayerRig: () => CharacterRig;
  flashlight: THREE.SpotLight;
  flashlightTarget: THREE.Object3D;
  flashlightBeamCone: THREE.Mesh;
  getPlayerName: () => string;
  getIntroCastConfig: () => IntroCastConfig;
  isReducedMotion: () => boolean;
  setSceneMode: (mode: IntroSceneMode) => void;
  setFade: (alpha: number) => void;
  setDanger: (level: number) => void;
}

const _curLook = new THREE.Vector3();

// Edge positions around the concrete pool border for up to 4 surviving companions (2-5 total cats)
const EDGE_SPOTS: { x: number; z: number; faceYaw: number }[] = [
  { x: 6.2, z: 0.75, faceYaw: -Math.PI * 0.5 }, // East edge (diver / ally)
  { x: -6.2, z: 1.6, faceYaw: Math.PI * 0.5 }, // West edge (floatie rider)
  { x: 3.1, z: 9.2, faceYaw: Math.PI }, // South-east edge (4th cat)
  { x: -2.9, z: 9.2, faceYaw: Math.PI }, // South-west edge (5th cat)
];

function turnOffSharedFlashlight(ctx: IntroCinematicContext): void {
  ctx.flashlight.intensity = 0;
  ctx.flashlightBeamCone.visible = false;
}

function animateHorizontalSwim(rig: CharacterRig, t: number, strokeRate: number): void {
  const rest = rig.rest;
  rig.body.position.copy(rest.body.position);
  rig.body.rotation.set(rest.body.rotation.x, rest.body.rotation.y, Math.sin(t * strokeRate) * 0.08);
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

function animateTreadWater(
  rig: CharacterRig,
  t: number,
  kickRate: number,
  headYaw = 0,
  alarmedTail = 0,
): void {
  const rest = rig.rest;
  rig.body.position.copy(rest.body.position);
  rig.body.rotation.set(rest.body.rotation.x + 0.04, rest.body.rotation.y, 0);
  rig.head.rotation.set(rest.head.rotation.x - 0.06, rest.head.rotation.y + headYaw, rest.head.rotation.z);
  rig.leftArm.rotation.set(
    rest.leftArm.rotation.x - 0.45 + Math.sin(t * kickRate) * 0.28,
    rest.leftArm.rotation.y,
    rest.leftArm.rotation.z + 0.24,
  );
  rig.rightArm.rotation.set(
    rest.rightArm.rotation.x - 0.45 - Math.sin(t * kickRate) * 0.28,
    rest.rightArm.rotation.y,
    rest.rightArm.rotation.z - 0.24,
  );
  rig.leftLeg.rotation.set(
    rest.leftLeg.rotation.x + Math.sin(t * (kickRate * 1.15)) * 0.38,
    rest.leftLeg.rotation.y,
    rest.leftLeg.rotation.z,
  );
  rig.rightLeg.rotation.set(
    rest.rightLeg.rotation.x - Math.sin(t * (kickRate * 1.15)) * 0.38,
    rest.rightLeg.rotation.y,
    rest.rightLeg.rotation.z,
  );
  rig.tail.rotation.set(
    rest.tail.rotation.x + 0.1 + alarmedTail * 0.48,
    rest.tail.rotation.y + Math.sin(t * (alarmedTail > 0.2 ? 10 : 3.2)) * 0.12,
    rest.tail.rotation.z,
  );
}

function animateFloatieRide(rig: CharacterRig, t: number, headYaw = 0): void {
  const rest = rig.rest;
  rig.body.position.copy(rest.body.position);
  rig.body.rotation.set(rest.body.rotation.x - 0.14, rest.body.rotation.y, Math.sin(t * 2.1) * 0.05);
  rig.head.rotation.set(rest.head.rotation.x - 0.05, rest.head.rotation.y + headYaw, rest.head.rotation.z);
  rig.leftArm.rotation.set(rest.leftArm.rotation.x - 0.32, rest.leftArm.rotation.y, rest.leftArm.rotation.z + 0.42);
  rig.rightArm.rotation.set(rest.rightArm.rotation.x - 0.32, rest.rightArm.rotation.y, rest.rightArm.rotation.z - 0.42);
  rig.leftLeg.rotation.set(rest.leftLeg.rotation.x - 0.72 + Math.sin(t * 5.2) * 0.24, 0, 0);
  rig.rightLeg.rotation.set(rest.rightLeg.rotation.x - 0.72 - Math.sin(t * 5.2) * 0.24, 0, 0);
  rig.tail.rotation.set(rest.tail.rotation.x + 0.22, Math.sin(t * 3.1) * 0.22, 0);
}

function animateJumpPose(rig: CharacterRig, arch = 0): void {
  const rest = rig.rest;
  rig.body.position.copy(rest.body.position);
  rig.body.rotation.set(rest.body.rotation.x + 0.22 + arch * 0.35, rest.body.rotation.y, 0);
  rig.head.rotation.set(rest.head.rotation.x - 0.25, rest.head.rotation.y, 0);
  rig.leftArm.rotation.set(rest.leftArm.rotation.x - 2.4, rest.leftArm.rotation.y, rest.leftArm.rotation.z + 0.12);
  rig.rightArm.rotation.set(rest.rightArm.rotation.x - 2.4, rest.rightArm.rotation.y, rest.rightArm.rotation.z - 0.12);
  rig.leftLeg.rotation.set(rest.leftLeg.rotation.x + 0.35, 0, 0);
  rig.rightLeg.rotation.set(rest.rightLeg.rotation.x + 0.35, 0, 0);
  rig.tail.rotation.set(rest.tail.rotation.x - 0.15, 0, 0);
}

function getCompanionStartPos(index: number): { x: number; z: number } {
  if (index === 0) return { x: 2.1, z: -1.1 }; // Diver lands and swims here
  if (index === 1) return { x: -2.25, z: 0.25 }; // Floatie rider
  if (index === 2) return { x: 2.4, z: 2.65 }; // Extra swimmer 1
  return { x: -2.1, z: -2.55 }; // Extra swimmer 2
}

/**
 * 8-shot (~48 s) intro & lair rescue sequence:
 * - Shots 1–5 (31 s): Daytime summer pool with 2–5 cats playing Marco Polo, silence, underwater reveal,
 *   daylight demon grab, and companions jumping into the black hole after the capturado.
 * - Shots 6–8 (17 s): Nighttime dark-dimension lair wake-up, ally rescue, and seamless chase-camera handoff.
 */
function createIntroShots(): CinematicShot<IntroCinematicContext>[] {

  const getCast = (ctx: IntroCinematicContext): {
    captured: IntroCatActor;
    companions: IntroCatActor[];
  } => {
    const captured = ctx.level1.getCapturedActor();
    const companions = ctx.level1.getCompanionActors();
    return { captured, companions };
  };

  return [
    // =========================================================================
    // SHOT 1: JUGANDO (0–9 s) — Summer afternoon sun, cicadas, 80s radio, Marco Polo
    // =========================================================================
    {
      id: 'pool_day_playing',
      phaseLabel: 'Valdeluna · Verano de 1984',
      duration: 9.0,
      onEnter: (ctx) => {
        const castCfg = ctx.getIntroCastConfig();
        ctx.level1.setIntroCast(castCfg.catIds, castCfg.capturedCatId, castCfg.customNames);
        ctx.level1.reset();
        ctx.setSceneMode('pool_day');
        ctx.level1.setCastVisible(true);
        ctx.level1.setDemonVisible(false);
        ctx.level1.setPoolFloorVisible(true);
        ctx.level1.setWaterDarkness(0);
        ctx.level1.setAbyssStain(0, 0);
        ctx.level1.resetSummerProps();
        ctx.level1.setRadioLed(0.85);
        ctx.level1.playDemonClip('bajo_agua', 0, true);
        ctx.level1.positionDemonSubmerged(-1.25, 0, 0.55);
        ctx.level1.setDemonGlow(0, 0);
        turnOffSharedFlashlight(ctx);

        ctx.audio.setUnderwaterFilter(false);
        ctx.audio.setMode('pool_day');
        ctx.audio.setCicadasActive(true, false);
        ctx.audio.setRadioMusicState('happy');

        ctx.setFade(0);
        ctx.setDanger(0);
      },
      cues: [
        {
          at: 2.55,
          run: (ctx) => ctx.audio.playWaterSplash(false),
        },
        {
          at: 3.75,
          run: (ctx) => {
            const { captured } = getCast(ctx);
            ctx.audio.playCatMeow(captured.catId, 'maullido');
          },
        },
        {
          at: 5.55,
          run: (ctx) => {
            const { companions } = getCast(ctx);
            if (companions[0]) ctx.audio.playCatMeow(companions[0].catId, 'maullido');
            ctx.audio.playWaterSplash(false);
          },
        },
        {
          at: 6.1,
          run: (ctx) => {
            const { companions } = getCast(ctx);
            if (companions[1]) ctx.audio.playCatMeow(companions[1].catId, 'maullido');
          },
        },
      ],
      subtitles: [
        {
          start: 0.45,
          end: 3.15,
          get: () => ({
            speaker: 'Verano de 1984',
            text: 'Valdeluna, verano de 1984',
            tone: 'system',
          }),
        },
        {
          start: 3.65,
          end: 5.25,
          get: (ctx) => ({
            speaker: getCast(ctx).captured.name,
            text: '¡Marco!',
            tone: 'normal',
          }),
        },
        {
          start: 5.45,
          end: 7.95,
          get: (ctx) => {
            const { companions } = getCast(ctx);
            const names =
              companions.length > 1
                ? `${companions[0].name} y ${companions[1].name}`
                : companions[0]?.name ?? 'Compañero';
            return {
              speaker: names,
              text: '¡Polo!',
              tone: 'ally',
            };
          },
        },
      ],
      onUpdate: (ctx, t, dt, globalTime) => {
        const p = t / 9.0;
        const waterY = ctx.level1.waterSurfaceY;
        ctx.level1.updateWater(globalTime, 0.78);
        ctx.level1.updateSpores(dt, globalTime, 0);
        ctx.level1.updateDemon(dt);
        // Keep demon strictly below water surface before Shot 4
        ctx.level1.positionDemonSubmerged(-1.25, 0, 0.55);
        ctx.level1.setDemonGlow(0, 0);

        const { captured, companions } = getCast(ctx);

        // 1. Capturado swims playfully toward center-south, calling "¡Marco!"
        const capZ = THREE.MathUtils.lerp(2.7, 0.45, easeInOutCubic(Math.min(1, t / 7.5)));
        const capX = Math.sin(t * 0.75) * 0.45;
        if (t < 3.4) {
          captured.container.rotation.order = 'YXZ';
          captured.container.rotation.set(Math.PI * 0.45, Math.PI + Math.cos(t * 0.75) * 0.2, 0);
          captured.container.position.set(capX, waterY - 0.19 + Math.sin(globalTime * 3.8) * 0.03, capZ);
          animateHorizontalSwim(captured.rig, globalTime, 4.6);
        } else {
          const up = easeOutCubic(Math.min(1, (t - 3.4) / 0.85));
          captured.container.rotation.order = 'YXZ';
          captured.container.rotation.set(
            THREE.MathUtils.lerp(Math.PI * 0.45, 0, up),
            Math.PI + Math.sin(t * 1.1) * 0.35,
            0,
          );
          captured.container.position.set(
            capX,
            THREE.MathUtils.lerp(waterY - 0.19, ctx.level1.getTreadWaterY(captured.rig), up) +
              Math.sin(globalTime * 3.8) * 0.035,
            capZ,
          );
          animateTreadWater(captured.rig, globalTime, 4.8, Math.sin(t * 2.2) * 0.42, 0);
        }

        // 2. Companion 0 dives off the diving board (0..2.6s) then swims joyfully
        const diver = companions[0];
        if (diver) {
          diver.container.rotation.order = 'YXZ';
          if (t < 1.35) {
            // Walk/run to tip of diving board (plank top y = 0.465, z = -9.1 -> -7.05)
            const runP = easeInOutCubic(t / 1.35);
            const dz = THREE.MathUtils.lerp(-9.1, -7.05, runP);
            diver.container.position.set(0, 0.465, dz);
            diver.container.rotation.set(0, 0, 0);
            animateCatRig(diver.rig, {
              dt,
              elapsed: globalTime,
              animPhase: globalTime * 9.5,
              moveMag: 0.85,
              isSprinting: false,
              postura: 'de_pie',
              dangerLevel: 0,
              holdingFlashlight: false,
              flashlightOn: false,
              flashlightFocused: false,
            });
          } else if (t < 2.58) {
            // Clean parabolic dive into the sunlit water
            const u = (t - 1.35) / 1.23;
            const dx = THREE.MathUtils.lerp(0, 0.7, u);
            const dz = THREE.MathUtils.lerp(-7.05, -3.65, u);
            const dy =
              THREE.MathUtils.lerp(0.465, waterY - 0.25, u) + Math.sin(u * Math.PI) * 1.48;
            diver.container.position.set(dx, dy, dz);
            diver.container.rotation.set(THREE.MathUtils.lerp(-0.25, Math.PI * 0.52, u), 0.18, 0);
            animateJumpPose(diver.rig, u);
          } else if (t < 6.4) {
            // Surface & swim playfully toward east-center (half-submerged)
            const u = easeInOutCubic((t - 2.58) / 3.82);
            const dx = THREE.MathUtils.lerp(0.7, 2.1, u);
            const dz = THREE.MathUtils.lerp(-3.65, -1.1, u);
            const yaw = Math.atan2(2.1 - 0.7, -1.1 - -3.65);
            diver.container.position.set(dx, waterY - 0.19 + Math.sin(globalTime * 4.2) * 0.03, dz);
            diver.container.rotation.set(Math.PI * 0.45, yaw, 0);
            animateHorizontalSwim(diver.rig, globalTime + 1.2, 5.2);
          } else {
            // Tread water happily answering "¡Polo!"
            const up = easeOutCubic(Math.min(1, (t - 6.4) / 0.7));
            diver.container.position.set(
              2.1,
              THREE.MathUtils.lerp(waterY - 0.19, ctx.level1.getTreadWaterY(diver.rig), up) +
                Math.sin(globalTime * 3.6) * 0.035,
              -1.1,
            );
            diver.container.rotation.set(
              THREE.MathUtils.lerp(Math.PI * 0.45, 0, up),
              Math.atan2(capX - 2.1, capZ - -1.1),
              0,
            );
            animateTreadWater(diver.rig, globalTime + 0.7, 4.4, Math.sin(t * 2.1) * 0.22, 0);
          }
        }

        // 3. Companion 1 rides the bright coral floatie bobbing gently on the sunlit water
        const rider = companions[1];
        const fx = THREE.MathUtils.lerp(-2.65, -2.25, easeInOutCubic(p)) + Math.sin(globalTime * 0.9) * 0.12;
        const fz = THREE.MathUtils.lerp(1.55, 0.25, easeInOutCubic(p));
        const fBob = Math.sin(globalTime * 2.5 + 0.8) * 0.045;
        ctx.level1.rideFloatie.position.set(fx, waterY + 0.02 + fBob, fz);
        ctx.level1.rideFloatie.rotation.set(
          Math.sin(globalTime * 1.9) * 0.05,
          globalTime * 0.22,
          Math.cos(globalTime * 1.7) * 0.05,
        );
        if (rider) {
          rider.container.rotation.order = 'YXZ';
          rider.container.position.set(fx, waterY - 0.16 + fBob, fz);
          rider.container.rotation.set(0, Math.atan2(capX - fx, capZ - fz), Math.sin(globalTime * 1.8) * 0.05);
          animateFloatieRide(rider.rig, globalTime, Math.sin(t * 1.6) * 0.25);
        }

        // 4. Optional companions 2 & 3 (for 4–5 cat casts) swim playfully around the pool
        for (let i = 2; i < companions.length; i++) {
          const extra = companions[i];
          const base = getCompanionStartPos(i);
          const angle = t * (i === 2 ? 0.55 : -0.5) + i * 2.1;
          const ex = base.x + Math.cos(angle) * 0.75;
          const ez = base.z + Math.sin(angle) * 0.85;
          const nextAngle = angle + (i === 2 ? 0.1 : -0.1);
          const yaw = Math.atan2(Math.cos(nextAngle) - Math.cos(angle), Math.sin(nextAngle) - Math.sin(angle));
          extra.container.rotation.order = 'YXZ';
          extra.container.position.set(ex, waterY - 0.19 + Math.sin(globalTime * 4 + i) * 0.03, ez);
          extra.container.rotation.set(Math.PI * 0.45, yaw, 0);
          animateHorizontalSwim(extra.rig, globalTime + i * 1.4, 4.9);
        }

        // Beach ball bobs and rolls lightly near the swimmers
        ctx.level1.beachBall.position.set(
          1.45 + Math.sin(globalTime * 0.85) * 0.45,
          waterY + 0.18 + Math.sin(globalTime * 3.1) * 0.04,
          -1.55 + Math.cos(globalTime * 0.7) * 0.38,
        );
        ctx.level1.beachBall.rotation.set(globalTime * 0.45, globalTime * 0.65, 0);

        // Spare floatie drifts gently near north-west corner
        ctx.level1.spareFloatie.position.set(
          -2.8 + Math.sin(globalTime * 0.5) * 0.18,
          waterY + 0.02 + Math.sin(globalTime * 2.2) * 0.03,
          -4.35 + Math.cos(globalTime * 0.45) * 0.16,
        );
        ctx.level1.spareFloatie.rotation.y = globalTime * 0.15;

        // Sunny wide establishing sweep showing pool, diving board, casa_piscina & forest
        // Path stays strictly inside corner lamp poles & clear of ladder/trees in 16:9 and 9:16
        const camP = easeInOutCubic(p);
        ctx.camera.position.set(
          THREE.MathUtils.lerp(3.8, 5.8, camP),
          THREE.MathUtils.lerp(4.0, 2.85, camP),
          THREE.MathUtils.lerp(10.2, 6.3, camP),
        );
        ctx.camera.lookAt(
          THREE.MathUtils.lerp(-0.15, 0.0, camP),
          THREE.MathUtils.lerp(0.72, 0.32, camP),
          THREE.MathUtils.lerp(-4.0, -1.2, camP),
        );
      },
    },

    // =========================================================================
    // SHOT 2: EL SILENCIO (9–15 s) — Cicadas cut, radio warbles, black stain spreads
    // =========================================================================
    {
      id: 'pool_day_silence',
      phaseLabel: 'El Silencio',
      duration: 6.0,
      onEnter: (ctx) => {
        ctx.setSceneMode('pool_day');
        ctx.level1.setDemonVisible(false);
        ctx.audio.setUnderwaterFilter(false);
        ctx.audio.setMode('pool_day');
        // Abruptly kill cicadas and distort the portable radio while still in broad daylight
        ctx.audio.setCicadasActive(false, true);
        ctx.audio.setRadioMusicState('distorted');
        ctx.setFade(0);
        ctx.setDanger(0.24);
      },
      cues: [
        {
          at: 0.12,
          run: (ctx) => ctx.audio.playFlickerBuzz(0.45),
        },
        {
          at: 2.2,
          run: (ctx) => {
            const { captured } = getCast(ctx);
            ctx.audio.playCatMeow(captured.catId, 'grito');
          },
        },
      ],
      subtitles: [
        {
          start: 2.1,
          end: 5.3,
          get: (ctx) => ({
            speaker: getCast(ctx).captured.name,
            text: '¿...Marco?',
            tone: 'normal',
          }),
        },
      ],
      onUpdate: (ctx, t, dt, globalTime) => {
        const p = t / 6.0;
        const waterY = ctx.level1.waterSurfaceY;
        ctx.level1.updateWater(globalTime, THREE.MathUtils.lerp(0.55, 0.92, p));
        ctx.level1.updateSpores(dt, globalTime, 0);
        ctx.level1.updateDemon(dt);

        // Radio LED flickers erratically with the failing signal
        const ledFlicker = Math.sin(globalTime * 34) > -0.15 ? 0.85 : 0.08;
        ctx.level1.setRadioLed(ledFlicker);

        // Black stain spreads across the pool floor beneath the capturado in broad daylight
        const stainP = easeInOutCubic(smoothstep(0.35, 5.5, t));
        const stainRadius = THREE.MathUtils.lerp(0.25, 5.8, stainP);
        const stainOpacity = smoothstep(0.15, 2.0, t) * 0.96;
        ctx.level1.setAbyssStain(stainRadius, stainOpacity, 0, 0.45);
        ctx.level1.setWaterDarkness(stainP * 0.56);
        ctx.setDanger(THREE.MathUtils.lerp(0.24, 0.54, p));

        // Keep demon strictly below water surface before Shot 4
        ctx.level1.positionDemonSubmerged(-1.1, 0, 0.45);
        ctx.level1.setDemonGlow(0, 0);

        const { captured, companions } = getCast(ctx);

        // Capturado floats upright in center, looking around nervously; nobody answers
        const capY = ctx.level1.getTreadWaterY(captured.rig);
        captured.container.rotation.order = 'YXZ';
        captured.container.position.set(0, capY + Math.sin(globalTime * 3.4) * 0.035, 0.45);
        captured.container.rotation.set(0, Math.PI + Math.sin(t * 0.9) * 0.22, 0);
        animateTreadWater(
          captured.rig,
          globalTime,
          4.2,
          Math.sin(t * 1.85) * 0.68,
          smoothstep(1.2, 4.5, t),
        );

        // Companions stop playing and stare silently at the capturado & growing dark stain
        for (let i = 0; i < companions.length; i++) {
          const comp = companions[i];
          const spot = getCompanionStartPos(i);
          const lookYaw = Math.atan2(0 - spot.x, 0.45 - spot.z);
          comp.container.rotation.order = 'YXZ';
          if (i === 1) {
            // Floatie rider stays frozen on the still floatie staring at capturado
            const fBob = Math.sin(globalTime * 1.9) * 0.025;
            ctx.level1.rideFloatie.position.set(spot.x, waterY + 0.02 + fBob, spot.z);
            comp.container.position.set(spot.x, waterY - 0.16 + fBob, spot.z);
            comp.container.rotation.set(0, lookYaw, 0);
            animateFloatieRide(comp.rig, globalTime * 0.35, 0);
          } else {
            comp.container.position.set(
              spot.x,
              ctx.level1.getTreadWaterY(comp.rig) + Math.sin(globalTime * 2.8 + i) * 0.025,
              spot.z,
            );
            comp.container.rotation.set(0, lookYaw, 0);
            animateTreadWater(comp.rig, globalTime + i, 2.8, 0, smoothstep(1.5, 4.8, t) * 0.7);
          }
        }

        // Beach ball slows to an eerie drift
        ctx.level1.beachBall.position.set(
          1.6,
          waterY + 0.18 + Math.sin(globalTime * 2.0) * 0.025,
          -1.65,
        );

        // Uneasy slow push-in toward capturado & spreading black stain underneath (clear of all poles)
        const camP = easeInOutCubic(p);
        ctx.camera.position.set(
          THREE.MathUtils.lerp(5.8, 4.15, camP),
          THREE.MathUtils.lerp(2.9, 2.3, camP),
          THREE.MathUtils.lerp(6.2, 4.55, camP),
        );
        ctx.camera.lookAt(0, THREE.MathUtils.lerp(0.0, -0.45, camP), 0.35);
      },
    },

    // =========================================================================
    // SHOT 3: BAJO EL AGUA (15–19 s) — Sun above, all cats' paws, black hole & eyes/heart
    // =========================================================================
    {
      id: 'pool_day_underwater',
      phaseLabel: 'Bajo el agua',
      duration: 4.0,
      onEnter: (ctx) => {
        ctx.setSceneMode('underwater_day');
        ctx.audio.setRadioMusicState('off');
        ctx.audio.setCicadasActive(false, true);
        ctx.audio.setUnderwaterFilter(true);
        ctx.level1.setRadioLed(0.05);
        ctx.level1.setPoolFloorVisible(false);
        ctx.level1.setAbyssStain(5.5, 0.96, 0, 0.45);
        ctx.level1.setWaterDarkness(0.42);
        ctx.level1.setUnderwaterLightPosition(0, -0.4, 0.6);
        ctx.level1.setUnderwaterLight(2.4);
        ctx.level1.setDemonVisible(true);
        ctx.level1.playDemonClip('bajo_agua', 0, true);
        ctx.level1.positionDemonUprightSubmerged(undefined, -1.25);
        ctx.level1.setDemonGlow(0, 0);
        ctx.setDanger(0.72);
      },
      cues: [
        {
          at: 1.3,
          run: (ctx) => ctx.audio.playDistantGrowl(),
        },
      ],
      onUpdate: (ctx, t, dt, globalTime) => {
        const p = t / 4.0;
        ctx.level1.updateWater(globalTime, 1.12);
        ctx.level1.updateSpores(dt, globalTime, 0.28);
        ctx.level1.updateDemon(dt);

        const { captured, companions } = getCast(ctx);

        // Capturado & all other cats kick paws near the sunlit turquoise surface above
        captured.container.rotation.set(0, Math.PI, 0);
        captured.container.position.set(
          0,
          ctx.level1.getTreadWaterY(captured.rig) + Math.sin(globalTime * 4.4) * 0.04,
          0.45,
        );
        animateTreadWater(captured.rig, globalTime, 6.4, 0, 0.8);

        for (let i = 0; i < companions.length; i++) {
          const comp = companions[i];
          const spot = getCompanionStartPos(i);
          comp.container.rotation.set(0, Math.atan2(-spot.x, 0.45 - spot.z), 0);
          comp.container.position.set(
            spot.x * 0.82,
            ctx.level1.getTreadWaterY(comp.rig) + Math.sin(globalTime * 4.1 + i) * 0.04,
            spot.z,
          );
          animateTreadWater(comp.rig, globalTime + i * 0.9, 5.8, 0, 0.5);
        }

        // Animated demon stays strictly below waterSurfaceY (-0.22) using real Box3 height
        const baseSubmergedY = ctx.level1.waterSurfaceY - ctx.level1.demonMaxLocalY - 0.34;
        const demonY = THREE.MathUtils.lerp(baseSubmergedY - 0.14, baseSubmergedY, easeInOutCubic(p));
        ctx.level1.positionDemonUprightSubmerged(demonY, -1.25);

        // Two eyes ('ojo') and red heart ('savia') ignite in the dark hole below
        const eyeGlow = smoothstep(0.95, 3.15, t) * 4.6;
        const heartGlow = smoothstep(1.25, 3.45, t) * 4.0;
        ctx.level1.setDemonGlow(eyeGlow, heartGlow);

        // Underwater camera looks up toward sunlit surface & kicking paws, then tilts down to demon
        ctx.camera.position.set(
          THREE.MathUtils.lerp(1.55, 0.55, easeInOutCubic(p)),
          THREE.MathUtils.lerp(-1.58, -1.32, easeInOutCubic(p)),
          THREE.MathUtils.lerp(2.65, 2.1, easeInOutCubic(p)),
        );
        const lookTilt = smoothstep(1.3, 3.3, t);
        _curLook.set(
          0,
          THREE.MathUtils.lerp(-0.18, -1.52, lookTilt),
          THREE.MathUtils.lerp(0.45, -1.25, lookTilt),
        );
        ctx.camera.lookAt(_curLook);
      },
    },

    // =========================================================================
    // SHOT 4: LA CRIATURA (19–25 s) — Full daylight emergence, grab & drag (ONLY shot with shake)
    // =========================================================================
    {
      id: 'pool_day_creature',
      phaseLabel: 'La Criatura',
      duration: 6.0,
      onEnter: (ctx) => {
        ctx.setSceneMode('pool_day');
        ctx.audio.setUnderwaterFilter(false);
        ctx.audio.setRadioMusicState('off');
        ctx.audio.setCicadasActive(false, true);
        ctx.level1.setPoolFloorVisible(false);
        ctx.level1.setAbyssStain(4.8, 0.98, 0, 0.45);
        ctx.level1.setWaterDarkness(0.64);
        ctx.level1.setDemonVisible(true);
        ctx.level1.positionDemonUprightSubmerged(undefined, -0.55);
        ctx.level1.playDemonClip('emerger', 0.2, true);
        ctx.level1.setDemonGlow(4.4, 3.8);
        ctx.setDanger(1.0);
      },
      cues: [
        {
          at: 0.08,
          run: (ctx) => {
            ctx.audio.playWaterSplash(true);
            ctx.audio.playMonsterGrowl();
          },
        },
        {
          at: 2.35,
          run: (ctx) => {
            ctx.level1.playDemonClip('agarrar', 0.2, true);
          },
        },
        {
          at: 2.85,
          run: (ctx) => {
            ctx.audio.playWaterSplash(true);
          },
        },
      ],
      subtitles: [
        {
          start: 0.55,
          end: 2.75,
          get: (ctx) => ({
            speaker: getCast(ctx).captured.name,
            text: '¡Ayuda!',
            tone: 'warning',
          }),
        },
      ],
      onUpdate: (ctx, t, dt, globalTime) => {
        const churn = t < 3.9 ? 2.25 : THREE.MathUtils.lerp(2.25, 0.85, smoothstep(3.9, 6.0, t));
        ctx.level1.updateWater(globalTime, churn);
        ctx.level1.updateSpores(dt, globalTime, 0.22);
        ctx.level1.updateDemon(dt);

        const waterY = ctx.level1.waterSurfaceY;
        const { captured, companions } = getCast(ctx);
        const startDemonY = waterY - ctx.level1.demonMaxLocalY - 0.24;

        // Companions flee to the pool wall, leap onto the concrete edge, and turn back to watch
        for (let i = 0; i < companions.length; i++) {
          const comp = companions[i];
          const start = getCompanionStartPos(i);
          const edge = EDGE_SPOTS[i % EDGE_SPOTS.length];
          const dx = edge.x - start.x;
          const dz = edge.z - start.z;
          const dist = Math.hypot(dx, dz) || 1;
          const dirX = dx / dist;
          const dirZ = dz / dist;
          const swimYaw = Math.atan2(dirX, dirZ);
          const lookBackYaw = Math.atan2(0 - edge.x, 0.45 - edge.z);

          const kx = Math.abs(dirX) > 1e-4 ? ((dirX > 0 ? 5 : -5) - start.x) / dirX : Infinity;
          const kz = Math.abs(dirZ) > 1e-4 ? ((dirZ > 0 ? 8 : -8) - start.z) / dirZ : Infinity;
          const k = Math.max(0, Math.min(kx, kz) - comp.rig.height - 0.35);
          const paredX = start.x + dirX * k;
          const paredZ = start.z + dirZ * k;

          comp.container.rotation.order = 'YXZ';
          if (t < 2.0) {
            const swimU = easeOutCubic(Math.max(0, t) / 2.0);
            comp.container.position.set(
              THREE.MathUtils.lerp(start.x, paredX, swimU),
              waterY - 0.14,
              THREE.MathUtils.lerp(start.z, paredZ, swimU),
            );
            comp.container.rotation.set(Math.PI * 0.44, swimYaw, 0);
            animateHorizontalSwim(comp.rig, globalTime + i, 8.2);
          } else if (t < 2.95) {
            const u = (t - 2.0) / 0.95;
            comp.container.position.set(
              THREE.MathUtils.lerp(paredX, edge.x, u),
              THREE.MathUtils.lerp(waterY - 0.14, 0, u) + Math.sin(Math.PI * u) * 1.15,
              THREE.MathUtils.lerp(paredZ, edge.z, u),
            );
            comp.container.rotation.set(
              THREE.MathUtils.lerp(Math.PI * 0.44, 0, smoothstep(0, 0.35, u)),
              swimYaw,
              0,
            );
            animateJumpPose(comp.rig, u);
          } else {
            const turnU = smoothstep(0, 0.35, t - 2.95);
            const yawDiff = Math.atan2(
              Math.sin(lookBackYaw - swimYaw),
              Math.cos(lookBackYaw - swimYaw),
            );
            comp.container.position.set(edge.x, 0, edge.z);
            comp.container.rotation.set(0, swimYaw + yawDiff * turnU, 0);
            animateCatRig(comp.rig, {
              dt,
              elapsed: globalTime,
              animPhase: globalTime * 2.2,
              moveMag: 0,
              isSprinting: false,
              postura: 'agachado',
              dangerLevel: 0.9,
              holdingFlashlight: false,
              flashlightOn: false,
              flashlightFocused: false,
            });
          }
        }

        // Empty floatie drifts away toward west wall
        ctx.level1.rideFloatie.position.set(
          THREE.MathUtils.lerp(-2.25, -3.65, easeOutCubic(Math.min(1, t / 3.5))),
          waterY + 0.02 + Math.sin(globalTime * 4.5) * 0.05,
          THREE.MathUtils.lerp(0.25, -1.8, easeOutCubic(Math.min(1, t / 3.5))),
        );

        // Capturado tries to swim away, demon emerges with 'emerger', grabs with 'agarrar', drags under
        if (t < 2.65) {
          const u = t / 2.65;
          const rise = easeOutCubic(Math.min(1, u * 1.12));

          const px = THREE.MathUtils.lerp(0, 1.35, easeOutCubic(u));
          const pz = THREE.MathUtils.lerp(0.45, 1.45, easeOutCubic(u));
          const escapeYaw = Math.atan2(1.35, 1.0);
          captured.container.rotation.order = 'YXZ';
          captured.container.rotation.set(Math.PI * 0.44, escapeYaw, 0);
          captured.container.position.set(px, waterY - 0.14, pz);
          animateHorizontalSwim(captured.rig, globalTime, 8.4);

          const dx = THREE.MathUtils.lerp(0, 0.72, easeInOutCubic(u));
          const dz = THREE.MathUtils.lerp(-0.55, 0.78, easeInOutCubic(u));
          const dy = THREE.MathUtils.lerp(startDemonY, -0.52, rise);
          const chaseYaw = Math.atan2(px - dx, pz - dz);
          ctx.level1.setDemonPose(dx, dy, dz, THREE.MathUtils.lerp(0, chaseYaw, easeInOutCubic(u)), 0);
        } else if (t < 4.55) {
          const drag = easeInOutCubic((t - 2.65) / 1.9);
          const px = THREE.MathUtils.lerp(1.35, 0.35, drag);
          const pz = THREE.MathUtils.lerp(1.45, 0.55, drag);
          captured.container.rotation.order = 'YXZ';
          captured.container.rotation.set(THREE.MathUtils.lerp(Math.PI * 0.44, 0, drag), 0.7, 0);
          captured.container.position.set(px, THREE.MathUtils.lerp(waterY - 0.14, -3.6, drag), pz);
          const pRest = captured.rig.rest;
          captured.rig.leftArm.rotation.x = pRest.leftArm.rotation.x - 2.25;
          captured.rig.rightArm.rotation.x = pRest.rightArm.rotation.x - 2.15;

          const dx = THREE.MathUtils.lerp(0.72, 0.25, drag);
          const dz = THREE.MathUtils.lerp(0.78, 0.35, drag);
          const dy = THREE.MathUtils.lerp(-0.52, startDemonY - 0.55, drag);
          ctx.level1.setDemonPose(dx, dy, dz, 0.7, 0);
        } else {
          captured.container.position.set(0.35, -4.2, 0.55);
          captured.container.visible = false;
          ctx.level1.positionDemonSubmerged(0.35, 0.25, 0.75);
          ctx.level1.setDemonGlow(0, 0);
          ctx.level1.setDemonVisible(false);
          ctx.setDanger(THREE.MathUtils.lerp(1.0, 0.4, smoothstep(4.55, 6.0, t)));
        }

        // Camera shake ONLY in Shot 4 (disabled under prefers-reduced-motion)
        const shakeAmt = !ctx.isReducedMotion() && t < 4.5 ? (1 - t / 4.5) * 0.1 : 0;
        const sx = Math.sin(globalTime * 47) * shakeAmt;
        const sy = Math.cos(globalTime * 53) * shakeAmt * 0.8;

        const pCam = easeInOutCubic(Math.min(1, t / 5.5));
        ctx.camera.position.set(
          THREE.MathUtils.lerp(5.4, 4.65, pCam) + sx,
          THREE.MathUtils.lerp(2.25, 2.5, pCam) + sy,
          THREE.MathUtils.lerp(6.1, 5.55, pCam),
        );
        ctx.camera.lookAt(
          THREE.MathUtils.lerp(0.45, 0.2, pCam),
          THREE.MathUtils.lerp(0.45, -0.2, pCam),
          THREE.MathUtils.lerp(0.35, 0.45, pCam),
        );
      },
    },

    // =========================================================================
  ];
}

/**
 * Reuses Shots 1–4 (25 s daytime summer pool) for multiplayer intros,
 * driven by the room's real cats, player names, and server-assigned capturado.
 */
export function createMultiplayerPoolIntroShots(): CinematicShot<IntroCinematicContext>[] {
  return createIntroShots();
}
