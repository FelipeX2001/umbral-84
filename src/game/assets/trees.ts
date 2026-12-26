import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function normalizeForMerge(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Keep only position, normal, uv so every part has identical attribute layout
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  raw.dispose();
  return g;
}

/**
 * Builds a tapered curved limb along a CatmullRomCurve3 so trunks and twisted dead branches
 * organically narrow from baseRadius -> tipRadius with zero sharp seams.
 */
function buildTaperedBranchGeometry(
  points: THREE.Vector3[],
  baseRadius: number,
  tipRadius: number,
  tubularSegments: number,
  radialSegments: number,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubularSegments, false);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const P = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();
  const vertex = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const u = i / tubularSegments;
    curve.getPointAt(u, P);
    // Slight organic swell near root base, smooth taper toward tip
    const flare = i === 0 ? 1.18 : 1.0;
    const radius = THREE.MathUtils.lerp(baseRadius, tipRadius, Math.pow(u, 0.85)) * flare;

    N.copy(frames.normals[i]);
    B.copy(frames.binormals[i]);

    for (let j = 0; j <= radialSegments; j++) {
      const v = (j / radialSegments) * Math.PI * 2;
      const sin = Math.sin(v);
      const cos = -Math.cos(v);
      // Slight bark flute irregularity around trunk/branch circumference
      const barkRib = 1.0 + Math.sin(v * 3.0 + u * 5.0) * 0.08;

      vertex.x = P.x + radius * barkRib * (cos * N.x + sin * B.x);
      vertex.y = P.y + radius * barkRib * (cos * N.y + sin * B.y);
      vertex.z = P.z + radius * barkRib * (cos * N.z + sin * B.z);

      positions.push(vertex.x, vertex.y, vertex.z);
      uvs.push(j / radialSegments, u * 3.0);
    }
  }

  const stride = radialSegments + 1;
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return normalizeForMerge(geo);
}

export interface DeadTreeVariantGeometries {
  bark: THREE.BufferGeometry;
  foliage: THREE.BufferGeometry;
}

/**
 * Generates 3 distinct procedural dead, gnarled, twisted forest tree variants for Level 2.
 * Each variant merges trunk + crooked forked branches into one draw call, plus sparse
 * weathered dead-moss/needle silhouette tufts (so foliage tinting stays rich and never black).
 */
export function createDeadTreeVariant(variant: 0 | 1 | 2): DeadTreeVariantGeometries {
  const barkParts: THREE.BufferGeometry[] = [];
  const foliageParts: THREE.BufferGeometry[] = [];

  if (variant === 0) {
    // Variant 0: Tall twisted snag with dramatic forked upper limbs
    const trunkPts = [
      new THREE.Vector3(0, -0.3, 0),
      new THREE.Vector3(0.14, 1.5, 0.08),
      new THREE.Vector3(-0.12, 3.4, 0.16),
      new THREE.Vector3(0.08, 5.4, -0.06),
      new THREE.Vector3(-0.18, 7.6, 0.12),
    ];
    barkParts.push(buildTaperedBranchGeometry(trunkPts, 0.34, 0.06, 10, 6));

    // Exposed gnarled root spurs
    for (let r = 0; r < 3; r++) {
      const a = r * ((Math.PI * 2) / 3) + 0.4;
      barkParts.push(
        buildTaperedBranchGeometry(
          [
            new THREE.Vector3(Math.cos(a) * 0.18, 0.65, Math.sin(a) * 0.18),
            new THREE.Vector3(Math.cos(a) * 0.52, 0.12, Math.sin(a) * 0.52),
            new THREE.Vector3(Math.cos(a) * 0.88, -0.22, Math.sin(a) * 0.88),
          ],
          0.14,
          0.04,
          4,
          5,
        ),
      );
    }

    // Crooked limbs & forks
    const limbs: [THREE.Vector3[], number, number][] = [
      [
        [
          new THREE.Vector3(-0.08, 2.8, 0.12),
          new THREE.Vector3(-0.95, 3.35, 0.55),
          new THREE.Vector3(-1.85, 3.15, 0.92),
          new THREE.Vector3(-2.35, 3.65, 1.15),
        ],
        0.13,
        0.025,
      ],
      [
        [
          new THREE.Vector3(0.02, 4.1, 0.05),
          new THREE.Vector3(0.92, 4.65, -0.58),
          new THREE.Vector3(1.75, 5.25, -0.82),
          new THREE.Vector3(2.25, 4.95, -1.25),
        ],
        0.14,
        0.025,
      ],
      [
        [
          new THREE.Vector3(0.06, 5.1, -0.05),
          new THREE.Vector3(-0.72, 5.8, -0.85),
          new THREE.Vector3(-1.45, 6.65, -1.28),
        ],
        0.11,
        0.022,
      ],
      [
        [
          new THREE.Vector3(-0.04, 6.2, 0.04),
          new THREE.Vector3(0.68, 7.05, 0.72),
          new THREE.Vector3(1.22, 7.95, 1.05),
        ],
        0.09,
        0.02,
      ],
      [
        [
          new THREE.Vector3(-1.25, 3.25, 0.7),
          new THREE.Vector3(-1.55, 3.95, 0.25),
          new THREE.Vector3(-1.92, 4.45, -0.1),
        ],
        0.065,
        0.018,
      ],
    ];
    for (const [pts, r0, r1] of limbs) {
      barkParts.push(buildTaperedBranchGeometry(pts, r0, r1, 6, 5));
    }

    // Sparse tattered dead-needle clusters near upper forks for layered horror silhouettes
    const tuftSpecs: [number, number, number, number, number][] = [
      [-1.7, 3.45, 0.85, 0.92, 0.52],
      [1.65, 5.15, -0.85, 1.05, 0.58],
      [-1.15, 6.35, -1.05, 0.88, 0.5],
      [0.85, 7.45, 0.78, 0.82, 0.48],
    ];
    for (const [tx, ty, tz, rad, h] of tuftSpecs) {
      const tuft = new THREE.DodecahedronGeometry(rad, 0);
      tuft.scale(1.15, h / rad, 1.0);
      tuft.translate(tx, ty, tz);
      foliageParts.push(normalizeForMerge(tuft));
    }
  } else if (variant === 1) {
    // Variant 1: Gnarled leaning claw tree with wide reaching crooked arms
    const trunkPts = [
      new THREE.Vector3(0, -0.3, 0),
      new THREE.Vector3(-0.22, 1.6, -0.1),
      new THREE.Vector3(0.12, 3.2, -0.24),
      new THREE.Vector3(0.38, 4.9, -0.05),
      new THREE.Vector3(0.15, 6.7, 0.24),
    ];
    barkParts.push(buildTaperedBranchGeometry(trunkPts, 0.37, 0.07, 10, 6));

    const limbs: [THREE.Vector3[], number, number][] = [
      [
        [
          new THREE.Vector3(-0.08, 2.3, -0.15),
          new THREE.Vector3(0.85, 2.75, 0.72),
          new THREE.Vector3(1.88, 2.55, 1.15),
          new THREE.Vector3(2.42, 3.05, 1.48),
        ],
        0.15,
        0.028,
      ],
      [
        [
          new THREE.Vector3(0.18, 3.5, -0.2),
          new THREE.Vector3(-0.85, 4.15, -0.75),
          new THREE.Vector3(-1.82, 4.55, -0.45),
          new THREE.Vector3(-2.35, 5.1, -0.75),
        ],
        0.14,
        0.025,
      ],
      [
        [
          new THREE.Vector3(0.32, 4.6, -0.08),
          new THREE.Vector3(1.25, 5.45, -0.52),
          new THREE.Vector3(1.92, 6.25, -0.22),
        ],
        0.11,
        0.022,
      ],
      [
        [
          new THREE.Vector3(0.24, 5.6, 0.08),
          new THREE.Vector3(-0.45, 6.55, 0.85),
          new THREE.Vector3(-0.98, 7.35, 1.12),
        ],
        0.095,
        0.02,
      ],
      [
        [
          new THREE.Vector3(1.35, 2.65, 0.92),
          new THREE.Vector3(1.65, 3.4, 0.45),
          new THREE.Vector3(2.05, 3.95, 0.25),
        ],
        0.07,
        0.018,
      ],
      [
        [
          new THREE.Vector3(-1.15, 4.28, -0.62),
          new THREE.Vector3(-1.55, 5.05, -1.25),
        ],
        0.065,
        0.018,
      ],
    ];
    for (const [pts, r0, r1] of limbs) {
      barkParts.push(buildTaperedBranchGeometry(pts, r0, r1, 6, 5));
    }

    const tuftSpecs: [number, number, number, number, number][] = [
      [1.85, 2.95, 1.05, 0.95, 0.48],
      [-1.78, 4.65, -0.62, 1.02, 0.56],
      [1.55, 5.95, -0.35, 0.86, 0.48],
      [-0.55, 6.95, 0.88, 0.78, 0.45],
    ];
    for (const [tx, ty, tz, rad, h] of tuftSpecs) {
      const tuft = new THREE.DodecahedronGeometry(rad, 0);
      tuft.scale(1.1, h / rad, 1.08);
      tuft.translate(tx, ty, tz);
      foliageParts.push(normalizeForMerge(tuft));
    }
  } else {
    // Variant 2: Split twin-crown dead spire with jagged broken branches
    const trunkPts = [
      new THREE.Vector3(0, -0.3, 0),
      new THREE.Vector3(0.08, 1.4, -0.12),
      new THREE.Vector3(-0.08, 2.9, 0.06),
      new THREE.Vector3(-0.55, 4.8, 0.35),
      new THREE.Vector3(-0.92, 6.9, 0.55),
    ];
    barkParts.push(buildTaperedBranchGeometry(trunkPts, 0.35, 0.055, 10, 6));

    // Secondary twin trunk split
    barkParts.push(
      buildTaperedBranchGeometry(
        [
          new THREE.Vector3(-0.06, 2.6, 0.04),
          new THREE.Vector3(0.55, 4.1, -0.28),
          new THREE.Vector3(0.95, 5.75, -0.52),
          new THREE.Vector3(0.78, 7.55, -0.32),
        ],
        0.22,
        0.045,
        8,
        5,
      ),
    );

    const limbs: [THREE.Vector3[], number, number][] = [
      [
        [
          new THREE.Vector3(-0.42, 4.2, 0.25),
          new THREE.Vector3(-1.35, 4.65, -0.45),
          new THREE.Vector3(-2.15, 5.2, -0.78),
        ],
        0.11,
        0.022,
      ],
      [
        [
          new THREE.Vector3(0.75, 4.9, -0.38),
          new THREE.Vector3(1.65, 5.35, 0.28),
          new THREE.Vector3(2.25, 5.85, 0.62),
        ],
        0.11,
        0.022,
      ],
      [
        [
          new THREE.Vector3(-0.72, 5.7, 0.44),
          new THREE.Vector3(-0.32, 6.4, 1.32),
          new THREE.Vector3(-0.18, 7.1, 1.75),
        ],
        0.085,
        0.02,
      ],
      [
        [
          new THREE.Vector3(0.88, 6.1, -0.48),
          new THREE.Vector3(1.42, 6.85, -1.15),
        ],
        0.08,
        0.02,
      ],
    ];
    for (const [pts, r0, r1] of limbs) {
      barkParts.push(buildTaperedBranchGeometry(pts, r0, r1, 6, 5));
    }

    const tuftSpecs: [number, number, number, number, number][] = [
      [-1.72, 4.95, -0.58, 0.92, 0.5],
      [1.82, 5.55, 0.35, 0.96, 0.52],
      [-0.78, 6.65, 0.65, 0.85, 0.5],
      [0.88, 7.15, -0.45, 0.82, 0.48],
    ];
    for (const [tx, ty, tz, rad, h] of tuftSpecs) {
      const tuft = new THREE.DodecahedronGeometry(rad, 0);
      tuft.scale(1.05, h / rad, 1.15);
      tuft.translate(tx, ty, tz);
      foliageParts.push(normalizeForMerge(tuft));
    }
  }

  const bark = mergeGeometries(barkParts, false);
  const foliage = mergeGeometries(foliageParts, false);
  barkParts.forEach((p) => p.dispose());
  foliageParts.forEach((p) => p.dispose());

  if (!bark || !foliage) {
    throw new Error(`Failed to merge procedural dead tree variant ${variant}`);
  }
  return { bark, foliage };
}

export interface PoolPineVariantGeometries {
  trunk: THREE.BufferGeometry;
  canopy: THREE.BufferGeometry;
}

/**
 * Generates an irregular multi-tier pine bough cone (jagged edge radii + slight organic tilt)
 * so pool perimeter pines look like real nocturnal conifers instead of smooth primitives.
 */
function buildIrregularPineTier(
  radius: number,
  height: number,
  yCenter: number,
  seed: number,
  tiltX: number,
  tiltZ: number,
): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(radius, height, 9, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const radial = Math.hypot(x, z);
    if (radial > 0.05) {
      const angle = Math.atan2(z, x);
      // Star-like bough scalloping + irregular droop
      const jag = 1.0 + Math.sin(angle * 5 + seed * 2.1) * 0.18 + Math.cos(angle * 3 - seed) * 0.12;
      const droop = -Math.abs(Math.sin(angle * 4 + seed)) * 0.22 * (1 - (y + height * 0.5) / height);
      pos.setXYZ(i, x * jag, y + droop, z * jag);
    }
  }
  geo.rotateX(tiltX);
  geo.rotateZ(tiltZ);
  geo.rotateY(seed * 1.37);
  geo.translate(0, yCenter, 0);
  geo.computeVertexNormals();
  return normalizeForMerge(geo);
}

/**
 * Generates 2 distinct layered irregular pine variants for the pool perimeter ring.
 */
export function createPoolPineVariant(variant: 0 | 1): PoolPineVariantGeometries {
  const trunk = buildTaperedBranchGeometry(
    variant === 0
      ? [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0.06, 2.2, -0.04),
          new THREE.Vector3(-0.04, 4.8, 0.05),
          new THREE.Vector3(0.02, 7.2, 0),
        ]
      : [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(-0.08, 2.5, 0.06),
          new THREE.Vector3(0.05, 5.2, -0.05),
          new THREE.Vector3(-0.02, 8.0, 0.02),
        ],
    variant === 0 ? 0.28 : 0.31,
    0.06,
    6,
    6,
  );

  const tierSpecs =
    variant === 0
      ? [
          { r: 2.05, h: 2.6, y: 3.1, s: 1.1, tx: 0.05, tz: -0.04 },
          { r: 1.72, h: 2.4, y: 4.55, s: 2.3, tx: -0.04, tz: 0.05 },
          { r: 1.32, h: 2.2, y: 5.95, s: 3.7, tx: 0.06, tz: 0.03 },
          { r: 0.88, h: 2.0, y: 7.25, s: 5.1, tx: -0.03, tz: -0.05 },
        ]
      : [
          { r: 2.25, h: 2.7, y: 2.8, s: 4.2, tx: -0.06, tz: 0.04 },
          { r: 1.86, h: 2.5, y: 4.25, s: 5.6, tx: 0.05, tz: -0.06 },
          { r: 1.48, h: 2.3, y: 5.65, s: 6.9, tx: -0.04, tz: -0.03 },
          { r: 1.05, h: 2.1, y: 6.95, s: 8.3, tx: 0.04, tz: 0.05 },
          { r: 0.65, h: 1.8, y: 8.15, s: 9.7, tx: -0.03, tz: 0.02 },
        ];

  const canopyParts = tierSpecs.map((t) => buildIrregularPineTier(t.r, t.h, t.y, t.s, t.tx, t.tz));
  const canopy = mergeGeometries(canopyParts, false);
  canopyParts.forEach((p) => p.dispose());

  if (!canopy) {
    throw new Error(`Failed to merge procedural pool pine variant ${variant}`);
  }
  return { trunk, canopy };
}
