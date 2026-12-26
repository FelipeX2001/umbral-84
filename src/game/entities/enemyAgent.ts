import * as THREE from 'three';
import { createEnemyModel, EnemyRig } from '../assets/models';
import { CircleObstacle, forestGroundHeightAt, resolveForestMovement } from '../levels/terrain';
import { EnemyAIState, EnemyArchetype, EnemySpawnConfig, Vec2 } from '../types';

export interface EnemyStats {
  maxHealth: number;
  patrolSpeed: number;
  chaseSpeed: number;
  detectRadius: number;
  attackRange: number;
  attackDamage: number;
  stunThreshold: number;
  stunDuration: number;
}

const ARCHETYPE_STATS: Record<EnemyArchetype, EnemyStats> = {
  slow_heavy: {
    maxHealth: 100,
    patrolSpeed: 1.55,
    chaseSpeed: 2.85,
    detectRadius: 15.5,
    attackRange: 1.85,
    attackDamage: 24,
    stunThreshold: 0.72,
    stunDuration: 4.8,
  },
  fast_weak: {
    maxHealth: 55,
    patrolSpeed: 2.5,
    chaseSpeed: 4.6,
    detectRadius: 17.0,
    attackRange: 1.55,
    attackDamage: 14,
    stunThreshold: 0.45,
    stunDuration: 3.6,
  },
  boss_portal: {
    maxHealth: 320,
    patrolSpeed: 1.8,
    chaseSpeed: 3.3,
    detectRadius: 24.0,
    attackRange: 2.4,
    attackDamage: 32,
    stunThreshold: 1.25,
    stunDuration: 3.2,
  },
};

export interface EnemyUpdateResult {
  didAttackPlayer: boolean;
  damage: number;
  justStunned: boolean;
  justAlerted: boolean;
  distanceToPlayer: number;
}

export class EnemyAgent {
  public readonly id: string;
  public readonly archetype: EnemyArchetype;
  public readonly stats: EnemyStats;
  public readonly rig: EnemyRig;
  public state: EnemyAIState = 'patrol';
  public health: number;

  private readonly spawn: EnemySpawnConfig;
  private readonly patrolPoints: Vec2[];
  private patrolIndex = 0;

  private stunMeter = 0;
  private stunTimer = 0;
  private attackCooldown = 0;
  private distractTimer = 0;
  private distractTarget = new THREE.Vector3();
  private animPhase = Math.random() * Math.PI * 2;
  private hurtFlashTimer = 0;
  private defeatFallProgress = 0;

  private readonly _toPlayer = new THREE.Vector3();
  private readonly _toTarget = new THREE.Vector3();
  private readonly _redColor = new THREE.Color(0xdc2626);
  private readonly _stunColor = new THREE.Color(0xbae6fd);
  private readonly _baseBodyColor = new THREE.Color(0x0f121a);
  private readonly _hitBodyColor = new THREE.Color(0x475569);

  constructor(spawn: EnemySpawnConfig, contactShadowTex: THREE.Texture) {
    this.id = spawn.id;
    this.archetype = spawn.archetype;
    this.spawn = spawn;
    this.stats = ARCHETYPE_STATS[spawn.archetype];
    this.health = this.stats.maxHealth;
    this.patrolPoints = spawn.patrolPoints.length > 0 ? spawn.patrolPoints : [{ x: spawn.x, z: spawn.z }];
    this.rig = createEnemyModel(spawn.archetype, contactShadowTex);
    this.reset();
  }

  public reset(): void {
    this.state = 'patrol';
    this.health = this.stats.maxHealth;
    this.stunMeter = 0;
    this.stunTimer = 0;
    this.attackCooldown = 0;
    this.distractTimer = 0;
    this.hurtFlashTimer = 0;
    this.defeatFallProgress = 0;
    this.patrolIndex = 0;

    const y = forestGroundHeightAt(this.spawn.x, this.spawn.z);
    this.rig.root.position.set(this.spawn.x, y, this.spawn.z);
    this.rig.root.rotation.set(0, 0, 0);
    this.rig.root.visible = true;
    this.rig.eyeCoreMat.emissive.copy(this._redColor);
    this.rig.eyeCoreMat.emissiveIntensity = 2.6;
  }

  public getPosition(): THREE.Vector3 {
    return this.rig.root.position;
  }

  public distractTo(targetPos: THREE.Vector3, duration = 6.2): void {
    if (this.state === 'defeated' || this.state === 'stunned') return;
    this.distractTarget.copy(targetPos);
    this.distractTimer = duration;
    this.state = 'distracted';
  }

  public applyBatHit(damage: number, knockbackDir: THREE.Vector3): boolean {
    if (this.state === 'defeated') return false;
    const multiplier = this.state === 'stunned' ? 1.55 : 0.75;
    this.health -= damage * multiplier;
    this.hurtFlashTimer = 0.25;

    // Knockback
    this.rig.root.position.x += knockbackDir.x * 1.1;
    this.rig.root.position.z += knockbackDir.z * 1.1;

    if (this.health <= 0) {
      this.health = 0;
      this.state = 'defeated';
      return true;
    }

    // Brief stagger on hit
    if (this.state !== 'stunned') {
      this.stunTimer = Math.max(this.stunTimer, 0.85);
      this.state = 'stunned';
    }
    return false;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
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

    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.hurtFlashTimer = Math.max(0, this.hurtFlashTimer - dt);

    const pos = this.rig.root.position;
    this._toPlayer.subVectors(playerPos, pos);
    this._toPlayer.y = 0;
    const dist = this._toPlayer.length();
    result.distanceToPlayer = dist;

    // Flashlight stun accumulation
    if (isHitByFocusedLight && this.state !== 'stunned') {
      this.stunMeter += dt;
      this.hurtFlashTimer = 0.1;
      if (this.stunMeter >= this.stats.stunThreshold) {
        this.state = 'stunned';
        this.stunTimer = this.stats.stunDuration;
        this.stunMeter = 0;
        result.justStunned = true;
      }
    } else if (this.state !== 'stunned') {
      this.stunMeter = Math.max(0, this.stunMeter - dt * 0.45);
    }

    // State machine
    let moveSpeed = 0;
    let targetX = pos.x;
    let targetZ = pos.z;

    if (this.state === 'stunned') {
      this.stunTimer -= dt;
      // Recoil animation & pale blue stun glow
      this.rig.torso.rotation.x = -0.35 + Math.sin(this.animPhase * 12) * 0.08;
      this.rig.leftArm.rotation.x = -2.2 + Math.sin(this.animPhase * 10) * 0.25;
      this.rig.rightArm.rotation.x = -2.2 - Math.sin(this.animPhase * 10) * 0.25;
      this.rig.head.rotation.y = Math.sin(this.animPhase * 18) * 0.35;
      this.rig.eyeCoreMat.emissive.copy(this._stunColor);
      this.rig.eyeCoreMat.emissiveIntensity = 3.2;

      if (this.stunTimer <= 0) {
        this.state = dist < this.stats.detectRadius * 1.2 ? 'chase' : 'patrol';
      }
    } else if (this.state === 'distracted') {
      this.distractTimer -= dt;
      targetX = this.distractTarget.x;
      targetZ = this.distractTarget.z;
      const dDist = Math.hypot(targetX - pos.x, targetZ - pos.z);
      moveSpeed = dDist > 1.2 ? this.stats.patrolSpeed * 1.3 : 0;
      this.rig.eyeCoreMat.emissive.copy(this._redColor);
      this.rig.eyeCoreMat.emissiveIntensity = 1.9;

      if (this.distractTimer <= 0) {
        this.state = 'patrol';
      }
    } else {
      // Detect player
      if (this.state === 'patrol' && dist < this.stats.detectRadius) {
        this.state = 'chase';
        result.justAlerted = true;
      } else if (this.state === 'chase' && dist > this.stats.detectRadius * 1.65) {
        this.state = 'patrol';
      }

      if (this.state === 'chase') {
        targetX = playerPos.x;
        targetZ = playerPos.z;
        moveSpeed = dist > this.stats.attackRange * 0.82 ? this.stats.chaseSpeed : 0;
        this.rig.eyeCoreMat.emissive.copy(this._redColor);
        this.rig.eyeCoreMat.emissiveIntensity = 3.2;

        if (dist <= this.stats.attackRange && this.attackCooldown <= 0) {
          this.attackCooldown = 1.45;
          result.didAttackPlayer = true;
          result.damage = this.stats.attackDamage;
        }
      } else {
        // Patrol between waypoints
        const wp = this.patrolPoints[this.patrolIndex];
        targetX = wp.x;
        targetZ = wp.z;
        const wpDist = Math.hypot(targetX - pos.x, targetZ - pos.z);
        if (wpDist < 1.1) {
          this.patrolIndex = (this.patrolIndex + 1) % this.patrolPoints.length;
        }
        moveSpeed = this.stats.patrolSpeed;
        this.rig.eyeCoreMat.emissive.copy(this._redColor);
        this.rig.eyeCoreMat.emissiveIntensity = 2.0;
      }
    }

    // Apply movement & smooth yaw
    this._toTarget.set(targetX - pos.x, 0, targetZ - pos.z);
    const targetDist = this._toTarget.length();
    if (moveSpeed > 0 && targetDist > 0.05) {
      this._toTarget.divideScalar(targetDist);
      const nextX = pos.x + this._toTarget.x * moveSpeed * dt;
      const nextZ = pos.z + this._toTarget.z * moveSpeed * dt;
      const resolved = resolveForestMovement(nextX, nextZ, 0.55, obstacles);
      pos.x = resolved.x;
      pos.z = resolved.z;

      const desiredYaw = Math.atan2(this._toTarget.x, this._toTarget.z);
      let diff = desiredYaw - this.rig.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.rig.root.rotation.y += diff * Math.min(1, dt * 6.5);
    }

    // Ground snap
    pos.y = forestGroundHeightAt(pos.x, pos.z);

    // Procedural stride animation
    this.animPhase += dt * (moveSpeed > 0.1 ? 3.2 + moveSpeed * 1.4 : 1.6);
    if (this.state !== 'stunned') {
      const stride = moveSpeed > 0.1 ? 0.55 : 0.06;
      this.rig.leftLeg.rotation.x = Math.sin(this.animPhase) * stride;
      this.rig.rightLeg.rotation.x = -Math.sin(this.animPhase) * stride;
      this.rig.torso.rotation.x = this.state === 'chase' ? 0.24 : 0.1;
      this.rig.head.rotation.y = Math.sin(this.animPhase * 0.5) * 0.15;

      const attackReach = this.attackCooldown > 1.05 ? -1.85 : this.state === 'chase' ? -0.9 : -0.25;
      this.rig.leftArm.rotation.x = attackReach - Math.sin(this.animPhase) * stride * 0.5;
      this.rig.rightArm.rotation.x = attackReach + Math.sin(this.animPhase) * stride * 0.5;
    }

    // Visual flash when hit by light or bat
    this.rig.bodyMat.color.copy(this.hurtFlashTimer > 0 ? this._hitBodyColor : this._baseBodyColor);

    return result;
  }
}
