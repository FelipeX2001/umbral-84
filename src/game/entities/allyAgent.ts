import * as THREE from 'three';
import { CharacterRig, createAllyModel } from '../assets/models';
import { ALLY_BALANCE } from '../balance';
import { CircleObstacle, forestGroundHeightAt, resolveForestMovement } from '../levels/terrain';
import { AllyAIState, SubtitleCue } from '../types';
import { EnemyAgent } from './enemyAgent';

export interface AllyUpdateOutput {
  state: AllyAIState;
  hintCue: SubtitleCue | null;
  distractCooldown: number;
  distractMaxCooldown: number;
  triggeredDistraction: boolean;
}

/**
 * Tomás — AI companion that follows Clara, warns about threats and nearby items,
 * and throws a glowing flare/stone distraction to draw monsters away.
 */
export class AllyAgent {
  public readonly rig: CharacterRig;
  public state: AllyAIState = 'follow';
  public readonly distractMaxCooldown = ALLY_BALANCE.distractCooldown;
  public distractCooldown = 0;

  private animPhase = 0;
  private stuckTimer = 0;
  private flareMesh: THREE.Mesh;
  private flareLight: THREE.PointLight;
  private flareTimer = 0;
  private flarePos = new THREE.Vector3();

  private spokenFlags = new Set<string>();
  private hintCooldown = 0;

  private readonly _desiredPos = new THREE.Vector3();
  private readonly _moveDir = new THREE.Vector3();

  constructor(contactShadowTex: THREE.Texture, sceneGroup: THREE.Group) {
    this.rig = createAllyModel(contactShadowTex);
    sceneGroup.add(this.rig.root);

    // Distraction spark/flare pebble tossed by Tomás
    // Keep flareLight always visible in sceneGroup with intensity = 0 when inactive to avoid shader recompilation
    const flareMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
    this.flareMesh = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), flareMat);
    this.flareMesh.visible = false;
    this.flareLight = new THREE.PointLight(0xf97316, 0, 11, 1.8);
    sceneGroup.add(this.flareMesh);
    sceneGroup.add(this.flareLight);
  }

  public resetNear(playerPos: THREE.Vector3, keepSpoken = false): void {
    this.state = 'follow';
    this.distractCooldown = 0;
    this.stuckTimer = 0;
    this.flareTimer = 0;
    this.flareMesh.visible = false;
    this.flareLight.intensity = 0;
    this.hintCooldown = 1.5;
    if (!keepSpoken) this.spokenFlags.clear();

    const ax = playerPos.x - 1.7;
    const az = playerPos.z + 1.2;
    this.rig.root.position.set(ax, forestGroundHeightAt(ax, az), az);
  }

  public triggerDistraction(
    playerPos: THREE.Vector3,
    playerYaw: number,
    enemies: EnemyAgent[],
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

    // Throw flare to the right flank away from Clara
    const rightX = Math.cos(playerYaw);
    const rightZ = -Math.sin(playerYaw);
    const base = targetEnemy ? targetEnemy.getPosition() : playerPos;
    const fx = base.x + rightX * 6.5;
    const fz = base.z + rightZ * 6.5;
    this.flarePos.set(fx, forestGroundHeightAt(fx, fz) + 0.16, fz);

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
        speaker: 'Tomás',
        text:
          lured > 0
            ? '¡Ey, cosa fea, por aquí! ¡Clara, aprovecha ahora!'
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
    obstacles: CircleObstacle[],
    hasBat: boolean,
    batteryPercent: number,
    portalDistance: number,
    playerHealth: number,
  ): AllyUpdateOutput {
    this.distractCooldown = Math.max(0, this.distractCooldown - dt);
    this.hintCooldown = Math.max(0, this.hintCooldown - dt);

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

    // Follow offset slightly behind and to Clara's left shoulder
    const backX = Math.sin(playerYaw);
    const backZ = Math.cos(playerYaw);
    const leftX = -Math.cos(playerYaw);
    const leftZ = Math.sin(playerYaw);

    this._desiredPos.set(
      playerPos.x + backX * 2.1 + leftX * 1.5,
      0,
      playerPos.z + backZ * 2.1 + leftZ * 1.5,
    );

    const pos = this.rig.root.position;
    const distToPlayer = Math.hypot(playerPos.x - pos.x, playerPos.z - pos.z);
    this._moveDir.set(this._desiredPos.x - pos.x, 0, this._desiredPos.z - pos.z);
    const distToSpot = this._moveDir.length();

    let speed = 0;
    if (distToSpot > 0.75) {
      this._moveDir.divideScalar(distToSpot);
      // Scale speed smoothly with distance so Tomás keeps up even when Clara sprints
      speed = THREE.MathUtils.clamp(
        2.4 + distToSpot * ALLY_BALANCE.speedDistanceSlope,
        ALLY_BALANCE.minSpeed,
        ALLY_BALANCE.maxSpeed,
      );
      const prevX = pos.x;
      const prevZ = pos.z;
      const nextX = pos.x + this._moveDir.x * speed * dt;
      const nextZ = pos.z + this._moveDir.z * speed * dt;
      const resolved = resolveForestMovement(nextX, nextZ, 0.42, obstacles);
      pos.x = resolved.x;
      pos.z = resolved.z;

      const moved = Math.hypot(pos.x - prevX, pos.z - prevZ);
      if (distToSpot > 2.4 && moved < speed * dt * 0.25) {
        this.stuckTimer += dt;
      } else {
        this.stuckTimer = Math.max(0, this.stuckTimer - dt * 2);
      }

      const desiredYaw = Math.atan2(this._moveDir.x, this._moveDir.z);
      let diff = desiredYaw - this.rig.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.rig.root.rotation.y += diff * Math.min(1, dt * 8);
    } else {
      this.stuckTimer = 0;
    }

    // If too far or stuck on obstacles, warp behind Clara out of camera view
    if (distToPlayer > ALLY_BALANCE.warpDistance || this.stuckTimer > ALLY_BALANCE.stuckWarpTime) {
      const warpX = playerPos.x + backX * ALLY_BALANCE.warpBehindDistance + leftX * 1.5;
      const warpZ = playerPos.z + backZ * ALLY_BALANCE.warpBehindDistance + leftZ * 1.5;
      const resolvedWarp = resolveForestMovement(warpX, warpZ, 0.42, obstacles);
      pos.x = resolvedWarp.x;
      pos.z = resolvedWarp.z;
      this.rig.root.rotation.y = Math.atan2(playerPos.x - pos.x, playerPos.z - pos.z);
      this.stuckTimer = 0;
    }

    pos.y = forestGroundHeightAt(pos.x, pos.z);

    // Limb animation
    this.animPhase += dt * (speed > 0.1 ? 3.5 + speed * 1.6 : 1.5);
    const stride = speed > 0.1 ? 0.55 : 0.04;
    this.rig.leftLeg.rotation.x = Math.sin(this.animPhase) * stride;
    this.rig.rightLeg.rotation.x = -Math.sin(this.animPhase) * stride;
    this.rig.leftArm.rotation.x = -Math.sin(this.animPhase) * stride * 0.75;
    this.rig.rightArm.rotation.x = -0.45 + Math.sin(this.animPhase) * stride * 0.25; // holds walkie-talkie up

    // Emergency auto-distract if Clara is low health and a monster is right on top of her
    let nearestEnemyDist = 999;
    for (const e of enemies) {
      if (e.state === 'defeated') continue;
      const d = e.getPosition().distanceTo(playerPos);
      if (d < nearestEnemyDist) nearestEnemyDist = d;
    }

    if (
      nearestEnemyDist < ALLY_BALANCE.autoDistractEnemyDist &&
      playerHealth <= ALLY_BALANCE.autoDistractHealthThreshold &&
      this.distractCooldown <= 0
    ) {
      const auto = this.triggerDistraction(playerPos, playerYaw, enemies);
      if (auto.success) {
        triggeredDistraction = true;
        hintCue = auto.cue;
        this.hintCooldown = 4.5;
      }
    }

    // Contextual story & gameplay hints
    if (!hintCue && this.hintCooldown <= 0) {
      if (!this.spokenFlags.has('start_guide') && playerPos.z > -2) {
        this.spokenFlags.add('start_guide');
        hintCue = {
          speaker: 'Tomás',
          text: 'Sigue los postes. Si apagas la linterna y te agachas detrás de los árboles, casi no te ven.',
          tone: 'ally',
        };
        this.hintCooldown = 6.5;
      } else if (!this.spokenFlags.has('first_enemy') && nearestEnemyDist < 14) {
        this.spokenFlags.add('first_enemy');
        this.state = 'warn';
        hintCue = {
          speaker: 'Tomás',
          text: '¡Shh! Uno patrulla adelante. Rodéalo a oscuras, paralízalo con el haz fuerte o dime que lo distraiga.',
          tone: 'ally',
        };
        this.hintCooldown = 6.0;
      } else if (!this.spokenFlags.has('bat_hint') && !hasBat && playerPos.z < -36 && playerPos.z > -50) {
        this.spokenFlags.add('bat_hint');
        hintCue = {
          speaker: 'Tomás',
          text: 'En esa caseta a la derecha hay un bate, por si quieres defenderte... o podemos seguir en silencio.',
          tone: 'ally',
        };
        this.hintCooldown = 6.0;
      } else if (!this.spokenFlags.has('low_battery') && batteryPercent < 28) {
        this.spokenFlags.add('low_battery');
        hintCue = {
          speaker: 'Tomás',
          text: '¡La batería de la linterna baja rápido! Busca pilas con brillo azul junto al sendero.',
          tone: 'ally',
        };
        this.hintCooldown = 6.0;
      } else if (!this.spokenFlags.has('portal_near') && portalDistance < 24) {
        this.spokenFlags.add('portal_near');
        hintCue = {
          speaker: 'Tomás',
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
