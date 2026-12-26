import * as THREE from 'three';
import {
  CharacterLibrary,
  CharacterRig,
  disposeCharacterRig,
  EnemyRig,
  resetCharacterRigPose,
} from '../assets/characterLibrary';
import { ProceduralTextureSet } from '../assets/textures';
import { CatModelId } from '../characters';

export class Level1PoolScene {
  public readonly group = new THREE.Group();
  public readonly swimContainer = new THREE.Group();
  public protagonist: CharacterRig;
  public readonly creature: EnemyRig;

  public readonly poolLights: THREE.PointLight[] = [];
  public readonly poolBulbMats: THREE.MeshStandardMaterial[] = [];
  public readonly emergencyLight: THREE.PointLight;
  public readonly emergencyBulbMat: THREE.MeshStandardMaterial;
  public readonly underWaterLight: THREE.PointLight;
  public readonly waterMat: THREE.MeshStandardMaterial;

  public readonly waterSurfaceY = -0.22;
  public readonly ladderWorldPos = new THREE.Vector3(4.95, 0, 2.8);

  private readonly library: CharacterLibrary;
  private readonly contactShadowTex: THREE.Texture;
  private catId: CatModelId;

  private readonly waterMesh: THREE.Mesh;
  private readonly waterGeo: THREE.PlaneGeometry;
  private readonly waterBasePositions: Float32Array;
  private readonly tileWallMat: THREE.MeshStandardMaterial;
  private readonly poolFloorMat: THREE.MeshStandardMaterial;
  private readonly poolFloorMesh: THREE.Mesh;

  private readonly spores: THREE.Points;
  private readonly sporePositions: Float32Array;

  private readonly _colorTeal = new THREE.Color(0x0b4c6b);
  private readonly _colorAbyss = new THREE.Color(0x02040a);
  private readonly _colorWhite = new THREE.Color(0xffffff);
  private readonly _colorVoid = new THREE.Color(0x000000);
  private readonly _colorWallDark = new THREE.Color(0x162231);

  constructor(
    textures: ProceduralTextureSet,
    library: CharacterLibrary,
    initialCatId: CatModelId,
  ) {
    this.library = library;
    this.contactShadowTex = textures.contactShadow;
    this.catId = initialCatId;

    // Ground surrounding the pool deck with a rectangular cutout for the deck & basin
    const lawnShape = new THREE.Shape();
    lawnShape.moveTo(-70, -70);
    lawnShape.lineTo(70, -70);
    lawnShape.lineTo(70, 70);
    lawnShape.lineTo(-70, 70);
    lawnShape.closePath();

    // Hole matches the 24x28 concrete deck (slightly inset by 0.2m so there is no hairline seam)
    const deckHole = new THREE.Path();
    deckHole.moveTo(-11.8, -13.8);
    deckHole.lineTo(-11.8, 13.8);
    deckHole.lineTo(11.8, 13.8);
    deckHole.lineTo(11.8, -13.8);
    deckHole.closePath();
    lawnShape.holes.push(deckHole);

    const lawnGeo = new THREE.ShapeGeometry(lawnShape);
    lawnGeo.rotateX(-Math.PI / 2);
    const lawnMat = new THREE.MeshStandardMaterial({
      color: 0x0b141e,
      roughness: 0.94,
      metalness: 0.02,
    });
    const lawn = new THREE.Mesh(lawnGeo, lawnMat);
    lawn.position.y = -0.04;
    lawn.receiveShadow = true;
    this.group.add(lawn);

    // Concrete pool deck (4 strips framing the 10x16 pool basin cutout)
    const deckMat = new THREE.MeshStandardMaterial({
      map: textures.concreteDeck,
      roughness: 0.55,
      metalness: 0.08,
    });
    const deckNorth = new THREE.Mesh(new THREE.BoxGeometry(24, 0.3, 6), deckMat);
    deckNorth.position.set(0, -0.15, -11);
    deckNorth.receiveShadow = true;
    const deckSouth = new THREE.Mesh(new THREE.BoxGeometry(24, 0.3, 6), deckMat);
    deckSouth.position.set(0, -0.15, 11);
    deckSouth.receiveShadow = true;
    const deckWest = new THREE.Mesh(new THREE.BoxGeometry(7, 0.3, 16), deckMat);
    deckWest.position.set(-8.5, -0.15, 0);
    deckWest.receiveShadow = true;
    const deckEast = new THREE.Mesh(new THREE.BoxGeometry(7, 0.3, 16), deckMat);
    deckEast.position.set(8.5, -0.15, 0);
    deckEast.receiveShadow = true;
    this.group.add(deckNorth, deckSouth, deckWest, deckEast);

    // Tiled pool basin walls & separate floor material (so the floor can turn into a pure black void)
    this.tileWallMat = new THREE.MeshStandardMaterial({
      map: textures.poolTiles,
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.1,
    });
    this.poolFloorMat = new THREE.MeshStandardMaterial({
      map: textures.poolTiles,
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.1,
    });

    this.poolFloorMesh = new THREE.Mesh(new THREE.PlaneGeometry(10, 16), this.poolFloorMat);
    this.poolFloorMesh.rotation.x = -Math.PI / 2;
    this.poolFloorMesh.position.y = -2.4;
    const wallN = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.5), this.tileWallMat);
    wallN.position.set(0, -1.15, -8);
    const wallS = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.5), this.tileWallMat);
    wallS.rotation.y = Math.PI;
    wallS.position.set(0, -1.15, 8);
    const wallW = new THREE.Mesh(new THREE.PlaneGeometry(16, 2.5), this.tileWallMat);
    wallW.rotation.y = Math.PI / 2;
    wallW.position.set(-5, -1.15, 0);
    const wallE = new THREE.Mesh(new THREE.PlaneGeometry(16, 2.5), this.tileWallMat);
    wallE.rotation.y = -Math.PI / 2;
    wallE.position.set(5, -1.15, 0);
    this.group.add(this.poolFloorMesh, wallN, wallS, wallW, wallE);

    // Animated PBR water surface (DoubleSide so it is visible from below in the underwater shot)
    this.waterGeo = new THREE.PlaneGeometry(10, 16, 28, 36);
    this.waterGeo.rotateX(-Math.PI / 2);
    this.waterBasePositions = new Float32Array(this.waterGeo.attributes.position.array);
    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x0b4c6b,
      roughness: 0.14,
      metalness: 0.25,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
    });
    this.waterMesh = new THREE.Mesh(this.waterGeo, this.waterMat);
    this.waterMesh.position.y = this.waterSurfaceY;
    this.waterMesh.receiveShadow = true;
    this.group.add(this.waterMesh);

    // Underwater pool lamp
    this.underWaterLight = new THREE.PointLight(0x22d3ee, 5.5, 16, 1.5);
    this.underWaterLight.position.set(0, -1.4, -2);
    this.group.add(this.underWaterLight);

    // Diving board (composite 4-part)
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.2, metalness: 0.9 });
    const boardMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65, metalness: 0.05 });
    const divingGroup = new THREE.Group();
    divingGroup.position.set(0, 0, -9.2);
    const dBase = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.35, 1.1), chromeMat);
    dBase.position.y = 0.175;
    const dPlank = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.09, 2.8), boardMat);
    dPlank.position.set(0, 0.42, 0.9);
    dPlank.castShadow = true;
    const dRailL = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.9, 8), chromeMat);
    dRailL.position.set(-0.34, 0.72, -0.2);
    const dRailR = dRailL.clone();
    dRailR.position.x = 0.34;
    divingGroup.add(dBase, dPlank, dRailL, dRailR);
    this.group.add(divingGroup);

    // Chrome ladder on east edge (x = 4.95, z = 2.8)
    const ladder = new THREE.Group();
    ladder.position.copy(this.ladderWorldPos);
    for (let s = -1; s <= 1; s += 2) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.2, 8), chromeMat);
      rail.position.set(0.12, -0.2, s * 0.28);
      ladder.add(rail);
    }
    for (let r = 0; r < 4; r++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.56), chromeMat);
      step.position.set(0.08, -0.35 - r * 0.35, 0);
      ladder.add(step);
    }
    this.group.add(ladder);

    // 4 Flickering 1980s pool lamp poles (ordered far north -> near south)
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.72 });
    const poleCoords: [number, number][] = [
      [-6.8, -6.5],
      [6.8, -6.5],
      [-6.8, 6.5],
      [6.8, 6.5],
    ];
    poleCoords.forEach(([px, pz]) => {
      const poleGroup = new THREE.Group();
      poleGroup.position.set(px, 0, pz);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 5.2, 8), poleMat);
      shaft.position.y = 2.6;
      shaft.castShadow = true;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.08), poleMat);
      arm.position.set(px < 0 ? 0.5 : -0.5, 5.1, 0);
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.14, 0.36), poleMat);
      hood.position.set(px < 0 ? 0.95 : -0.95, 5.02, 0);
      const bulbMat = new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: 0x7dd3fc,
        emissiveIntensity: 2.6,
        roughness: 0.2,
      });
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.26), bulbMat);
      bulb.position.set(px < 0 ? 0.95 : -0.95, 4.94, 0);
      const pLight = new THREE.PointLight(0x93c5fd, 7.5, 22, 1.6);
      pLight.position.set(px < 0 ? 0.95 : -0.95, 4.75, 0);
      poleGroup.add(shaft, arm, hood, bulb, pLight);
      this.group.add(poleGroup);
      this.poolLights.push(pLight);
      this.poolBulbMats.push(bulbMat);
    });

    // Lifeguard shack with red emergency lamp
    const shackGroup = new THREE.Group();
    shackGroup.position.set(-9.5, 0, -2.5);
    const shackWallMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.08 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.72, metalness: 0.25 });
    const shackBody = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.8, 4.2), shackWallMat);
    shackBody.position.y = 1.4;
    shackBody.castShadow = true;
    const shackRoof = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.28, 4.8), roofMat);
    shackRoof.position.y = 2.94;
    this.emergencyBulbMat = new THREE.MeshStandardMaterial({
      color: 0x450a0a,
      emissive: 0xdc2626,
      emissiveIntensity: 0.2,
      roughness: 0.2,
    });
    const emergFixture = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), this.emergencyBulbMat);
    emergFixture.position.set(1.75, 2.35, 0.6);
    this.emergencyLight = new THREE.PointLight(0xdc2626, 0.2, 18, 1.5);
    this.emergencyLight.position.set(2.1, 2.35, 0.6);
    shackGroup.add(shackBody, shackRoof, emergFixture, this.emergencyLight);
    this.group.add(shackGroup);

    // Surrounding dark pine silhouette ring (InstancedMesh)
    const treeCount = 72;
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 4.5, 6);
    const canopyGeo = new THREE.ConeGeometry(1.7, 6.2, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x111622, roughness: 0.92 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x0b1622, roughness: 0.9 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < treeCount; i++) {
      const angle = (i / treeCount) * Math.PI * 2 + (i % 3) * 0.08;
      const dist = 17 + (i % 5) * 3.8;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      const s = 0.85 + ((i * 37) % 100) / 160;
      dummy.position.set(x, 2.25 * s, z);
      dummy.scale.set(s, s, s);
      dummy.rotation.y = i * 1.1;
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, 6.1 * s, z);
      dummy.updateMatrix();
      canopies.setMatrixAt(i, dummy.matrix);
    }
    trunks.computeBoundingSphere();
    canopies.computeBoundingSphere();
    this.group.add(trunks, canopies);

    // Chosen cat inside a tiltable swim container so horizontal swimming does not distort rig joints
    this.protagonist = this.library.createCatRig(initialCatId, textures.contactShadow, {
      withBat: false,
      showFlashlight: false,
    });
    this.protagonist.contactShadow.visible = false;
    this.swimContainer.add(this.protagonist.root);
    this.group.add(this.swimContainer);

    // Dark-dimension demon lurking beneath pool water
    this.creature = this.library.createEnemyRig('slow_heavy', textures.contactShadow);
    this.creature.contactShadow.visible = false;
    this.group.add(this.creature.root);

    // Rising dimensional ash / mist particles
    const sporeCount = 260;
    this.sporePositions = new Float32Array(sporeCount * 3);
    for (let i = 0; i < sporeCount; i++) {
      this.sporePositions[i * 3] = (Math.random() - 0.5) * 20;
      this.sporePositions[i * 3 + 1] = Math.random() * 6.5 - 0.4;
      this.sporePositions[i * 3 + 2] = (Math.random() - 0.5) * 24;
    }
    const sporeGeo = new THREE.BufferGeometry();
    sporeGeo.setAttribute('position', new THREE.BufferAttribute(this.sporePositions, 3));
    const sporeMat = new THREE.PointsMaterial({
      map: textures.sporeParticle,
      size: 0.24,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.spores = new THREE.Points(sporeGeo, sporeMat);
    this.group.add(this.spores);

    this.reset();
  }

  public setCharacters(catId: CatModelId): void {
    if (catId === this.catId) return;

    this.swimContainer.remove(this.protagonist.root);
    disposeCharacterRig(this.protagonist);

    this.catId = catId;
    this.protagonist = this.library.createCatRig(catId, this.contactShadowTex, {
      withBat: false,
      showFlashlight: false,
    });
    this.protagonist.contactShadow.visible = false;
    this.swimContainer.add(this.protagonist.root);
  }

  public setCastVisible(visible: boolean): void {
    this.swimContainer.visible = visible;
    this.creature.root.visible = visible;
  }

  public getTreadWaterY(): number {
    return this.waterSurfaceY - this.protagonist.height * 0.52;
  }

  public setLampState(index: number, intensity: number, bulbEmissive: number): void {
    if (index < 0 || index >= this.poolLights.length) return;
    this.poolLights[index].intensity = intensity;
    this.poolBulbMats[index].emissiveIntensity = bulbEmissive;
  }

  public setAllLamps(intensity: number, bulbEmissive: number): void {
    for (let i = 0; i < this.poolLights.length; i++) {
      this.poolLights[i].intensity = intensity;
      this.poolBulbMats[i].emissiveIntensity = bulbEmissive;
    }
  }

  public setUnderwaterLight(intensity: number): void {
    this.underWaterLight.intensity = intensity;
  }

  public setEmergencyLight(intensity: number, bulbEmissive: number): void {
    this.emergencyLight.intensity = intensity;
    this.emergencyBulbMat.emissiveIntensity = bulbEmissive;
  }

  public setWaterDarkness(amount: number): void {
    const t = THREE.MathUtils.clamp(amount, 0, 1);
    this.waterMat.color.copy(this._colorTeal).lerp(this._colorAbyss, t);
    this.waterMat.opacity = THREE.MathUtils.lerp(0.82, 0.9, t);

    // Pool floor turns into a pure black abyss so the submerged demon never visibly clips tiles
    this.poolFloorMat.color.copy(this._colorWhite).lerp(this._colorVoid, t);
    this.poolFloorMat.roughness = THREE.MathUtils.lerp(0.35, 1.0, t);
    this.poolFloorMat.metalness = THREE.MathUtils.lerp(0.1, 0.0, t);

    // Basin walls darken realistically in tandem
    this.tileWallMat.color.copy(this._colorWhite).lerp(this._colorWallDark, t * 0.85);
  }

  public setDemonGlow(intensity: number): void {
    this.creature.eyeCoreMat.emissiveIntensity = intensity;
    if (this.creature.secondaryGlowMat) {
      this.creature.secondaryGlowMat.emissiveIntensity = intensity * 0.85;
    }
  }

  /**
   * Hides the 2.43m demon tilted nearly horizontal inside the darkened abyss so
   * every point of its mesh stays strictly below y = -0.9 before Shot 4.
   */
  public hideDemonInAbyss(y = -2.18, z = -1.6): void {
    const cRest = this.creature.rest;
    this.creature.root.position.set(0, y, z);
    // -PI * 0.48 lays the demon face-up looking toward the surface; max world Y stays ~ -1.5m
    this.creature.root.rotation.set(-Math.PI * 0.48, 0, 0);
    this.creature.torso.position.copy(cRest.torso.position);
    this.creature.torso.rotation.copy(cRest.torso.rotation);
    this.creature.head.rotation.copy(cRest.head.rotation);
    this.creature.leftArm.rotation.copy(cRest.leftArm.rotation);
    this.creature.rightArm.rotation.copy(cRest.rightArm.rotation);
    this.creature.leftLeg.rotation.copy(cRest.leftLeg.rotation);
    this.creature.rightLeg.rotation.copy(cRest.rightLeg.rotation);
    this.creature.tail.rotation.copy(cRest.tail.rotation);
    this.creature.jaw.rotation.copy(cRest.jaw.rotation);
  }

  public updateWater(elapsed: number, churn = 1): void {
    const pos = this.waterGeo.attributes.position as THREE.BufferAttribute;
    const amp = Math.max(0.15, churn);
    for (let i = 0; i < pos.count; i++) {
      const bx = this.waterBasePositions[i * 3];
      const bz = this.waterBasePositions[i * 3 + 2];
      const wave =
        Math.sin(bx * 1.4 + elapsed * 2.2 * Math.min(2.2, amp)) * 0.048 * amp +
        Math.cos(bz * 1.1 - elapsed * 1.7 * Math.min(2.2, amp)) * 0.04 * amp;
      pos.setY(i, wave);
    }
    pos.needsUpdate = true;
    this.waterGeo.computeVertexNormals();
  }

  public updateSpores(dt: number, elapsed: number, opacity: number): void {
    const sporeMat = this.spores.material as THREE.PointsMaterial;
    sporeMat.opacity = opacity;
    if (opacity > 0.01) {
      const spAttr = this.spores.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < spAttr.count; i++) {
        let y = this.sporePositions[i * 3 + 1] + dt * (0.24 + (i % 5) * 0.05);
        if (y > 6.5) y = -0.3;
        this.sporePositions[i * 3 + 1] = y;
        this.sporePositions[i * 3] += Math.sin(elapsed + i) * dt * 0.12;
      }
      spAttr.needsUpdate = true;
    }
  }

  public setPoolFloorVisible(visible: boolean): void {
    this.poolFloorMesh.visible = visible;
  }

  public setWaterOpacity(opacity: number): void {
    this.waterMat.opacity = THREE.MathUtils.clamp(opacity, 0.1, 1.0);
  }

  public setUnderwaterLightPosition(x: number, y: number, z: number): void {
    this.underWaterLight.position.set(x, y, z);
  }

  /**
   * Stands the 2.42m demon upright beneath the hidden pool floor (root.y = -3.45,
   * max world Y ~ -1.03 < -0.9), facing +Z straight toward the underwater camera.
   */
  public positionDemonUprightSubmerged(y = -3.45, z = -1.25): void {
    const cRest = this.creature.rest;
    this.creature.root.position.set(0, y, z);
    this.creature.root.rotation.set(0, 0, 0);
    this.creature.torso.position.copy(cRest.torso.position);
    this.creature.torso.rotation.copy(cRest.torso.rotation);
    this.creature.head.rotation.copy(cRest.head.rotation);
    this.creature.leftArm.rotation.copy(cRest.leftArm.rotation);
    this.creature.rightArm.rotation.copy(cRest.rightArm.rotation);
    this.creature.leftLeg.rotation.copy(cRest.leftLeg.rotation);
    this.creature.rightLeg.rotation.copy(cRest.rightLeg.rotation);
    this.creature.tail.rotation.copy(cRest.tail.rotation);
    this.creature.jaw.rotation.copy(cRest.jaw.rotation);
  }

  public reset(): void {
    // Restore pool lights, underwater light position/intensity, and red emergency lamp
    this.setAllLamps(7.5, 2.6);
    this.setUnderwaterLightPosition(0, -1.4, -2);
    this.setUnderwaterLight(5.5);
    this.setEmergencyLight(0.2, 0.2);

    // Restore pool floor, water opacity, color, flat base wave positions, and spores
    this.setPoolFloorVisible(true);
    this.setWaterDarkness(0);
    this.setWaterOpacity(0.82);
    const pos = this.waterGeo.attributes.position as THREE.BufferAttribute;
    (pos.array as Float32Array).set(this.waterBasePositions);
    pos.needsUpdate = true;
    this.waterGeo.computeVertexNormals();
    (this.spores.material as THREE.PointsMaterial).opacity = 0;

    // Restore protagonist swim container & full rest pose
    this.swimContainer.visible = true;
    this.swimContainer.position.set(0, this.getTreadWaterY(), 2.2);
    this.swimContainer.rotation.set(0, Math.PI, 0);
    this.protagonist.root.position.set(0, 0, 0);
    this.protagonist.root.rotation.set(0, 0, 0);
    resetCharacterRigPose(this.protagonist);

    // Hide demon safely below y = -0.9 with eyes extinguished
    this.creature.root.visible = true;
    this.hideDemonInAbyss();
    this.setDemonGlow(0);
  }
}
