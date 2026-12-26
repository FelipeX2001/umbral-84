import * as THREE from 'three';
import {
  CheckpointRig,
  createBatPickupModel,
  createBatteryPickupModel,
  createCheckpointBeaconModel,
  createPortalModel,
  createSilhouetteModel,
  PortalRig,
} from '../assets/models';
import { createSoftSporeMaterial, setSoftSporePixelRatio } from '../assets/fxShaders';
import { ProceduralTextureSet } from '../assets/textures';
import { createDeadTreeVariant } from '../assets/trees';
import { RetroSynthAudio } from '../audio/synthAudio';
import { PACING_BALANCE } from '../balance';
import { CheckpointData, EnemyArchetype, EnemySpawnConfig, PickupData, SubtitleCue } from '../types';
import { CircleObstacle, forestGroundHeightAt, forestPathCenterX } from './terrain';
import { ForestTerrainWorldAdapter, WorldAdapter } from './worldAdapter';

export interface ActiveEnemyTrailInput {
  archetype: EnemyArchetype;
  x: number;
  y: number;
  z: number;
  active: boolean;
  movingFast: boolean;
}

export interface ActivePickup {
  data: PickupData;
  mesh: THREE.Group;
  baseY: number;
}

export interface ActiveCheckpoint {
  data: CheckpointData;
  rig: CheckpointRig;
}

export interface FlickerPole {
  x: number;
  z: number;
  light: THREE.PointLight;
  bulbMat: THREE.MeshStandardMaterial;
  baseIntensity: number;
  phase: number;
  blackoutTimer: number;
}

export interface PacingUpdateOutput {
  cue: SubtitleCue | null;
  silenceActive: boolean;
}

interface GroundMistCard {
  mesh: THREE.Mesh;
  baseX: number;
  baseZ: number;
  heightOffset: number;
  speedX: number;
  speedZ: number;
  phase: number;
}

export class Level2ForestScene {
  public readonly group = new THREE.Group();
  public readonly obstacles: CircleObstacle[] = [];
  public readonly world: WorldAdapter;
  public readonly pickups: ActivePickup[] = [];
  public readonly checkpoints: ActiveCheckpoint[] = [];
  public readonly portalPosition = new THREE.Vector3(forestPathCenterX(-98), 0, -98);
  public readonly portalRig: PortalRig;
  public readonly enemySpawns: EnemySpawnConfig[];
  public readonly playerStart = new THREE.Vector3(forestPathCenterX(4), 0, 4);
  public readonly lairRoots = new THREE.Group();

  private lairRootMeshes: { mesh: THREE.Mesh; baseY: number }[] = [];
  private lairRootMat!: THREE.MeshStandardMaterial;

  private flickerPoles: FlickerPole[] = [];
  private spores: THREE.Points;
  private sporeOffsets: Float32Array;
  private readonly sporeCount = 650;

  // Low ground mist layers hugging the trail
  private mistCards: GroundMistCard[] = [];

  // Wolf running ash/dust puff ring buffer
  private wolfAshPoints!: THREE.Points;
  private readonly wolfAshCount = 96;
  private wolfAshPositions = new Float32Array(96 * 3);
  private wolfAshVelocities = new Float32Array(96 * 3);
  private wolfAshAges = new Float32Array(96);
  private wolfAshCursor = 0;
  private wolfAshEmitAccum = 0;

  // Distant red lightning + delayed thunder timer
  private nextLightningTimer = 11.5;
  private lightningElapsed = -1;
  private lightningFlash = 0;
  private thunderDelayTimer = -1;

  // Scripted horror pacing moments
  private silhouetteMesh: THREE.Group;
  private silhouetteMat: THREE.MeshBasicMaterial;
  private silhouetteTriggered = false;
  private silhouetteActive = false;
  private silhouetteElapsed = 0;

  private blackoutTriggered = false;
  private blackoutActive = false;
  private blackoutElapsed = 0;
  private blackoutStepIndex = 0;
  private readonly blackoutPoleOrder = [4, 3, 2, 1]; // Farthest ahead toward protagonist

  private silenceTriggered = false;
  private silenceActive = false;
  private silenceRemaining = 0;

  constructor(textures: ProceduralTextureSet) {
    this.world = new ForestTerrainWorldAdapter(this.obstacles);
    this.playerStart.y = forestGroundHeightAt(this.playerStart.x, this.playerStart.z);
    this.portalPosition.y = forestGroundHeightAt(this.portalPosition.x, this.portalPosition.z);

    // 1. Extended undulating ground terrain (160m x 175m) so no void edges exist
    const groundGeo = new THREE.PlaneGeometry(160, 175, 76, 88);
    groundGeo.rotateX(-Math.PI / 2);
    const pos = groundGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const gx = pos.getX(i);
      const gz = pos.getZ(i) - 48; // span roughly z = -135 .. +39
      pos.setZ(i, gz);
      pos.setY(i, forestGroundHeightAt(gx, gz));
    }
    groundGeo.computeVertexNormals();

    const groundMat = new THREE.MeshStandardMaterial({
      map: textures.forestGround,
      roughness: 0.94,
      metalness: 0.04,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    this.group.add(ground);

    // 2. Subtle trail stepping markers / root veins guiding the eye along the forest path
    this.buildTrailMarkers();

    // 3. Starting monster lair organic arches behind protagonist (z ≈ 6..9) + retractable roots for intro rescue
    this.buildLairArches();
    this.buildLairRoots();

    // 4. Instanced dead twisted forest trees (3 variants, identical trail positions & collisions)
    this.buildInstancedForest(textures);

    // 5. Instanced mossy dark boulders
    this.buildInstancedRocks();

    // 5b. Atmospheric forest floor props: arched roots, bioluminescent mushrooms & low ground mist
    this.buildGroundRoots(textures);
    this.buildBioluminescentMushrooms();
    this.buildGroundMist(textures);
    this.buildWolfAshTrail(textures);

    // 6. Flickering 1980s wooden utility poles along the trail
    this.buildFlickeringPoles();

    // 7. Abandoned ranger shelter near mid-trail (landmark for improvised bat)
    this.buildAbandonedShelter();

    // 8. Checkpoints (emergency radio-lantern beacons)
    const checkpointDefs: CheckpointData[] = [
      {
        id: 'cp_arroyo',
        label: 'Puesto del Arroyo',
        x: forestPathCenterX(-30) - 2.3,
        z: -30,
        activated: false,
      },
      {
        id: 'cp_torres',
        label: 'Cruce de las Torres',
        x: forestPathCenterX(-68) + 2.4,
        z: -68,
        activated: false,
      },
    ];
    checkpointDefs.forEach((cp) => {
      const rig = createCheckpointBeaconModel();
      const y = forestGroundHeightAt(cp.x, cp.z);
      rig.group.position.set(cp.x, y, cp.z);
      this.group.add(rig.group);
      this.checkpoints.push({ data: cp, rig });
      this.obstacles.push({ x: cp.x, z: cp.z, radius: 0.45, blocksVision: false });
    });

    // 9. Collectible batteries + improvised bat (optional)
    const pickupDefs: PickupData[] = [
      { id: 'bat_1', kind: 'battery', x: forestPathCenterX(-9) + 2.1, z: -9, collected: false },
      { id: 'bat_2', kind: 'battery', x: forestPathCenterX(-26) - 2.8, z: -26, collected: false },
      { id: 'weapon_bat', kind: 'bat', x: forestPathCenterX(-44) + 2.6, z: -44, collected: false },
      { id: 'bat_3', kind: 'battery', x: forestPathCenterX(-56) - 2.6, z: -56, collected: false },
      { id: 'bat_4', kind: 'battery', x: forestPathCenterX(-75) + 2.2, z: -75, collected: false },
      { id: 'bat_5', kind: 'battery', x: forestPathCenterX(-88) - 1.9, z: -88, collected: false },
    ];
    pickupDefs.forEach((p) => {
      const mesh = p.kind === 'bat' ? createBatPickupModel() : createBatteryPickupModel();
      const y = forestGroundHeightAt(p.x, p.z);
      mesh.position.set(p.x, y, p.z);
      this.group.add(mesh);
      this.pickups.push({ data: p, mesh, baseY: y });
    });

    // 10. Dimensional return portal at end of Level 2
    this.portalRig = createPortalModel();
    this.portalRig.group.position.copy(this.portalPosition);
    this.group.add(this.portalRig.group);

    // 11. Distant shadow silhouette for Pacing Moment 1 (hidden until triggered)
    const sil = createSilhouetteModel();
    this.silhouetteMesh = sil.group;
    this.silhouetteMat = sil.material;
    this.silhouetteMesh.visible = false;
    this.group.add(this.silhouetteMesh);

    // 12. Floating dark-dimension spore particles (wrap around player position, clamped size + near fade)
    const sporeCount = this.sporeCount;
    this.sporeOffsets = new Float32Array(sporeCount * 3);
    for (let i = 0; i < sporeCount; i++) {
      this.sporeOffsets[i * 3] = (Math.random() - 0.5) * 44;
      this.sporeOffsets[i * 3 + 1] = Math.random() * 8.5 + 0.3;
      this.sporeOffsets[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    const sporeGeo = new THREE.BufferGeometry();
    sporeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.sporeOffsets), 3));
    const sporeMat = createSoftSporeMaterial({
      map: textures.sporeParticle,
      color: 0xa5d8ff,
      size: 0.21,
      opacity: 0.68,
      maxPointSize: 14.0,
      nearFadeStart: 0.8,
      nearFadeEnd: 2.5,
      farFadeStart: 22.0,
      farFadeEnd: 40.0,
    });
    this.spores = new THREE.Points(sporeGeo, sporeMat);
    this.spores.frustumCulled = false;
    this.group.add(this.spores);

    // 13. Enemy patrol spawns: slow_heavy (demonio) -> phantom (fantasma) -> fast_weak (lobo) -> slow_heavy (demonio)
    this.enemySpawns = [
      {
        id: 'stalker_1',
        archetype: 'slow_heavy',
        x: forestPathCenterX(-21) + 1.8,
        z: -21,
        patrolPoints: [
          { x: forestPathCenterX(-18) - 2.2, z: -18 },
          { x: forestPathCenterX(-25) + 2.6, z: -25 },
        ],
      },
      {
        id: 'phantom_1',
        archetype: 'phantom',
        x: forestPathCenterX(-38) + 1.5,
        z: -38,
        patrolPoints: [
          { x: forestPathCenterX(-35) - 2.6, z: -35 },
          { x: forestPathCenterX(-41) + 2.8, z: -41 },
        ],
      },
      {
        id: 'runner_2',
        archetype: 'fast_weak',
        x: forestPathCenterX(-54) - 2.0,
        z: -54,
        patrolPoints: [
          { x: forestPathCenterX(-50) + 2.4, z: -50 },
          { x: forestPathCenterX(-60) - 2.5, z: -60 },
        ],
      },
      {
        id: 'stalker_3',
        archetype: 'slow_heavy',
        x: forestPathCenterX(-84) + 1.5,
        z: -84,
        patrolPoints: [
          { x: forestPathCenterX(-79) - 2.8, z: -79 },
          { x: forestPathCenterX(-89) + 2.4, z: -89 },
        ],
      },
    ];
  }

  private buildTrailMarkers(): void {
    const stoneCount = 90;
    const stoneGeo = new THREE.DodecahedronGeometry(0.28, 0);
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x1e2c3e,
      roughness: 0.88,
      metalness: 0.08,
    });
    const inst = new THREE.InstancedMesh(stoneGeo, stoneMat, stoneCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < stoneCount; i++) {
      const z = 5 - i * 1.15;
      const side = i % 2 === 0 ? -1 : 1;
      const x = forestPathCenterX(z) + side * (2.6 + ((i * 19) % 10) * 0.14);
      const y = forestGroundHeightAt(x, z);
      dummy.position.set(x, y + 0.04, z);
      dummy.scale.set(1.2, 0.45, 1.0);
      dummy.rotation.set(0, i * 0.8, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.computeBoundingSphere();
    this.group.add(inst);
  }

  private buildLairArches(): void {
    const tendrilMat = new THREE.MeshStandardMaterial({
      color: 0x111521,
      roughness: 0.72,
      metalness: 0.18,
    });
    for (let i = 0; i < 4; i++) {
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(3.4 + i * 0.55, 0.22, 7, 16, Math.PI),
        tendrilMat,
      );
      const z = 6.2 + i * 1.3;
      const x = forestPathCenterX(z);
      arch.position.set(x, forestGroundHeightAt(x, z) - 0.1, z);
      arch.rotation.y = (i % 2 === 0 ? 1 : -1) * 0.18;
      this.group.add(arch);
    }
  }

  private buildLairRoots(): void {
    this.lairRootMat = new THREE.MeshStandardMaterial({
      color: 0x161b26,
      emissive: 0x38bdf8,
      emissiveIntensity: 0,
      roughness: 0.78,
      metalness: 0.14,
    });

    const sx = this.playerStart.x;
    const sz = this.playerStart.z;
    const sy = this.playerStart.y;
    this.lairRoots.position.set(sx, sy, sz);

    const rootConfigs: { angle: number; reach: number; arcHeight: number; radius: number }[] = [
      { angle: 0.3, reach: 1.45, arcHeight: 0.72, radius: 0.065 },
      { angle: 1.15, reach: 1.32, arcHeight: 0.62, radius: 0.055 },
      { angle: 2.05, reach: 1.5, arcHeight: 0.78, radius: 0.07 },
      { angle: 2.85, reach: 1.25, arcHeight: 0.56, radius: 0.055 },
      { angle: 3.75, reach: 1.42, arcHeight: 0.68, radius: 0.06 },
      { angle: 4.7, reach: 1.35, arcHeight: 0.58, radius: 0.055 },
      { angle: 5.55, reach: 1.48, arcHeight: 0.74, radius: 0.065 },
    ];

    for (const cfg of rootConfigs) {
      const ox = Math.cos(cfg.angle) * cfg.reach;
      const oz = Math.sin(cfg.angle) * cfg.reach;
      const midX = Math.cos(cfg.angle + 0.18) * (cfg.reach * 0.52);
      const midZ = Math.sin(cfg.angle + 0.18) * (cfg.reach * 0.52);
      const tipX = Math.cos(cfg.angle + 0.35) * 0.24;
      const tipZ = Math.sin(cfg.angle + 0.35) * 0.24;

      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(ox, -0.12, oz),
        new THREE.Vector3(midX, cfg.arcHeight, midZ),
        new THREE.Vector3(tipX, 0.34, tipZ),
        new THREE.Vector3(-tipX * 0.5, 0.12, -tipZ * 0.5),
      ]);
      const tubeGeo = new THREE.TubeGeometry(curve, 14, cfg.radius, 6, false);
      const mesh = new THREE.Mesh(tubeGeo, this.lairRootMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.lairRoots.add(mesh);
      this.lairRootMeshes.push({ mesh, baseY: 0 });
    }

    this.lairRoots.visible = false;
    this.group.add(this.lairRoots);
  }

  public setLairRootsState(visible: boolean, retractProgress = 0, beamReact = 0): void {
    this.lairRoots.visible = visible;
    const p = THREE.MathUtils.clamp(retractProgress, 0, 1);
    const scaleXZ = 1 - p * 0.38;
    const scaleY = Math.max(0.05, 1 - p * 0.94);
    for (let i = 0; i < this.lairRootMeshes.length; i++) {
      const entry = this.lairRootMeshes[i];
      entry.mesh.scale.set(scaleXZ, scaleY, scaleXZ);
      entry.mesh.position.y = entry.baseY - p * 0.45;
    }
    this.lairRootMat.emissiveIntensity = THREE.MathUtils.clamp(beamReact, 0, 1) * 0.9;
  }

  private buildInstancedForest(textures: ProceduralTextureSet): void {
    const treePositions: { x: number; z: number; scale: number; leanX: number; leanZ: number }[] = [];

    // Deterministic pseudo-random generator for stable tree placement
    let seed = 1984;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    for (let i = 0; i < 310; i++) {
      const z = 18 - rand() * 136;
      const pathX = forestPathCenterX(z);
      const side = rand() < 0.5 ? -1 : 1;
      // Keep main trail (half-width 4.1m) clear; dense woods outside
      const offset = 4.2 + Math.pow(rand(), 0.75) * 34;
      const x = pathX + side * offset;

      // Avoid blocking portal clearing or ranger shelter
      if (Math.hypot(x - this.portalPosition.x, z - this.portalPosition.z) < 7.5) continue;
      if (Math.hypot(x - (forestPathCenterX(-44) + 4.5), z - -44) < 5.5) continue;

      const scale = 0.8 + rand() * 0.75;
      treePositions.push({
        x,
        z,
        scale,
        leanX: (rand() - 0.5) * 0.14,
        leanZ: (rand() - 0.5) * 0.14,
      });

      // Only register collision for trees near the playable corridor
      if (offset < 16.5) {
        this.obstacles.push({ x, z, radius: 0.48 * scale, blocksVision: true });
      }
    }

    // 3 dead twisted tree variants placed at the exact same treePositions & collision radii
    const variants = [
      createDeadTreeVariant(0),
      createDeadTreeVariant(1),
      createDeadTreeVariant(2),
    ];

    // Readable moonlit weathered bark & sparse dark-blue dead needles so silhouettes separate from fog
    const trunkMat = new THREE.MeshStandardMaterial({
      map: textures.bark,
      color: 0x46556b,
      roughness: 0.9,
      metalness: 0.04,
    });
    const foliageMat = new THREE.MeshStandardMaterial({
      color: 0x2b435c,
      roughness: 0.86,
      metalness: 0.04,
    });

    type PlacedTree = {
      x: number;
      z: number;
      scale: number;
      leanX: number;
      leanZ: number;
      index: number;
    };
    const buckets: PlacedTree[][] = [[], [], []];
    for (let i = 0; i < treePositions.length; i++) {
      const t = treePositions[i];
      buckets[i % 3].push({ ...t, index: i });
    }

    const dummy = new THREE.Object3D();
    const barkTint = new THREE.Color();
    const foliageTint = new THREE.Color();

    for (let v = 0; v < 3; v++) {
      const list = buckets[v];
      if (list.length === 0) continue;

      const barkInst = new THREE.InstancedMesh(variants[v].bark, trunkMat, list.length);
      const foliageInst = new THREE.InstancedMesh(variants[v].foliage, foliageMat, list.length);
      barkInst.castShadow = true;
      barkInst.receiveShadow = true;
      foliageInst.castShadow = true;

      for (let j = 0; j < list.length; j++) {
        const t = list[j];
        const y = forestGroundHeightAt(t.x, t.z);

        dummy.position.set(t.x, y, t.z);
        dummy.rotation.set(t.leanX, t.index * 1.37, t.leanZ);
        dummy.scale.set(t.scale, t.scale, t.scale);
        dummy.updateMatrix();
        barkInst.setMatrixAt(j, dummy.matrix);
        foliageInst.setMatrixAt(j, dummy.matrix);

        // Per-instance tint strictly within 0.8 .. 1.2 (never crushing base material to black)
        const shade = 0.82 + ((t.index * 37) % 10) * 0.038;
        const coolShift = 0.94 + ((t.index * 17) % 7) * 0.02;
        barkTint.setRGB(
          THREE.MathUtils.clamp(shade * 0.96, 0.8, 1.2),
          THREE.MathUtils.clamp(shade * 0.99, 0.8, 1.2),
          THREE.MathUtils.clamp(shade * coolShift, 0.8, 1.2),
        );
        foliageTint.setRGB(
          THREE.MathUtils.clamp(shade * 0.92, 0.8, 1.2),
          THREE.MathUtils.clamp(shade * 1.0, 0.8, 1.2),
          THREE.MathUtils.clamp(shade * 1.06, 0.8, 1.2),
        );
        barkInst.setColorAt(j, barkTint);
        foliageInst.setColorAt(j, foliageTint);
      }

      barkInst.computeBoundingSphere();
      foliageInst.computeBoundingSphere();
      this.group.add(barkInst, foliageInst);
    }
  }

  private buildGroundRoots(textures: ProceduralTextureSet): void {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.9, -0.14, 0),
      new THREE.Vector3(-0.35, 0.24, 0.16),
      new THREE.Vector3(0.32, 0.16, -0.12),
      new THREE.Vector3(0.95, -0.16, 0.05),
    ]);
    const rootGeo = new THREE.TubeGeometry(curve, 12, 0.075, 5, false);
    const rootMat = new THREE.MeshStandardMaterial({
      map: textures.bark,
      color: 0x334054,
      roughness: 0.92,
      metalness: 0.04,
    });

    const count = 48;
    const inst = new THREE.InstancedMesh(rootGeo, rootMat, count);
    inst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const z = 4 - i * 2.15;
      const side = i % 2 === 0 ? -1 : 1;
      const offset = 2.4 + ((i * 23) % 10) * 0.22;
      const x = forestPathCenterX(z) + side * offset;
      const y = forestGroundHeightAt(x, z);
      const s = 0.75 + ((i * 19) % 10) * 0.075;
      dummy.position.set(x, y + 0.02, z);
      dummy.rotation.set(0, side * 0.65 + ((i % 5) - 2) * 0.28, 0);
      dummy.scale.set(s, s * 0.85, s);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.computeBoundingSphere();
    this.group.add(inst);
  }

  private buildBioluminescentMushrooms(): void {
    const stemGeo = new THREE.CylinderGeometry(0.018, 0.026, 0.14, 5);
    stemGeo.translate(0, 0.07, 0);
    const capGeo = new THREE.ConeGeometry(0.085, 0.065, 7);
    capGeo.translate(0, 0.155, 0);

    const stemMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.7,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x22d3ee,
      emissiveIntensity: 2.55,
      roughness: 0.35,
      metalness: 0.05,
    });

    // Place small organic clusters along the trail flanks
    const clusters = 22;
    const perCluster = 3;
    const total = clusters * perCluster;
    const stems = new THREE.InstancedMesh(stemGeo, stemMat, total);
    const caps = new THREE.InstancedMesh(capGeo, capMat, total);
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    let idx = 0;
    for (let c = 0; c < clusters; c++) {
      const cz = 1.5 - c * 4.55;
      const side = c % 2 === 0 ? 1 : -1;
      const cx = forestPathCenterX(cz) + side * (2.55 + ((c * 13) % 7) * 0.26);
      for (let m = 0; m < perCluster; m++) {
        const ang = m * 2.15 + c * 0.9;
        const rad = m === 0 ? 0 : 0.16 + m * 0.08;
        const x = cx + Math.cos(ang) * rad;
        const z = cz + Math.sin(ang) * rad;
        const y = forestGroundHeightAt(x, z);
        const s = 0.72 + ((idx * 31) % 10) * 0.075;

        dummy.position.set(x, y - 0.01, z);
        dummy.rotation.set(((idx % 3) - 1) * 0.14, ang, (((idx + 1) % 3) - 1) * 0.12);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        stems.setMatrixAt(idx, dummy.matrix);
        caps.setMatrixAt(idx, dummy.matrix);

        const hueShift = 0.85 + (idx % 5) * 0.07;
        tint.setRGB(0.84 * hueShift, 1.0 * hueShift, 1.08 * hueShift);
        caps.setColorAt(idx, tint);
        idx += 1;
      }
    }
    stems.computeBoundingSphere();
    caps.computeBoundingSphere();
    this.group.add(stems, caps);
  }

  private buildGroundMist(textures: ProceduralTextureSet): void {
    const mistGeo = new THREE.PlaneGeometry(10.5, 10.5);
    mistGeo.rotateX(-Math.PI / 2);

    const mistMat = new THREE.MeshBasicMaterial({
      map: textures.softHalo,
      color: 0x3b6388,
      transparent: true,
      opacity: 0.11,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const cardCount = 34;
    for (let i = 0; i < cardCount; i++) {
      const z = 7 - i * 3.25;
      const sideOffset = ((i % 3) - 1) * 3.1 + Math.sin(i * 1.9) * 1.2;
      const x = forestPathCenterX(z) + sideOffset;
      const heightOffset = 0.34 + (i % 4) * 0.24;
      const y = forestGroundHeightAt(x, z) + heightOffset;

      const mesh = new THREE.Mesh(mistGeo, mistMat);
      const scale = 0.85 + ((i * 29) % 10) * 0.085;
      mesh.position.set(x, y, z);
      mesh.scale.set(scale * 1.25, 1, scale);
      mesh.rotation.y = i * 0.72;
      this.group.add(mesh);

      this.mistCards.push({
        mesh,
        baseX: x,
        baseZ: z,
        heightOffset,
        speedX: (i % 2 === 0 ? 1 : -1) * (0.22 + (i % 4) * 0.05),
        speedZ: 0.14 + (i % 3) * 0.04,
        phase: i * 1.13,
      });
    }
  }

  private buildWolfAshTrail(textures: ProceduralTextureSet): void {
    for (let i = 0; i < this.wolfAshCount; i++) {
      this.wolfAshPositions[i * 3] = 0;
      this.wolfAshPositions[i * 3 + 1] = -999;
      this.wolfAshPositions[i * 3 + 2] = 0;
      this.wolfAshAges[i] = 99;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.wolfAshPositions, 3));
    const mat = createSoftSporeMaterial({
      map: textures.sporeParticle,
      color: 0x94a3b8,
      size: 0.42,
      opacity: 0.48,
      maxPointSize: 22.0,
      nearFadeStart: 0.7,
      nearFadeEnd: 2.2,
      farFadeStart: 20.0,
      farFadeEnd: 36.0,
    });
    this.wolfAshPoints = new THREE.Points(geo, mat);
    this.wolfAshPoints.frustumCulled = false;
    this.group.add(this.wolfAshPoints);
  }

  private buildInstancedRocks(): void {
    const rockCount = 72;
    const rockGeo = new THREE.DodecahedronGeometry(0.85, 0);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x1b2433,
      roughness: 0.85,
      metalness: 0.12,
    });
    const inst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    inst.receiveShadow = true;
    inst.castShadow = true;

    let seed = 4096;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    const dummy = new THREE.Object3D();
    for (let i = 0; i < rockCount; i++) {
      const z = 10 - rand() * 116;
      const side = i % 2 === 0 ? -1 : 1;
      const offset = 3.9 + rand() * 14;
      const x = forestPathCenterX(z) + side * offset;
      const s = 0.65 + rand() * 0.95;
      const y = forestGroundHeightAt(x, z);

      dummy.position.set(x, y + 0.35 * s, z);
      dummy.scale.set(s * 1.2, s * 0.75, s);
      dummy.rotation.set(rand() * 2, rand() * 3, rand() * 2);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);

      if (offset < 13) {
        this.obstacles.push({ x, z, radius: 0.78 * s, blocksVision: true });
      }
    }
    inst.computeBoundingSphere();
    this.group.add(inst);
  }

  private buildFlickeringPoles(): void {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x222026, roughness: 0.9, metalness: 0.05 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.35, metalness: 0.8 });

    const poleZs = [-6, -24, -46, -64, -84];
    poleZs.forEach((z, idx) => {
      const side = idx % 2 === 0 ? -1 : 1;
      const x = forestPathCenterX(z) + side * 3.8;
      const y = forestGroundHeightAt(x, z);

      const poleGroup = new THREE.Group();
      poleGroup.position.set(x, y, z);
      poleGroup.rotation.z = side * -0.05; // slightly leaning 80s weathered pole

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 6.4, 8), woodMat);
      shaft.position.y = 3.2;
      shaft.castShadow = true;
      const crossArm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.12), woodMat);
      crossArm.position.set(0, 5.9, 0);
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.08), metalMat);
      bracket.position.set(-side * 0.45, 5.2, 0);

      const isRed = idx === 1 || idx === 3;
      const colorHex = isRed ? 0xdc2626 : 0x7dd3fc;
      const bulbMat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 2.0,
        roughness: 0.2,
      });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), bulbMat);
      bulb.position.set(-side * 0.85, 5.08, 0);

      const light = new THREE.PointLight(colorHex, isRed ? 4.8 : 4.2, 16, 1.7);
      light.position.set(-side * 0.85, 4.95, 0);

      poleGroup.add(shaft, crossArm, bracket, bulb, light);
      this.group.add(poleGroup);
      this.obstacles.push({ x, z, radius: 0.35, blocksVision: false });

      this.flickerPoles.push({
        x,
        z,
        light,
        bulbMat,
        baseIntensity: isRed ? 4.8 : 4.2,
        phase: idx * 2.13,
        blackoutTimer: 0,
      });
    });
  }

  private buildAbandonedShelter(): void {
    const sx = forestPathCenterX(-44) + 5.2;
    const sz = -44;
    const sy = forestGroundHeightAt(sx, sz);

    const shelter = new THREE.Group();
    shelter.position.set(sx, sy, sz);
    shelter.rotation.y = -0.35;

    const timberMat = new THREE.MeshStandardMaterial({ color: 0x1d1c22, roughness: 0.9, metalness: 0.04 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.45 });

    const postGeo = new THREE.BoxGeometry(0.18, 2.7, 0.18);
    [
      [-1.5, -1.2],
      [1.5, -1.2],
      [-1.5, 1.2],
      [1.5, 1.2],
    ].forEach(([px, pz]) => {
      const post = new THREE.Mesh(postGeo, timberMat);
      post.position.set(px, 1.35, pz);
      post.castShadow = true;
      shelter.add(post);
    });

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.5, 0.14), timberMat);
    backWall.position.set(0, 1.25, -1.2);
    backWall.castShadow = true;

    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.18, 3.0), roofMat);
    roof.position.set(0, 2.76, 0);
    roof.rotation.x = 0.14;
    roof.castShadow = true;

    shelter.add(backWall, roof);
    this.group.add(shelter);
    this.obstacles.push({ x: sx, z: sz, radius: 1.85, blocksVision: true });
  }

  public resetPacingEvents(startZ: number): void {
    this.silhouetteTriggered = startZ <= PACING_BALANCE.silhouetteTriggerZ - 2;
    this.silhouetteActive = false;
    this.silhouetteElapsed = 0;
    this.silhouetteMesh.visible = false;

    this.blackoutTriggered = startZ <= PACING_BALANCE.blackoutTriggerZ - 2;
    this.blackoutActive = false;
    this.blackoutElapsed = 0;
    this.blackoutStepIndex = 0;
    for (const p of this.flickerPoles) {
      p.blackoutTimer = 0;
    }

    this.silenceTriggered = startZ <= PACING_BALANCE.silenceTriggerZ - 2;
    this.silenceActive = false;
    this.silenceRemaining = 0;
  }

  public updatePacingEvents(
    dt: number,
    playerZ: number,
    audio: RetroSynthAudio,
    finalEnemyAlerted: boolean,
    allyName: string,
  ): PacingUpdateOutput {
    let cue: SubtitleCue | null = null;

    // Moment 1: Distant silhouette crosses the foggy trail and vanishes
    if (!this.silhouetteTriggered && playerZ <= PACING_BALANCE.silhouetteTriggerZ) {
      this.silhouetteTriggered = true;
      this.silhouetteActive = true;
      this.silhouetteElapsed = 0;
      this.silhouetteMesh.visible = true;
      audio.playSilhouetteSting();
      cue = {
        speaker: allyName,
        text: '¿Viste eso entre la niebla? Algo cruzó el sendero más adelante...',
        tone: 'ally',
      };
    }

    if (this.silhouetteActive) {
      this.silhouetteElapsed += dt;
      const t = Math.min(1, this.silhouetteElapsed / PACING_BALANCE.silhouetteDuration);
      const sz = PACING_BALANCE.silhouetteZ;
      const centerX = forestPathCenterX(sz);
      const sx = THREE.MathUtils.lerp(
        centerX + PACING_BALANCE.silhouetteStartOffsetX,
        centerX + PACING_BALANCE.silhouetteEndOffsetX,
        t,
      );
      const sy = forestGroundHeightAt(sx, sz);
      this.silhouetteMesh.position.set(sx, sy + Math.abs(Math.sin(t * Math.PI * 5)) * 0.08, sz);
      this.silhouetteMesh.rotation.y = Math.PI * 0.5;
      // Fade in briefly then vanish smoothly into the dark woods
      const fade = t < 0.15 ? t / 0.15 : t > 0.72 ? Math.max(0, (1 - t) / 0.28) : 1;
      this.silhouetteMat.opacity = 0.76 * fade;

      if (t >= 1) {
        this.silhouetteActive = false;
        this.silhouetteMesh.visible = false;
      }
    }

    // Moment 2: Utility poles shut down in a chain moving toward the protagonist
    if (!this.blackoutTriggered && playerZ <= PACING_BALANCE.blackoutTriggerZ) {
      this.blackoutTriggered = true;
      this.blackoutActive = true;
      this.blackoutElapsed = 0;
      this.blackoutStepIndex = 0;
      cue = {
        speaker: allyName,
        text: '¡Los postes se están apagando hacia nosotros! ¡Cuidado, viene algo rápido!',
        tone: 'ally',
      };
    }

    if (this.blackoutActive) {
      this.blackoutElapsed += dt;
      while (
        this.blackoutStepIndex < this.blackoutPoleOrder.length &&
        this.blackoutElapsed >= this.blackoutStepIndex * PACING_BALANCE.blackoutStepInterval
      ) {
        const poleIdx = this.blackoutPoleOrder[this.blackoutStepIndex];
        const pole = this.flickerPoles[poleIdx];
        if (pole) {
          pole.blackoutTimer = PACING_BALANCE.blackoutRestoreDelay;
          pole.light.intensity = 0;
          pole.bulbMat.emissiveIntensity = 0;
          audio.playPolePowerDown({ x: pole.x, y: 5.0, z: pole.z });
        }
        this.blackoutStepIndex += 1;
      }

      if (this.blackoutStepIndex >= this.blackoutPoleOrder.length) {
        this.blackoutActive = false;
      }
    }

    // Moment 3: Total silence right before the final stalker
    if (!this.silenceTriggered && playerZ <= PACING_BALANCE.silenceTriggerZ) {
      this.silenceTriggered = true;
      this.silenceActive = true;
      this.silenceRemaining = PACING_BALANCE.silenceDuration;
      audio.setSilence(true);
      cue = {
        speaker: allyName,
        text: 'Espera... ¿escuchas eso? No se oye nada. Apaga la linterna y agáchate.',
        tone: 'ally',
      };
    }

    if (this.silenceActive) {
      this.silenceRemaining -= dt;
      if (this.silenceRemaining <= 0 || finalEnemyAlerted) {
        this.silenceActive = false;
        audio.setSilence(false);
      }
    }

    return { cue, silenceActive: this.silenceActive };
  }

  public getLightningFlash(): number {
    return this.lightningFlash;
  }

  public updateAtmosphere(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    enemies: ActiveEnemyTrailInput[] = [],
    reducedMotion = false,
    onThunder?: () => void,
  ): void {
    // 1. Flickering utility poles (demon proximity causes violent flickering/dimming)
    for (let i = 0; i < this.flickerPoles.length; i++) {
      const p = this.flickerPoles[i];
      if (p.blackoutTimer > 0) {
        p.blackoutTimer = Math.max(0, p.blackoutTimer - dt);
        p.light.intensity = 0;
        p.bulbMat.emissiveIntensity = 0.02;
        continue;
      }

      let demonNearness = 0;
      for (let e = 0; e < enemies.length; e++) {
        const enemy = enemies[e];
        if (!enemy.active || enemy.archetype !== 'slow_heavy') continue;
        const d = Math.hypot(enemy.x - p.x, enemy.z - p.z);
        if (d < 13.5) {
          const factor = 1 - d / 13.5;
          if (factor > demonNearness) demonNearness = factor;
        }
      }

      const wave = Math.sin(elapsed * 19 + p.phase) * Math.sin(elapsed * 7.3 + p.phase * 1.7);
      let mult = wave > -0.42 ? 1.0 : 0.15;
      if (demonNearness > 0.01) {
        const violentWave =
          Math.sin(elapsed * 52 + p.phase * 3.1) * Math.cos(elapsed * 29 + i * 2.4);
        const demonMult = violentWave > 0.25 ? 0.85 : 0.04;
        mult = THREE.MathUtils.lerp(mult, demonMult, Math.min(1, demonNearness * 1.25));
      }
      p.light.intensity = p.baseIntensity * mult;
      p.bulbMat.emissiveIntensity = mult > 0.45 ? 2.1 : 0.18;
    }

    // 2. Gentle floating rotation on uncollected pickups
    for (let i = 0; i < this.pickups.length; i++) {
      const item = this.pickups[i];
      if (!item.data.collected) {
        item.mesh.rotation.y += dt * (item.data.kind === 'bat' ? 0.4 : 1.3);
        if (item.data.kind === 'battery') {
          item.mesh.position.y = item.baseY + Math.sin(elapsed * 2.8 + i) * 0.06;
        }
      }
    }

    // 3. Portal rift rotation & pulse
    this.portalRig.outerRing.rotation.z += dt * 0.75;
    this.portalRig.innerRing.rotation.z -= dt * 1.2;
    this.portalRig.light.intensity = 7.5 + Math.sin(elapsed * 4.2) * 1.8;

    // 4. Slow-drifting low ground mist hugging the trail
    for (let i = 0; i < this.mistCards.length; i++) {
      const card = this.mistCards[i];
      const driftX = Math.sin(elapsed * 0.28 + card.phase) * 1.6;
      const driftZ = Math.cos(elapsed * 0.22 + card.phase * 1.3) * 1.2;
      const wx = card.baseX + driftX * (card.speedX > 0 ? 1 : -1);
      const wz = card.baseZ + driftZ;
      card.mesh.position.set(wx, forestGroundHeightAt(wx, wz) + card.heightOffset, wz);
      card.mesh.rotation.y += dt * 0.03 * (card.speedX > 0 ? 1 : -1);
    }

    // 5. Distant red lightning in the horizon + delayed thunder (disabled under prefers-reduced-motion)
    if (reducedMotion) {
      this.lightningFlash = 0;
      this.lightningElapsed = -1;
      this.thunderDelayTimer = -1;
    } else {
      if (this.lightningElapsed >= 0) {
        this.lightningElapsed += dt;
        const lt = this.lightningElapsed;
        // Double-pulse crimson horizon flash (~0.52s total)
        if (lt < 0.09) {
          this.lightningFlash = lt / 0.09;
        } else if (lt < 0.19) {
          this.lightningFlash = 0.22;
        } else if (lt < 0.27) {
          this.lightningFlash = 0.85;
        } else if (lt < 0.55) {
          this.lightningFlash = Math.max(0, 0.85 * (1 - (lt - 0.27) / 0.28));
        } else {
          this.lightningFlash = 0;
          this.lightningElapsed = -1;
        }
      } else {
        this.lightningFlash = 0;
        this.nextLightningTimer -= dt;
        if (this.nextLightningTimer <= 0) {
          this.lightningElapsed = 0;
          this.thunderDelayTimer = 1.55 + Math.random() * 1.05;
          this.nextLightningTimer = 13.0 + Math.random() * 9.5;
        }
      }

      if (this.thunderDelayTimer > 0) {
        this.thunderDelayTimer -= dt;
        if (this.thunderDelayTimer <= 0) {
          this.thunderDelayTimer = -1;
          onThunder?.();
        }
      }
    }

    // 6. Wolf running ash/dust puffs
    this.updateWolfAshTrail(dt, enemies);

    // 7. Drifting dark-dimension spores centered around player (frozen inside phantom aura)
    this.updateSporesOnly(dt, elapsed, playerPos, enemies);
  }

  private updateWolfAshTrail(dt: number, enemies: ActiveEnemyTrailInput[]): void {
    this.wolfAshEmitAccum += dt;
    const emitInterval = 0.045;
    if (this.wolfAshEmitAccum >= emitInterval) {
      for (let e = 0; e < enemies.length; e++) {
        const enemy = enemies[e];
        if (!enemy.active || enemy.archetype !== 'fast_weak' || !enemy.movingFast) continue;

        const slot = this.wolfAshCursor;
        this.wolfAshCursor = (this.wolfAshCursor + 1) % this.wolfAshCount;
        this.wolfAshPositions[slot * 3] = enemy.x + (Math.random() - 0.5) * 0.45;
        this.wolfAshPositions[slot * 3 + 1] = enemy.y + 0.12 + Math.random() * 0.18;
        this.wolfAshPositions[slot * 3 + 2] = enemy.z + (Math.random() - 0.5) * 0.45;
        this.wolfAshVelocities[slot * 3] = (Math.random() - 0.5) * 0.4;
        this.wolfAshVelocities[slot * 3 + 1] = 0.42 + Math.random() * 0.35;
        this.wolfAshVelocities[slot * 3 + 2] = (Math.random() - 0.5) * 0.4;
        this.wolfAshAges[slot] = 0;
      }
      this.wolfAshEmitAccum = 0;
    }

    let anyUpdated = false;
    for (let i = 0; i < this.wolfAshCount; i++) {
      if (this.wolfAshAges[i] > 0.95) continue;
      anyUpdated = true;
      this.wolfAshAges[i] += dt;
      if (this.wolfAshAges[i] > 0.95) {
        this.wolfAshPositions[i * 3 + 1] = -999;
      } else {
        this.wolfAshPositions[i * 3] += this.wolfAshVelocities[i * 3] * dt;
        this.wolfAshPositions[i * 3 + 1] += this.wolfAshVelocities[i * 3 + 1] * dt;
        this.wolfAshPositions[i * 3 + 2] += this.wolfAshVelocities[i * 3 + 2] * dt;
      }
    }
    if (anyUpdated) {
      (this.wolfAshPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  public updateSporesOnly(
    dt: number,
    elapsed: number,
    focusPos: THREE.Vector3,
    enemies: ActiveEnemyTrailInput[] = [],
  ): void {
    const spAttr = this.spores.geometry.attributes.position as THREE.BufferAttribute;
    const freezeRadiusSq = 5.8 * 5.8;

    for (let i = 0; i < spAttr.count; i++) {
      const ox = this.sporeOffsets[i * 3];
      const oyPrev = this.sporeOffsets[i * 3 + 1];
      const oz = this.sporeOffsets[i * 3 + 2];

      const baseWx = focusPos.x + ox;
      const baseWz = focusPos.z + oz;

      // Check if spore sits inside any active phantom's chilling freeze radius
      let frozen = false;
      for (let e = 0; e < enemies.length; e++) {
        const enemy = enemies[e];
        if (!enemy.active || enemy.archetype !== 'phantom') continue;
        const dx = baseWx - enemy.x;
        const dz = baseWz - enemy.z;
        if (dx * dx + dz * dz < freezeRadiusSq) {
          frozen = true;
          break;
        }
      }

      if (frozen) {
        // Hold spore perfectly motionless in midair
        continue;
      }

      let oy = oyPrev + dt * (0.18 + (i % 4) * 0.04);
      if (oy > 8.8) oy = 0.25;
      this.sporeOffsets[i * 3 + 1] = oy;

      const wx = baseWx + Math.sin(elapsed * 0.6 + i) * 0.45;
      const wz = baseWz + Math.cos(elapsed * 0.5 + i * 0.7) * 0.45;
      const wy = forestGroundHeightAt(wx, wz) + oy;
      spAttr.setXYZ(i, wx, wy, wz);
    }
    spAttr.needsUpdate = true;
  }

  public setParticlePixelRatio(pixelRatio: number): void {
    setSoftSporePixelRatio(this.spores.material, pixelRatio);
    setSoftSporePixelRatio(this.wolfAshPoints.material, pixelRatio);
  }

  public setParticleQualityScale(ratio: number): void {
    const count = Math.max(120, Math.round(this.sporeCount * THREE.MathUtils.clamp(ratio, 0.25, 1)));
    this.spores.geometry.setDrawRange(0, count);
    const ashCount = Math.max(24, Math.round(this.wolfAshCount * THREE.MathUtils.clamp(ratio, 0.25, 1)));
    this.wolfAshPoints.geometry.setDrawRange(0, ashCount);
  }
}
