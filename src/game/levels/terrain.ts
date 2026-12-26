export interface CircleObstacle {
  x: number;
  z: number;
  radius: number;
  blocksVision?: boolean;
}

/**
 * Deterministic gently rolling heightmap for Level 2 (Inverted Forest).
 * Keeps the main trail near x ≈ sin(z * 0.055) * 4.5 relatively flat and walkable
 * while rising into natural forested ridges along the flanks.
 */
export function forestPathCenterX(z: number): number {
  return Math.sin(z * 0.052) * 5.2;
}

export function forestGroundHeightAt(x: number, z: number): number {
  const pathX = forestPathCenterX(z);
  const distFromPath = Math.abs(x - pathX);
  const trailFlatten = Math.min(1, Math.max(0, (distFromPath - 3.6) / 7.5));

  const gentleRoll =
    Math.sin(x * 0.12 + z * 0.09) * 0.28 +
    Math.cos(x * 0.07 - z * 0.14) * 0.22;

  const ridgeHeight =
    trailFlatten * trailFlatten * (1.8 + Math.sin(z * 0.18 + x * 0.22) * 0.65);

  return gentleRoll * 0.45 + ridgeHeight;
}

/**
 * Keeps an actor inside the natural forested valley bounds without colliding
 * against trees or boulders (used by ethereal phantom enemies).
 */
export function clampForestCorridor(x: number, z: number): { x: number; z: number } {
  let nx = x;
  const nz = Math.max(-108, Math.min(10, z));
  const pathX = forestPathCenterX(nz);
  const maxCorridorHalfWidth = 14.5;
  if (nx < pathX - maxCorridorHalfWidth) nx = pathX - maxCorridorHalfWidth;
  if (nx > pathX + maxCorridorHalfWidth) nx = pathX + maxCorridorHalfWidth;
  return { x: nx, z: nz };
}

/**
 * Resolves 2D circle-vs-circle obstacle collisions and keeps actors inside
 * the natural forested valley without hard floating walls.
 */
export function resolveForestMovement(
  x: number,
  z: number,
  actorRadius: number,
  obstacles: CircleObstacle[],
): { x: number; z: number } {
  const clamped = clampForestCorridor(x, z);
  let nx = clamped.x;
  let nz = clamped.z;

  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    const dx = nx - obs.x;
    const dz = nz - obs.z;
    const minDist = actorRadius + obs.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist && distSq > 0.00001) {
      const dist = Math.sqrt(distSq);
      const push = minDist - dist;
      nx += (dx / dist) * push;
      nz += (dz / dist) * push;
    }
  }

  return { x: nx, z: nz };
}

/**
 * Checks whether a straight 2D ray from (ax, az) to (bx, bz) is unobstructed
 * by solid trees, boulders, or structures. Used for enemy vision and flashlight beam occlusion.
 */
export function hasLineOfSight(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  obstacles: CircleObstacle[],
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 0.0001) return true;

  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (obs.blocksVision === false) continue;

    const toObsX = obs.x - ax;
    const toObsZ = obs.z - az;
    const t = (toObsX * dx + toObsZ * dz) / lenSq;
    // Ignore obstacles behind origin or past target
    if (t <= 0.04 || t >= 0.96) continue;

    const closestX = ax + dx * t;
    const closestZ = az + dz * t;
    const distSq = (obs.x - closestX) * (obs.x - closestX) + (obs.z - closestZ) * (obs.z - closestZ);
    const blockR = obs.radius * 0.92;
    if (distSq < blockR * blockR) {
      return false;
    }
  }
  return true;
}

/**
 * Sweeps the 2D segment from player pivot (ax, az) to desired chase camera (bx, bz)
 * against all solid obstacles (trees, boulders, ranger shelter) and returns a factor
 * in [minFactor, 1.0] so the camera pulls smoothly in front of blocking geometry.
 */
export function resolveCameraObstacleFactor(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  obstacles: CircleObstacle[],
  cameraMargin = 0.42,
  minFactor = 0.18,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 0.0001) return 1.0;

  let closestT = 1.0;

  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (obs.blocksVision === false) continue;

    const r = obs.radius + cameraMargin;
    const fx = ax - obs.x;
    const fz = az - obs.z;

    // Solve |f + t*d|^2 = r^2  ->  lenSq * t^2 + 2*(f.d)*t + (f.f - r^2) = 0
    const b = 2 * (fx * dx + fz * dz);
    const c = fx * fx + fz * fz - r * r;
    const disc = b * b - 4 * lenSq * c;
    if (disc < 0) continue;

    const sqrtDisc = Math.sqrt(disc);
    const tEnter = (-b - sqrtDisc) / (2 * lenSq);
    const tExit = (-b + sqrtDisc) / (2 * lenSq);

    // Segment intersects obstacle between pivot (0) and desired camera (1)
    if (tExit > 0.02 && tEnter < closestT) {
      const safeT = Math.max(minFactor, tEnter - 0.03);
      if (safeT < closestT) {
        closestT = safeT;
      }
    }
  }

  return closestT;
}

