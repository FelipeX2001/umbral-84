import * as THREE from 'three';
import {
  animateCatRig,
  CharacterLibrary,
  CharacterRig,
  disposeCharacterRig,
  resetCharacterRigPose,
  setCharacterRigCameraFade,
} from '../assets/characterLibrary';
import { ALLY_BALANCE } from '../balance';
import { CatModelId } from '../characters';
import { WorldAdapter } from '../levels/worldAdapter';
import { AllyAIState, Postura, SubtitleCue } from '../types';
import { EnemyAgent } from './enemyAgent';

const ALLY_MIN_PLAYER_DIST = 2.05;
const CAM_FADE_START_DIST = 1.3;
const CAM_FADE_END_DIST = 0.45;

export interface AllyUpdateOutput {
  state: AllyAIState;
  hintCue: SubtitleCue | null;
  distractCooldown: number;
  distractMaxCooldown: number;
  triggeredDistraction: boolean;
}

/**
 * Feline AI companion that follows the protagonist, warns about threats and items,
 * and throws a glowing spark distraction to lure monsters away.
 */
export class AllyAgent {
  public rig: CharacterRig;
  public state: AllyAIState = 'follow';
  public readonly distractMaxCooldown = ALLY_BALANCE.distractCooldown;
  public distractCooldown = 0;

  private readonly library: CharacterLibrary;
  private readonly contactShadowTex: THREE.Texture;
  private readonly sceneGroup: THREE.Group;
  private allyCatId: CatModelId;
  private allyName: string;
  private playerName: string;

  private animPhase = 0;
  private elapsed = 0;
  private stuckTimer = 0;
  private crouchWeight = 0;
  private proneWeight = 0;
  private aplastado = 0;
  private flareMesh: THREE.Mesh;
  private flareLight: THREE.PointLight;
  private flareTimer = 0;
  private flarePos = new THREE.Vector3();

  private spokenFlags = new Set<string>();
  private hintCooldown = 0;

  private readonly _desiredPos = new THREE.Vector3();
  private readonly _moveDir = new THREE.Vector3();
  private readonly _camCheckPos = new THREE.Vector3();
  private pathWaypoints: { x: number; z: number }[] = [];
  private pathIndex = 0;
  private pathTimer = 0;

  constructor(
    library: CharacterLibrary,
    contactShadowTex: THREE.Texture,
    sceneGroup: THREE.Group,
    allyCatId: CatModelId,
    allyName: string,
    playerName: string,
  ) {
    this.library = library;
    this.contactShadowTex = contactShadowTex;
    this.sceneGroup = sceneGroup;
    this.allyCatId = allyCatId;
    this.allyName = allyName;
    this.playerName = playerName;

    this.rig = library.createCatRig(allyCatId, contactShadowTex, {
      withBat: false,
      showFlashlight: true,
    });
    this.setFlashlightVisible(false);
    sceneGroup.add(this.rig.root);

    // Distraction spark/flare pebble tossed by the companion
    // Keep flareLight always visible in sceneGroup with intensity = 0 when inactive to avoid shader recompilation
    const flareMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
    this.flareMesh = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), flareMat);
    this.flareMesh.visible = false;
    this.flareLight = new THREE.PointLight(0xf97316, 0, 11, 1.8);
    sceneGroup.add(this.flareMesh);
    sceneGroup.add(this.flareLight);
  }

  public setFlashlightVisible(visible: boolean, lensEmissive = 0): void {
    if (this.rig.flashlightPivot) {
      this.rig.flashlightPivot.visible = visible;
    }
    if (this.rig.flashlightLensMat) {
      this.rig.flashlightLensMat.emissiveIntensity = visible ? lensEmissive : 0;
    }
  }

  public setCharacters(allyCatId: CatModelId, allyName: string, playerName: string): void {
    this.allyName = allyName;
    this.playerName = playerName;
    if (allyCatId === this.allyCatId) return;

    const prevPos = this.rig.root.position.clone();
    const prevRot = this.rig.root.rotation.clone();
    this.sceneGroup.remove(this.rig.root);
    disposeCharacterRig(this.rig);

    this.allyCatId = allyCatId;
    this.rig = this.library.createCatRig(allyCatId, this.contactShadowTex, {
      withBat: false,
      showFlashlight: true,
    });
    this.setFlashlightVisible(false);
    this.rig.root.position.copy(prevPos);
    this.rig.root.rotation.copy(prevRot);
    this.sceneGroup.add(this.rig.root);
  }

  public resetNear(playerPos: THREE.Vector3, world: WorldAdapter, keepSpoken = false): void {
    this.state = 'follow';
    this.distractCooldown = 0;
    this.stuckTimer = 0;
    this.crouchWeight = 0;
    this.proneWeight = 0;
    this.aplastado = 0;
    this.pathWaypoints = [];
    this.pathIndex = 0;
    this.pathTimer = 0;
    this.flareTimer = 0;
    this.flareMesh.visible = false;
    this.flareLight.intensity = 0;
    this.hintCooldown = 1.5;
    if (!keepSpoken) this.spokenFlags.clear();

    const ax = playerPos.x - 1.8;
    const az = playerPos.z + 1.6;
    const startH = 1.4;
    const placed =
      world.kind === 'collision_world'
        ? world.moveActor(playerPos.x, playerPos.z, playerPos.y, -1.75, 1.55, 0.42, startH)
        : { x: ax, y: world.floorHeightAt(ax, az, playerPos.y), z: az };
    this.rig.root.position.set(placed.x, placed.y, placed.z);
    this.rig.root.rotation.set(0, Math.PI, 0);
    resetCharacterRigPose(this.rig);
    setCharacterRigCameraFade(this.rig, 1.0);
    this.setFlashlightVisible(false);
  }

  private isInsideAvoidBoxes(x: number, y: number, z: number, avoidBoxes?: THREE.Box3[]): boolean {
    if (!avoidBoxes || avoidBoxes.length === 0) return false;
    for (let i = 0; i < avoidBoxes.length; i++) {
      const b = avoidBoxes[i];
      if (x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z && y + 1.2 >= b.min.y && y <= b.max.y) {
        return true;
      }
    }
    return false;
  }

  public triggerDistraction(
    playerPos: THREE.Vector3,
    playerYaw: number,
    enemies: EnemyAgent[],
    world: WorldAdapter,
  ): { success: boolean; cue: SubtitleCue | null } {
    if (this.distractCooldown > 0) {
      return { success: false, cue: null };
    }

    // Find closest active enemy within 26m
    let targetEnemy: EnemyAgent | null = null;
    let bestDist = 26;
    for (const e of enemies) {
      if (e.state === 'defeated') continue;
      const d = e.getPosition().distanceTo(playerPos);
      if (d < bestDist) {
        bestDist = d;
        targetEnemy = e;
      }
    }

    // Throw flare to the right flank away from the protagonist
    const rightX = Math.cos(playerYaw);
    const rightZ = -Math.sin(playerYaw);
    const base = targetEnemy ? targetEnemy.getPosition() : playerPos;
    const fx = base.x + rightX * 6.5;
    const fz = base.z + rightZ * 6.5;
    this.flarePos.set(fx, world.floorHeightAt(fx, fz, base.y) + 0.16, fz);

    this.flareMesh.position.copy(this.flarePos);
    this.flareMesh.visible = true;
    this.flareLight.position.copy(this.flarePos);
    this.flareLight.intensity = 4.5;
    this.flareTimer = ALLY_BALANCE.flareDuration;
    this.distractCooldown = this.distractMaxCooldown;
    this.state = 'distract';

    // Lure all nearby enemies toward the thrown flare
    let lured = 0;
    for (const e of enemies) {
      if (
        e.state !== 'defeated' &&
        e.getPosition().distanceTo(this.flarePos) < ALLY_BALANCE.flareLureRadius
      ) {
        e.distractTo(this.flarePos, ALLY_BALANCE.flareDuration);
        lured += 1;
      }
    }

    return {
      success: true,
      cue: {
        speaker: this.allyName,
        text:
          lured > 0
            ? `¡Ey, por aquí! ¡${this.playerName}, aprovecha ahora!`
            : 'Lancé una chispa al costado. Si había algo cerca, irá hacia allá.',
        tone: 'ally',
      },
    };
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerYaw: number,
    enemies: EnemyAgent[],
    world: WorldAdapter,
    hasBat: boolean,
    batteryPercent: number,
    portalDistance: number,
    playerHealth: number,
    playerPostura: Postura = 'de_pie',
    playerSquish = 0,
    avoidBoxes?: THREE.Box3[],
    cameraPos?: THREE.Vector3,
  ): AllyUpdateOutput {
    this.elapsed += dt;
    this.distractCooldown = Math.max(0, this.distractCooldown - dt);
    this.hintCooldown = Math.max(0, this.hintCooldown - dt);
    this.pathTimer = Math.max(0, this.pathTimer - dt);

    let triggeredDistraction = false;
    let hintCue: SubtitleCue | null = null;

    // Update active flare distraction visual
    if (this.flareTimer > 0) {
      this.flareTimer -= dt;
      this.flareLight.intensity = 3.5 + Math.sin(this.flareTimer * 26) * 1.4;
      if (this.flareTimer <= 0) {
        this.flareMesh.visible = false;
        this.flareLight.intensity = 0;
        this.state = 'follow';
      }
    }

    // Follow offset comfortably behind and to the protagonist's left (>= 2.5 m)
    const backX = Math.sin(playerYaw);
    const backZ = Math.cos(playerYaw);
    const leftX = -Math.cos(playerYaw);
    const leftZ = Math.sin(playerYaw);

    this._desiredPos.set(
      playerPos.x + backX * 2.35 + leftX * 1.65,
      playerPos.y,
      playerPos.z + backZ * 2.35 + leftZ * 1.65,
    );

    // Avoid stopping inside doorways or ladder landings in collision_world
    if (
      world.kind === 'collision_world' &&
      this.isInsideAvoidBoxes(this._desiredPos.x, this._desiredPos.y, this._desiredPos.z, avoidBoxes)
    ) {
      const candidates: [number, number][] = [
        [playerPos.x + backX * 2.6 - leftX * 1.7, playerPos.z + backZ * 2.6 - leftZ * 1.7],
        [playerPos.x + backX * 3.1, playerPos.z + backZ * 3.1],
        [playerPos.x + leftX * 2.4, playerPos.z + leftZ * 2.4],
        [playerPos.x - leftX * 2.4, playerPos.z - leftZ * 2.4],
      ];
      for (const [cx, cz] of candidates) {
        if (!this.isInsideAvoidBoxes(cx, playerPos.y, cz, avoidBoxes)) {
          this._desiredPos.set(cx, playerPos.y, cz);
          break;
        }
      }
    }

    const pos = this.rig.root.position;
    const prevXFrame = pos.x;
    const prevZFrame = pos.z;
    const distToPlayer = Math.hypot(playerPos.x - pos.x, playerPos.z - pos.z);
    const verticalGap = Math.abs(playerPos.y - pos.y);
    this._moveDir.set(this._desiredPos.x - pos.x, 0, this._desiredPos.z - pos.z);
    const distToSpot = this._moveDir.length();
    const activePostura: Postura = world.kind === 'collision_world' ? playerPostura : 'de_pie';
    const allyHeight =
      activePostura === 'acostado' ? 0.33 : activePostura === 'agachado' ? 0.8 : 1.4;

    let speed = 0;
    let movedThisFrame = 0;

    // Keep companion at least 2 m away from the player so it never crowds or blocks the view
    if (distToPlayer < ALLY_MIN_PLAYER_DIST && verticalGap < 1.2) {
      let awayX = pos.x - playerPos.x;
      let awayZ = pos.z - playerPos.z;
      const len = Math.hypot(awayX, awayZ);
      if (len > 0.001) {
        awayX /= len;
        awayZ /= len;
      } else {
        awayX = backX;
        awayZ = backZ;
      }
      const retreatSpeed = THREE.MathUtils.clamp((ALLY_MIN_PLAYER_DIST - distToPlayer) * 3.6, 0.8, 3.2);
      const resolved = world.moveActor(
        pos.x,
        pos.z,
        pos.y,
        awayX * retreatSpeed * dt,
        awayZ * retreatSpeed * dt,
        0.42,
        allyHeight,
      );
      pos.x = resolved.x;
      pos.y = resolved.y;
      pos.z = resolved.z;
      movedThisFrame = Math.hypot(pos.x - prevXFrame, pos.z - prevZFrame);
      speed = dt > 0.0001 ? movedThisFrame / dt : 0;
      if (movedThisFrame > 0.002) {
        const desiredYaw = Math.atan2(awayX, awayZ);
        let diff = desiredYaw - this.rig.root.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.rig.root.rotation.y += diff * Math.min(1, dt * 8);
      }
      this.stuckTimer = 0;
    } else if (distToSpot > 0.75 || (world.kind === 'collision_world' && verticalGap > 0.8)) {
      let steerX = this._desiredPos.x;
      let steerZ = this._desiredPos.z;

      // Throttled A* pathfinding in collision_world (<= 1 call per 0.5 s)
      if (world.kind === 'collision_world') {
        const needsPath =
          distToSpot > 2.4 ||
          verticalGap > 0.6 ||
          !world.hasLineOfSight(
            pos.x,
            pos.y + 0.55,
            pos.z,
            this._desiredPos.x,
            playerPos.y + 0.55,
            this._desiredPos.z,
          );
        if (needsPath) {
          if (this.pathTimer <= 0) {
            this.pathTimer = 0.55;
            const path = world.findPath(
              pos.x,
              pos.z,
              pos.y,
              this._desiredPos.x,
              this._desiredPos.z,
              0.42,
              allyHeight,
              700,
            );
            if (path && path.length > 0) {
              this.pathWaypoints = path;
              this.pathIndex = 0;
            } else {
              this.pathWaypoints = [];
              this.pathIndex = 0;
            }
          }
          while (
            this.pathIndex < this.pathWaypoints.length &&
            Math.hypot(
              this.pathWaypoints[this.pathIndex].x - pos.x,
              this.pathWaypoints[this.pathIndex].z - pos.z,
            ) < 0.7
          ) {
            this.pathIndex += 1;
          }
          if (this.pathIndex < this.pathWaypoints.length) {
            steerX = this.pathWaypoints[this.pathIndex].x;
            steerZ = this.pathWaypoints[this.pathIndex].z;
          }
        } else {
          this.pathWaypoints = [];
          this.pathIndex = 0;
        }
      }

      this._moveDir.set(steerX - pos.x, 0, steerZ - pos.z);
      const steerDist = this._moveDir.length();
      if (steerDist > 0.05) {
        this._moveDir.divideScalar(steerDist);
        speed = THREE.MathUtils.clamp(
          2.4 + distToSpot * ALLY_BALANCE.speedDistanceSlope,
          ALLY_BALANCE.minSpeed,
          ALLY_BALANCE.maxSpeed,
        );
        if (activePostura === 'acostado') {
          speed = Math.min(speed, 1.5);
        } else if (activePostura === 'agachado') {
          speed = Math.min(speed, 2.3);
        }
        if (world.kind === 'collision_world' && world.isInWater(pos.x, pos.z, pos.y)) {
          speed *= 0.6;
        }
        const resolved = world.moveActor(
          pos.x,
          pos.z,
          pos.y,
          this._moveDir.x * speed * dt,
          this._moveDir.z * speed * dt,
          0.42,
          allyHeight,
        );
        pos.x = resolved.x;
        pos.y = resolved.y;
        pos.z = resolved.z;

        movedThisFrame = Math.hypot(pos.x - prevXFrame, pos.z - prevZFrame);
        if ((distToSpot > 2.4 || verticalGap > 1.2) && movedThisFrame < speed * dt * 0.25) {
          this.stuckTimer += dt;
        } else {
          this.stuckTimer = Math.max(0, this.stuckTimer - dt * 2);
        }

        const desiredYaw = Math.atan2(this._moveDir.x, this._moveDir.z);
        let diff = desiredYaw - this.rig.root.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.rig.root.rotation.y += diff * Math.min(1, dt * 8);
      }
    } else {
      this.stuckTimer = 0;
      this.pathWaypoints = [];
      this.pathIndex = 0;
      pos.y = world.floorHeightAt(pos.x, pos.z, pos.y);
    }

    // If too far or stuck on obstacles, warp behind the protagonist out of camera view (>= 2.6 m)
    const maxWarpDist = world.kind === 'collision_world' ? 25.0 : ALLY_BALANCE.warpDistance;
    const maxStuckTime = world.kind === 'collision_world' ? 4.0 : ALLY_BALANCE.stuckWarpTime;
    if (distToPlayer > maxWarpDist || this.stuckTimer > maxStuckTime) {
      const warpOffsets: [number, number][] =
        world.kind === 'collision_world'
          ? [
              [backX * 2.7 + leftX * 1.4, backZ * 2.7 + leftZ * 1.4],
              [backX * 2.7 - leftX * 1.4, backZ * 2.7 - leftZ * 1.4],
              [backX * 3.1, backZ * 3.1],
              [leftX * 2.4, leftZ * 2.4],
            ]
          : [[backX * Math.max(2.4, ALLY_BALANCE.warpBehindDistance) + leftX * 1.6, backZ * Math.max(2.4, ALLY_BALANCE.warpBehindDistance) + leftZ * 1.6]];

      let chosen = world.moveActor(
        playerPos.x + warpOffsets[0][0],
        playerPos.z + warpOffsets[0][1],
        playerPos.y,
        0,
        0,
        0.42,
        allyHeight,
      );
      if (world.kind === 'collision_world') {
        for (const [ox, oz] of warpOffsets) {
          const cand = world.moveActor(
            playerPos.x,
            playerPos.z,
            playerPos.y,
            ox,
            oz,
            0.42,
            allyHeight,
          );
          if (!this.isInsideAvoidBoxes(cand.x, cand.y, cand.z, avoidBoxes)) {
            chosen = cand;
            break;
          }
        }
      }
      pos.x = chosen.x;
      pos.y = chosen.y;
      pos.z = chosen.z;
      this.rig.root.rotation.y = Math.atan2(playerPos.x - pos.x, playerPos.z - pos.z);
      this.stuckTimer = 0;
      this.pathWaypoints = [];
      this.pathIndex = 0;
      movedThisFrame = 0;
    }

    // Smooth posture blend weights & own low-ceiling aplastado check
    const postureStep = dt / 0.25;
    const targetCrouch = activePostura === 'agachado' ? 1 : 0;
    const targetProne = activePostura === 'acostado' ? 1 : 0;
    this.crouchWeight += THREE.MathUtils.clamp(targetCrouch - this.crouchWeight, -postureStep, postureStep);
    this.proneWeight += THREE.MathUtils.clamp(targetProne - this.proneWeight, -postureStep, postureStep);

    const ownSquishTarget =
      world.kind === 'collision_world' && activePostura === 'acostado'
        ? !world.fitsHeight(pos.x, pos.z, pos.y, 0.36, 0.66)
          ? 1
          : playerSquish * 0.5
        : 0;
    const squishStep = dt / 0.22;
    this.aplastado += THREE.MathUtils.clamp(ownSquishTarget - this.aplastado, -squishStep, squishStep);

    // Find nearest active enemy for danger bristle, head tracking & emergency auto-distract
    let nearestEnemyDist = 999;
    let nearestEnemyPos: THREE.Vector3 | null = null;
    for (const e of enemies) {
      if (e.state === 'defeated') continue;
      const d = e.getPosition().distanceTo(playerPos);
      if (d < nearestEnemyDist) {
        nearestEnemyDist = d;
        nearestEnemyPos = e.getPosition();
      }
    }

    const allyDanger =
      nearestEnemyDist < 18 ? THREE.MathUtils.clamp(1 - (nearestEnemyDist - 3) / 15, 0, 1) : 0;
    const actualSpeed = dt > 0.0001 ? movedThisFrame / dt : 0;
    const isSprinting = actualSpeed > 4.4 && activePostura === 'de_pie';
    const refSpeed = activePostura === 'acostado' ? 1.4 : activePostura === 'agachado' ? 2.2 : 4.2;
    const moveMag = THREE.MathUtils.clamp(actualSpeed / refSpeed, 0, 1);

    // Advance walk phase strictly by real distance traveled so paws never skate
    const phasePerMeter =
      activePostura === 'acostado' ? 8.8 : activePostura === 'agachado' ? 6.6 : 4.8;
    if (movedThisFrame > 0.0008) {
      this.animPhase += movedThisFrame * phasePerMeter;
    }

    animateCatRig(this.rig, {
      dt,
      elapsed: this.elapsed,
      animPhase: this.animPhase,
      moveMag,
      isSprinting,
      postura: activePostura,
      crouchWeight: this.crouchWeight,
      proneWeight: this.proneWeight,
      aplastado: this.aplastado,
      dangerLevel: allyDanger,
      holdingFlashlight: false,
      flashlightOn: false,
      flashlightFocused: false,
      lookTargetWorld: nearestEnemyDist < 18 ? nearestEnemyPos : null,
    });

    // Fade ally smoothly when within < 1.3 m of camera so it never blocks the screen corner
    if (cameraPos) {
      const centerOffsetY =
        activePostura === 'acostado' ? 0.25 : activePostura === 'agachado' ? 0.45 : 0.72;
      this._camCheckPos.set(pos.x, pos.y + centerOffsetY, pos.z);
      const camDist = cameraPos.distanceTo(this._camCheckPos);
      const camOpacity =
        camDist < CAM_FADE_START_DIST
          ? THREE.MathUtils.clamp(
              (camDist - CAM_FADE_END_DIST) / (CAM_FADE_START_DIST - CAM_FADE_END_DIST),
              0,
              1,
            )
          : 1.0;
      setCharacterRigCameraFade(this.rig, camOpacity, 1.0);
    }

    if (
      nearestEnemyDist < ALLY_BALANCE.autoDistractEnemyDist &&
      playerHealth <= ALLY_BALANCE.autoDistractHealthThreshold &&
      this.distractCooldown <= 0
    ) {
      const auto = this.triggerDistraction(playerPos, playerYaw, enemies, world);
      if (auto.success) {
        triggeredDistraction = true;
        hintCue = auto.cue;
        this.hintCooldown = 4.5;
      }
    }

    // Contextual story & gameplay hints (only in legacy Level 2 campaign)
    if (world.kind === 'legacy_forest' && !hintCue && this.hintCooldown <= 0) {
      if (!this.spokenFlags.has('start_guide') && playerPos.z > -2) {
        this.spokenFlags.add('start_guide');
        hintCue = {
          speaker: this.allyName,
          text: 'Sigue los postes. Si apagas la linterna y te agachas detrás de los árboles, casi no te ven.',
          tone: 'ally',
        };
        this.hintCooldown = 6.5;
      } else if (!this.spokenFlags.has('first_enemy') && nearestEnemyDist < 14) {
        this.spokenFlags.add('first_enemy');
        this.state = 'warn';
        hintCue = {
          speaker: this.allyName,
          text: '¡Shh! Hay algo patrullando adelante. Rodéalo a oscuras, paralízalo con el haz fuerte o avísame para distraerlo.',
          tone: 'ally',
        };
        this.hintCooldown = 6.0;
      } else if (!this.spokenFlags.has('phantom_hint') && playerPos.z < -31 && playerPos.z > -43) {
        this.spokenFlags.add('phantom_hint');
        hintCue = {
          speaker: this.allyName,
          text: 'Cuidado... esa sombra atraviesa los árboles. Solo se vuelve visible y vulnerable bajo la linterna.',
          tone: 'ally',
        };
        this.hintCooldown = 6.0;
      } else if (!this.spokenFlags.has('bat_hint') && !hasBat && playerPos.z < -41 && playerPos.z > -50) {
        this.spokenFlags.add('bat_hint');
        hintCue = {
          speaker: this.allyName,
          text: 'En esa caseta a la derecha hay un bate, por si quieres defenderte... o podemos seguir en silencio.',
          tone: 'ally',
        };
        this.hintCooldown = 6.0;
      } else if (!this.spokenFlags.has('low_battery') && batteryPercent < 28) {
        this.spokenFlags.add('low_battery');
        hintCue = {
          speaker: this.allyName,
          text: '¡La batería de la linterna baja rápido! Busca pilas con brillo azul junto al sendero.',
          tone: 'ally',
        };
        this.hintCooldown = 6.0;
      } else if (!this.spokenFlags.has('portal_near') && portalDistance < 24) {
        this.spokenFlags.add('portal_near');
        hintCue = {
          speaker: this.allyName,
          text: '¡Ahí está la grieta azul! ¡Corre hacia el portal, ya casi salimos del bosque!',
          tone: 'ally',
        };
        this.hintCooldown = 6.0;
      }
    }

    return {
      state: this.flareTimer > 0 ? 'distract' : nearestEnemyDist < 12 ? 'warn' : 'follow',
      hintCue,
      distractCooldown: this.distractCooldown,
      distractMaxCooldown: this.distractMaxCooldown,
      triggeredDistraction,
    };
  }
}
