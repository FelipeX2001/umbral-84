import * as THREE from 'three';
import { createEnemyModel, EnemyRig } from '../assets/models';
import {
  BAT_BALANCE,
  ENEMY_AI_BALANCE,
  ENEMY_ARCHETYPE_BALANCE,
  EnemyArchetypeStats,
} from '../balance';
import {
  CircleObstacle,
  forestGroundHeightAt,
  hasLineOfSight,
  resolveForestMovement,
} from '../levels/terrain';
import { EnemyAIState, EnemyArchetype, EnemySpawnConfig, Vec2 } from '../types';

export interface PlayerPerceptionInput {
  playerPos: THREE.Vector3;
  flashlightOn: boolean;
  flashlightFocused: boolean;
  isMoving: boolean;
  isSprinting: boolean;
  isCrouching: boolean;
}

export interface EnemyUpdateResult {
  didAttackPlayer: boolean;
  damage: number;
  justStunned: boolean;
  justAlerted: boolean;
  distanceToPlayer: number;
}

export interface BatHitResult {
  hit: boolean;
  defeated: boolean;
  wasStunned: boolean;
}

export class EnemyAgent {
  public readonly id: string;
  public readonly archetype: EnemyArchetype;
  public readonly stats: EnemyArchetypeStats;
  public readonly rig: EnemyRig;
  public state: EnemyAIState = 'patrol';
  public health: number;

  private readonly spawn: EnemySpawnConfig;
  private readonly patrolPoints: Vec2[];
  private patrolIndex = 0;

  private stunMeter = 0;
  private stunTimer = 0;
  private lightResistTimer = 0;

  private alertTimer = 0;
  private attackTimer = 0;
  private attackHitApplied = false;

  private searchingLastKnown = false;
  private searchTimer = 0;
  private lastKnownPlayerPos = new THREE.Vector3();

  private distractTimer = 0;
  private distractTarget = new THREE.Vector3();
  private animPhase = Math.random() * Math.PI * 2;
  private hurtFlashTimer = 0;
  private defeatFallProgress = 0;

  private readonly _toPlayer = new THREE.Vector3();
  private readonly _toTarget = new THREE.Vector3();
  private readonly _redColor = new THREE.Color(0xdc2626);
  private readonly _alertColor = new THREE.Color(0xff3b30);
  private readonly _resistColor = new THREE.Color(0xd97706);
  private readonly _stunColor = new THREE.Color(0xbae6fd);
  private readonly _baseBodyColor = new THREE.Color(0x0f121a);
  private readonly _fastBodyColor = new THREE.Color(0x141b29);
  private readonly _hitBodyColor = new THREE.Color(0x475569);

  constructor(spawn: EnemySpawnConfig, contactShadowTex: THREE.Texture) {
    this.id = spawn.id;
    this.archetype = spawn.archetype;
    this.spawn = spawn;
    this.stats = ENEMY_ARCHETYPE_BALANCE[spawn.archetype];
    this.health = this.stats.maxHealth;
    this.patrolPoints =
      spawn.patrolPoints.length > 0 ? spawn.patrolPoints : [{ x: spawn.x, z: spawn.z }];
    this.rig = createEnemyModel(spawn.archetype, contactShadowTex);
    this.reset();
  }

  public reset(): void {
    this.state = 'patrol';
    this.health = this.stats.maxHealth;
    this.stunMeter = 0;
    this.stunTimer = 0;
    this.lightResistTimer = 0;
    this.alertTimer = 0;
    this.attackTimer = 0;
    this.attackHitApplied = false;
    this.searchingLastKnown = false;
    this.searchTimer = 0;
    this.distractTimer = 0;
    this.hurtFlashTimer = 0;
    this.defeatFallProgress = 0;
    this.patrolIndex = 0;

    const y = forestGroundHeightAt(this.spawn.x, this.spawn.z);
    this.rig.root.position.set(this.spawn.x, y, this.spawn.z);
    this.rig.root.rotation.set(0, 0, 0);
    this.rig.root.visible = true;
    this.rig.torso.position.y = this.archetype === 'fast_weak' ? 0.76 : 0.96;
    this.rig.torso.rotation.set(0, 0, 0);
    this.rig.head.rotation.set(0, 0, 0);
    this.rig.eyeCoreMat.emissive.copy(this._redColor);
    this.rig.eyeCoreMat.emissiveIntensity = 2.4;
  }

  public getPosition(): THREE.Vector3 {
    return this.rig.root.position;
  }

  public isLightResistant(): boolean {
    return this.lightResistTimer > 0;
  }

  public distractTo(targetPos: THREE.Vector3, duration = 6.2): void {
    if (this.state === 'defeated' || this.state === 'stunned') return;
    this.distractTarget.copy(targetPos);
    this.distractTimer = duration;
    this.searchingLastKnown = false;
    this.attackHitApplied = false;
    this.state = 'distracted';
  }

  /**
   * Applies a bat strike.
   * - Stunned enemy: full damage and stronger collision-safe knockback.
   * - Unstunned enemy: low damage, light knockback, NO stun.
   */
  public applyBatHit(
    knockbackDir: THREE.Vector3,
    obstacles: CircleObstacle[],
    playerPos: THREE.Vector3,
  ): BatHitResult {
    if (this.state === 'defeated') {
      return { hit: false, defeated: false, wasStunned: false };
    }

    const wasStunned = this.state === 'stunned';
    const damage = wasStunned ? BAT_BALANCE.damageStunned : BAT_BALANCE.damageUnstunned;
    const pushDist = wasStunned ? BAT_BALANCE.knockbackStunned : BAT_BALANCE.knockbackUnstunned;

    this.health -= damage;
    this.hurtFlashTimer = 0.24;

    // Collision-respecting knockback
    const pos = this.rig.root.position;
    const resolved = resolveForestMovement(
      pos.x + knockbackDir.x * pushDist,
      pos.z + knockbackDir.z * pushDist,
      this.stats.actorRadius,
      obstacles,
    );
    pos.x = resolved.x;
    pos.z = resolved.z;
    pos.y = forestGroundHeightAt(pos.x, pos.z);

    if (this.health <= 0) {
      this.health = 0;
      this.state = 'defeated';
      return { hit: true, defeated: true, wasStunned };
    }

    // Unstunned hits do NOT stun; they immediately draw aggro if patrolling/distracted
    if (!wasStunned && (this.state === 'patrol' || this.state === 'distracted')) {
      this.lastKnownPlayerPos.copy(playerPos);
      this.searchingLastKnown = false;
      this.state = 'chase';
    }

    return { hit: true, defeated: false, wasStunned };
  }

  private sensePlayer(
    perception: PlayerPerceptionInput,
    dist: number,
    obstacles: CircleObstacle[],
  ): { detected: boolean; hasSight: boolean } {
    const pos = this.rig.root.position;
    const playerPos = perception.playerPos;

    // 1. Vision check (obstacles block sight)
    let visionRange: number = ENEMY_AI_BALANCE.visionRangeDarkStanding;
    if (perception.flashlightFocused) {
      visionRange = ENEMY_AI_BALANCE.visionRangeFlashlightFocused;
    } else if (perception.flashlightOn) {
      visionRange = ENEMY_AI_BALANCE.visionRangeFlashlightOn;
    } else if (perception.isCrouching) {
      visionRange = ENEMY_AI_BALANCE.visionRangeDarkCrouched;
    }

    let hasSight = false;
    if (dist <= visionRange) {
      const clearLos = hasLineOfSight(pos.x, pos.z, playerPos.x, playerPos.z, obstacles);
      if (clearLos) {
        const awareWide = this.state === 'chase' || this.state === 'alert' || this.state === 'attack';
        if (awareWide || dist <= ENEMY_AI_BALANCE.proximityDetectRadius) {
          hasSight = true;
        } else if (dist > 0.001) {
          const fwdX = Math.sin(this.rig.root.rotation.y);
          const fwdZ = Math.cos(this.rig.root.rotation.y);
          const dot = ((playerPos.x - pos.x) * fwdX + (playerPos.z - pos.z) * fwdZ) / dist;
          if (dot >= ENEMY_AI_BALANCE.visionFovHalfCos) {
            hasSight = true;
          }
        }
      }
    }

    // 2. Hearing check (sprinting carries far; crouched movement is nearly silent)
    let heard = false;
    if (perception.isMoving) {
      const hearingRange = perception.isSprinting
        ? ENEMY_AI_BALANCE.hearingRangeSprint
        : perception.isCrouching
          ? ENEMY_AI_BALANCE.hearingRangeCrouchMove
          : ENEMY_AI_BALANCE.hearingRangeWalk;
      if (dist <= hearingRange) {
        heard = true;
      }
    }

    return { detected: hasSight || heard, hasSight };
  }

  private turnToward(tx: number, tz: number, dt: number, turnSpeed: number): void {
    const pos = this.rig.root.position;
    const dx = tx - pos.x;
    const dz = tz - pos.z;
    if (dx * dx + dz * dz < 0.0004) return;
    const desiredYaw = Math.atan2(dx, dz);
    let diff = desiredYaw - this.rig.root.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.rig.root.rotation.y += diff * Math.min(1, dt * turnSpeed);
  }

  public update(
    dt: number,
    perception: PlayerPerceptionInput,
    isHitByFocusedLight: boolean,
    obstacles: CircleObstacle[],
  ): EnemyUpdateResult {
    const result: EnemyUpdateResult = {
      didAttackPlayer: false,
      damage: 0,
      justStunned: false,
      justAlerted: false,
      distanceToPlayer: 999,
    };

    if (this.state === 'defeated') {
      this.defeatFallProgress = Math.min(1, this.defeatFallProgress + dt * 2.2);
      this.rig.root.rotation.x = this.defeatFallProgress * (Math.PI * 0.48);
      this.rig.eyeCoreMat.emissiveIntensity = Math.max(0, 2.5 * (1 - this.defeatFallProgress));
      if (this.defeatFallProgress >= 1) {
        this.rig.root.position.y -= dt * 0.35;
      }
      return result;
    }

    this.hurtFlashTimer = Math.max(0, this.hurtFlashTimer - dt);
    this.lightResistTimer = Math.max(0, this.lightResistTimer - dt);

    const pos = this.rig.root.position;
    const playerPos = perception.playerPos;
    this._toPlayer.subVectors(playerPos, pos);
    this._toPlayer.y = 0;
    const dist = this._toPlayer.length();
    result.distanceToPlayer = dist;

    // Flashlight stun accumulation (blocked during 3s post-stun light resistance)
    if (isHitByFocusedLight && this.state !== 'stunned') {
      if (this.lightResistTimer <= 0) {
        this.stunMeter += dt;
        this.hurtFlashTimer = 0.09;
        if (this.stunMeter >= this.stats.stunThreshold) {
          this.state = 'stunned';
          this.stunTimer = this.stats.stunDuration;
          this.stunMeter = 0;
          this.attackHitApplied = false;
          this.lastKnownPlayerPos.copy(playerPos);
          result.justStunned = true;
        }
      }
    } else if (this.state !== 'stunned') {
      this.stunMeter = Math.max(0, this.stunMeter - dt * ENEMY_AI_BALANCE.stunDecayRate);
    }

    const senses = this.sensePlayer(perception, dist, obstacles);
    const isFast = this.archetype === 'fast_weak';

    let moveSpeed = 0;
    let targetX = pos.x;
    let targetZ = pos.z;

    if (this.state === 'stunned') {
      this.stunTimer -= dt;
      this.rig.torso.rotation.x = -0.32 + Math.sin(this.animPhase * 12) * 0.08;
      this.rig.leftArm.rotation.x = -2.15 + Math.sin(this.animPhase * 10) * 0.24;
      this.rig.rightArm.rotation.x = -2.15 - Math.sin(this.animPhase * 10) * 0.24;
      this.rig.head.rotation.y = Math.sin(this.animPhase * 18) * 0.36;
      this.rig.head.rotation.z = Math.cos(this.animPhase * 14) * 0.14;
      this.rig.eyeCoreMat.emissive.copy(this._stunColor);
      this.rig.eyeCoreMat.emissiveIntensity = 3.2;

      if (this.stunTimer <= 0) {
        // 3s resistance to flashlight stun upon recovering
        this.lightResistTimer = ENEMY_AI_BALANCE.lightResistanceDuration;
        if (senses.detected) {
          this.lastKnownPlayerPos.copy(playerPos);
          this.searchingLastKnown = false;
          this.state = 'chase';
        } else {
          this.searchingLastKnown = true;
          this.searchTimer = ENEMY_AI_BALANCE.searchDuration;
          this.state = 'chase';
        }
      }
    } else if (this.state === 'distracted') {
      this.distractTimer -= dt;
      targetX = this.distractTarget.x;
      targetZ = this.distractTarget.z;
      const dDist = Math.hypot(targetX - pos.x, targetZ - pos.z);
      moveSpeed = dDist > 1.2 ? this.stats.patrolSpeed * 1.25 : 0;
      this.rig.eyeCoreMat.emissive.copy(this.lightResistTimer > 0 ? this._resistColor : this._redColor);
      this.rig.eyeCoreMat.emissiveIntensity = 1.9;

      if (this.distractTimer <= 0) {
        this.state = 'patrol';
      }
    } else if (this.state === 'alert') {
      // Stops, turns head, growls for 0.8s before chasing
      this.alertTimer -= dt;
      if (senses.detected) {
        this.lastKnownPlayerPos.copy(playerPos);
      }
      this.turnToward(this.lastKnownPlayerPos.x, this.lastKnownPlayerPos.z, dt, 5.5);
      this.rig.eyeCoreMat.emissive.copy(this.lightResistTimer > 0 ? this._resistColor : this._alertColor);
      this.rig.eyeCoreMat.emissiveIntensity = 3.4;

      if (this.alertTimer <= 0) {
        this.searchingLastKnown = !senses.detected;
        this.searchTimer = ENEMY_AI_BALANCE.searchDuration;
        this.state = 'chase';
      }
    } else if (this.state === 'attack') {
      // 0.5s visible windup -> strike check (only hits if Clara is still in range) -> 0.7s recovery
      this.attackTimer -= dt;
      this.rig.eyeCoreMat.emissive.copy(this.lightResistTimer > 0 ? this._resistColor : this._alertColor);
      this.rig.eyeCoreMat.emissiveIntensity = this.attackHitApplied ? 2.2 : 3.8;

      if (!this.attackHitApplied) {
        // Track player slightly during windup telegraph
        this.turnToward(playerPos.x, playerPos.z, dt, 6.0);
        if (this.attackTimer <= 0) {
          this.attackHitApplied = true;
          this.attackTimer = ENEMY_AI_BALANCE.attackRecovery;

          // Damage ONLY lands if Clara is still within hit range and unobstructed
          if (
            dist <= this.stats.attackHitRange &&
            hasLineOfSight(pos.x, pos.z, playerPos.x, playerPos.z, obstacles)
          ) {
            result.didAttackPlayer = true;
            result.damage = this.stats.attackDamage;
          }
        }
      } else if (this.attackTimer <= 0) {
        this.attackHitApplied = false;
        this.state = 'chase';
        if (senses.detected) {
          this.lastKnownPlayerPos.copy(playerPos);
          this.searchingLastKnown = false;
        } else {
          this.searchingLastKnown = true;
          this.searchTimer = ENEMY_AI_BALANCE.searchDuration;
        }
      }
    } else if (this.state === 'chase') {
      if (senses.detected) {
        this.lastKnownPlayerPos.copy(playerPos);
        this.searchingLastKnown = false;
        this.searchTimer = ENEMY_AI_BALANCE.searchDuration;

        // Enter telegraphed attack if in range with clear line of sight
        if (dist <= this.stats.attackRange && senses.hasSight) {
          this.state = 'attack';
          this.attackTimer = ENEMY_AI_BALANCE.attackWindup;
          this.attackHitApplied = false;
          moveSpeed = 0;
        } else {
          targetX = playerPos.x;
          targetZ = playerPos.z;
          moveSpeed = dist > this.stats.attackRange * 0.78 ? this.stats.chaseSpeed : 0;
        }
        this.rig.eyeCoreMat.emissive.copy(this.lightResistTimer > 0 ? this._resistColor : this._redColor);
        this.rig.eyeCoreMat.emissiveIntensity = 3.1;
      } else {
        // Lost sight/sound: move to last known position and search before returning to patrol
        this.searchingLastKnown = true;
        targetX = this.lastKnownPlayerPos.x;
        targetZ = this.lastKnownPlayerPos.z;
        const distLast = Math.hypot(targetX - pos.x, targetZ - pos.z);

        if (distLast > ENEMY_AI_BALANCE.searchArriveRadius) {
          moveSpeed = this.stats.searchSpeed;
        } else {
          moveSpeed = 0;
          this.searchTimer -= dt;
          if (this.searchTimer <= 0) {
            this.searchingLastKnown = false;
            this.state = 'patrol';
          }
        }
        this.rig.eyeCoreMat.emissive.copy(this.lightResistTimer > 0 ? this._resistColor : this._redColor);
        this.rig.eyeCoreMat.emissiveIntensity = 2.3;
      }
    } else {
      // Patrol state
      if (senses.detected) {
        this.state = 'alert';
        this.alertTimer = ENEMY_AI_BALANCE.alertDuration;
        this.lastKnownPlayerPos.copy(playerPos);
        result.justAlerted = true;
        moveSpeed = 0;
      } else {
        const wp = this.patrolPoints[this.patrolIndex];
        targetX = wp.x;
        targetZ = wp.z;
        const wpDist = Math.hypot(targetX - pos.x, targetZ - pos.z);
        if (wpDist < 1.1) {
          this.patrolIndex = (this.patrolIndex + 1) % this.patrolPoints.length;
        }
        moveSpeed = this.stats.patrolSpeed;
        this.rig.eyeCoreMat.emissive.copy(this.lightResistTimer > 0 ? this._resistColor : this._redColor);
        this.rig.eyeCoreMat.emissiveIntensity = 1.9;
      }
    }

    // Apply movement & smooth yaw
    this._toTarget.set(targetX - pos.x, 0, targetZ - pos.z);
    const targetDist = this._toTarget.length();
    if (moveSpeed > 0 && targetDist > 0.05) {
      this._toTarget.divideScalar(targetDist);
      const nextX = pos.x + this._toTarget.x * moveSpeed * dt;
      const nextZ = pos.z + this._toTarget.z * moveSpeed * dt;
      const resolved = resolveForestMovement(nextX, nextZ, this.stats.actorRadius, obstacles);
      pos.x = resolved.x;
      pos.z = resolved.z;

      this.turnToward(targetX, targetZ, dt, isFast ? 9.0 : 6.5);
    }

    // Ground snap
    pos.y = forestGroundHeightAt(pos.x, pos.z);

    // Procedural animation (archetype-specific posture & state cues)
    const phaseRate = isFast
      ? moveSpeed > 0.1
        ? 5.2 + moveSpeed * 2.1
        : 2.4
      : moveSpeed > 0.1
        ? 3.2 + moveSpeed * 1.4
        : 1.6;
    this.animPhase += dt * phaseRate;

    if (this.state !== 'stunned') {
      this.rig.head.rotation.z = 0;

      if (this.state === 'alert') {
        // Stops, braces torso, snaps head sharply toward sound/sight
        const alertP = 1 - Math.max(0, this.alertTimer) / ENEMY_AI_BALANCE.alertDuration;
        this.rig.leftLeg.rotation.x = 0.08;
        this.rig.rightLeg.rotation.x = -0.08;
        this.rig.torso.position.y = isFast ? 0.68 : 0.94;
        this.rig.torso.rotation.x = isFast ? 0.58 - alertP * 0.14 : -0.06 + alertP * 0.18;
        this.rig.head.rotation.y = Math.sin(alertP * Math.PI * 1.6) * 0.55;
        this.rig.head.rotation.z = isFast ? 0.28 : 0.16;
        this.rig.leftArm.rotation.x = isFast ? -0.85 : -0.65;
        this.rig.rightArm.rotation.x = isFast ? -0.85 : -0.65;
      } else if (this.state === 'attack') {
        if (!this.attackHitApplied) {
          // Visible 0.5s windup telegraph
          const windP = 1 - Math.max(0, this.attackTimer) / ENEMY_AI_BALANCE.attackWindup;
          this.rig.leftLeg.rotation.x = -0.22 * windP;
          this.rig.rightLeg.rotation.x = 0.22 * windP;
          if (isFast) {
            // Coils low like a hound ready to pounce
            this.rig.torso.position.y = 0.76 - windP * 0.22;
            this.rig.torso.rotation.x = 0.65 + windP * 0.25;
            this.rig.leftArm.rotation.x = -1.65 - windP * 0.65;
            this.rig.rightArm.rotation.x = -1.65 - windP * 0.65;
          } else {
            // Rears up and raises both heavy claws high
            this.rig.torso.position.y = 0.96 + windP * 0.08;
            this.rig.torso.rotation.x = -0.22 * windP;
            this.rig.leftArm.rotation.x = -2.45 * windP - 0.35;
            this.rig.rightArm.rotation.x = -2.45 * windP - 0.35;
          }
          this.rig.head.rotation.y = 0;
        } else {
          // Strike lunge + 0.7s recovery follow-through
          const recP = 1 - Math.max(0, this.attackTimer) / ENEMY_AI_BALANCE.attackRecovery;
          const strikeFade = Math.max(0, 1 - recP * 1.4);
          this.rig.torso.position.y = isFast ? 0.72 + strikeFade * 0.08 : 0.92;
          this.rig.torso.rotation.x = (isFast ? 0.85 : 0.48) * strikeFade + (isFast ? 0.45 : 0.12) * (1 - strikeFade);
          this.rig.leftArm.rotation.x = -0.35 * strikeFade - 0.55 * (1 - strikeFade);
          this.rig.rightArm.rotation.x = -0.35 * strikeFade - 0.55 * (1 - strikeFade);
          this.rig.head.rotation.y = Math.sin(recP * Math.PI) * 0.18;
        }
      } else if (isFast) {
        // Distinct hunched prowling / scuttling runner animation
        const stride = moveSpeed > 0.1 ? (this.state === 'chase' && !this.searchingLastKnown ? 0.82 : 0.56) : 0.08;
        this.rig.leftLeg.rotation.x = Math.sin(this.animPhase) * stride;
        this.rig.rightLeg.rotation.x = -Math.sin(this.animPhase) * stride;
        const bob = moveSpeed > 0.1 ? Math.abs(Math.sin(this.animPhase)) * 0.09 : 0;
        this.rig.torso.position.y = (this.state === 'chase' && !this.searchingLastKnown ? 0.66 : 0.74) - bob;
        this.rig.torso.rotation.x = this.state === 'chase' && !this.searchingLastKnown ? 0.74 : 0.46;

        // Twitchy predatory head scans when searching or prowling
        if (this.searchingLastKnown && moveSpeed < 0.1) {
          this.rig.head.rotation.y = Math.sin(this.animPhase * 1.1) * 0.68;
          this.rig.head.rotation.z = Math.cos(this.animPhase * 1.1) * 0.2;
        } else {
          this.rig.head.rotation.y = Math.sin(this.animPhase * 0.9) * 0.24;
        }

        const armBase = this.state === 'chase' && !this.searchingLastKnown ? -1.15 : -0.68;
        this.rig.leftArm.rotation.x = armBase - Math.sin(this.animPhase) * stride * 0.75;
        this.rig.rightArm.rotation.x = armBase + Math.sin(this.animPhase) * stride * 0.75;
      } else {
        // Heavy, towering stalker gait
        const stride = moveSpeed > 0.1 ? 0.55 : 0.05;
        this.rig.leftLeg.rotation.x = Math.sin(this.animPhase) * stride;
        this.rig.rightLeg.rotation.x = -Math.sin(this.animPhase) * stride;
        this.rig.torso.position.y = 0.96 + (moveSpeed > 0.1 ? Math.abs(Math.sin(this.animPhase)) * 0.04 : 0);
        this.rig.torso.rotation.x = this.state === 'chase' && !this.searchingLastKnown ? 0.24 : 0.1;

        if (this.searchingLastKnown && moveSpeed < 0.1) {
          this.rig.head.rotation.y = Math.sin(this.animPhase * 0.9) * 0.62;
        } else {
          this.rig.head.rotation.y = Math.sin(this.animPhase * 0.5) * 0.15;
        }

        const armBase = this.state === 'chase' && !this.searchingLastKnown ? -0.9 : -0.25;
        this.rig.leftArm.rotation.x = armBase - Math.sin(this.animPhase) * stride * 0.5;
        this.rig.rightArm.rotation.x = armBase + Math.sin(this.animPhase) * stride * 0.5;
      }
    }

    // Visual flash when hit by light or bat
    const baseColor = isFast ? this._fastBodyColor : this._baseBodyColor;
    this.rig.bodyMat.color.copy(this.hurtFlashTimer > 0 ? this._hitBodyColor : baseColor);

    return result;
  }
}
