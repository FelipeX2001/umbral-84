import * as THREE from 'three';
import {
  CharacterLibrary,
  CharacterRig,
  EnemyRig,
  resetCharacterRigPose,
} from '../assets/characterLibrary';
import { ProceduralTextureSet } from '../assets/textures';
import { RetroSynthAudio } from '../audio/synthAudio';
import { CatModelId } from '../characters';
import { SubtitleCue } from '../types';

export interface PoolCinematicState {
  progress: number;
  phaseLabel: string;
  subtitle: SubtitleCue | null;
  dangerLevel: number;
  finished: boolean;
}

export class Level1PoolScene {
  public readonly group = new THREE.Group();

  private readonly library: CharacterLibrary;
  private readonly contactShadowTex: THREE.Texture;
  private catId: CatModelId;
  private playerName: string;
  private allyName: string;

  private waterMesh: THREE.Mesh;
  private waterGeo: THREE.PlaneGeometry;
  private waterBasePositions: Float32Array;
  private waterMat: THREE.MeshStandardMaterial;

  private protagonist: CharacterRig;
  private swimSurfaceY: number;
  private creature: EnemyRig;

  private poolLights: THREE.PointLight[] = [];
  private poolBulbMats: THREE.MeshStandardMaterial[] = [];
  private emergencyLight: THREE.PointLight;
  private emergencyBulbMat: THREE.MeshStandardMaterial;
  private underWaterLight: THREE.PointLight;

  private spores: THREE.Points;
  private sporePositions: Float32Array;

  private elapsed = 0;
  private readonly totalDuration = 17.2;
  private triggeredFlickerSound = false;
  private triggeredSplashSound = false;
  private triggeredDragSound = false;
  private triggeredRescueCue = false;

  private readonly _colorTeal = new THREE.Color(0x0b4c6b);
  private readonly _colorAbyss = new THREE.Color(0x03060d);

  constructor(
    textures: ProceduralTextureSet,
    library: CharacterLibrary,
    initialCatId: CatModelId,
    playerName: string,
    allyName: string,
  ) {
    this.library = library;
    this.contactShadowTex = textures.contactShadow;
    this.catId = initialCatId;
    this.playerName = playerName;
    this.allyName = allyName;

    // Ground surrounding deck (extends far to merge into fog)
    const lawnMat = new THREE.MeshStandardMaterial({
      color: 0x0b141e,
      roughness: 0.94,
      metalness: 0.02,
    });
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), lawnMat);
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.y = -0.04;
    lawn.receiveShadow = true;
    this.group.add(lawn);

    // Concrete pool deck (4 strips framing the 10x16 pool cutout)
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

    // Tiled pool basin walls & floor
    const tileMat = new THREE.MeshStandardMaterial({
      map: textures.poolTiles,
      roughness: 0.35,
      metalness: 0.1,
    });
    const poolFloor = new THREE.Mesh(new THREE.PlaneGeometry(10, 16), tileMat);
    poolFloor.rotation.x = -Math.PI / 2;
    poolFloor.position.y = -2.4;
    const wallN = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.5), tileMat);
    wallN.position.set(0, -1.15, -8);
    const wallS = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.5), tileMat);
    wallS.rotation.y = Math.PI;
    wallS.position.set(0, -1.15, 8);
    const wallW = new THREE.Mesh(new THREE.PlaneGeometry(16, 2.5), tileMat);
    wallW.rotation.y = Math.PI / 2;
    wallW.position.set(-5, -1.15, 0);
    const wallE = new THREE.Mesh(new THREE.PlaneGeometry(16, 2.5), tileMat);
    wallE.rotation.y = -Math.PI / 2;
    wallE.position.set(5, -1.15, 0);
    this.group.add(poolFloor, wallN, wallS, wallW, wallE);

    // Animated PBR water surface
    this.waterGeo = new THREE.PlaneGeometry(10, 16, 28, 36);
    this.waterGeo.rotateX(-Math.PI / 2);
    this.waterBasePositions = new Float32Array(this.waterGeo.attributes.position.array);
    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x0b4c6b,
      roughness: 0.14,
      metalness: 0.25,
      transparent: true,
      opacity: 0.82,
    });
    this.waterMesh = new THREE.Mesh(this.waterGeo, this.waterMat);
    this.waterMesh.position.y = -0.22;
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

    // Chrome ladder on east edge
    const ladder = new THREE.Group();
    ladder.position.set(4.95, 0, 2.8);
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

    // 4 Flickering 1980s pool lamp poles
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

    // Chosen cat swimming in the pool
    this.protagonist = this.library.createCatRig(initialCatId, textures.contactShadow, {
      withBat: false,
      showFlashlight: false,
    });
    this.swimSurfaceY = -0.22 - this.protagonist.height * 0.52;
    this.protagonist.root.position.set(0, this.swimSurfaceY, 2.2);
    this.protagonist.root.rotation.y = Math.PI;
    this.group.add(this.protagonist.root);

    // Dark-dimension demon lurking beneath pool water
    this.creature = this.library.createEnemyRig('slow_heavy', textures.contactShadow);
    this.creature.root.position.set(0, -4.4, -1.4);
    this.group.add(this.creature.root);

    // Rising dimensional ash particles (become visible in phase 2+)
    const sporeCount = 260;
    this.sporePositions = new Float32Array(sporeCount * 3);
    for (let i = 0; i < sporeCount; i++) {
      this.sporePositions[i * 3] = (Math.random() - 0.5) * 18;
      this.sporePositions[i * 3 + 1] = Math.random() * 6.5 - 0.5;
      this.sporePositions[i * 3 + 2] = (Math.random() - 0.5) * 20;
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
  }

  public setCharacters(catId: CatModelId, playerName: string, allyName: string): void {
    this.playerName = playerName;
    this.allyName = allyName;
    if (catId === this.catId) return;

    const prevPos = this.protagonist.root.position.clone();
    const prevRot = this.protagonist.root.rotation.clone();
    this.group.remove(this.protagonist.root);

    this.catId = catId;
    this.protagonist = this.library.createCatRig(catId, this.contactShadowTex, {
      withBat: false,
      showFlashlight: false,
    });
    this.swimSurfaceY = -0.22 - this.protagonist.height * 0.52;
    this.protagonist.root.position.set(prevPos.x, this.swimSurfaceY, prevPos.z);
    this.protagonist.root.rotation.copy(prevRot);
    this.group.add(this.protagonist.root);
  }

  public reset(): void {
    this.elapsed = 0;
    this.triggeredFlickerSound = false;
    this.triggeredSplashSound = false;
    this.triggeredDragSound = false;
    this.triggeredRescueCue = false;

    // Restore pool lights and bulbs so returning to title never stays dark
    this.poolLights.forEach((l) => {
      l.intensity = 7.5;
    });
    this.poolBulbMats.forEach((m) => {
      m.emissiveIntensity = 2.6;
    });
    this.underWaterLight.intensity = 5.5;
    this.emergencyLight.intensity = 0.2;
    this.emergencyBulbMat.emissiveIntensity = 0.2;

    // Restore protagonist position and full rest pose
    this.protagonist.root.position.set(0, this.swimSurfaceY, 2.2);
    this.protagonist.root.rotation.set(0, Math.PI, 0);
    resetCharacterRigPose(this.protagonist);

    // Restore demon creature position and full rest pose (including jaw & tail)
    this.creature.root.position.set(0, -4.4, -1.4);
    this.creature.root.rotation.set(0, 0, 0);
    this.creature.torso.position.copy(this.creature.rest.torso.position);
    this.creature.torso.rotation.copy(this.creature.rest.torso.rotation);
    this.creature.head.rotation.copy(this.creature.rest.head.rotation);
    this.creature.leftArm.rotation.copy(this.creature.rest.leftArm.rotation);
    this.creature.rightArm.rotation.copy(this.creature.rest.rightArm.rotation);
    this.creature.leftLeg.rotation.copy(this.creature.rest.leftLeg.rotation);
    this.creature.rightLeg.rotation.copy(this.creature.rest.rightLeg.rotation);
    this.creature.tail.rotation.copy(this.creature.rest.tail.rotation);
    this.creature.jaw.rotation.copy(this.creature.rest.jaw.rotation);

    // Restore water color, flat base wave positions, and spores opacity
    this.waterMat.color.copy(this._colorTeal);
    const pos = this.waterGeo.attributes.position as THREE.BufferAttribute;
    (pos.array as Float32Array).set(this.waterBasePositions);
    pos.needsUpdate = true;
    this.waterGeo.computeVertexNormals();
    (this.spores.material as THREE.PointsMaterial).opacity = 0;
  }

  public update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    audio: RetroSynthAudio,
  ): PoolCinematicState {
    this.elapsed += dt;
    const t = this.elapsed;

    // Animate rippling pool water
    const pos = this.waterGeo.attributes.position as THREE.BufferAttribute;
    const churn = t > 8.2 ? 1 + Math.min(2.6, (t - 8.2) * 0.7) : 1;
    for (let i = 0; i < pos.count; i++) {
      const bx = this.waterBasePositions[i * 3];
      const bz = this.waterBasePositions[i * 3 + 2];
      const wave =
        Math.sin(bx * 1.4 + t * 2.4 * churn) * 0.055 * churn +
        Math.cos(bz * 1.1 - t * 1.9 * churn) * 0.045 * churn;
      pos.setY(i, wave);
    }
    pos.needsUpdate = true;
    this.waterGeo.computeVertexNormals();

    // Update drifting spores
    const sporeMat = this.spores.material as THREE.PointsMaterial;
    const sporeTargetOpacity = t > 5.0 ? Math.min(0.75, (t - 5.0) * 0.16) : 0;
    sporeMat.opacity = sporeTargetOpacity;
    if (sporeTargetOpacity > 0.01) {
      const spAttr = this.spores.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < spAttr.count; i++) {
        let y = this.sporePositions[i * 3 + 1] + dt * (0.28 + (i % 5) * 0.06);
        if (y > 6.5) y = -0.3;
        this.sporePositions[i * 3 + 1] = y;
        this.sporePositions[i * 3] += Math.sin(t + i) * dt * 0.14;
      }
      spAttr.needsUpdate = true;
    }

    const pRest = this.protagonist.rest;
    const cRest = this.creature.rest;

    // Lighting & story choreography
    let phaseLabel = 'La Piscina · 23:18';
    let subtitle: SubtitleCue | null = null;
    let dangerLevel = 0.08;

    if (t < 4.5) {
      // Phase 1: Peaceful night swim
      phaseLabel = 'La Piscina · 23:18';
      subtitle =
        t < 2.1
          ? { speaker: 'Valdeluna, 1984', text: 'Piscina municipal. Última hora de la noche.', tone: 'system' }
          : { speaker: this.playerName, text: 'Solo un largo más antes de volver a casa...', tone: 'normal' };

      const swimZ = 2.6 - t * 0.55;
      this.protagonist.root.position.set(
        Math.sin(t * 1.4) * 0.18,
        this.swimSurfaceY + Math.sin(t * 3.5) * 0.04,
        swimZ,
      );
      this.protagonist.leftArm.rotation.x = pRest.leftArm.rotation.x - 1.1 + Math.sin(t * 5.0) * 0.45;
      this.protagonist.rightArm.rotation.x = pRest.rightArm.rotation.x - 1.1 - Math.sin(t * 5.0) * 0.45;
      this.protagonist.body.rotation.x = pRest.body.rotation.x + 0.22;
      this.protagonist.tail.rotation.y = pRest.tail.rotation.y + Math.sin(t * 3.2) * 0.25;

      // Smooth orbital camera
      const angle = 0.45 + t * 0.12;
      camera.position.set(Math.sin(angle) * 8.2, 3.2 - t * 0.1, Math.cos(angle) * 8.2);
      camera.lookAt(0, 0.2, swimZ);

      this.poolLights.forEach((l) => (l.intensity = 7.2));
      this.underWaterLight.intensity = 5.5;
      this.emergencyLight.intensity = 0.15;
    } else if (t < 8.5) {
      // Phase 2: Flickering lamps, darkening water, red emergency light turns on
      phaseLabel = 'Fallo eléctrico';
      dangerLevel = 0.45;
      if (!this.triggeredFlickerSound) {
        this.triggeredFlickerSound = true;
        audio.playFlickerBuzz(0.9);
      }

      subtitle =
        t < 6.4
          ? { speaker: this.playerName, text: '¿Qué pasa con los focos? ¿Hay alguien en la caseta?', tone: 'normal' }
          : { speaker: this.playerName, text: 'El agua... está helada. Algo se mueve abajo.', tone: 'warning' };

      const darkenT = (t - 4.5) / 4.0;
      this.waterMat.color.copy(this._colorTeal).lerp(this._colorAbyss, darkenT);
      this.underWaterLight.intensity = Math.max(0.2, 5.5 * (1 - darkenT));

      const flicker = Math.sin(t * 38) * Math.sin(t * 17) > -0.15 ? 1 : 0.08;
      if (flicker < 0.2 && Math.random() < 0.08) audio.playFlickerBuzz(0.5);
      this.poolLights.forEach((l, i) => {
        const off = i === 1 && t > 6.5 ? 0 : flicker * (6.2 * (1 - darkenT * 0.65));
        l.intensity = off;
        this.poolBulbMats[i].emissiveIntensity = off > 0.5 ? 2.2 : 0.1;
      });

      const redPulse = 4.2 + Math.sin(t * 7.5) * 2.2;
      this.emergencyLight.intensity = redPulse;
      this.emergencyBulbMat.emissiveIntensity = 3.2;

      // Protagonist treads water nervously looking around, tail bristled
      this.protagonist.root.position.set(0, this.swimSurfaceY - 0.02 + Math.sin(t * 4.5) * 0.05, 0.2);
      this.protagonist.body.rotation.x = pRest.body.rotation.x + 0.04;
      this.protagonist.head.rotation.y = pRest.head.rotation.y + Math.sin(t * 2.4) * 0.65;
      this.protagonist.leftArm.rotation.x = pRest.leftArm.rotation.x - 0.3 + Math.sin(t * 6) * 0.2;
      this.protagonist.rightArm.rotation.x = pRest.rightArm.rotation.x - 0.3 - Math.sin(t * 6) * 0.2;
      this.protagonist.tail.rotation.x = pRest.tail.rotation.x + 0.45;
      this.protagonist.tail.rotation.y = pRest.tail.rotation.y + Math.sin(t * 18) * 0.12;

      // Demon rises subtly just beneath the surface
      this.creature.root.position.set(0, -4.4 + darkenT * 2.3, -1.25);

      camera.position.set(5.4 - darkenT * 1.4, 2.4 - darkenT * 0.4, 5.2 - darkenT * 1.2);
      camera.lookAt(0, 0.1, -0.3);
    } else if (t < 13.0) {
      // Phase 3: Demon emerges with open jaw and drags protagonist into the Dark Dimension
      phaseLabel = 'El Umbral se abre';
      dangerLevel = 1.0;
      const p = (t - 8.5) / 4.5;

      if (!this.triggeredSplashSound) {
        this.triggeredSplashSound = true;
        audio.playWaterSplash(true);
        audio.playMonsterGrowl();
      }
      if (p > 0.52 && !this.triggeredDragSound) {
        this.triggeredDragSound = true;
        audio.playWaterSplash(true);
      }

      subtitle =
        p < 0.55
          ? { speaker: this.playerName, text: '¡NO! ¡SUÉLTAME!', tone: 'warning' }
          : { speaker: 'El Umbral', text: 'El agua te arrastra hacia el otro lado...', tone: 'system' };

      // Pool lamps die completely, only red emergency light remains
      this.poolLights.forEach((l, i) => {
        l.intensity = 0;
        this.poolBulbMats[i].emissiveIntensity = 0.05;
      });
      this.emergencyLight.intensity = 5.8 + Math.sin(t * 14) * 2.5;

      if (p < 0.45) {
        const rise = p / 0.45;
        this.creature.root.position.set(0, -2.1 + rise * 1.95, -1.1 + rise * 0.55);
        this.creature.leftArm.rotation.x = cRest.leftArm.rotation.x - 1.35;
        this.creature.rightArm.rotation.x = cRest.rightArm.rotation.x - 1.35;
        this.creature.jaw.rotation.x = cRest.jaw.rotation.x + 0.65 * rise;
        this.protagonist.root.position.set(0, this.swimSurfaceY, 0.2 + rise * 0.15);
      } else {
        const drag = (p - 0.45) / 0.55;
        this.creature.root.position.set(0, -0.15 - drag * 2.9, -0.55);
        this.creature.jaw.rotation.x = cRest.jaw.rotation.x + 0.55;
        this.protagonist.root.position.set(0, this.swimSurfaceY - drag * 2.2, 0.35 - drag * 0.45);
        this.protagonist.leftArm.rotation.x = pRest.leftArm.rotation.x - 2.1;
        this.protagonist.rightArm.rotation.x = pRest.rightArm.rotation.x - 2.0;
      }

      // Dramatic shaky zoom toward the pool surface
      const shake = (1 - p * 0.4) * 0.08;
      camera.position.set(
        3.8 - p * 2.2 + (Math.random() - 0.5) * shake,
        2.0 - p * 0.9 + (Math.random() - 0.5) * shake,
        3.8 - p * 1.4,
      );
      camera.lookAt(0, Math.max(-1.6, 0.25 - p * 1.5), -0.2);
    } else {
      // Phase 4: Transition beat — companion rescues protagonist in the lair
      phaseLabel = 'Despertar en el Umbral';
      dangerLevel = 0.35;
      if (!this.triggeredRescueCue) {
        this.triggeredRescueCue = true;
        audio.playWalkieCue();
      }

      subtitle =
        t < 15.2
          ? {
              speaker: this.allyName,
              text: `¡${this.playerName}! ¡Despierta! Logré sacarte de su guarida antes de que volviera.`,
              tone: 'ally',
            }
          : {
              speaker: this.allyName,
              text: 'Toma mi linterna. La luz intensa los paraliza. ¡Sigamos el sendero hacia el portal!',
              tone: 'ally',
            };

      const fadeP = (t - 13.0) / (this.totalDuration - 13.0);
      camera.position.set(1.6, Math.max(0.25, 1.1 - fadeP * 0.8), 2.4 - fadeP * 1.5);
      camera.lookAt(0, -2.5, -0.2);
    }

    return {
      progress: Math.min(1, t / this.totalDuration),
      phaseLabel,
      subtitle,
      dangerLevel,
      finished: t >= this.totalDuration,
    };
  }
}
