import * as THREE from 'three';
import { EnemyArchetype } from '../types';

export interface CharacterRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  flashlightPivot?: THREE.Group;
  flashlightLensMat?: THREE.MeshStandardMaterial;
  batMesh?: THREE.Group;
  walkieLedMat?: THREE.MeshStandardMaterial;
}

export interface EnemyRig {
  root: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  eyeCoreMat: THREE.MeshStandardMaterial;
  bodyMat: THREE.MeshStandardMaterial;
}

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
 * Clara (~11 años) — composite 10-part retro 80s kid silhouette.
 * Bottom-center pivot at y = 0.
 */
export function createPlayerModel(contactShadowTex: THREE.Texture): CharacterRig {
  const root = new THREE.Group();
  root.add(createContactShadow(contactShadowTex, 0.55));

  const coatMat = new THREE.MeshStandardMaterial({ color: 0xb68b38, roughness: 0.42, metalness: 0.06 }); // muted 80s ochre raincoat
  const jeansMat = new THREE.MeshStandardMaterial({ color: 0x1d2b44, roughness: 0.86, metalness: 0.02 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x12161f, roughness: 0.45, metalness: 0.12 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9b396, roughness: 0.72, metalness: 0.0 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1c1512, roughness: 0.82, metalness: 0.05 });
  const packMat = new THREE.MeshStandardMaterial({ color: 0x26415c, roughness: 0.85, metalness: 0.05 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.22, metalness: 0.88 });
  const flashlightLensMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0xbae6fd,
    emissiveIntensity: 2.2,
    roughness: 0.15,
    metalness: 0.1,
  });

  // Legs
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.13, 0.56, 0);
  const legGeo = new THREE.CylinderGeometry(0.08, 0.065, 0.46, 8);
  const bootGeo = new THREE.BoxGeometry(0.14, 0.12, 0.22);
  const lLegMesh = new THREE.Mesh(legGeo, jeansMat);
  lLegMesh.position.y = -0.23;
  lLegMesh.castShadow = true;
  const lBoot = new THREE.Mesh(bootGeo, bootMat);
  lBoot.position.set(0, -0.5, 0.04);
  lBoot.castShadow = true;
  leftLeg.add(lLegMesh, lBoot);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.13, 0.56, 0);
  const rLegMesh = new THREE.Mesh(legGeo, jeansMat);
  rLegMesh.position.y = -0.23;
  rLegMesh.castShadow = true;
  const rBoot = new THREE.Mesh(bootGeo, bootMat);
  rBoot.position.set(0, -0.5, 0.04);
  rBoot.castShadow = true;
  rightLeg.add(rLegMesh, rBoot);

  // Body & raincoat
  const body = new THREE.Group();
  body.position.y = 0.58;

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.26, 0.54, 10), coatMat);
  torso.position.y = 0.27;
  torso.castShadow = true;
  torso.receiveShadow = true;
  body.add(torso);

  // Raincoat collar / hood folded behind neck
  const hood = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.055, 8, 14), coatMat);
  hood.rotation.x = Math.PI / 2;
  hood.position.set(0, 0.53, -0.02);
  body.add(hood);

  // Small 80s backpack
  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.34, 0.16), packMat);
  backpack.position.set(0, 0.3, -0.21);
  backpack.castShadow = true;
  body.add(backpack);

  // Head + hair bob
  const head = new THREE.Group();
  head.position.set(0, 0.58, 0);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.165, 12, 10), skinMat);
  skull.position.y = 0.15;
  skull.castShadow = true;
  const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.178, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.65), hairMat);
  hairTop.position.set(0, 0.165, -0.02);
  const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.18), hairMat);
  hairBack.position.set(0, 0.08, -0.08);
  head.add(skull, hairTop, hairBack);
  body.add(head);

  // Arms
  const armGeo = new THREE.CylinderGeometry(0.06, 0.052, 0.42, 8);
  const handGeo = new THREE.SphereGeometry(0.055, 8, 8);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.24, 0.48, 0);
  const lArmMesh = new THREE.Mesh(armGeo, coatMat);
  lArmMesh.position.y = -0.18;
  lArmMesh.castShadow = true;
  const lHand = new THREE.Mesh(handGeo, skinMat);
  lHand.position.y = -0.4;
  leftArm.add(lArmMesh, lHand);

  // Improvised wooden bat attached to left arm (hidden until collected)
  const batMesh = createBatGeometryGroup();
  batMesh.position.set(0, -0.4, 0.06);
  batMesh.rotation.set(Math.PI * 0.38, 0, 0.15);
  batMesh.visible = false;
  leftArm.add(batMesh);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.24, 0.48, 0);
  const rArmMesh = new THREE.Mesh(armGeo, coatMat);
  rArmMesh.position.y = -0.18;
  rArmMesh.castShadow = true;
  const rHand = new THREE.Mesh(handGeo, skinMat);
  rHand.position.y = -0.4;
  rightArm.add(rArmMesh, rHand);

  // Retro chrome flashlight in right hand
  const flashlightPivot = new THREE.Group();
  flashlightPivot.position.set(0, -0.4, 0.06);
  const flBody = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.22, 10), chromeMat);
  flBody.rotation.x = Math.PI / 2;
  flBody.position.z = 0.06;
  const flHead = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.038, 0.065, 10), chromeMat);
  flHead.rotation.x = Math.PI / 2;
  flHead.position.z = 0.18;
  const flLens = new THREE.Mesh(new THREE.CircleGeometry(0.048, 12), flashlightLensMat);
  flLens.position.z = 0.215;
  flashlightPivot.add(flBody, flHead, flLens);
  rightArm.add(flashlightPivot);

  body.add(leftArm, rightArm);
  root.add(leftLeg, rightLeg, body);

  return {
    root,
    body,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    flashlightPivot,
    flashlightLensMat,
    batMesh,
  };
}

/**
 * Tomás (~11 años) — composite 10-part retro 80s friend with cap, puffer vest, and walkie-talkie.
 */
export function createAllyModel(contactShadowTex: THREE.Texture): CharacterRig {
  const root = new THREE.Group();
  root.add(createContactShadow(contactShadowTex, 0.52));

  const vestMat = new THREE.MeshStandardMaterial({ color: 0x7c2429, roughness: 0.55, metalness: 0.05 }); // deep crimson puffer vest
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85, metalness: 0.02 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x262b36, roughness: 0.88, metalness: 0.02 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ec, roughness: 0.65, metalness: 0.05 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd0a587, roughness: 0.72, metalness: 0.0 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.75, metalness: 0.05 });
  const radioMat = new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.35, metalness: 0.65 });
  const walkieLedMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 2.0,
    roughness: 0.2,
  });

  const legGeo = new THREE.CylinderGeometry(0.075, 0.062, 0.45, 8);
  const shoeGeo = new THREE.BoxGeometry(0.13, 0.1, 0.21);

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.12, 0.55, 0);
  const lLeg = new THREE.Mesh(legGeo, pantsMat);
  lLeg.position.y = -0.22;
  lLeg.castShadow = true;
  const lShoe = new THREE.Mesh(shoeGeo, shoeMat);
  lShoe.position.set(0, -0.49, 0.03);
  leftLeg.add(lLeg, lShoe);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.12, 0.55, 0);
  const rLeg = new THREE.Mesh(legGeo, pantsMat);
  rLeg.position.y = -0.22;
  rLeg.castShadow = true;
  const rShoe = new THREE.Mesh(shoeGeo, shoeMat);
  rShoe.position.set(0, -0.49, 0.03);
  rightLeg.add(rLeg, rShoe);

  const body = new THREE.Group();
  body.position.y = 0.56;

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.5, 0.24), vestMat);
  torso.position.y = 0.25;
  torso.castShadow = true;
  body.add(torso);

  // Satchel across back
  const satchel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.12), capMat);
  satchel.position.set(0.05, 0.22, -0.17);
  body.add(satchel);

  // Head + baseball cap
  const head = new THREE.Group();
  head.position.set(0, 0.54, 0);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), skinMat);
  skull.position.y = 0.15;
  skull.castShadow = true;
  const capCrown = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), capMat);
  capCrown.position.y = 0.17;
  const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.025, 0.16), capMat);
  capBrim.position.set(0, 0.19, 0.15);
  head.add(skull, capCrown, capBrim);
  body.add(head);

  const armGeo = new THREE.CylinderGeometry(0.056, 0.048, 0.4, 8);
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.24, 0.44, 0);
  const lArm = new THREE.Mesh(armGeo, sleeveMat);
  lArm.position.y = -0.17;
  lArm.castShadow = true;
  leftArm.add(lArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.24, 0.44, 0);
  const rArm = new THREE.Mesh(armGeo, sleeveMat);
  rArm.position.y = -0.17;
  rArm.castShadow = true;
  // Walkie-talkie in right hand
  const radio = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.05), radioMat);
  radio.position.set(0, -0.36, 0.06);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.2, 6), radioMat);
  antenna.position.set(0.02, -0.22, 0.06);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 6), walkieLedMat);
  led.position.set(-0.015, -0.31, 0.088);
  rightArm.add(rArm, radio, antenna, led);

  body.add(leftArm, rightArm);
  root.add(leftLeg, rightLeg, body);

  return {
    root,
    body,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    walkieLedMat,
  };
}

/**
 * Composite procedural shadow-dimension creature supporting all 3 game archetypes:
 * - slow_heavy ("El Acechador"): tall, hunched, heavy shoulders, slow relentless stride
 * - fast_weak ("Rastreador"): leaner, lower profile (ready for Level 3)
 * - boss_portal ("El Guardián"): towering, crowned with jagged ridges (ready for Level 4)
 */
export function createEnemyModel(
  archetype: EnemyArchetype,
  contactShadowTex: THREE.Texture,
): EnemyRig {
  const root = new THREE.Group();
  const isFast = archetype === 'fast_weak';
  const scale = archetype === 'boss_portal' ? 1.55 : isFast ? 0.92 : 1.15;
  root.add(createContactShadow(contactShadowTex, (isFast ? 0.68 : 0.8) * scale));

  const bodyMat = new THREE.MeshStandardMaterial({
    color: isFast ? 0x141b29 : 0x0f121a,
    roughness: isFast ? 0.68 : 0.78,
    metalness: isFast ? 0.24 : 0.18,
  });
  const ridgeMat = new THREE.MeshStandardMaterial({
    color: isFast ? 0x2a3447 : 0x222938,
    roughness: 0.36,
    metalness: 0.58,
  });
  const eyeCoreMat = new THREE.MeshStandardMaterial({
    color: 0xff2233,
    emissive: 0xdc2626,
    emissiveIntensity: 2.8,
    roughness: 0.2,
    metalness: 0.1,
  });

  if (isFast) {
    // "Rastreador" (fast_weak): lower, leaner, digitigrade crouched stalker silhouette
    const legUpperGeo = new THREE.CylinderGeometry(0.062, 0.042, 0.82, 7);
    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.22, 0.76, -0.08);
    const lLeg = new THREE.Mesh(legUpperGeo, bodyMat);
    lLeg.position.set(0, -0.38, 0.06);
    lLeg.rotation.x = -0.22;
    lLeg.castShadow = true;
    leftLeg.add(lLeg);

    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.22, 0.76, -0.08);
    const rLeg = new THREE.Mesh(legUpperGeo, bodyMat);
    rLeg.position.set(0, -0.38, 0.06);
    rLeg.rotation.x = -0.22;
    rLeg.castShadow = true;
    rightLeg.add(rLeg);

    const torso = new THREE.Group();
    torso.position.set(0, 0.76, 0);

    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.14, 0.78, 8), bodyMat);
    chest.position.set(0, 0.36, 0.14);
    chest.rotation.x = 0.56;
    chest.castShadow = true;
    torso.add(chest);

    // Swept-back sharp dorsal fins (distinct from slow_heavy spikes)
    const finGeo = new THREE.ConeGeometry(0.045, 0.34, 4);
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(finGeo, ridgeMat);
      fin.position.set(0, 0.26 + i * 0.15, -0.14 + i * 0.05);
      fin.rotation.x = -1.25;
      torso.add(fin);
    }

    // Elongated predatory head jutting forward with horizontal crimson slit
    const head = new THREE.Group();
    head.position.set(0, 0.68, 0.42);
    const cranium = new THREE.Mesh(new THREE.DodecahedronGeometry(0.21, 1), bodyMat);
    cranium.scale.set(0.78, 0.82, 1.38);
    cranium.castShadow = true;
    const visorSlit = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.048, 0.07), eyeCoreMat);
    visorSlit.position.set(0, 0.01, 0.25);
    const earL = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.34, 4), ridgeMat);
    earL.position.set(-0.13, 0.12, -0.1);
    earL.rotation.set(-0.7, 0, 0.38);
    const earR = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.34, 4), ridgeMat);
    earR.position.set(0.13, 0.12, -0.1);
    earR.rotation.set(-0.7, 0, -0.38);
    head.add(cranium, visorSlit, earL, earR);
    torso.add(head);

    // Thin, whip-like elongated prowling arms with long blades/claws
    const fastArmGeo = new THREE.CylinderGeometry(0.048, 0.032, 0.96, 6);
    const fastClawGeo = new THREE.ConeGeometry(0.024, 0.28, 4);

    const leftArm = new THREE.Group();
    leftArm.position.set(-0.3, 0.58, 0.28);
    const lArmMesh = new THREE.Mesh(fastArmGeo, bodyMat);
    lArmMesh.position.y = -0.45;
    lArmMesh.castShadow = true;
    leftArm.add(lArmMesh);
    for (let c = -1; c <= 1; c += 2) {
      const claw = new THREE.Mesh(fastClawGeo, ridgeMat);
      claw.position.set(c * 0.035, -1.0, 0.05);
      claw.rotation.x = Math.PI + 0.3;
      leftArm.add(claw);
    }

    const rightArm = new THREE.Group();
    rightArm.position.set(0.3, 0.58, 0.28);
    const rArmMesh = new THREE.Mesh(fastArmGeo, bodyMat);
    rArmMesh.position.y = -0.45;
    rArmMesh.castShadow = true;
    rightArm.add(rArmMesh);
    for (let c = -1; c <= 1; c += 2) {
      const claw = new THREE.Mesh(fastClawGeo, ridgeMat);
      claw.position.set(c * 0.035, -1.0, 0.05);
      claw.rotation.x = Math.PI + 0.3;
      rightArm.add(claw);
    }

    torso.add(leftArm, rightArm);
    root.add(leftLeg, rightLeg, torso);
    root.scale.setScalar(scale);

    return {
      root,
      torso,
      head,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      eyeCoreMat,
      bodyMat,
    };
  }

  // Articulated legs (slow_heavy / boss_portal)
  const legGeo = new THREE.CylinderGeometry(0.095, 0.055, 0.95, 8);
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.24, 0.95, 0);
  const lLeg = new THREE.Mesh(legGeo, bodyMat);
  lLeg.position.y = -0.47;
  lLeg.castShadow = true;
  leftLeg.add(lLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.24, 0.95, 0);
  const rLeg = new THREE.Mesh(legGeo, bodyMat);
  rLeg.position.y = -0.47;
  rLeg.castShadow = true;
  rightLeg.add(rLeg);

  // Hunched torso with bony spinal ridges
  const torso = new THREE.Group();
  torso.position.set(0, 0.96, 0);

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.2, 0.88, 9), bodyMat);
  chest.position.set(0, 0.44, 0.05);
  chest.rotation.x = 0.22;
  chest.castShadow = true;
  torso.add(chest);

  // Shoulder humps
  const shoulderGeo = new THREE.DodecahedronGeometry(0.22, 0);
  const lShoulder = new THREE.Mesh(shoulderGeo, ridgeMat);
  lShoulder.position.set(-0.4, 0.8, 0.08);
  const rShoulder = new THREE.Mesh(shoulderGeo, ridgeMat);
  rShoulder.position.set(0.4, 0.8, 0.08);
  torso.add(lShoulder, rShoulder);

  // Dorsal spine spikes
  const spikeGeo = new THREE.ConeGeometry(0.06, 0.26, 6);
  for (let i = 0; i < 3; i++) {
    const spike = new THREE.Mesh(spikeGeo, ridgeMat);
    spike.position.set(0, 0.35 + i * 0.24, -0.22);
    spike.rotation.x = -0.9;
    torso.add(spike);
  }

  // Head with recessed vertical crimson rift
  const head = new THREE.Group();
  head.position.set(0, 0.92, 0.22);
  const cranium = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 1), bodyMat);
  cranium.scale.set(0.88, 1.18, 1.05);
  cranium.castShadow = true;
  const rift = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.26, 0.08), eyeCoreMat);
  rift.position.set(0, 0.02, 0.23);
  const crestLeft = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.3, 5), ridgeMat);
  crestLeft.position.set(-0.16, 0.22, -0.02);
  crestLeft.rotation.z = 0.45;
  const crestRight = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.3, 5), ridgeMat);
  crestRight.position.set(0.16, 0.22, -0.02);
  crestRight.rotation.z = -0.45;
  head.add(cranium, rift, crestLeft, crestRight);
  torso.add(head);

  // Elongated clawed arms
  const upperArmGeo = new THREE.CylinderGeometry(0.08, 0.055, 0.95, 7);
  const clawGeo = new THREE.ConeGeometry(0.032, 0.24, 5);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.46, 0.78, 0.1);
  const lArmMesh = new THREE.Mesh(upperArmGeo, bodyMat);
  lArmMesh.position.y = -0.46;
  lArmMesh.castShadow = true;
  leftArm.add(lArmMesh);
  for (let c = -1; c <= 1; c++) {
    const claw = new THREE.Mesh(clawGeo, ridgeMat);
    claw.position.set(c * 0.045, -1.02, 0.04);
    claw.rotation.x = Math.PI + 0.2;
    leftArm.add(claw);
  }

  const rightArm = new THREE.Group();
  rightArm.position.set(0.46, 0.78, 0.1);
  const rArmMesh = new THREE.Mesh(upperArmGeo, bodyMat);
  rArmMesh.position.y = -0.46;
  rArmMesh.castShadow = true;
  rightArm.add(rArmMesh);
  for (let c = -1; c <= 1; c++) {
    const claw = new THREE.Mesh(clawGeo, ridgeMat);
    claw.position.set(c * 0.045, -1.02, 0.04);
    claw.rotation.x = Math.PI + 0.2;
    rightArm.add(claw);
  }

  torso.add(leftArm, rightArm);
  root.add(leftLeg, rightLeg, torso);
  root.scale.setScalar(scale);

  return {
    root,
    torso,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    eyeCoreMat,
    bodyMat,
  };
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
