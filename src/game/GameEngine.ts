import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CharacterRig, createPlayerModel } from './assets/models';
import { createProceduralTextures, ProceduralTextureSet } from './assets/textures';
import { RetroSynthAudio } from './audio/synthAudio';
import { AllyAgent } from './entities/allyAgent';
import { EnemyAgent } from './entities/enemyAgent';
import { Level1PoolScene } from './levels/level1Pool';
import { Level2ForestScene } from './levels/level2Forest';
import { LEVEL_BLUEPRINTS } from './levels/registry';
import { forestGroundHeightAt, resolveForestMovement } from './levels/terrain';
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

export class GameEngine {
  private readonly container: HTMLElement;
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

  // Level scenes
  private level1Scene: Level1PoolScene;
  private level2Scene: Level2ForestScene;

  // Gameplay actors (Level 2)
  private playerRig: CharacterRig;
  private ally: AllyAgent;
  private enemies: EnemyAgent[] = [];

  // Runtime state
  private screen: GameScreen = 'title';
  private levelId: LevelId = 'level1_pool';
  private playerPos = new THREE.Vector3();
  private playerYaw = Math.PI; // Facing -Z (down the forest trail)
  private cameraYaw = Math.PI;
  private cameraPitch = 0.24;
  private cameraCurrentPos = new THREE.Vector3(0, 4, 10);
  private cameraLookAtCurrent = new THREE.Vector3(0, 1.4, 0);

  private health = 100;
  private readonly maxHealth = 100;
  private battery = 100;
  private readonly maxBattery = 100;
  private flashlightOn = true;
  private flashlightFocused = false;
  private hasBat = false;
  private batSwingTimer = 0;
  private batCooldown = 0;
  private readonly batMaxCooldown = 0.72;
  private playerAnimPhase = 0;
  private damageFlash = 0;
  private dangerLevel = 0;
  private activeCheckpointId: string | null = null;
  private activeCheckpointLabel = 'Guarida del Umbral';
  private batteriesCollected = 0;
  private enemiesStunnedCount = 0;

  private subtitle: SubtitleCue | null = null;
  private subtitleTimer = 0;
  private cinematicProgress = 0;
  private cinematicPhaseLabel = '';
  private isTouchDevice: boolean;

  // Input buffers
  private keys = new Set<string>();
  private virtualMoveX = 0;
  private virtualMoveY = 0;
  private virtualFocusHeld = false;
  private pendingLookX = 0;
  private pendingLookY = 0;
  private pendingAttack = false;
  private pendingDistract = false;
  private pendingFlashlightToggle = false;
  private isMouseDragging = false;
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

  constructor(container: HTMLElement, onHudUpdate: (hud: GameHudState) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.isTouchDevice =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 820);

    const saved = loadProgress();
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
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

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
    this.scene.environmentIntensity = 0.22;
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

    // 5. Build Level 1 & Level 2 scenes
    this.level1Scene = new Level1PoolScene(this.textures);
    this.level2Scene = new Level2ForestScene(this.textures);
    this.scene.add(this.level1Scene.group);
    this.scene.add(this.level2Scene.group);

    // 6. Player character (Clara) + Flashlight Spotlight + volumetric cone
    this.playerRig = createPlayerModel(this.textures.contactShadow);
    this.level2Scene.group.add(this.playerRig.root);

    this.flashlight = new THREE.SpotLight(0xdbeafe, 24, 34, Math.PI / 5.4, 0.52, 1.35);
    this.flashlight.castShadow = !this.isSoftwareGl;
    this.flashlight.shadow.mapSize.set(512, 512);
    this.flashlight.shadow.bias = -0.0004;
    this.flashlightTarget = new THREE.Object3D();
    this.level2Scene.group.add(this.flashlight, this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    // Subtle volumetric cone mesh extending from flashlight
    const coneGeo = new THREE.ConeGeometry(2.3, 14, 18, 1, true);
    coneGeo.translate(0, -7, 0);
    coneGeo.rotateX(Math.PI / 2);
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

    // 7. Ally AI (Tomás) & Enemies
    this.ally = new AllyAgent(this.textures.contactShadow, this.level2Scene.group);
    this.enemies = this.level2Scene.enemySpawns.map((spawn) => {
      const agent = new EnemyAgent(spawn, this.textures.contactShadow);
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

  private setActiveSceneVisibility(target: LevelId): void {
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
    this.enemiesStunnedCount = 0;

    // Reset checkpoints
    let spawnX = this.level2Scene.playerStart.x;
    let spawnZ = this.level2Scene.playerStart.z;
    this.activeCheckpointId = null;
    this.activeCheckpointLabel = 'Guarida del Umbral';

    for (const cp of this.level2Scene.checkpoints) {
      const isReached = checkpointId !== null && (cp.data.id === checkpointId || (checkpointId === 'cp_torres' && cp.data.id === 'cp_arroyo'));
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

    // Place player & snap camera smoothly behind Clara facing -Z
    const y = forestGroundHeightAt(spawnX, spawnZ);
    this.playerPos.set(spawnX, y, spawnZ);
    this.playerRig.root.position.copy(this.playerPos);
    this.playerYaw = Math.PI;
    this.playerRig.root.rotation.y = this.playerYaw;
    this.cameraYaw = Math.PI;
    this.cameraPitch = 0.24;
    this.cameraCurrentPos.set(spawnX, y + 3.4, spawnZ + 5.6);
    this.cameraLookAtCurrent.set(spawnX, y + 1.4, spawnZ - 4);

    // Reset ally & enemies
    this.ally.resetNear(this.playerPos, checkpointId !== null);
    for (const enemy of this.enemies) {
      enemy.reset();
    }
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

  public startNewCampaign(): void {
    this.audio.unlock();
    this.audio.setMode('pool');
    clearCheckpointProgress('level1_pool');
    this.level1Scene.reset();
    this.setActiveSceneVisibility('level1_pool');
    this.screen = 'cinematic_pool';
    this.subtitle = null;
    this.emitHud();
  }

  public startLevel2Direct(fromCheckpoint = false): void {
    this.audio.unlock();
    this.audio.setMode('forest');
    const saved = loadProgress();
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
    saveProgress({ completedIntro: true, levelId: 'level2_forest' });
    this.startLevel2Direct(false);
  }

  public retryFromCheckpoint(): void {
    this.audio.unlock();
    this.audio.setMode('forest');
    const saved = loadProgress();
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

  public setPaused(paused: boolean): void {
    if (this.screen !== 'playing' && this.screen !== 'paused') return;
    this.screen = paused ? 'paused' : 'playing';
    this.audio.setMode(paused ? 'paused' : 'forest');
    if (paused && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    this.emitHud();
  }

  public returnToTitle(): void {
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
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

  private readonly onMouseDown = (e: MouseEvent) => {
    if (this.screen !== 'playing') return;
    if ((e.target as HTMLElement)?.closest('[data-ui-control="true"]')) return;

    this.audio.unlock();
    if (e.button === 0) {
      this.virtualFocusHeld = true;
      this.isMouseDragging = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else if (e.button === 2) {
      this.pendingAttack = true;
    }
  };

  private readonly onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      this.virtualFocusHeld = false;
      this.isMouseDragging = false;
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
    } else {
      // Gentle subtle horizontal turn when moving cursor on desktop without dragging
      const rect = this.renderer.domElement.getBoundingClientRect();
      const normX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      if (Math.abs(normX) > 0.72) {
        this.pendingLookX += Math.sign(normX) * (Math.abs(normX) - 0.72) * 0.032;
      }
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
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      lookDeltaX: this.pendingLookX,
      lookDeltaY: this.pendingLookY,
      flashlightTogglePressed: this.pendingFlashlightToggle,
      flashlightFocusHeld: this.virtualFocusHeld || this.keys.has('KeyF'),
      attackPressed: this.pendingAttack,
      distractPressed: this.pendingDistract,
    };

    this.pendingLookX = 0;
    this.pendingLookY = 0;
    this.pendingFlashlightToggle = false;
    this.pendingAttack = false;
    this.pendingDistract = false;
    return input;
  }

  // --- Per-Frame Simulation ---

  private updateFrame(dt: number): void {
    this.elapsed += dt;

    if (this.screen === 'title') {
      // Atmospheric slow camera orbit around the night pool on title screen
      const angle = this.elapsed * 0.14;
      this.camera.position.set(Math.sin(angle) * 11.5, 4.2 + Math.sin(this.elapsed * 0.4) * 0.35, Math.cos(angle) * 11.5);
      this.camera.lookAt(0, 0.3, -1);
      this.audio.updateAmbience(dt, 0.15);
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
        saveProgress({ completedIntro: true, levelId: 'level2_forest' });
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

    const wantFocus = input.flashlightFocusHeld && this.flashlightOn && this.battery > 1.5;
    this.flashlightFocused = wantFocus;

    if (this.flashlightOn) {
      const drainRate = wantFocus ? 9.5 : 1.35;
      this.battery = Math.max(0, this.battery - drainRate * dt);
      if (this.battery <= 0) {
        this.flashlightFocused = false;
      }
    } else {
      // Very slow emergency dynamo trickles up to 12% when switched off so player is never soft-locked
      if (this.battery < 12) {
        this.battery = Math.min(12, this.battery + dt * 2.2);
      }
    }

    // 3. Player movement relative to camera yaw
    // Forward direction along camera look on XZ plane
    this._forward.set(-Math.sin(this.cameraYaw), 0, -Math.cos(this.cameraYaw));
    this._right.set(Math.cos(this.cameraYaw), 0, -Math.sin(this.cameraYaw));
    this._moveVec
      .set(0, 0, 0)
      .addScaledVector(this._forward, input.moveY)
      .addScaledVector(this._right, input.moveX);

    const moveMag = Math.min(1, this._moveVec.length());
    if (moveMag > 0.04) {
      this._moveVec.normalize();
      const baseSpeed = input.sprint ? 6.1 : 4.25;
      const moveSpeed = this.flashlightFocused ? baseSpeed * 0.78 : baseSpeed;
      const nx = this.playerPos.x + this._moveVec.x * moveSpeed * moveMag * dt;
      const nz = this.playerPos.z + this._moveVec.z * moveSpeed * moveMag * dt;
      const resolved = resolveForestMovement(nx, nz, 0.42, this.level2Scene.obstacles);
      this.playerPos.x = resolved.x;
      this.playerPos.z = resolved.z;

      // Turn Clara smoothly toward aim direction when focusing light, or toward movement direction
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

    // Clara limb animations
    this.playerAnimPhase += dt * (moveMag > 0.05 ? 8.5 + (input.sprint ? 3.5 : 0) : 2.0);
    const stride = moveMag > 0.05 ? 0.62 * moveMag : 0.02;
    this.playerRig.leftLeg.rotation.x = Math.sin(this.playerAnimPhase) * stride;
    this.playerRig.rightLeg.rotation.x = -Math.sin(this.playerAnimPhase) * stride;
    // Right arm holds flashlight forward
    this.playerRig.rightArm.rotation.x = -1.32 + (this.flashlightFocused ? -0.16 : 0);

    // 4. Bat melee swing & cooldown
    this.batCooldown = Math.max(0, this.batCooldown - dt);
    if (input.attackPressed && this.hasBat && this.batCooldown <= 0) {
      this.batCooldown = this.batMaxCooldown;
      this.batSwingTimer = 0.28;
      let hitAny = false;
      for (const enemy of this.enemies) {
        if (enemy.state === 'defeated') continue;
        const dist = enemy.getPosition().distanceTo(this.playerPos);
        if (dist < 2.85) {
          this._knockDir.subVectors(enemy.getPosition(), this.playerPos).setY(0).normalize();
          const defeated = enemy.applyBatHit(42, this._knockDir);
          hitAny = true;
          if (defeated) {
            this.showSubtitle(
              { speaker: 'Tomás', text: '¡Lo derribaste! ¡Sigue avanzando, no pares!', tone: 'ally' },
              3.5,
            );
          }
        }
      }
      this.audio.playBatSwing(hitAny);
    }

    if (this.batSwingTimer > 0) {
      this.batSwingTimer -= dt;
      const swingP = 1 - this.batSwingTimer / 0.28;
      this.playerRig.leftArm.rotation.x = -1.8 + Math.sin(swingP * Math.PI) * 2.1;
      this.playerRig.leftArm.rotation.z = 0.45 - swingP * 0.7;
    } else {
      this.playerRig.leftArm.rotation.x = -Math.sin(this.playerAnimPhase) * stride * 0.65;
      this.playerRig.leftArm.rotation.z = 0;
    }

    // 5. Update Flashlight SpotLight & volumetric beam cone
    const flIntensity = !this.flashlightOn
      ? 0
      : this.battery <= 0.5
        ? 3.2
        : this.flashlightFocused
          ? 52
          : 22;
    const flAngle = this.flashlightFocused ? Math.PI / 9.2 : Math.PI / 5.1;
    const flDist = this.flashlightFocused ? 38 : 26;

    // Slight flicker when battery is critical (< 18%)
    const lowBatFlicker =
      this.battery < 18 && this.flashlightOn && Math.sin(this.elapsed * 34) > 0.72 ? 0.35 : 1.0;
    this.flashlight.intensity = flIntensity * lowBatFlicker;
    this.flashlight.angle = flAngle;
    this.flashlight.distance = flDist;
    this.flashlight.color.setHex(this.flashlightFocused ? 0xf0f9ff : 0xdbeafe);

    this._lightOrigin.set(
      this.playerPos.x + Math.sin(this.playerYaw) * 0.35,
      this.playerPos.y + 1.18,
      this.playerPos.z + Math.cos(this.playerYaw) * 0.35,
    );
    this._lightDir
      .set(-Math.sin(this.cameraYaw), -Math.sin(this.cameraPitch) * 0.45 - 0.06, -Math.cos(this.cameraYaw))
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
      this.playerRig.flashlightLensMat.emissiveIntensity = this.flashlightOn ? (this.flashlightFocused ? 4.0 : 2.0) : 0.05;
    }

    // 6. Keep directional moonlight shadow frustum centered near player
    this.moonLight.position.set(this.playerPos.x + 14, this.playerPos.y + 24, this.playerPos.z + 10);
    this.moonLight.target.position.copy(this.playerPos);

    // 7. Smooth exponential third-person chase camera
    const camDist = this.flashlightFocused ? 3.55 : 4.65;
    const camHeight = 2.05 + Math.sin(this.cameraPitch) * 2.1;
    const shoulderOffset = 0.55;
    this._camDesiredPos.set(
      this.playerPos.x + Math.sin(this.cameraYaw) * camDist + Math.cos(this.cameraYaw) * shoulderOffset,
      this.playerPos.y + camHeight,
      this.playerPos.z + Math.cos(this.cameraYaw) * camDist - Math.sin(this.cameraYaw) * shoulderOffset,
    );
    const minGroundY = forestGroundHeightAt(this._camDesiredPos.x, this._camDesiredPos.z) + 0.65;
    if (this._camDesiredPos.y < minGroundY) this._camDesiredPos.y = minGroundY;

    this._camDesiredLook.set(
      this.playerPos.x - Math.sin(this.cameraYaw) * 5.2,
      this.playerPos.y + 1.32 - Math.sin(this.cameraPitch) * 1.4,
      this.playerPos.z - Math.cos(this.cameraYaw) * 5.2,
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
          this.battery = Math.min(this.maxBattery, this.battery + 45);
          this.batteriesCollected += 1;
          this.showSubtitle(
            { speaker: 'Inventario', text: 'Pila recogida (+45% batería de linterna).', tone: 'system' },
            2.8,
          );
        } else if (p.data.kind === 'bat') {
          this.hasBat = true;
          if (this.playerRig.batMesh) this.playerRig.batMesh.visible = true;
          saveProgress({ hasBat: true });
          this.showSubtitle(
            {
              speaker: 'Arma obtenida',
              text: 'Bate improvisado recogido. Aturde primero con la linterna y golpea con Espacio / Clic derecho.',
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
        this.health = Math.min(this.maxHealth, this.health + 30);
        this.updateCheckpointVisual(cp.rig.bulbMat, cp.rig.light, true);
        saveProgress({
          levelId: 'level2_forest',
          checkpointId: cp.data.id,
          hasBat: this.hasBat,
          completedIntro: true,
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

    // 11. Update Enemies & Flashlight Stun Beam Cone Check
    let minEnemyDist = 999;
    const stunConeCos = Math.cos(Math.PI / 7.5);
    for (const enemy of this.enemies) {
      let inFocusedBeam = false;
      if (this.flashlightFocused && enemy.state !== 'defeated') {
        this._toEnemy.subVectors(enemy.getPosition(), this._lightOrigin);
        this._toEnemy.y += 0.9;
        const dist = this._toEnemy.length();
        if (dist < 19.5 && dist > 0.2) {
          this._toEnemy.divideScalar(dist);
          if (this._toEnemy.dot(this._lightDir) > stunConeCos) {
            inFocusedBeam = true;
          }
        }
      }

      const res = enemy.update(dt, this.playerPos, inFocusedBeam, this.level2Scene.obstacles);
      if (res.distanceToPlayer < minEnemyDist) {
        minEnemyDist = res.distanceToPlayer;
      }
      if (res.justAlerted) {
        this.audio.playMonsterGrowl();
      }
      if (res.justStunned) {
        this.enemiesStunnedCount += 1;
        this.audio.playMonsterStun();
        this.showSubtitle(
          {
            speaker: 'Tomás',
            text: this.hasBat
              ? '¡Está aturdido! ¡Golpéalo con el bate o corre!'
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
          this.audio.setMode('paused');
          if (document.pointerLockElement) document.exitPointerLock?.();
          this.emitHud();
          return;
        }
      }
    }

    // 12. Update Ally AI (Tomás)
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
    if (allyOut.hintCue) {
      this.audio.playWalkieCue();
      this.showSubtitle(allyOut.hintCue, 4.6);
    }

    // 13. Check Portal Goal Completion
    if (portalDistance < 3.1) {
      this.screen = 'prototype_complete';
      this.audio.playCheckpoint();
      this.audio.setMode('title');
      if (document.pointerLockElement) document.exitPointerLock?.();
      this.emitHud();
      return;
    }

    // 14. Level 2 Atmosphere, Danger Audio & Subtitle Decay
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
          : !this.hasBat
            ? 'Avanza por el sendero, busca el bate y alcanza el portal'
            : 'Alcanza el portal al final del Bosque Invertido';

    this.onHudUpdate({
      screen: this.screen,
      levelId: this.levelId,
      levelTitle: bp.title,
      objectiveText,
      health: Math.ceil(this.health),
      maxHealth: this.maxHealth,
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
        mesh.geometry?.dispose();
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
