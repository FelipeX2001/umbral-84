import { Postura } from '../types';
import { WorldCollision } from '../assets/forest3d/worldCollision';
import {
  CircleObstacle,
  clampForestCorridor,
  forestGroundHeightAt,
  hasLineOfSight as legacyHasLineOfSight,
  resolveCameraObstacleFactor as legacyResolveCameraObstacleFactor,
  resolveForestMovement,
} from './terrain';

export interface WorldMoveResult {
  x: number;
  y: number;
  z: number;
}

/**
 * Common spatial/collision interface shared by both Level 2 maps:
 * - Legacy Bosque Invertido (ForestTerrainWorldAdapter wrapping terrain.ts)
 * - New El Otro Lado open forest + house (CollisionWorldAdapter wrapping WorldCollision)
 */
export interface WorldAdapter {
  readonly kind: 'legacy_forest' | 'collision_world';
  floorHeightAt(x: number, z: number, feetY?: number): number;
  moveActor(
    x: number,
    z: number,
    feetY: number,
    dx: number,
    dz: number,
    radius: number,
    height: number,
    ignoreObstacles?: boolean,
  ): WorldMoveResult;
  hasLineOfSight(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
  ): boolean;
  raycastDistance(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
    radius?: number,
  ): number;
  resolveCameraFactor(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    radius?: number,
    minFactor?: number,
  ): number;
  findPath(
    ax: number,
    az: number,
    feetY: number,
    bx: number,
    bz: number,
    radius: number,
    height?: number,
    maxIter?: number,
  ): { x: number; z: number }[] | null;
  canChangePosture(
    postura: Postura,
    x: number,
    z: number,
    feetY: number,
    radius: number,
  ): boolean;
  fitsHeight(
    x: number,
    z: number,
    feetY: number,
    radius: number,
    height: number,
  ): boolean;
  isInWater(x: number, z: number, feetY: number): boolean;
}

/**
 * Wraps the existing Level 2 terrain & circle obstacle helpers without changing
 * any behavior in the legacy Bosque Invertido level.
 */
export class ForestTerrainWorldAdapter implements WorldAdapter {
  public readonly kind = 'legacy_forest' as const;
  private readonly obstacles: CircleObstacle[];

  constructor(obstacles: CircleObstacle[]) {
    this.obstacles = obstacles;
  }

  public floorHeightAt(x: number, z: number, _feetY?: number): number {
    return forestGroundHeightAt(x, z);
  }

  public moveActor(
    x: number,
    z: number,
    _feetY: number,
    dx: number,
    dz: number,
    radius: number,
    _height: number,
    ignoreObstacles = false,
  ): WorldMoveResult {
    const nextX = x + dx;
    const nextZ = z + dz;
    const resolved = ignoreObstacles
      ? clampForestCorridor(nextX, nextZ)
      : resolveForestMovement(nextX, nextZ, radius, this.obstacles);
    return {
      x: resolved.x,
      y: forestGroundHeightAt(resolved.x, resolved.z),
      z: resolved.z,
    };
  }

  public hasLineOfSight(
    ax: number,
    _ay: number,
    az: number,
    bx: number,
    _by: number,
    bz: number,
  ): boolean {
    return legacyHasLineOfSight(ax, az, bx, bz, this.obstacles);
  }

  public raycastDistance(
    ox: number,
    _oy: number,
    oz: number,
    dx: number,
    _dy: number,
    dz: number,
    maxDist: number,
    radius = 0.42,
  ): number {
    const bx = ox + dx * maxDist;
    const bz = oz + dz * maxDist;
    const factor = legacyResolveCameraObstacleFactor(
      ox,
      oz,
      bx,
      bz,
      this.obstacles,
      radius,
      0,
    );
    return factor * maxDist;
  }

  public resolveCameraFactor(
    ax: number,
    _ay: number,
    az: number,
    bx: number,
    _by: number,
    bz: number,
    radius = 0.42,
    minFactor = 0.18,
  ): number {
    return legacyResolveCameraObstacleFactor(
      ax,
      az,
      bx,
      bz,
      this.obstacles,
      radius,
      minFactor,
    );
  }

  public findPath(): { x: number; z: number }[] | null {
    return null;
  }

  public canChangePosture(): boolean {
    return true;
  }

  public fitsHeight(): boolean {
    return true;
  }

  public isInWater(): boolean {
    return false;
  }
}

/**
 * Wraps forest3d/worldCollision.ts (3D AABBs, stairs, ramps, doors, ceiling checks,
 * raycasts, and A* pathfinding) for the new Level 2 map.
 */
export class CollisionWorldAdapter implements WorldAdapter {
  public readonly kind = 'collision_world' as const;
  private collision: WorldCollision;
  private readonly inWaterFn: (x: number, z: number, pies: number) => boolean;

  constructor(
    collision: WorldCollision,
    inWaterFn: (x: number, z: number, pies: number) => boolean,
  ) {
    this.collision = collision;
    this.inWaterFn = inWaterFn;
  }

  public setCollision(collision: WorldCollision): void {
    this.collision = collision;
  }

  public floorHeightAt(x: number, z: number, feetY = 0): number {
    return this.collision.pisoEn(x, z, feetY);
  }

  public moveActor(
    x: number,
    z: number,
    feetY: number,
    dx: number,
    dz: number,
    radius: number,
    height: number,
  ): WorldMoveResult {
    return this.collision.mover(x, z, feetY, dx, dz, radius, height);
  }

  public hasLineOfSight(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
  ): boolean {
    return this.collision.seVe(ax, ay, az, bx, by, bz);
  }

  public raycastDistance(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
    radius = 0.2,
  ): number {
    return this.collision.rayo(ox, oy, oz, dx, dy, dz, maxDist, radius);
  }

  public resolveCameraFactor(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    radius = 0.2,
    minFactor = 0.16,
  ): number {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.0001) return 1.0;
    const hitDist = this.collision.rayo(ax, ay, az, dx / len, dy / len, dz / len, len, radius);
    const safeDist = Math.max(0, hitDist - 0.12);
    return Math.max(minFactor, Math.min(1.0, safeDist / len));
  }

  public findPath(
    ax: number,
    az: number,
    feetY: number,
    bx: number,
    bz: number,
    radius: number,
    height = 1.4,
    maxIter = 700,
  ): { x: number; z: number }[] | null {
    return this.collision.buscarRuta(ax, az, feetY, bx, bz, radius, height, maxIter);
  }

  public canChangePosture(
    postura: Postura,
    x: number,
    z: number,
    feetY: number,
    radius: number,
  ): boolean {
    return this.collision.puedeCambiarA(postura, x, z, feetY, radius);
  }

  public fitsHeight(
    x: number,
    z: number,
    feetY: number,
    radius: number,
    height: number,
  ): boolean {
    return this.collision.cabe(x, z, feetY, radius, height);
  }

  public isInWater(x: number, z: number, feetY: number): boolean {
    return this.inWaterFn(x, z, feetY);
  }
}
