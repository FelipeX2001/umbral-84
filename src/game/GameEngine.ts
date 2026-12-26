import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  animateCatRig,
  CharacterLibrary,
  CharacterRig,
  resetCharacterRigPose,
} from './assets/characterLibrary';
import { createProceduralTextures, ProceduralTextureSet } from './assets/textures';
import { RetroSynthAudio } from './audio/synthAudio';
import {
  BAT_BALANCE,
  CAMERA_BALANCE,
  FLASHLIGHT_BALANCE,
  PHANTOM_BALANCE,
  PLAYER_BALANCE,
} from './balance';
import {
  CAT_ROSTER,
  CatModelId,
  getAllyCatId,
  getCatProfile,
} from './characters';
import { AllyAgent } from './entities/allyAgent';
import { EnemyAgent, PlayerPerceptionInput } from './entities/enemyAgent';
import { Level1PoolScene } from './levels/level1Pool';
import { Level2ForestScene } from './levels/level2Forest';
import { LEVEL_BLUEPRINTS } from './levels/registry';
import { forestGroundHeightAt, hasLineOfSight, resolveForestMovement } from './levels/terrain';
import { clearCheckpointProgress, loadProgress, saveProgress } from './storage';
import { GameHudState, GameScreen, InputState, LevelId, SubtitleCue } from './types';

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

interface ShowcaseCatEntry {
  id: CatModelId;
  rig: CharacterRig;
  baseX: number;
  baseZ: number;
  baseYaw: number;
}

export class GameEngine {
  private readonly container: HTMLElement;
  private readonly library: CharacterLibrary;
  private readonly onHudUpdate: (hud: GameHudState) => void;
  private readonly isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureSet;
  private audio: RetroSynthAudio;

  // Lighting rig
  private hemiLight: THREE.HemisphereLight;
  private moonLight: THREE.DirectionalLight;
  private flashlight: THREE.SpotLight;
  private flashlightTarget: THREE.Object3D;
  private flashlightBeamCone: THREE.Mesh;

  // Level scenes & 3D character selector showcase
  private level1Scene: Level1PoolScene;
  private level2Scene: Level2ForestScene;
  private characterSelectGroup = new THREE.Group();
  private showcaseCats: ShowcaseCatEntry[] = [];
  private selectPickTargets: THREE.Object3D[] = [];
  private selectRingMesh!: THREE.Mesh;
  private selectSpotLight!: THREE.SpotLight;
  private selectSpotTarget = new THREE.Object3D();

  // Active character selection
  private selectedCatId: CatModelId;
  private playerName: string;
  private allyCatId: CatModelId;
  private allyName: string;

  // Gameplay actors (Level 2)
  private playerRig: CharacterRig;
  private ally: AllyAgent;
  private enemies: EnemyAgent[] = [];

  // Runtime state
  private screen: GameScreen = 'title';
  private levelId: LevelId = 'level1_pool';
  private playerPos = new THREE.Vector3();
  private playerYaw = Math.PI; // Facing -Z (down the forest trail)
  private cameraYaw = 0;
  private cameraPitch = 0.24;
  private cameraCurrentPos = new THREE.Vector3(0, 4, 10);
  private cameraLookAtCurrent = new THREE.Vector3(0, 1.4, 0);

  private health: number = PLAYER_BALANCE.maxHealth;
  private readonly maxHealth = PLAYER_BALANCE.maxHealth;
  private stamina: number = PLAYER_BALANCE.maxStamina;
  private readonly maxStamina = PLAYER_BALANCE.maxStamina;
  private exhausted = false;
  private agitatedBreathTimer = 0;
  private isCrouching = false;
  private battery: number = FLASHLIGHT_BALANCE.maxBattery;
  private readonly maxBattery = FLASHLIGHT_BALANCE.maxBattery;
  private flashlightOn = true;
  private flashlightFocused = false;
  private hasBat = false;
  private batSwingTimer = 0;
  private batHitEvaluated = false;
  private batCooldown = 0;
  private readonly batMaxCooldown = BAT_BALANCE.cooldown;
  private readonly batSwingForward = new THREE.Vector3(0, 0, -1);
  private playerAnimPhase = 0;
  private damageFlash = 0;
  private dangerLevel = 0;
  private activeCheckpointId: string | null = null;
  private activeCheckpointLabel = 'Guarida del Umbral';
  private batteriesCollected = 0;
  private enemiesStunnedCount = 0;
  private showedUnstunnedTip = false;
  private showedPhantomBatTip = false;

  private subtitle: SubtitleCue | null = null;
  private subtitleTimer = 0;
  private cinematicProgress = 0;
  private cinematicPhaseLabel = '';
  private isTouchDevice: boolean;

  // Input buffers
  private keys = new Set<string>();
  private virtualMoveX = 0;
  private virtualMoveY = 0;
  private virtualSprintHeld = false;
  private virtualFocusHeld = false;
  private mouseFocusHeld = false;
  private pendingLookX = 0;
  private pendingLookY = 0;
  private pendingAttack = false;
  private pendingDistract = false;
  private pendingFlashlightToggle = false;
  private pendingCrouchToggle = false;
  private isMouseDragging = false;
  private pendingPointerLockDrag = false;
  private pointerLockFailed = false;
  private wasPointerLocked = false;
  private suppressPointerLockPause = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Loop & lifecycle
  private disposed = false;
  private frameId = 0;
  private lastTimestamp = 0;
  private elapsed = 0;
  private hudEmitAccum = 0;

  // Reusable math objects (zero GC in loop)
  private readonly _forward = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _moveVec = new THREE.Vector3();
  private readonly _camDesiredPos = new THREE.Vector3();
  private readonly _camDesiredLook = new THREE.Vector3();
  private readonly _lightOrigin = new THREE.Vector3();
  private readonly _lightDir = new THREE.Vector3();
  private readonly _toEnemy = new THREE.Vector3();
  private readonly _knockDir = new THREE.Vector3();
  private readonly _raycaster = new THREE.Raycaster();
  private readonly _ndc = new THREE.Vector2();

  constructor(
    container: HTMLElement,
    library: CharacterLibrary,
    onHudUpdate: (hud: GameHudState) => void,
  ) {
    this.container = container;
    this.library = library;
    this.onHudUpdate = onHudUpdate;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.isTouchDevice =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 820);

    const saved = loadProgress();
    this.selectedCatId = saved.selectedCat;
    this.playerName = getCatProfile(this.selectedCatId).name;
    this.allyCatId = getAllyCatId(this.selectedCatId);
    this.allyName = getCatProfile(this.allyCatId).name;

    this.audio = new RetroSynthAudio(saved.muted);

    // 1. Renderer setup with modern PBR pipeline & software-WebGL guard
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight,
    );

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    // 2. Scene, Camera, RoomEnvironment IBL
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050912);
    this.scene.fog = new THREE.FogExp2(0x050912, 0.036);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.24;
    pmrem.dispose();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(62, width / Math.max(1, height), 0.1, 140);

    // 3. Procedural textures
    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());

    // 4. Atmospheric 3-point horror lighting rig (cool hemisphere + pale moonlight key)
    this.hemiLight = new THREE.HemisphereLight(0x1e3a5f, 0x070a12, 0.65);
    this.scene.add(this.hemiLight);

    this.moonLight = new THREE.DirectionalLight(0x8bb8e8, 0.9);
    this.moonLight.position.set(16, 26, 12);
    this.moonLight.castShadow = !this.isSoftwareGl;
    this.moonLight.shadow.mapSize.set(1024, 1024);
    this.moonLight.shadow.camera.near = 1;
    this.moonLight.shadow.camera.far = 75;
    const d = 26;
    this.moonLight.shadow.camera.left = -d;
    this.moonLight.shadow.camera.right = d;
    this.moonLight.shadow.camera.top = d;
    this.moonLight.shadow.camera.bottom = -d;
    this.moonLight.shadow.bias = -0.0005;
    this.moonLight.shadow.normalBias = 0.02;
    this.scene.add(this.moonLight);
    this.scene.add(this.moonLight.target);

    // 5. Build Level 1, Level 2 & 3D Character Select Showcase
    this.level1Scene = new Level1PoolScene(
      this.textures,
      this.library,
      this.selectedCatId,
      this.playerName,
      this.allyName,
    );
    this.level2Scene = new Level2ForestScene(this.textures);
    this.buildCharacterSelectScene();
    this.scene.add(this.level1Scene.group);
    this.scene.add(this.level2Scene.group);
    this.scene.add(this.characterSelectGroup);

    // 6. Player character (chosen cat) + Flashlight Spotlight + volumetric cone
    this.playerRig = this.library.createCatRig(this.selectedCatId, this.textures.contactShadow, {
      withBat: true,
      showFlashlight: true,
    });
    this.level2Scene.group.add(this.playerRig.root);

    this.flashlight = new THREE.SpotLight(0xdbeafe, 24, 34, Math.PI / 5.4, 0.52, 1.35);
    this.flashlight.castShadow = !this.isSoftwareGl;
    this.flashlight.shadow.mapSize.set(512, 512);
    this.flashlight.shadow.bias = -0.0004;
    this.flashlightTarget = new THREE.Object3D();
    this.level2Scene.group.add(this.flashlight, this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    // Subtle volumetric cone mesh extending from flashlightTip (+Z forward for Mesh.lookAt)
    const coneGeo = new THREE.ConeGeometry(2.3, 14, 18, 1, true);
    coneGeo.translate(0, -7, 0);
    coneGeo.rotateX(-Math.PI / 2);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.07,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.flashlightBeamCone = new THREE.Mesh(coneGeo, coneMat);
    this.level2Scene.group.add(this.flashlightBeamCone);

    // 7. Feline AI companion & 3D GLB Enemies
    this.ally = new AllyAgent(
      this.library,
      this.textures.contactShadow,
      this.level2Scene.group,
      this.allyCatId,
      this.allyName,
      this.playerName,
    );
    this.enemies = this.level2Scene.enemySpawns.map((spawn) => {
      const agent = new EnemyAgent(spawn, this.library, this.textures.contactShadow);
      this.level2Scene.group.add(agent.rig.root);
      return agent;
    });

    // Show Level 1 atmospheric pool behind the title screen
    this.setActiveSceneVisibility('level1_pool');
    this.restoreLevel2FromProgress(saved.checkpointId, saved.hasBat);

    // Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitHud();

    this.lastTimestamp = performance.now();
    this.scheduleNextFrame();
  }

  private buildCharacterSelectScene(): void {
    this.characterSelectGroup.visible = false;

    // Dark atmospheric floor
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.textures.concreteDeck,
      color: 0x101827,
      roughness: 0.42,
      metalness: 0.22,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(42, 30), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.characterSelectGroup.add(floor);

    // Glowing ground ring highlighting the currently selected cat
    const ringGeo = new THREE.RingGeometry(0.56, 0.7, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    this.selectRingMesh = new THREE.Mesh(ringGeo, ringMat);
    this.selectRingMesh.position.set(0, 0.025, 0);
    this.characterSelectGroup.add(this.selectRingMesh);

    // Dedicated stage lights (always attached so no shader recompilation on selection)
    this.selectSpotLight = new THREE.SpotLight(0xe0f2fe, 34, 18, Math.PI / 4.2, 0.55, 1.3);
    this.selectSpotLight.position.set(0, 5.2, 3.6);
    this.selectSpotLight.castShadow = !this.isSoftwareGl;
    this.selectSpotLight.shadow.mapSize.set(512, 512);
    this.selectSpotLight.target = this.selectSpotTarget;
    this.characterSelectGroup.add(this.selectSpotLight, this.selectSpotTarget);

    const frontFill = new THREE.PointLight(0x93c5fd, 11, 20, 1.4);
    frontFill.position.set(0, 2.8, 5.2);
    const backRim = new THREE.PointLight(0xdc2626, 7.5, 18, 1.5);
    backRim.position.set(0, 2.4, -3.4);
    this.characterSelectGroup.add(frontFill, backRim);

    // Place all 4 cats on the dark floor in a slight arc facing the camera (+Z)
    const positions: [number, number, number][] = [
      [-2.4, 0.35, 0.22],
      [-0.8, -0.05, 0.07],
      [0.8, -0.05, -0.07],
      [2.4, 0.35, -0.22],
    ];

    const hitboxMat = new THREE.MeshBasicMaterial({ visible: false });
    const hitboxGeo = new THREE.CylinderGeometry(0.62, 0.62, 1.85, 10);

    CAT_ROSTER.forEach((profile, index) => {
      const [bx, bz, yaw] = positions[index];
      const rig = this.library.createCatRig(profile.id, this.textures.contactShadow, {
        withBat: false,
        showFlashlight: false,
      });
      rig.root.position.set(bx, 0, bz);
      rig.root.rotation.y = yaw;
      rig.root.traverse((obj) => {
        obj.userData.selectCatId = profile.id;
      });
      this.characterSelectGroup.add(rig.root);

      // Generous invisible click/tap collider for easy selection on touch screens
      const hitbox = new THREE.Mesh(hitboxGeo, hitboxMat);
      hitbox.position.set(bx, 0.92, bz);
      hitbox.userData.selectCatId = profile.id;
      this.characterSelectGroup.add(hitbox);

      this.selectPickTargets.push(hitbox, rig.root);
      this.showcaseCats.push({ id: profile.id, rig, baseX: bx, baseZ: bz, baseYaw: yaw });
    });

    const initialEntry =
      this.showcaseCats.find((c) => c.id === this.selectedCatId) ?? this.showcaseCats[0];
    if (initialEntry) {
      this.selectRingMesh.position.set(initialEntry.baseX, 0.025, initialEntry.baseZ + 0.25);
      this.selectSpotTarget.position.set(initialEntry.baseX, 0.7, initialEntry.baseZ + 0.25);
    }
  }

  private applySelectedCharacters(catId: CatModelId): void {
    const profile = getCatProfile(catId);
    const allyId = getAllyCatId(catId);
    const allyProfile = getCatProfile(allyId);

    this.selectedCatId = profile.id;
    this.playerName = profile.name;
    this.allyCatId = allyProfile.id;
    this.allyName = allyProfile.name;

    saveProgress({ selectedCat: profile.id });

    // Rebuild Level 2 player cat rig in place
    const prevPos = this.playerRig.root.position.clone();
    const prevRot = this.playerRig.root.rotation.clone();
    this.level2Scene.group.remove(this.playerRig.root);
    this.playerRig = this.library.createCatRig(this.selectedCatId, this.textures.contactShadow, {
      withBat: true,
      showFlashlight: true,
    });
    this.playerRig.root.position.copy(prevPos);
    this.playerRig.root.rotation.copy(prevRot);
    if (this.playerRig.batMesh) {
      this.playerRig.batMesh.visible = this.hasBat;
    }
    this.level2Scene.group.add(this.playerRig.root);

    // Sync ally & Level 1 pool scene
    this.ally.setCharacters(this.allyCatId, this.allyName, this.playerName);
    this.level1Scene.setCharacters(this.selectedCatId, this.playerName, this.allyName);
  }

  private setActiveSceneVisibility(target: LevelId | 'character_select'): void {
    this.characterSelectGroup.visible = target === 'character_select';
    if (target === 'character_select') {
      this.level1Scene.group.visible = false;
      this.level2Scene.group.visible = false;
      this.scene.background = new THREE.Color(0x040710);
      this.scene.fog = new THREE.FogExp2(0x040710, 0.042);
      this.hemiLight.color.setHex(0x284369);
      this.hemiLight.groundColor.setHex(0x060912);
      this.moonLight.color.setHex(0xa5c8ee);
      return;
    }

    this.levelId = target;
    this.level1Scene.group.visible = target === 'level1_pool';
    this.level2Scene.group.visible = target === 'level2_forest';

    const mood = LEVEL_BLUEPRINTS[target].environmentMood;
    this.scene.background = new THREE.Color(mood.skyColor);
    this.scene.fog = new THREE.FogExp2(mood.fogColor, mood.fogDensity);
    this.hemiLight.color.setHex(mood.hemiSkyColor);
    this.hemiLight.groundColor.setHex(mood.hemiGroundColor);
    this.moonLight.color.setHex(mood.keyLightColor);
  }

  private restoreLevel2FromProgress(checkpointId: string | null, savedHasBat: boolean): void {
    this.health = this.maxHealth;
    this.stamina = this.maxStamina;
    this.exhausted = false;
    this.agitatedBreathTimer = 0;
    this.isCrouching = false;
    this.battery = this.maxBattery;
    this.flashlightOn = true;
    this.flashlightFocused = false;
    this.hasBat = savedHasBat;
    if (this.playerRig.batMesh) {
      this.playerRig.batMesh.visible = this.hasBat;
    }
    this.damageFlash = 0;
    this.batCooldown = 0;
    this.batSwingTimer = 0;
    this.batHitEvaluated = false;
    this.enemiesStunnedCount = 0;
    this.showedUnstunnedTip = false;
    this.showedPhantomBatTip = false;
    this.audio.setSilence(false);

    // Reset checkpoints
    let spawnX = this.level2Scene.playerStart.x;
    let spawnZ = this.level2Scene.playerStart.z;
    this.activeCheckpointId = null;
    this.activeCheckpointLabel = 'Guarida del Umbral';

    for (const cp of this.level2Scene.checkpoints) {
      const isReached =
        checkpointId !== null &&
        (cp.data.id === checkpointId || (checkpointId === 'cp_torres' && cp.data.id === 'cp_arroyo'));
      cp.data.activated = isReached;
      this.updateCheckpointVisual(cp.rig.bulbMat, cp.rig.light, isReached);
      if (cp.data.id === checkpointId) {
        this.activeCheckpointId = cp.data.id;
        this.activeCheckpointLabel = cp.data.label;
        spawnX = cp.data.x + 1.4;
        spawnZ = cp.data.z + 1.2;
      }
    }

    // Reset pickups (keep bat collected if respawning after picking it up)
    this.batteriesCollected = 0;
    for (const p of this.level2Scene.pickups) {
      const alreadyCollected = p.data.kind === 'bat' && this.hasBat;
      p.data.collected = alreadyCollected;
      p.mesh.visible = !alreadyCollected;
    }

    // Place protagonist & snap camera smoothly behind facing -Z
    const y = forestGroundHeightAt(spawnX, spawnZ);
    this.playerPos.set(spawnX, y, spawnZ);
    this.playerRig.root.position.copy(this.playerPos);
    this.playerYaw = Math.PI;
    this.playerRig.root.rotation.y = this.playerYaw;
    resetCharacterRigPose(this.playerRig);
    this.cameraYaw = 0;
    this.cameraPitch = 0.24;

    const catH = this.playerRig.height;
    const initCamH = Math.max(CAMERA_BALANCE.heightMin, catH * CAMERA_BALANCE.heightRatio) + 0.5;
    this.cameraCurrentPos.set(spawnX, y + initCamH, spawnZ + CAMERA_BALANCE.distNormal + 0.8);
    this.cameraLookAtCurrent.set(spawnX, y + catH * CAMERA_BALANCE.lookHeightRatio, spawnZ - 4);

    // Reset ally, enemies & scripted pacing events
    this.ally.resetNear(this.playerPos, checkpointId !== null);
    for (const enemy of this.enemies) {
      enemy.reset();
    }
    this.level2Scene.resetPacingEvents(spawnZ);
  }

  private updateCheckpointVisual(
    bulbMat: THREE.MeshStandardMaterial,
    light: THREE.PointLight,
    activated: boolean,
  ): void {
    const color = activated ? 0x38bdf8 : 0xdc2626;
    bulbMat.color.setHex(color);
    bulbMat.emissive.setHex(color);
    bulbMat.emissiveIntensity = activated ? 2.8 : 1.5;
    light.color.setHex(color);
    light.intensity = activated ? 5.2 : 2.2;
  }

  // --- Public UI Controls ---

  public openCharacterSelect(): void {
    this.audio.unlock();
    this.audio.setMode('title');
    this.clearInputs();
    this.setActiveSceneVisibility('character_select');
    this.screen = 'character_select';
    this.subtitle = null;
    this.emitHud();
  }

  public selectCat(catId: CatModelId): void {
    this.audio.unlock();
    if (catId !== this.selectedCatId) {
      this.audio.playFlashlightClick(true);
    }
    this.applySelectedCharacters(catId);
    this.emitHud();
  }

  public confirmCharacterAndStartStory(): void {
    this.audio.unlock();
    this.audio.setMode('pool');
    clearCheckpointProgress('level1_pool');
    this.applySelectedCharacters(this.selectedCatId);
    this.level1Scene.reset();
    this.setActiveSceneVisibility('level1_pool');
    this.screen = 'cinematic_pool';
    this.subtitle = null;
    this.emitHud();
  }

  public startNewCampaign(): void {
    this.openCharacterSelect();
  }

  public startLevel2Direct(fromCheckpoint = false): void {
    this.audio.unlock();
    this.audio.setMode('forest');
    const saved = loadProgress();
    this.applySelectedCharacters(saved.selectedCat);
    if (!fromCheckpoint) {
      clearCheckpointProgress('level2_forest');
      this.restoreLevel2FromProgress(null, false);
    } else {
      this.restoreLevel2FromProgress(saved.checkpointId, saved.hasBat);
    }
    this.setActiveSceneVisibility('level2_forest');
    this.screen = 'playing';
    this.showSubtitle(
      {
        speaker: 'Capítulo 2 · Bosque Invertido',
        text: 'Avanza hacia el portal azul entre la niebla. Apunta la linterna en modo intenso para aturdir.',
        tone: 'system',
      },
      5.0,
    );
    this.emitHud();
  }

  public skipIntro(): void {
    saveProgress({ completedIntro: true, levelId: 'level2_forest', selectedCat: this.selectedCatId });
    this.startLevel2Direct(false);
  }

  public retryFromCheckpoint(): void {
    this.audio.unlock();
    this.audio.setMode('forest');
    const saved = loadProgress();
    this.applySelectedCharacters(saved.selectedCat);
    this.restoreLevel2FromProgress(saved.checkpointId, saved.hasBat);
    this.setActiveSceneVisibility('level2_forest');
    this.screen = 'playing';
    this.showSubtitle(
      {
        speaker: 'Punto de control',
        text: `Reintentando desde ${this.activeCheckpointLabel}.`,
        tone: 'system',
      },
      3.5,
    );
    this.emitHud();
  }

  private clearInputs(): void {
    this.keys.clear();
    this.virtualMoveX = 0;
    this.virtualMoveY = 0;
    this.virtualSprintHeld = false;
    this.virtualFocusHeld = false;
    this.mouseFocusHeld = false;
    this.isMouseDragging = false;
    this.pendingPointerLockDrag = false;
    this.pendingLookX = 0;
    this.pendingLookY = 0;
    this.pendingAttack = false;
    this.pendingDistract = false;
    this.pendingFlashlightToggle = false;
    this.pendingCrouchToggle = false;
  }

  private exitPointerLockSafely(): void {
    if (document.pointerLockElement === this.renderer.domElement) {
      this.suppressPointerLockPause = true;
      document.exitPointerLock?.();
    }
  }

  public setPaused(paused: boolean): void {
    if (this.screen !== 'playing' && this.screen !== 'paused') return;
    this.screen = paused ? 'paused' : 'playing';
    this.audio.setSilence(false);
    this.audio.setMode(paused ? 'paused' : 'forest');
    if (paused) {
      this.clearInputs();
      this.exitPointerLockSafely();
    }
    this.emitHud();
  }

  public returnToTitle(): void {
    this.clearInputs();
    this.exitPointerLockSafely();
    this.audio.setSilence(false);
    this.level1Scene.reset();
    this.setActiveSceneVisibility('level1_pool');
    this.screen = 'title';
    this.audio.setMode('title');
    this.emitHud();
  }

  public toggleMute(): void {
    this.audio.unlock();
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    saveProgress({ muted: next });
    this.emitHud();
  }

  // Mobile / Virtual Controls hooks
  public setVirtualMove(x: number, y: number): void {
    this.virtualMoveX = THREE.MathUtils.clamp(x, -1, 1);
    this.virtualMoveY = THREE.MathUtils.clamp(y, -1, 1);
  }

  public setVirtualSprint(held: boolean): void {
    this.virtualSprintHeld = held;
  }

  public addLookDelta(dx: number, dy: number): void {
    this.pendingLookX += dx;
    this.pendingLookY += dy;
  }

  public setVirtualFocus(held: boolean): void {
    this.audio.unlock();
    this.virtualFocusHeld = held;
    if (held && !this.flashlightOn) {
      this.flashlightOn = true;
      this.audio.playFlashlightClick(true);
    }
  }

  public triggerToggleFlashlight(): void {
    this.audio.unlock();
    this.pendingFlashlightToggle = true;
  }

  public triggerToggleCrouch(): void {
    this.audio.unlock();
    this.pendingCrouchToggle = true;
  }

  public triggerBatAttack(): void {
    this.audio.unlock();
    this.pendingAttack = true;
  }

  public triggerAllyDistract(): void {
    this.audio.unlock();
    this.pendingDistract = true;
  }

  private showSubtitle(cue: SubtitleCue, duration = 4.2): void {
    this.subtitle = cue;
    this.subtitleTimer = duration;
  }

  // --- Event Listeners ---

  private readonly onResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (this.screen === 'character_select') {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        const idx = CAT_ROSTER.findIndex((c) => c.id === this.selectedCatId);
        const prev = CAT_ROSTER[(idx - 1 + CAT_ROSTER.length) % CAT_ROSTER.length];
        this.selectCat(prev.id);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        const idx = CAT_ROSTER.findIndex((c) => c.id === this.selectedCatId);
        const next = CAT_ROSTER[(idx + 1) % CAT_ROSTER.length];
        this.selectCat(next.id);
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this.confirmCharacterAndStartStory();
      } else if (e.code === 'Escape') {
        e.preventDefault();
        this.returnToTitle();
      }
      return;
    }

    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      if (this.screen === 'playing') e.preventDefault();
    }
    this.keys.add(e.code);

    if (e.code === 'Escape') {
      if (this.screen === 'playing') this.setPaused(true);
      else if (this.screen === 'paused') this.setPaused(false);
    }
    if (this.screen !== 'playing') return;

    if (e.code === 'KeyL' || e.code === 'KeyT') {
      this.pendingFlashlightToggle = true;
    }
    if (e.code === 'KeyC' && !e.repeat) {
      this.pendingCrouchToggle = true;
    }
    if (e.code === 'Space') {
      this.pendingAttack = true;
    }
    if (e.code === 'KeyE') {
      this.pendingDistract = true;
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private handlePointerLockError(): void {
    this.pointerLockFailed = true;
    this.wasPointerLocked = false;
    this.mouseFocusHeld = false;
    if (this.pendingPointerLockDrag) {
      this.pendingPointerLockDrag = false;
      this.isMouseDragging = true;
    }
  }

  private readonly onPointerLockChange = () => {
    const isLocked = document.pointerLockElement === this.renderer.domElement;
    if (isLocked) {
      this.wasPointerLocked = true;
      this.pendingPointerLockDrag = false;
      this.isMouseDragging = false;
      this.mouseFocusHeld = false;
      return;
    }

    if (this.wasPointerLocked) {
      this.wasPointerLocked = false;
      this.mouseFocusHeld = false;
      if (this.suppressPointerLockPause) {
        this.suppressPointerLockPause = false;
        return;
      }
      if (this.screen === 'playing') {
        this.setPaused(true);
      }
    } else {
      this.suppressPointerLockPause = false;
    }
  };

  private readonly onPointerLockError = () => {
    this.handlePointerLockError();
  };

  private readonly onWindowBlur = () => {
    this.clearInputs();
    if (this.screen === 'playing') {
      this.setPaused(true);
    }
  };

  private readonly onVisibilityChange = () => {
    if (!document.hidden) return;
    this.clearInputs();
    if (this.screen === 'playing') {
      this.setPaused(true);
    }
  };

  private readonly onCanvasPointerDown = (e: PointerEvent) => {
    if (this.screen !== 'character_select') return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    this._ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this._ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this._raycaster.setFromCamera(this._ndc, this.camera);
    const hits = this._raycaster.intersectObjects(this.selectPickTargets, true);
    for (const hit of hits) {
      const catId = hit.object.userData?.selectCatId as CatModelId | undefined;
      if (catId) {
        this.selectCat(catId);
        return;
      }
    }
  };

  private readonly onMouseDown = (e: MouseEvent) => {
    if (this.screen !== 'playing') return;
    if ((e.target as HTMLElement)?.closest('[data-ui-control="true"]')) return;

    this.audio.unlock();
    const isLocked = document.pointerLockElement === this.renderer.domElement;

    if (e.button === 0) {
      if (isLocked) {
        this.mouseFocusHeld = true;
      } else {
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        const canRequestLock =
          !this.isTouchDevice &&
          !this.pointerLockFailed &&
          typeof this.renderer.domElement.requestPointerLock === 'function';

        if (canRequestLock) {
          this.pendingPointerLockDrag = true;
          try {
            const maybePromise = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
            if (maybePromise && typeof maybePromise.catch === 'function') {
              maybePromise.catch(() => {
                this.handlePointerLockError();
              });
            }
          } catch {
            this.handlePointerLockError();
          }
        } else {
          // Iframe / fallback drag-to-look without activating the beam (use F to stun)
          this.isMouseDragging = true;
        }
      }
    } else if (e.button === 2) {
      this.pendingAttack = true;
    }
  };

  private readonly onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      this.mouseFocusHeld = false;
      this.isMouseDragging = false;
      this.pendingPointerLockDrag = false;
    }
  };

  private readonly onMouseMove = (e: MouseEvent) => {
    if (this.screen !== 'playing') return;
    if (document.pointerLockElement === this.renderer.domElement) {
      this.pendingLookX += e.movementX * 0.0032;
      this.pendingLookY += e.movementY * 0.0024;
    } else if (this.isMouseDragging) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.pendingLookX += dx * 0.005;
      this.pendingLookY += dy * 0.0036;
    }
  };

  private readonly onContextMenu = (e: MouseEvent) => {
    if (this.screen === 'playing') e.preventDefault();
  };

  private readonly onContextLost = (e: Event) => {
    e.preventDefault();
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('pointerlockerror', this.onPointerLockError);
    this.renderer.domElement.addEventListener('pointerdown', this.onCanvasPointerDown);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenu);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
  }

  private collectInput(): InputState {
    const kbX =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const kbY =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);

    const input: InputState = {
      moveX: Math.abs(this.virtualMoveX) > 0.05 ? this.virtualMoveX : kbX,
      moveY: Math.abs(this.virtualMoveY) > 0.05 ? this.virtualMoveY : kbY,
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.virtualSprintHeld,
      crouchTogglePressed: this.pendingCrouchToggle,
      lookDeltaX: this.pendingLookX,
      lookDeltaY: this.pendingLookY,
      flashlightTogglePressed: this.pendingFlashlightToggle,
      flashlightFocusHeld: this.virtualFocusHeld || this.mouseFocusHeld || this.keys.has('KeyF'),
      attackPressed: this.pendingAttack,
      distractPressed: this.pendingDistract,
    };

    this.pendingLookX = 0;
    this.pendingLookY = 0;
    this.pendingFlashlightToggle = false;
    this.pendingCrouchToggle = false;
    this.pendingAttack = false;
    this.pendingDistract = false;
    return input;
  }

  private updateCharacterSelectScene(dt: number): void {
    const aspect = this.camera.aspect || 1.6;
    const isPortrait = aspect < 1.05;
    const camZ = isPortrait ? 8.1 : 5.65;
    const camY = isPortrait ? 2.25 : 1.78;
    const swayX = Math.sin(this.elapsed * 0.45) * 0.22;

    this.camera.position.set(swayX, camY, camZ);
    this.camera.lookAt(0, 0.78, 0.1);

    const smooth = Math.min(1, dt * 8.5);
    for (let i = 0; i < this.showcaseCats.length; i++) {
      const entry = this.showcaseCats[i];
      const isSelected = entry.id === this.selectedCatId;
      const targetZ = entry.baseZ + (isSelected ? 0.38 : 0);
      entry.rig.root.position.z += (targetZ - entry.rig.root.position.z) * smooth;

      const targetYaw = isSelected
        ? entry.baseYaw * 0.35 + Math.sin(this.elapsed * 0.9) * 0.1
        : entry.baseYaw;
      entry.rig.root.rotation.y += (targetYaw - entry.rig.root.rotation.y) * smooth;

      // Subtle idle breathing, tail sway and curious head look
      const phase = this.elapsed + i * 1.4;
      const rest = entry.rig.rest;
      entry.rig.body.position.y =
        rest.body.position.y + Math.sin(phase * 2.2) * (isSelected ? 0.022 : 0.012);
      entry.rig.tail.rotation.y =
        rest.tail.rotation.y + Math.sin(phase * (isSelected ? 3.2 : 2.1)) * (isSelected ? 0.36 : 0.22);
      entry.rig.tail.rotation.x =
        rest.tail.rotation.x + (isSelected ? 0.26 : 0.04) + Math.sin(phase * 1.5) * 0.05;
      entry.rig.head.rotation.y =
        rest.head.rotation.y + (isSelected ? Math.sin(phase * 1.4) * 0.12 : Math.sin(phase * 0.85) * 0.22);
      entry.rig.head.rotation.x = rest.head.rotation.x + (isSelected ? -0.06 : 0.02);

      if (isSelected) {
        this.selectRingMesh.position.x += (entry.baseX - this.selectRingMesh.position.x) * smooth;
        this.selectRingMesh.position.z += (entry.rig.root.position.z - this.selectRingMesh.position.z) * smooth;
        this.selectSpotLight.position.x += (entry.baseX * 0.7 - this.selectSpotLight.position.x) * smooth;
        this.selectSpotTarget.position.x += (entry.baseX - this.selectSpotTarget.position.x) * smooth;
        this.selectSpotTarget.position.z += (entry.rig.root.position.z - this.selectSpotTarget.position.z) * smooth;
      }
    }

    const ringPulse = 0.96 + Math.sin(this.elapsed * 3.5) * 0.05;
    this.selectRingMesh.scale.set(ringPulse, ringPulse, 1);
    this.audio.updateAmbience(dt, 0.12);
  }

  // --- Per-Frame Simulation ---

  private updateFrame(dt: number): void {
    this.elapsed += dt;

    if (this.screen === 'title') {
      // Atmospheric slow camera orbit around the night pool on title screen
      const angle = this.elapsed * 0.14;
      this.camera.position.set(
        Math.sin(angle) * 11.5,
        4.2 + Math.sin(this.elapsed * 0.4) * 0.35,
        Math.cos(angle) * 11.5,
      );
      this.camera.lookAt(0, 0.3, -1);
      this.audio.updateAmbience(dt, 0.15);
      return;
    }

    if (this.screen === 'character_select') {
      this.updateCharacterSelectScene(dt);
      return;
    }

    if (this.screen === 'cinematic_pool') {
      const state = this.level1Scene.update(dt, this.camera, this.audio);
      this.cinematicProgress = state.progress;
      this.cinematicPhaseLabel = state.phaseLabel;
      this.subtitle = state.subtitle;
      this.dangerLevel = state.dangerLevel;
      this.audio.updateAmbience(dt, state.dangerLevel);

      if (state.finished) {
        saveProgress({ completedIntro: true, levelId: 'level2_forest', selectedCat: this.selectedCatId });
        this.startLevel2Direct(false);
      }
      return;
    }

    if (this.screen !== 'playing') {
      return;
    }

    // --- Level 2: Inverted Forest Playable Update ---
    const input = this.collectInput();

    // 1. Camera yaw / pitch updates
    this.cameraYaw -= input.lookDeltaX;
    this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + input.lookDeltaY, -0.05, 0.62);

    // 2. Flashlight toggle & battery drain
    if (input.flashlightTogglePressed) {
      this.flashlightOn = !this.flashlightOn;
      this.audio.playFlashlightClick(this.flashlightOn);
    }

    if (input.crouchTogglePressed) {
      this.isCrouching = !this.isCrouching;
    }

    const wantFocus = input.flashlightFocusHeld && this.flashlightOn && this.battery > 1.5;
    this.flashlightFocused = wantFocus;

    if (this.flashlightOn) {
      const drainRate = wantFocus
        ? FLASHLIGHT_BALANCE.focusedDrainPerSec
        : FLASHLIGHT_BALANCE.normalDrainPerSec;
      this.battery = Math.max(0, this.battery - drainRate * dt);
      if (this.battery <= 0) {
        this.flashlightFocused = false;
      }
    } else {
      // Very slow emergency dynamo trickles up to cap when switched off so player is never soft-locked
      if (this.battery < FLASHLIGHT_BALANCE.emergencyRechargeCap) {
        this.battery = Math.min(
          FLASHLIGHT_BALANCE.emergencyRechargeCap,
          this.battery + dt * FLASHLIGHT_BALANCE.emergencyRechargeRate,
        );
      }
    }

    // 3. Player movement, crouch & stamina
    this._forward.set(-Math.sin(this.cameraYaw), 0, -Math.cos(this.cameraYaw));
    this._right.set(Math.cos(this.cameraYaw), 0, -Math.sin(this.cameraYaw));
    this._moveVec
      .set(0, 0, 0)
      .addScaledVector(this._forward, input.moveY)
      .addScaledVector(this._right, input.moveX);

    const moveMag = Math.min(1, this._moveVec.length());
    const isMoving = moveMag > 0.04;

    const wantsSprint = input.sprint && isMoving && !this.flashlightFocused;
    let isSprinting = false;
    if (wantsSprint && !this.exhausted && this.stamina > 0) {
      this.isCrouching = false;
      isSprinting = true;
      this.stamina = Math.max(0, this.stamina - PLAYER_BALANCE.staminaDrainPerSec * dt);
      if (this.stamina <= 0) {
        this.exhausted = true;
        this.agitatedBreathTimer = 0;
      }
    } else {
      const regenRate = isMoving
        ? PLAYER_BALANCE.staminaRegenWalkPerSec
        : PLAYER_BALANCE.staminaRegenIdlePerSec;
      this.stamina = Math.min(this.maxStamina, this.stamina + regenRate * dt);
      if (this.exhausted && this.stamina >= PLAYER_BALANCE.staminaExhaustedRecovery) {
        this.exhausted = false;
      }
    }

    if (this.exhausted) {
      this.agitatedBreathTimer -= dt;
      if (this.agitatedBreathTimer <= 0) {
        this.agitatedBreathTimer = PLAYER_BALANCE.agitatedBreathIntervalSec;
        this.audio.playAgitatedBreath(0.75);
      }
    }

    if (isMoving) {
      this._moveVec.normalize();
      const baseSpeed = isSprinting
        ? PLAYER_BALANCE.sprintSpeed
        : this.isCrouching
          ? PLAYER_BALANCE.crouchSpeed
          : PLAYER_BALANCE.walkSpeed;
      const moveSpeed = this.flashlightFocused
        ? baseSpeed * PLAYER_BALANCE.focusSpeedMultiplier
        : baseSpeed;
      const nx = this.playerPos.x + this._moveVec.x * moveSpeed * moveMag * dt;
      const nz = this.playerPos.z + this._moveVec.z * moveSpeed * moveMag * dt;
      const resolved = resolveForestMovement(
        nx,
        nz,
        PLAYER_BALANCE.actorRadius,
        this.level2Scene.obstacles,
      );
      this.playerPos.x = resolved.x;
      this.playerPos.z = resolved.z;

      const desiredYaw = this.flashlightFocused
        ? this.cameraYaw + Math.PI
        : Math.atan2(this._moveVec.x, this._moveVec.z);
      let diff = desiredYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * Math.min(1, dt * 11);
    } else if (this.flashlightFocused) {
      const desiredYaw = this.cameraYaw + Math.PI;
      let diff = desiredYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * Math.min(1, dt * 12);
    }

    this.playerPos.y = forestGroundHeightAt(this.playerPos.x, this.playerPos.z);
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;

    // Find nearest active enemy for cat head tracking
    let nearestThreatPos: THREE.Vector3 | null = null;
    let nearestThreatDist = 18;
    for (const enemy of this.enemies) {
      if (enemy.state === 'defeated') continue;
      const d = enemy.getPosition().distanceTo(this.playerPos);
      if (d < nearestThreatDist) {
        nearestThreatDist = d;
        nearestThreatPos = enemy.getPosition();
      }
    }

    // 4. Bat melee swing trigger (before cat rig animation so leftArm override stays clean)
    this.batCooldown = Math.max(0, this.batCooldown - dt);
    if (input.attackPressed && this.hasBat && this.batCooldown <= 0) {
      this.batCooldown = this.batMaxCooldown;
      this.batSwingTimer = BAT_BALANCE.swingDuration;
      this.batHitEvaluated = false;
      this.batSwingForward.set(-Math.sin(this.cameraYaw), 0, -Math.cos(this.cameraYaw)).normalize();
      this.playerYaw = this.cameraYaw + Math.PI;
      this.playerRig.root.rotation.y = this.playerYaw;
      this.audio.playBatSwing(false);
    }

    // Feline procedural animation (relative to each node's initial rest pose)
    const animSpeed = isMoving
      ? isSprinting
        ? 12.2
        : this.isCrouching
          ? 5.6
          : 8.5
      : 2.0;
    this.playerAnimPhase += dt * animSpeed;

    animateCatRig(this.playerRig, {
      dt,
      elapsed: this.elapsed,
      animPhase: this.playerAnimPhase,
      moveMag,
      isSprinting,
      isCrouching: this.isCrouching,
      dangerLevel: this.dangerLevel,
      holdingFlashlight: true,
      flashlightFocused: this.flashlightFocused,
      lookTargetWorld: nearestThreatPos,
      skipLeftArm: this.batSwingTimer > 0,
    });

    // Bat melee swing animation (relative to rest.leftArm) & hit evaluation at midpoint
    if (this.batSwingTimer > 0) {
      this.batSwingTimer = Math.max(0, this.batSwingTimer - dt);
      const swingP = 1 - this.batSwingTimer / BAT_BALANCE.swingDuration;
      const restLeftArm = this.playerRig.rest.leftArm.rotation;
      this.playerRig.leftArm.rotation.x = restLeftArm.x - 1.55 + Math.sin(swingP * Math.PI) * 2.1;
      this.playerRig.leftArm.rotation.z = restLeftArm.z + 0.45 - swingP * 0.85;

      if (!this.batHitEvaluated && swingP >= BAT_BALANCE.hitWindowNormalized) {
        this.batHitEvaluated = true;
        let hitAny = false;
        let hitUnstunnedOnly = false;
        let hitBlockedPhantom = false;
        for (const enemy of this.enemies) {
          if (enemy.state === 'defeated') continue;
          const ePos = enemy.getPosition();
          const dx = ePos.x - this.playerPos.x;
          const dz = ePos.z - this.playerPos.z;
          const dist = Math.hypot(dx, dz);
          if (dist > BAT_BALANCE.range) continue;

          // Frontal 100-degree arc check
          const dot =
            dist < 0.35
              ? 1
              : (dx * this.batSwingForward.x + dz * this.batSwingForward.z) / dist;
          if (dot < BAT_BALANCE.arcHalfCos) continue;

          // Trees and rocks block swings too
          if (
            enemy.archetype !== 'phantom' &&
            !hasLineOfSight(this.playerPos.x, this.playerPos.z, ePos.x, ePos.z, this.level2Scene.obstacles)
          ) {
            continue;
          }

          this._knockDir.set(dx, 0, dz);
          if (this._knockDir.lengthSq() > 0.0001) {
            this._knockDir.normalize();
          } else {
            this._knockDir.copy(this.batSwingForward);
          }

          const hitRes = enemy.applyBatHit(this._knockDir, this.level2Scene.obstacles, this.playerPos);
          if (hitRes.blockedByPhantom) {
            hitBlockedPhantom = true;
          } else if (hitRes.hit) {
            hitAny = true;
            if (!hitRes.wasStunned) hitUnstunnedOnly = true;
            if (hitRes.defeated) {
              this.showSubtitle(
                { speaker: this.allyName, text: '¡Lo derribaste! ¡Sigue avanzando, no pares!', tone: 'ally' },
                3.5,
              );
            }
          }
        }
        if (hitAny) {
          this.audio.playBatSwing(true);
          if (hitUnstunnedOnly && !this.showedUnstunnedTip) {
            this.showedUnstunnedTip = true;
            this.showSubtitle(
              {
                speaker: this.allyName,
                text: '¡Apenas lo empujaste! Atúrdelo primero con la linterna intensa para golpear con fuerza.',
                tone: 'ally',
              },
              4.2,
            );
          }
        } else if (hitBlockedPhantom && !this.showedPhantomBatTip) {
          this.showedPhantomBatTip = true;
          this.showSubtitle(
            {
              speaker: this.allyName,
              text: '¡El bate lo atraviesa! Atúrdelo primero con el haz intenso de la linterna.',
              tone: 'ally',
            },
            4.2,
          );
        }
      }
    }

    // 5. Update Flashlight SpotLight & volumetric beam cone directly from flashlightTip world position
    const flIntensity = !this.flashlightOn
      ? 0
      : this.battery <= 0.5
        ? 3.2
        : this.flashlightFocused
          ? 52
          : 22;
    const flAngle = this.flashlightFocused ? Math.PI / 9.2 : Math.PI / 5.1;
    const flDist = this.flashlightFocused ? 38 : 26;

    const lowBatFlicker =
      this.battery < FLASHLIGHT_BALANCE.lowBatteryFlickerThreshold &&
      this.flashlightOn &&
      Math.sin(this.elapsed * 34) > 0.72
        ? 0.35
        : 1.0;
    this.flashlight.intensity = flIntensity * lowBatFlicker;
    this.flashlight.angle = flAngle;
    this.flashlight.distance = flDist;
    this.flashlight.color.setHex(this.flashlightFocused ? 0xf0f9ff : 0xdbeafe);

    const catH = this.playerRig.height;
    const crouchDrop = this.isCrouching ? catH * CAMERA_BALANCE.crouchDropRatio : 0;

    this.playerRig.root.updateMatrixWorld(true);
    if (this.playerRig.flashlightTip) {
      this.playerRig.flashlightTip.getWorldPosition(this._lightOrigin);
    } else {
      this._lightOrigin.set(
        this.playerPos.x + Math.sin(this.playerYaw) * 0.35,
        this.playerPos.y + catH * 0.65 - crouchDrop * 0.6,
        this.playerPos.z + Math.cos(this.playerYaw) * 0.35,
      );
    }

    this._lightDir
      .set(-Math.sin(this.cameraYaw), -Math.sin(this.cameraPitch) * 0.42 - 0.04, -Math.cos(this.cameraYaw))
      .normalize();

    this.flashlight.position.copy(this._lightOrigin);
    this.flashlightTarget.position.copy(this._lightOrigin).addScaledVector(this._lightDir, 12);

    this.flashlightBeamCone.visible = this.flashlightOn && flIntensity > 1;
    if (this.flashlightBeamCone.visible) {
      this.flashlightBeamCone.position.copy(this._lightOrigin);
      this.flashlightBeamCone.lookAt(this.flashlightTarget.position);
      const coneScale = this.flashlightFocused ? 0.65 : 1.05;
      this.flashlightBeamCone.scale.set(coneScale, coneScale, this.flashlightFocused ? 1.35 : 0.95);
      (this.flashlightBeamCone.material as THREE.MeshBasicMaterial).opacity =
        (this.flashlightFocused ? 0.14 : 0.06) * lowBatFlicker;
    }
    if (this.playerRig.flashlightLensMat) {
      this.playerRig.flashlightLensMat.emissiveIntensity = this.flashlightOn
        ? this.flashlightFocused
          ? 4.0
          : 2.0
        : 0.05;
    }

    // 6. Keep directional moonlight shadow frustum centered near player
    this.moonLight.position.set(this.playerPos.x + 14, this.playerPos.y + 24, this.playerPos.z + 10);
    this.moonLight.target.position.copy(this.playerPos);

    // 7. Smooth exponential third-person chase camera adapted to cat height
    const camDist = this.flashlightFocused
      ? CAMERA_BALANCE.distFocus
      : this.isCrouching
        ? CAMERA_BALANCE.distCrouch
        : CAMERA_BALANCE.distNormal;
    const baseCamHeight = Math.max(CAMERA_BALANCE.heightMin, catH * CAMERA_BALANCE.heightRatio);
    const camHeight = baseCamHeight - crouchDrop + Math.sin(this.cameraPitch) * CAMERA_BALANCE.pitchHeightScale;
    const shoulderOffset = CAMERA_BALANCE.shoulderOffset;
    this._camDesiredPos.set(
      this.playerPos.x + Math.sin(this.cameraYaw) * camDist + Math.cos(this.cameraYaw) * shoulderOffset,
      this.playerPos.y + camHeight,
      this.playerPos.z + Math.cos(this.cameraYaw) * camDist - Math.sin(this.cameraYaw) * shoulderOffset,
    );
    const minGroundY = forestGroundHeightAt(this._camDesiredPos.x, this._camDesiredPos.z) + 0.55;
    if (this._camDesiredPos.y < minGroundY) this._camDesiredPos.y = minGroundY;

    this._camDesiredLook.set(
      this.playerPos.x - Math.sin(this.cameraYaw) * 5.0,
      this.playerPos.y + catH * CAMERA_BALANCE.lookHeightRatio - crouchDrop * 0.65 - Math.sin(this.cameraPitch) * 1.15,
      this.playerPos.z - Math.cos(this.cameraYaw) * 5.0,
    );

    const dampFactor = 1 - Math.exp(-9.5 * dt);
    this.cameraCurrentPos.lerp(this._camDesiredPos, dampFactor);
    this.cameraLookAtCurrent.lerp(this._camDesiredLook, dampFactor);

    this.camera.position.copy(this.cameraCurrentPos);
    this.camera.lookAt(this.cameraLookAtCurrent);

    // 8. Pickups collection
    for (const p of this.level2Scene.pickups) {
      if (p.data.collected) continue;
      const d = Math.hypot(p.data.x - this.playerPos.x, p.data.z - this.playerPos.z);
      if (d < 1.55) {
        p.data.collected = true;
        p.mesh.visible = false;
        this.audio.playPickup();
        if (p.data.kind === 'battery') {
          this.battery = Math.min(this.maxBattery, this.battery + FLASHLIGHT_BALANCE.batteryPickupRestore);
          this.batteriesCollected += 1;
          this.showSubtitle(
            {
              speaker: 'Inventario',
              text: `Pila recogida (+${FLASHLIGHT_BALANCE.batteryPickupRestore}% batería de linterna).`,
              tone: 'system',
            },
            2.8,
          );
        } else if (p.data.kind === 'bat') {
          this.hasBat = true;
          if (this.playerRig.batMesh) this.playerRig.batMesh.visible = true;
          saveProgress({ hasBat: true });
          this.showSubtitle(
            {
              speaker: 'Arma opcional obtenida',
              text: 'Bate improvisado recogido. Aturde primero con la linterna y golpea de frente con Espacio / Clic derecho.',
              tone: 'system',
            },
            4.8,
          );
        }
      }
    }

    // 9. Checkpoints activation
    for (const cp of this.level2Scene.checkpoints) {
      if (cp.data.activated) continue;
      const d = Math.hypot(cp.data.x - this.playerPos.x, cp.data.z - this.playerPos.z);
      if (d < 3.6) {
        cp.data.activated = true;
        this.activeCheckpointId = cp.data.id;
        this.activeCheckpointLabel = cp.data.label;
        this.health = Math.min(this.maxHealth, this.health + FLASHLIGHT_BALANCE.checkpointHealAmount);
        this.updateCheckpointVisual(cp.rig.bulbMat, cp.rig.light, true);
        saveProgress({
          levelId: 'level2_forest',
          checkpointId: cp.data.id,
          hasBat: this.hasBat,
          completedIntro: true,
          selectedCat: this.selectedCatId,
        });
        this.audio.playCheckpoint();
        this.showSubtitle(
          {
            speaker: 'Punto de control activado',
            text: `${cp.data.label} guardado. Salud restaurada parcialmente.`,
            tone: 'system',
          },
          4.0,
        );
      }
    }

    // 10. Manual Ally Distraction trigger
    if (input.distractPressed) {
      const res = this.ally.triggerDistraction(this.playerPos, this.cameraYaw, this.enemies);
      if (res.success && res.cue) {
        this.audio.playWalkieCue();
        this.showSubtitle(res.cue, 3.8);
      }
    }

    // 11. Update Enemies & Flashlight Cone Checks (normal beam reveals phantom; focused beam stuns)
    const lightActive = this.flashlightOn && this.battery > 0.5;
    const perception: PlayerPerceptionInput = {
      playerPos: this.playerPos,
      flashlightOn: lightActive,
      flashlightFocused: this.flashlightFocused,
      isMoving,
      isSprinting,
      isCrouching: this.isCrouching,
    };

    let minEnemyDist = 999;
    let finalEnemyActive = false;
    const stunConeCos = Math.cos(FLASHLIGHT_BALANCE.stunHalfAngleRad);
    const revealConeCos = Math.cos(PHANTOM_BALANCE.flashlightRevealHalfAngleRad);

    for (const enemy of this.enemies) {
      let inFocusedBeam = false;
      let isIlluminatedByLight = false;

      if (lightActive && enemy.state !== 'defeated') {
        const ePos = enemy.getPosition();
        this._toEnemy.subVectors(ePos, this._lightOrigin);
        this._toEnemy.y += enemy.rig.height * 0.52;
        const dist = this._toEnemy.length();
        if (dist > 0.2 && dist < PHANTOM_BALANCE.flashlightRevealRange) {
          this._toEnemy.divideScalar(dist);
          const dot = this._toEnemy.dot(this._lightDir);
          if (dot > revealConeCos) {
            const clearLos = hasLineOfSight(
              this._lightOrigin.x,
              this._lightOrigin.z,
              ePos.x,
              ePos.z,
              this.level2Scene.obstacles,
            );
            if (clearLos) {
              isIlluminatedByLight = true;
              if (
                this.flashlightFocused &&
                dist < FLASHLIGHT_BALANCE.stunRange &&
                dot > stunConeCos
              ) {
                inFocusedBeam = true;
              }
            }
          }
        }
      }

      const res = enemy.update(
        dt,
        perception,
        inFocusedBeam,
        isIlluminatedByLight,
        this.level2Scene.obstacles,
      );
      if (res.distanceToPlayer < minEnemyDist) {
        minEnemyDist = res.distanceToPlayer;
      }
      if (
        enemy.id === 'stalker_3' &&
        (enemy.state === 'alert' || enemy.state === 'chase' || enemy.state === 'attack')
      ) {
        finalEnemyActive = true;
      }
      if (res.justAlerted) {
        this.audio.playMonsterGrowl();
      }
      if (res.justStunned) {
        this.enemiesStunnedCount += 1;
        this.audio.playMonsterStun();
        this.showSubtitle(
          {
            speaker: this.allyName,
            text: this.hasBat
              ? '¡Está aturdido! ¡Golpéalo de frente o aprovecha para escapar!'
              : '¡Bien hecho, la luz lo cegó! ¡Corre antes de que se recupere!',
            tone: 'ally',
          },
          3.4,
        );
      }
      if (res.didAttackPlayer) {
        this.health = Math.max(0, this.health - res.damage);
        this.damageFlash = 1.0;
        this.audio.playPlayerHit();
        if (this.health <= 0) {
          this.screen = 'gameover';
          this.clearInputs();
          this.audio.setSilence(false);
          this.audio.setMode('paused');
          this.exitPointerLockSafely();
          this.emitHud();
          return;
        }
      }
    }

    // 12. Scripted horror pacing moments (silhouette, pole blackout chain, pre-final silence)
    const pacing = this.level2Scene.updatePacingEvents(
      dt,
      this.playerPos.z,
      this.audio,
      finalEnemyActive,
      this.allyName,
    );
    if (pacing.cue) {
      this.showSubtitle(pacing.cue, 4.8);
    }

    // 13. Update Ally AI
    const portalDistance = this.playerPos.distanceTo(this.level2Scene.portalPosition);
    const allyOut = this.ally.update(
      dt,
      this.playerPos,
      this.cameraYaw,
      this.enemies,
      this.level2Scene.obstacles,
      this.hasBat,
      this.battery,
      portalDistance,
      this.health,
    );
    if (allyOut.triggeredDistraction) {
      this.audio.playWalkieCue();
    }
    if (allyOut.hintCue && !pacing.cue) {
      this.audio.playWalkieCue();
      this.showSubtitle(allyOut.hintCue, 4.6);
    }

    // 14. Check Portal Goal Completion (achievable with zero combat and without the bat)
    if (portalDistance < 3.1) {
      this.screen = 'prototype_complete';
      this.clearInputs();
      this.audio.setSilence(false);
      this.audio.playCheckpoint();
      this.audio.setMode('title');
      this.exitPointerLockSafely();
      this.emitHud();
      return;
    }

    // 15. Level 2 Atmosphere, Danger Audio & Subtitle Decay
    this.level2Scene.updateAtmosphere(dt, this.elapsed, this.playerPos);
    this.dangerLevel = THREE.MathUtils.clamp(1 - (minEnemyDist - 3) / 16, 0, 1);
    this.audio.updateAmbience(dt, this.dangerLevel);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);

    if (this.subtitleTimer > 0) {
      this.subtitleTimer -= dt;
      if (this.subtitleTimer <= 0) {
        this.subtitle = null;
      }
    }
  }

  private emitHud(): void {
    const bp = LEVEL_BLUEPRINTS[this.levelId];
    const totalBatteries = this.level2Scene.pickups.filter((p) => p.data.kind === 'battery').length;
    const portalDistance = Math.round(this.playerPos.distanceTo(this.level2Scene.portalPosition));

    const objectiveText =
      this.levelId === 'level1_pool'
        ? 'Intro cinematográfica: La Piscina'
        : portalDistance < 20
          ? 'Cruza la grieta azul para escapar del bosque'
          : 'Alcanza el portal azul al final del Bosque Invertido';

    this.onHudUpdate({
      screen: this.screen,
      levelId: this.levelId,
      levelTitle: bp.title,
      objectiveText,
      playerCatId: this.selectedCatId,
      playerName: this.playerName,
      allyCatId: this.allyCatId,
      allyName: this.allyName,
      health: Math.ceil(this.health),
      maxHealth: this.maxHealth,
      stamina: Math.round(this.stamina),
      maxStamina: this.maxStamina,
      exhausted: this.exhausted,
      isCrouching: this.isCrouching,
      battery: Math.round(this.battery),
      maxBattery: this.maxBattery,
      flashlightOn: this.flashlightOn,
      flashlightFocused: this.flashlightFocused,
      hasBat: this.hasBat,
      batCooldownRatio: this.batCooldown / this.batMaxCooldown,
      allyDistractCooldown: this.ally.distractCooldown,
      allyDistractMaxCooldown: this.ally.distractMaxCooldown,
      allyState: this.ally.state,
      activeCheckpointLabel: this.activeCheckpointLabel,
      batteriesCollected: this.batteriesCollected,
      totalBatteries,
      enemiesStunnedCount: this.enemiesStunnedCount,
      portalDistance,
      dangerLevel: this.dangerLevel,
      damageFlash: this.damageFlash,
      subtitle: this.subtitle,
      cinematicProgress: this.cinematicProgress,
      cinematicPhaseLabel: this.cinematicPhaseLabel,
      isTouchDevice: this.isTouchDevice,
      muted: this.audio.isMuted(),
    });
  }

  // --- Software-WebGL Safe Loop Pacing ---

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private readonly tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.08, Math.max(0.001, (now - this.lastTimestamp) / 1000));
    this.lastTimestamp = now;

    this.updateFrame(dt);
    this.renderer.render(this.scene, this.camera);

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.08) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }

    this.scheduleNextFrame();
  };

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = window.requestAnimationFrame(this.tick);
    }
  }

  public dispose(): void {
    this.disposed = true;
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('pointerlockerror', this.onPointerLockError);
    this.renderer.domElement.removeEventListener('pointerdown', this.onCanvasPointerDown);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);

    this.audio.dispose();
    this.textures.dispose();

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        if (!mesh.userData?.sharedGeometry) {
          mesh.geometry?.dispose();
        }
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });

    this.renderer.dispose();
  }
}
