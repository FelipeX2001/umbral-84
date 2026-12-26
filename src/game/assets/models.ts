import * as THREE from 'three';

export function createContactShadow(texture: THREE.Texture, radius = 0.65): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    opacity: 0.55,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.025;
  mesh.renderOrder = 1;
  return mesh;
}

/**
 * Misty featureless silhouette for scripted tension moments (no gore, no glowing eyes).
 */
export function createSilhouetteModel(): { group: THREE.Group; material: THREE.MeshBasicMaterial } {
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({
    color: 0x050811,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 1.5, 8), material);
  body.position.y = 1.4;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), material);
  head.position.set(0, 2.32, 0.08);
  const lLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.05, 0.95, 6), material);
  lLeg.position.set(-0.16, 0.48, 0);
  const rLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.05, 0.95, 6), material);
  rLeg.position.set(0.16, 0.48, 0);
  const lArm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.04, 1.05, 6), material);
  lArm.position.set(-0.34, 1.48, 0.04);
  lArm.rotation.z = 0.14;
  const rArm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.04, 1.05, 6), material);
  rArm.position.set(0.34, 1.48, 0.04);
  rArm.rotation.z = -0.14;

  group.add(body, head, lLeg, rLeg, lArm, rArm);
  return { group, material };
}

export function createBatGeometryGroup(): THREE.Group {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c5432, roughness: 0.78, metalness: 0.05 });
  const tapeMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ec, roughness: 0.9, metalness: 0.0 });
  const metalBandMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.85 });

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.28, 8), tapeMat);
  handle.position.y = 0.14;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.024, 0.56, 10), woodMat);
  barrel.position.y = 0.54;
  barrel.castShadow = true;
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.03, 8), woodMat);
  knob.position.y = 0.015;
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.008, 6, 12), metalBandMat);
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.68;
  group.add(knob, handle, barrel, band);
  return group;
}

export function createBatteryPickupModel(): THREE.Group {
  const group = new THREE.Group();
  const casingMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.35 });
  const labelMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 1.4,
    roughness: 0.3,
    metalness: 0.2,
  });
  const copperMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.25, metalness: 0.88 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.18), casingMat);
  base.position.y = 0.18;
  base.castShadow = true;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.1, 0.19), labelMat);
  stripe.position.y = 0.21;
  const term1 = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.06, 8), copperMat);
  term1.position.set(-0.05, 0.37, 0);
  const term2 = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.06, 8), copperMat);
  term2.position.set(0.05, 0.37, 0);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.26, 0.32, 20),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;

  group.add(base, stripe, term1, term2, ring);
  return group;
}

export function createBatPickupModel(): THREE.Group {
  const group = new THREE.Group();
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x29231d, roughness: 0.9, metalness: 0.04 });
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.5, 0.65), crateMat);
  crate.position.y = 0.25;
  crate.castShadow = true;
  crate.receiveShadow = true;

  const bat = createBatGeometryGroup();
  bat.position.set(-0.22, 0.56, 0.05);
  bat.rotation.z = -Math.PI / 2 + 0.18;
  bat.rotation.y = 0.35;

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 0.76, 24),
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;

  group.add(crate, bat, ring);
  return group;
}

export interface CheckpointRig {
  group: THREE.Group;
  bulbMat: THREE.MeshStandardMaterial;
  light: THREE.PointLight;
}

export function createCheckpointBeaconModel(): CheckpointRig {
  const group = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.38, metalness: 0.78 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.65, metalness: 0.3 });

  // Pole + base flange
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.12, 10), darkMat);
  base.position.y = 0.06;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 2.35, 10), metalMat);
  pole.position.y = 1.2;
  pole.castShadow = true;

  // Emergency radio box on pole
  const radioBox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.2), darkMat);
  radioBox.position.set(0, 1.32, 0.1);

  // Top lantern housing
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.18, 10), metalMat);
  cap.position.y = 2.55;

  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0xb91c1c,
    emissiveIntensity: 1.6,
    roughness: 0.2,
    metalness: 0.1,
  });
  const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.24, 12), bulbMat);
  bulb.position.y = 2.38;

  const light = new THREE.PointLight(0xdc2626, 2.2, 11, 1.8);
  light.position.y = 2.4;

  group.add(base, pole, radioBox, cap, bulb, light);
  return { group, bulbMat, light };
}

export interface PortalRig {
  group: THREE.Group;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  core: THREE.Mesh;
  light: THREE.PointLight;
}

export function createPortalModel(): PortalRig {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x121826, roughness: 0.85, metalness: 0.2 });

  // Jagged organic arch pillars
  for (let side = -1; side <= 1; side += 2) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.55, 4.4, 7), stoneMat);
    pillar.position.set(side * 2.15, 2.1, 0);
    pillar.rotation.z = side * 0.14;
    pillar.castShadow = true;
    group.add(pillar);
  }
  const archTop = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.34, 7, 16, Math.PI), stoneMat);
  archTop.position.set(0, 2.8, 0);
  group.add(archTop);

  const outerRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.75, 0.08, 10, 32),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 2.5,
      roughness: 0.2,
    }),
  );
  outerRing.position.set(0, 2.45, 0);

  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.28, 0.06, 10, 28),
    new THREE.MeshStandardMaterial({
      color: 0xf87171,
      emissive: 0xdc2626,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    }),
  );
  innerRing.position.set(0, 2.45, 0.05);

  const core = new THREE.Mesh(
    new THREE.CircleGeometry(1.55, 28),
    new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  core.position.set(0, 2.45, 0);

  const light = new THREE.PointLight(0x38bdf8, 8, 22, 1.5);
  light.position.set(0, 2.5, 1.2);

  group.add(outerRing, innerRing, core, light);
  return { group, outerRing, innerRing, core, light };
}
