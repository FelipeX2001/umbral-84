import * as THREE from 'three';
import { CharacterLibrary, EnemyRig } from '../assets/characterLibrary';
import {
  BAT_BALANCE,
  ENEMY_AI_BALANCE,
  ENEMY_ARCHETYPE_BALANCE,
  EnemyArchetypeStats,
  PHANTOM_BALANCE,
} from '../balance';
import { WorldAdapter } from '../levels/worldAdapter';
import { EnemyAIState, EnemyArchetype, EnemySpawnConfig, Postura, Vec2 } from '../types';

export interface PlayerPerceptionInput {
  playerPos: THREE.Vector3;
  flashlightOn: boolean;
  flashlightFocused: boolean;
  isMoving: boolean;
  isSprinting: boolean;
  postura: Postura;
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
  blockedByPhantom?: boolean;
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
  private phantomFloatPhase = Math.random() * Math.PI * 2;
  private phantomOpacity: number = PHANTOM_BALANCE.darkOpacity;
  private hurtFlashTimer = 0;
  private defeatFallProgress = 0;

  private readonly _toPlayer = new THREE.Vector3();
  private readonly _toTarget = new THREE.Vector3();
  private readonly _redColor = new THREE.Color(0xdc2626);
  private readonly _alertColor = new THREE.Color(0xff3b30);
  private readonly _resistColor = new THREE.Color(0xd97706);
  private readonly _stunColor = new THREE.Color(0xbae6fd);
  private readonly _phantomGlowColor = new THREE.Color(0x93c5fd);
  private readonly _hitEmissiveColor = new THREE.Color(0x94a3b8);

  private readonly world: WorldAdapter;

  constructor(
    spawn: EnemySpawnConfig,
    library: CharacterLibrary,
    contactShadowTex: THREE.Texture,
    world: WorldAdapter,
  ) {
    this.id = spawn.id;
    this.archetype = spawn.archetype;
    this.spawn = spawn;
    this.world = world;
    this.stats = ENEMY_ARCHETYPE_BALANCE[spawn.archetype];
    this.health = this.stats.maxHealth;
    this.patrolPoints =
      spawn.patrolPoints.length > 0 ? spawn.patrolPoints : [{ x: spawn.x, z: spawn.z }];
    this.rig = library.createEnemyRig(spawn.archetype, contactShadowTex);
    this.reset();
  }

  private setGlow(color: THREE.Color, intensity: number): void {
    this.rig.eyeCoreMat.emissive.copy(color);
    this.rig.eyeCoreMat.emissiveIntensity = intensity;
    if (this.rig.secondaryGlowMat) {
      this.rig.secondaryGlowMat.emissive.copy(color);
      this.rig.secondaryGlowMat.emissiveIntensity = intensity * 0.92;
    }
  }

  private applyPhantomOpacity(opacity: number): void {
    for (let i = 0; i < this.rig.allMaterials.length; i++) {
      const mat = this.rig.allMaterials[i];
      mat.opacity = opacity;
    }
    (this.rig.contactShadow.material as THREE.MeshBasicMaterial).opacity = opacity * 0.42;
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
    this.phantomOpacity = PHANTOM_BALANCE.darkOpacity;

    const y = this.world.floorHeightAt(this.spawn.x, this.spawn.z, 0);
    this.rig.root.position.set(this.spawn.x, y, this.spawn.z);
    this.rig.root.rotation.set(0, 0, 0);
    this.rig.root.visible = true;

    // Restore every animated node to its exact GLB rest pose
    this.rig.torso.position.copy(this.rig.rest.torso.position);
    this.rig.torso.rotation.copy(this.rig.rest.torso.rotation);
    this.rig.head.position.copy(this.rig.rest.head.position);
    this.rig.head.rotation.copy(this.rig.rest.head.rotation);
    this.rig.leftArm.position.copy(this.rig.rest.leftArm.position);
    this.rig.leftArm.rotation.copy(this.rig.rest.leftArm.rotation);
    this.rig.rightArm.position.copy(this.rig.rest.rightArm.position);
    this.rig.rightArm.rotation.copy(this.rig.rest.rightArm.rotation);
    this.rig.leftLeg.position.copy(this.rig.rest.leftLeg.position);
    this.rig.leftLeg.rotation.copy(this.rig.rest.leftLeg.rotation);
    this.rig.rightLeg.position.copy(this.rig.rest.rightLeg.position);
    this.rig.rightLeg.rotation.copy(this.rig.rest.rightLeg.rotation);
    this.rig.tail.position.copy(this.rig.rest.tail.position);
    this.rig.tail.rotation.copy(this.rig.rest.tail.rotation);
    this.rig.jaw.position.copy(this.rig.rest.jaw.position);
    this.rig.jaw.rotation.copy(this.rig.rest.jaw.rotation);

    // Keep pelaje color white (vertex colors intact); reset emissive flash
    this.rig.bodyMat.color.setHex(0xffffff);
    this.rig.bodyMat.emissive.setHex(0x000000);
    this.rig.bodyMat.emissiveIntensity = 0;

    if (this.archetype === 'phantom') {
      this.setGlow(this._phantomGlowColor, 1.8);
      this.applyPhantomOpacity(PHANTOM_BALANCE.darkOpacity);
    } else {
      this.setGlow(this._redColor, 2.4);
    }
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
   * - Phantom: immune to the bat unless stunned first.
   * - Stunned enemy: full damage and stronger collision-safe knockback.
   * - Unstunned enemy: low damage, light knockback, NO stun.
   */
  public applyBatHit(
    knockbackDir: THREE.Vector3,
    world: WorldAdapter,
    playerPos: THREE.Vector3,
  ): BatHitResult {
    if (this.state === 'defeated') {
      return { hit: false, defeated: false, wasStunned: false };
    }

    const wasStunned = this.state === 'stunned';
    if (this.archetype === 'phantom' && !wasStunned) {
      return { hit: false, defeated: false, wasStunned: false, blockedByPhantom: true };
    }

    const damage = wasStunned ? BAT_BALANCE.damageStunned : BAT_BALANCE.damageUnstunned;
    const pushDist = wasStunned ? BAT_BALANCE.knockbackStunned : BAT_BALANCE.knockbackUnstunned;

    this.health -= damage;
    this.hurtFlashTimer = 0.24;

    // Knockback: phantom passes through trees/rocks; solid enemies respect obstacles
    const pos = this.rig.root.position;
    const resolved = world.moveActor(
      pos.x,
      pos.z,
      pos.y,
      knockbackDir.x * pushDist,
      knockbackDir.z * pushDist,
      this.stats.actorRadius,
      this.rig.height,
      this.archetype === 'phantom',
    );
    pos.x = resolved.x;
    pos.y = resolved.y;
    pos.z = resolved.z;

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
    world: WorldAdapter,
  ): { detected: boolean; hasSight: boolean } {
    const pos = this.rig.root.position;
    const playerPos = perception.playerPos;

    // 1. Vision check (obstacles block sight)
    let visionRange: number = ENEMY_AI_BALANCE.visionRangeDarkStanding;
    if (perception.flashlightFocused) {
      visionRange = ENEMY_AI_BALANCE.visionRangeFlashlightFocused;
    } else if (perception.flashlightOn) {
      visionRange = ENEMY_AI_BALANCE.visionRangeFlashlightOn;
    } else if (perception.postura === 'acostado') {
      visionRange = ENEMY_AI_BALANCE.visionRangeDarkProne;
    } else if (perception.postura === 'agachado') {
      visionRange = ENEMY_AI_BALANCE.visionRangeDarkCrouched;
    }

    let hasSight = false;
    if (dist <= visionRange) {
      const clearLos = world.hasLineOfSight(
        pos.x,
        pos.y + this.rig.height * 0.72,
        pos.z,
        playerPos.x,
        playerPos.y + 0.75,
        playerPos.z,
      );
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

    // 2. Hearing check (sprinting carries far; prone crawl is quietest)
    let heard = false;
    if (perception.isMoving) {
      const hearingRange = perception.isSprinting
        ? ENEMY_AI_BALANCE.hearingRangeSprint
        : perception.postura === 'acostado'
          ? ENEMY_AI_BALANCE.hearingRangeProneMove
          : perception.postura === 'agachado'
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
    isIlluminatedByLight: boolean,
    world: WorldAdapter,
  ): EnemyUpdateResult {
    const result: EnemyUpdateResult = {
      didAttackPlayer: false,
      damage: 0,
      justStunned: false,
      justAlerted: false,
      distanceToPlayer: 999,
    };

    const isPhantom = this.archetype === 'phantom';
    const isFast = this.archetype === 'fast_weak';
    const rest = this.rig.rest;

    if (this.state === 'defeated') {
      this.defeatFallProgress = Math.min(1, this.defeatFallProgress + dt * 2.2);
      if (isPhantom) {
        this.applyPhantomOpacity(Math.max(0, this.phantomOpacity * (1 - this.defeatFallProgress)));
        this.rig.root.position.y += dt * 0.45;
      } else {
        this.rig.root.rotation.x = this.defeatFallProgress * (Math.PI * 0.48);
        if (this.defeatFallProgress >= 1) {
          this.rig.root.position.y -= dt * 0.35;
        }
      }
      this.setGlow(isPhantom ? this._phantomGlowColor : this._redColor, Math.max(0, 2.5 * (1 - this.defeatFallProgress)));
      this.rig.bodyMat.emissiveIntensity = 0;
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

    const senses = this.sensePlayer(perception, dist, world);
    const defaultGlow = isPhantom ? this._phantomGlowColor : this._redColor;

    let moveSpeed = 0;
    let targetX = pos.x;
    let targetZ = pos.z;

    if (this.state === 'stunned') {
      this.stunTimer -= dt;
      this.setGlow(this._stunColor, 3.2);

      if (this.stunTimer <= 0) {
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
      this.setGlow(this.lightResistTimer > 0 ? this._resistColor : defaultGlow, 1.9);

      if (this.distractTimer <= 0) {
        this.state = 'patrol';
      }
    } else if (this.state === 'alert') {
      this.alertTimer -= dt;
      if (senses.detected) {
        this.lastKnownPlayerPos.copy(playerPos);
      }
      this.turnToward(this.lastKnownPlayerPos.x, this.lastKnownPlayerPos.z, dt, 5.5);
      this.setGlow(this.lightResistTimer > 0 ? this._resistColor : this._alertColor, 3.4);

      if (this.alertTimer <= 0) {
        this.searchingLastKnown = !senses.detected;
        this.searchTimer = ENEMY_AI_BALANCE.searchDuration;
        this.state = 'chase';
      }
    } else if (this.state === 'attack') {
      this.attackTimer -= dt;
      this.setGlow(
        this.lightResistTimer > 0 ? this._resistColor : this._alertColor,
        this.attackHitApplied ? 2.2 : 3.8,
      );

      if (!this.attackHitApplied) {
        this.turnToward(playerPos.x, playerPos.z, dt, 6.0);
        if (this.attackTimer <= 0) {
          this.attackHitApplied = true;
          this.attackTimer = ENEMY_AI_BALANCE.attackRecovery;

          // Damage ONLY lands if protagonist is still within hit range (and unobstructed for physical enemies)
          const canReach =
            dist <= this.stats.attackHitRange &&
            (isPhantom ||
              world.hasLineOfSight(
                pos.x,
                pos.y + this.rig.height * 0.72,
                pos.z,
                playerPos.x,
                playerPos.y + 0.75,
                playerPos.z,
              ));
          if (canReach) {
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

        if (dist <= this.stats.attackRange && (isPhantom || senses.hasSight)) {
          this.state = 'attack';
          this.attackTimer = ENEMY_AI_BALANCE.attackWindup;
          this.attackHitApplied = false;
          moveSpeed = 0;
        } else {
          targetX = playerPos.x;
          targetZ = playerPos.z;
          moveSpeed = dist > this.stats.attackRange * 0.78 ? this.stats.chaseSpeed : 0;
        }
        this.setGlow(this.lightResistTimer > 0 ? this._resistColor : defaultGlow, 3.1);
      } else {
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
        this.setGlow(this.lightResistTimer > 0 ? this._resistColor : defaultGlow, 2.3);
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
        this.setGlow(this.lightResistTimer > 0 ? this._resistColor : defaultGlow, 1.9);
      }
    }

    // Apply movement & smooth yaw (phantom glides through trees and rocks)
    this._toTarget.set(targetX - pos.x, 0, targetZ - pos.z);
    const targetDist = this._toTarget.length();
    if (moveSpeed > 0 && targetDist > 0.05) {
      this._toTarget.divideScalar(targetDist);
      const resolved = world.moveActor(
        pos.x,
        pos.z,
        pos.y,
        this._toTarget.x * moveSpeed * dt,
        this._toTarget.z * moveSpeed * dt,
        this.stats.actorRadius,
        this.rig.height,
        isPhantom,
      );
      pos.x = resolved.x;
      pos.y = resolved.y;
      pos.z = resolved.z;

      this.turnToward(targetX, targetZ, dt, isFast ? 9.0 : isPhantom ? 5.2 : 6.5);
    } else {
      // Ground snap
      pos.y = world.floorHeightAt(pos.x, pos.z, pos.y);
    }

    // Procedural animation — ALL offsets are strictly relative to rest poses
    const phaseRate = isPhantom
      ? PHANTOM_BALANCE.floatSpeed
      : isFast
        ? moveSpeed > 0.1
          ? 5.2 + moveSpeed * 2.1
          : 2.4
        : moveSpeed > 0.1
          ? 3.2 + moveSpeed * 1.4
          : 1.6;
    this.animPhase += dt * phaseRate;
    this.phantomFloatPhase += dt * PHANTOM_BALANCE.floatSpeed;

    // Jaw opening amount (growling in alert, snapping in attack)
    let jawOpen = 0;
    if (this.state === 'alert') {
      const alertP = 1 - Math.max(0, this.alertTimer) / ENEMY_AI_BALANCE.alertDuration;
      jawOpen = 0.45 + Math.sin(alertP * Math.PI) * 0.22 + Math.sin(this.animPhase * 12) * 0.04;
    } else if (this.state === 'attack') {
      if (!this.attackHitApplied) {
        const windP = 1 - Math.max(0, this.attackTimer) / ENEMY_AI_BALANCE.attackWindup;
        jawOpen = 0.28 + windP * 0.34;
      } else {
        const recP = 1 - Math.max(0, this.attackTimer) / ENEMY_AI_BALANCE.attackRecovery;
        jawOpen = Math.max(0, 0.72 * (1 - recP * 1.35));
      }
    } else if (this.state === 'stunned') {
      jawOpen = 0.24 + Math.sin(this.animPhase * 10) * 0.08;
    } else if (this.state === 'chase' && !this.searchingLastKnown) {
      jawOpen = 0.14 + Math.sin(this.animPhase * 1.5) * 0.05;
    }
    this.rig.jaw.rotation.x = rest.jaw.rotation.x + jawOpen;

    if (isPhantom) {
      // Phantom transparency: nearly invisible in dark (0.14), solid under flashlight (0.94)
      const shouldReveal = isIlluminatedByLight || isHitByFocusedLight || this.state === 'stunned';
      const targetOpacity = shouldReveal ? PHANTOM_BALANCE.litOpacity : PHANTOM_BALANCE.darkOpacity;
      this.phantomOpacity +=
        (targetOpacity - this.phantomOpacity) * Math.min(1, dt * PHANTOM_BALANCE.opacityLerpSpeed);
      this.applyPhantomOpacity(this.phantomOpacity);

      // Float & undulate smoothly; keep arms near their forward-extended rest pose!
      const bob = Math.sin(this.phantomFloatPhase) * PHANTOM_BALANCE.floatAmplitude;
      const sway = Math.sin(this.phantomFloatPhase * 0.72);
      this.rig.torso.position.y = rest.torso.position.y + PHANTOM_BALANCE.floatHeight + bob;
      this.rig.torso.rotation.z = rest.torso.rotation.z + sway * 0.09;

      if (this.state === 'stunned') {
        this.rig.torso.rotation.x = rest.torso.rotation.x - 0.16 + Math.sin(this.animPhase * 8) * 0.08;
        this.rig.head.rotation.y = rest.head.rotation.y + Math.sin(this.animPhase * 12) * 0.34;
        this.rig.head.rotation.z = rest.head.rotation.z + Math.cos(this.animPhase * 10) * 0.12;
        this.rig.leftArm.rotation.x = rest.leftArm.rotation.x + Math.sin(this.animPhase * 9) * 0.14;
        this.rig.rightArm.rotation.x = rest.rightArm.rotation.x - Math.sin(this.animPhase * 9) * 0.14;
      } else if (this.state === 'alert') {
        const alertP = 1 - Math.max(0, this.alertTimer) / ENEMY_AI_BALANCE.alertDuration;
        this.rig.torso.rotation.x = rest.torso.rotation.x - 0.08 + alertP * 0.12;
        this.rig.head.rotation.y = rest.head.rotation.y + Math.sin(alertP * Math.PI * 1.5) * 0.42;
        this.rig.head.rotation.z = rest.head.rotation.z + 0.14;
        this.rig.leftArm.rotation.x = rest.leftArm.rotation.x + Math.sin(alertP * Math.PI) * 0.1;
        this.rig.rightArm.rotation.x = rest.rightArm.rotation.x + Math.sin(alertP * Math.PI) * 0.1;
      } else if (this.state === 'attack') {
        if (!this.attackHitApplied) {
          const windP = 1 - Math.max(0, this.attackTimer) / ENEMY_AI_BALANCE.attackWindup;
          this.rig.torso.position.y = rest.torso.position.y + PHANTOM_BALANCE.floatHeight + windP * 0.16;
          this.rig.torso.rotation.x = rest.torso.rotation.x - 0.14 * windP;
          this.rig.leftArm.rotation.x = rest.leftArm.rotation.x - 0.14 * windP;
          this.rig.rightArm.rotation.x = rest.rightArm.rotation.x - 0.14 * windP;
          this.rig.head.rotation.y = rest.head.rotation.y;
          this.rig.head.rotation.z = rest.head.rotation.z;
        } else {
          const recP = 1 - Math.max(0, this.attackTimer) / ENEMY_AI_BALANCE.attackRecovery;
          const lunge = Math.max(0, 1 - recP * 1.5);
          this.rig.torso.rotation.x = rest.torso.rotation.x + 0.24 * lunge;
          this.rig.leftArm.rotation.x = rest.leftArm.rotation.x + 0.18 * lunge;
          this.rig.rightArm.rotation.x = rest.rightArm.rotation.x + 0.18 * lunge;
          this.rig.head.rotation.y = rest.head.rotation.y + Math.sin(recP * Math.PI) * 0.14;
          this.rig.head.rotation.z = rest.head.rotation.z;
        }
      } else {
        const chasing = this.state === 'chase' && !this.searchingLastKnown;
        this.rig.torso.rotation.x = rest.torso.rotation.x + (chasing ? 0.16 : 0.06);
        this.rig.head.rotation.y =
          rest.head.rotation.y +
          (this.searchingLastKnown && moveSpeed < 0.1
            ? Math.sin(this.phantomFloatPhase * 1.6) * 0.55
            : Math.sin(this.phantomFloatPhase * 0.85) * 0.16);
        this.rig.head.rotation.z = rest.head.rotation.z + sway * 0.08;
        // Subtle ghostly float drift around extended rest arm pose
        this.rig.leftArm.rotation.x = rest.leftArm.rotation.x + Math.sin(this.phantomFloatPhase * 1.1) * 0.08;
        this.rig.rightArm.rotation.x = rest.rightArm.rotation.x - Math.sin(this.phantomFloatPhase * 1.1) * 0.08;
      }
    } else if (this.state === 'stunned') {
      this.rig.torso.position.y = rest.torso.position.y;
      this.rig.torso.rotation.x = rest.torso.rotation.x - 0.28 + Math.sin(this.animPhase * 10) * 0.07;
      this.rig.torso.rotation.z = rest.torso.rotation.z;
      this.rig.leftArm.rotation.x = rest.leftArm.rotation.x - 1.35 + Math.sin(this.animPhase * 9) * 0.22;
      this.rig.rightArm.rotation.x = rest.rightArm.rotation.x - 1.35 - Math.sin(this.animPhase * 9) * 0.22;
      this.rig.head.rotation.y = rest.head.rotation.y + Math.sin(this.animPhase * 14) * 0.34;
      this.rig.head.rotation.z = rest.head.rotation.z + Math.cos(this.animPhase * 12) * 0.14;
      this.rig.tail.rotation.y = rest.tail.rotation.y + Math.sin(this.animPhase * 12) * 0.2;
    } else {
      this.rig.head.rotation.z = rest.head.rotation.z;
      this.rig.torso.rotation.z = rest.torso.rotation.z;

      if (this.state === 'alert') {
        const alertP = 1 - Math.max(0, this.alertTimer) / ENEMY_AI_BALANCE.alertDuration;
        this.rig.leftLeg.rotation.x = rest.leftLeg.rotation.x + 0.08;
        this.rig.rightLeg.rotation.x = rest.rightLeg.rotation.x - 0.08;
        this.rig.torso.position.y = rest.torso.position.y + (isFast ? -0.06 : -0.02);
        this.rig.torso.rotation.x =
          rest.torso.rotation.x + (isFast ? 0.32 - alertP * 0.12 : -0.06 + alertP * 0.16);
        this.rig.head.rotation.y = rest.head.rotation.y + Math.sin(alertP * Math.PI * 1.6) * 0.5;
        this.rig.head.rotation.z = rest.head.rotation.z + (isFast ? 0.24 : 0.14);
        this.rig.leftArm.rotation.x = rest.leftArm.rotation.x + (isFast ? -0.6 : -0.5);
        this.rig.rightArm.rotation.x = rest.rightArm.rotation.x + (isFast ? -0.6 : -0.5);
        this.rig.tail.rotation.y = rest.tail.rotation.y + Math.sin(alertP * Math.PI * 3) * 0.32;
      } else if (this.state === 'attack') {
        if (!this.attackHitApplied) {
          const windP = 1 - Math.max(0, this.attackTimer) / ENEMY_AI_BALANCE.attackWindup;
          this.rig.leftLeg.rotation.x = rest.leftLeg.rotation.x - 0.22 * windP;
          this.rig.rightLeg.rotation.x = rest.rightLeg.rotation.x + 0.22 * windP;
          if (isFast) {
            this.rig.torso.position.y = rest.torso.position.y - windP * 0.14;
            this.rig.torso.rotation.x = rest.torso.rotation.x + 0.34 + windP * 0.22;
            this.rig.leftArm.rotation.x = rest.leftArm.rotation.x - 0.95 - windP * 0.55;
            this.rig.rightArm.rotation.x = rest.rightArm.rotation.x - 0.95 - windP * 0.55;
          } else {
            this.rig.torso.position.y = rest.torso.position.y + windP * 0.07;
            this.rig.torso.rotation.x = rest.torso.rotation.x - 0.2 * windP;
            this.rig.leftArm.rotation.x = rest.leftArm.rotation.x - 1.75 * windP - 0.3;
            this.rig.rightArm.rotation.x = rest.rightArm.rotation.x - 1.75 * windP - 0.3;
          }
          this.rig.head.rotation.y = rest.head.rotation.y;
        } else {
          const recP = 1 - Math.max(0, this.attackTimer) / ENEMY_AI_BALANCE.attackRecovery;
          const strikeFade = Math.max(0, 1 - recP * 1.4);
          this.rig.torso.position.y =
            rest.torso.position.y + (isFast ? -0.04 + strikeFade * 0.06 : -0.03);
          this.rig.torso.rotation.x =
            rest.torso.rotation.x +
            (isFast ? 0.52 : 0.36) * strikeFade +
            (isFast ? 0.24 : 0.1) * (1 - strikeFade);
          this.rig.leftArm.rotation.x =
            rest.leftArm.rotation.x - 0.25 * strikeFade - 0.4 * (1 - strikeFade);
          this.rig.rightArm.rotation.x =
            rest.rightArm.rotation.x - 0.25 * strikeFade - 0.4 * (1 - strikeFade);
          this.rig.head.rotation.y = rest.head.rotation.y + Math.sin(recP * Math.PI) * 0.18;
        }
      } else if (isFast) {
        // Wolf (lobo): predatory low hunch and snappy stride
        const chasing = this.state === 'chase' && !this.searchingLastKnown;
        const stride = moveSpeed > 0.1 ? (chasing ? 0.78 : 0.52) : 0.06;
        this.rig.leftLeg.rotation.x = rest.leftLeg.rotation.x + Math.sin(this.animPhase) * stride;
        this.rig.rightLeg.rotation.x = rest.rightLeg.rotation.x - Math.sin(this.animPhase) * stride;
        const bob = moveSpeed > 0.1 ? Math.abs(Math.sin(this.animPhase)) * 0.07 : 0;
        this.rig.torso.position.y = rest.torso.position.y + (chasing ? -0.08 : -0.02) - bob;
        this.rig.torso.rotation.x = rest.torso.rotation.x + (chasing ? 0.42 : 0.22);

        if (this.searchingLastKnown && moveSpeed < 0.1) {
          this.rig.head.rotation.y = rest.head.rotation.y + Math.sin(this.animPhase * 1.1) * 0.62;
          this.rig.head.rotation.z = rest.head.rotation.z + Math.cos(this.animPhase * 1.1) * 0.18;
        } else {
          this.rig.head.rotation.y = rest.head.rotation.y + Math.sin(this.animPhase * 0.9) * 0.2;
        }

        const armBase = chasing ? -0.78 : -0.38;
        this.rig.leftArm.rotation.x = rest.leftArm.rotation.x + armBase - Math.sin(this.animPhase) * stride * 0.65;
        this.rig.rightArm.rotation.x = rest.rightArm.rotation.x + armBase + Math.sin(this.animPhase) * stride * 0.65;
        this.rig.tail.rotation.y = rest.tail.rotation.y + Math.sin(this.animPhase * 1.2) * 0.34;
      } else {
        // Demon (demonio): heavy stalking gait
        const chasing = this.state === 'chase' && !this.searchingLastKnown;
        const stride = moveSpeed > 0.1 ? 0.5 : 0.04;
        this.rig.leftLeg.rotation.x = rest.leftLeg.rotation.x + Math.sin(this.animPhase) * stride;
        this.rig.rightLeg.rotation.x = rest.rightLeg.rotation.x - Math.sin(this.animPhase) * stride;
        this.rig.torso.position.y =
          rest.torso.position.y + (moveSpeed > 0.1 ? Math.abs(Math.sin(this.animPhase)) * 0.04 : 0);
        this.rig.torso.rotation.x = rest.torso.rotation.x + (chasing ? 0.2 : 0.08);

        if (this.searchingLastKnown && moveSpeed < 0.1) {
          this.rig.head.rotation.y = rest.head.rotation.y + Math.sin(this.animPhase * 0.9) * 0.58;
        } else {
          this.rig.head.rotation.y = rest.head.rotation.y + Math.sin(this.animPhase * 0.5) * 0.14;
        }

        const armBase = chasing ? -0.72 : -0.2;
        this.rig.leftArm.rotation.x = rest.leftArm.rotation.x + armBase - Math.sin(this.animPhase) * stride * 0.45;
        this.rig.rightArm.rotation.x = rest.rightArm.rotation.x + armBase + Math.sin(this.animPhase) * stride * 0.45;
        this.rig.tail.rotation.y = rest.tail.rotation.y + Math.sin(this.animPhase * 0.8) * 0.26;
      }
    }

    // Visual flash when hit by light or bat: use emissive, NEVER darken pelaje base color!
    if (this.hurtFlashTimer > 0) {
      this.rig.bodyMat.emissive.copy(this._hitEmissiveColor);
      this.rig.bodyMat.emissiveIntensity = 0.85;
    } else {
      this.rig.bodyMat.emissiveIntensity = 0;
    }

    return result;
  }
}
