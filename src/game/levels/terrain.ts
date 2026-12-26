export interface CircleObstacle {
  x: number;
  z: number;
  radius: number;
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
 * Resolves 2D circle-vs-circle obstacle collisions and keeps actors inside
 * the natural forested valley without hard floating walls.
 */
export function resolveForestMovement(
  x: number,
  z: number,
  actorRadius: number,
  obstacles: CircleObstacle[],
): { x: number; z: number } {
  let nx = x;
  let nz = Math.max(-108, Math.min(10, z));

  // Keep player within the natural valley corridor bounded by dense woods & ridges
  const pathX = forestPathCenterX(nz);
  const maxCorridorHalfWidth = 14.5;
  if (nx < pathX - maxCorridorHalfWidth) nx = pathX - maxCorridorHalfWidth;
  if (nx > pathX + maxCorridorHalfWidth) nx = pathX + maxCorridorHalfWidth;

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
