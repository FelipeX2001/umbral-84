import { capturadoBosque, capturadoLab, capturadoPrologo, capturadoPueblo, notaBosque, ubicarHilos } from '../shared/guia';
import type { SonidoPista } from '../server/guiaPistas';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  animateCatRig,
  CharacterLibrary,
  CharacterRig,
  disposeCharacterRig,
  disposeFirstPersonHandRig,
  FirstPersonHandRig,
  measureRigWorldHeight,
  resetCharacterRigPose,
  setCharacterRigCastShadow,
  setCharacterRigFirstPersonHidden,
} from './assets/characterLibrary';
import { createVolumetricBeamMaterial, setBeamMaterialOpacity } from './assets/fxShaders';
import { INICIO, LAGO, LLAVE, OBJETOS, PORTAL, PUNTOS_PRUEBA, puntoDe } from './assets/forest3d/forestLayout';
import { WorldCollision } from './assets/forest3d/worldCollision';
import {
  crearColisionesPrologo,
  PISCINA,
  PORTAL_FONDO,
  PUNTO_PUERTA,
  PUNTO_TABLERO,
  PUNTO_TELE,
  PUNTO_VALVULA,
  TELE,
  vaciar,
} from './assets/prologue3d/prologoLayout';
import { ALCANCE, ALCANCE_VALVULA, RADIO_TELE } from './assets/prologue3d/prologo';
import { getOpenZones, hasAnyFragment, isHojaPointVisible, TornMapTextureManager } from './assets/tornMapCanvas';
import {
  createWalkieInstance,
  loadWalkieTemplate,
  setWalkieSignalVisible,
  WALKIE_SIGNAL_DURATION_SEC,
} from './assets/walkieModel';
import { abrirPorton, INICIOS_PUEBLO, PUNTO_CAMPANA, PUNTO_PLANTA } from './assets/town3d/townLayout';
import { LARGA_MS, objetivoLab, type MiraLab, type ObjetivoLab } from './assets/lab3d/labInteraccion';
import { BOCINAS, INICIOS_LAB, LAVAMANOS, PARLANTES, SUBESTACION, TELEFONOS, TURBINAS, pisoDe } from './assets/lab3d/labLayout';
import type { AccionLab, EstadoLab } from './assets/lab3d/labMision';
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
import { CinematicPlayer, easeInOutCubic, easeOutCubic, smoothstep } from './cinematics/cinematicPlayer';
import {
  createIntroShots,
  createMultiplayerPoolIntroShots,
  IntroCastConfig,
  IntroCinematicContext,
  IntroSceneMode,
} from './cinematics/introSequence';
import { AllyAgent } from './entities/allyAgent';
import { EnemyAgent, PlayerPerceptionInput } from './entities/enemyAgent';
import { MonsterView } from './entities/monsterView';
import { RemotePlayerManager } from './entities/remotePlayerManager';
import {
  CONTROL_ROOM_LIMITS,
  ControlRoomActiveStation,
  ControlRoomInteractTarget,
  ControlRoomLevel,
} from './levels/controlRoom';
import { buildSinglePlayerIntroCast, Level1PoolScene } from './levels/level1Pool';
import { ActiveEnemyTrailInput, Level2ForestScene } from './levels/level2Forest';
import { HidingSpotController, Level2OtherSideScene } from './levels/level2OtherSide';
import { PrologueStage } from './levels/prologueStage';
import { LEVEL_BLUEPRINTS } from './levels/registry';
import { LabStage } from './levels/labStage';
import { RegresoCasa } from './levels/regresoCasa';
import { ArmasVista } from './entities/armasVista';
import { ARMAS, type AccionArma, type ArmasEstado } from '../shared/armas';
import { HIDRANTES } from './assets/town3d/townLayout';
import { LabCabina, type ZonaCabina } from './levels/labCabina';
import { prefetchTownBuffers, TownStage } from './levels/townStage';
import { CollisionWorldAdapter, WorldAdapter } from './levels/worldAdapter';
import { MultiplayerClient, type LabInicioPayload } from './net/multiplayerClient';
import {
  MedidaVoz,
  ResultadoCalibracion,
  VoiceChatManager,
  VoiceUiSnapshot,
} from './net/voiceChat';
import {
  AccionPrologo,
  AccionPueblo,
  ClockId,
  DoorSyncState,
  EstadoPrologo,
  EstadoPueblo,
  EventoPrologo,
  EventoLabCliente,
  EventoPuebloCliente,
  IntroSyncState,
  MAP_MARK_COOLDOWN_MS,
  MP_INTRO_DURATION_SEC,
  MP_INTRO_POOL_DURATION_SEC,
  MapBoxActionPayload,
  PieceId,
  PlayerRole,
  PublicPuzzleState,
  PublicTornMapState,
  PuzzleActionPayload,
  RemotePlayerSnapshot,
  RoomSnapshot,
  SNAPSHOT_HZ,
  ValveId,
  Zona,
  ZonaPartida,
} from '../shared/protocol';
import { MonsterEvent, MonsterSnapshot, VIDA_MAXIMA } from '../shared/monsterShared';
import { HorrorPostProcess } from './postprocessing/horrorPostProcess';
import {
  ADAPTIVE_RES,
  computeEffectivePixelRatio,
  getQualityPreset,
  RESOLUTION_SCALE_STEPS,
} from './quality';
import { TitleScene } from './scenes/titleScene';
import {
  clearCheckpointProgress,
  loadProgress,
  loadSettings,
  saveProgress,
  saveSettings,
} from './storage';
import {
  CameraViewMode,
  GameHudState,
  GameScreen,
  GameSettings,
  InputState,
  LevelId,
  Postura,
  QualityLevel,
  SubtitleCue,
} from './types';

const ALCANCE_PUEBLO = 2.2;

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

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

const MAX_FLASHLIGHT_TWIST_RAD = THREE.MathUtils.degToRad(70);
const SELECT_TRANSITION_DURATION = 0.35;

interface ShowcaseCatEntry {
  id: CatModelId;
  accentColor: THREE.Color;
  rig: CharacterRig;
  hitbox: THREE.Mesh;
  baseX: number;
  baseZ: number;
  baseYaw: number;
  selectWeight: number;
}

ubicarHilos(OBJETOS);

export class GameEngine {
  private readonly container: HTMLElement;
  private readonly library: CharacterLibrary;
  private readonly onHudUpdate: (hud: GameHudState) => void;
  private readonly isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private postProcess: HorrorPostProcess | null = null;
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

  // Reusable scene background & fog (zero per-mode allocations)
  private readonly sceneBgColor = new THREE.Color(0x050912);
  private readonly sceneFog = new THREE.FogExp2(0x050912, 0.036);

  // Level scenes, shared gameplay actors container, 3D cover scene & 3D character selector showcase
  private level1Scene: Level1PoolScene;
  private prologueStage: PrologueStage;
  private level2Scene: Level2ForestScene;
  private level2OtherSide: Level2OtherSideScene | null = null;
  private controlRoom: ControlRoomLevel | null = null;
  private controlRoomLoadPromise: Promise<boolean> | null = null;
  private controlRoomFallback = false;
  private controlRoomActive = false;
  private controlRoomConsoleOpen = false;
  private controlRoomStation: ControlRoomActiveStation = null;
  private controlRoomLastStation: ControlRoomActiveStation = null;
  private controlRoomLastClientMarkMs = 0;
  private controlRoomLastSeenServerMarkAt: number | null = null;
  private controlRoomZoomT = 0; // 0 walking .. 1 zoomed onto active station
  private controlRoomStaticBurst = 0; // 0..1 arrival/transition static overlay
  private controlRoomInteractTarget: ControlRoomInteractTarget | null = null;
  private controlRoomInteractPrompt: string | null = null;
  private readonly _ctrlSavedWalkCamPos = new THREE.Vector3();
  private readonly _ctrlSavedWalkCamLook = new THREE.Vector3();
  private readonly _ctrlZoomPos = new THREE.Vector3();
  private readonly _ctrlZoomLook = new THREE.Vector3();
  private controlRoomRoleSwitching = false;
  private gameplayActorsGroup = new THREE.Group();
  private mapLoadingProgress: number | null = null;
  private mapLoadingLabel = '';
  private mapLoadingError: string | null = null;
  private titleScene: TitleScene;
  private characterSelectGroup = new THREE.Group();
  private showcaseCats: ShowcaseCatEntry[] = [];
  private selectPickTargets: THREE.Object3D[] = [];
  private selectHaloMesh!: THREE.Mesh;
  private selectHaloMat!: THREE.MeshBasicMaterial;
  private selectSpotLight!: THREE.SpotLight;
  private selectSpotTarget = new THREE.Object3D();
  private selectBeamCone!: THREE.Mesh;
  private selectCamX = 0;
  private selectCamZ = 12.6;
  private selectLookX = 0;
  private selectedDragYaw = 0;

  // Smooth camera glide from Title diving board -> Character Select south deck
  private titleToSelectActive = false;
  private titleToSelectElapsed = 0;
  private readonly titleToSelectDuration = 0.95;
  private readonly glideStartPos = new THREE.Vector3();
  private readonly glideStartLook = new THREE.Vector3();
  private readonly glideEndPos = new THREE.Vector3();
  private readonly glideEndLook = new THREE.Vector3();
  private readonly glideMidPos = new THREE.Vector3();
  private readonly glideCurPos = new THREE.Vector3();
  private readonly glideCurLook = new THREE.Vector3();
  private glideStartFov = 52;
  private glideStartOffsetX = 0;
  private glideStartOffsetY = 0;

  // Character select pointer drag state
  private selectPointerActive = false;
  private selectPointerId = -1;
  private selectDownX = 0;
  private selectDownY = 0;
  private selectLastX = 0;
  private selectDidDrag = false;
  private selectDragHitSelected = false;

  // Shot-based 48s single-player intro & 31s multiplayer pool intro players
  private introPlayer: CinematicPlayer<IntroCinematicContext>;
  private mpIntroPlayer: CinematicPlayer<IntroCinematicContext>;
  private introContext: IntroCinematicContext;

  // Active character selection (appliedCatId tracks what Level 1 & 2 currently hold)
  private selectedCatId: CatModelId;
  private appliedCatId: CatModelId;
  private playerName: string;
  private allyCatId: CatModelId;
  private allyName: string;

  // Gameplay actors (Level 2)
  private playerRig: CharacterRig;
  private fpHandRig: FirstPersonHandRig;
  private playerCastsShadow = true;
  private playerHiddenInFp = false;
  private ally: AllyAgent;
  private enemies: EnemyAgent[] = [];
  private remotePlayers!: RemotePlayerManager;
  private monsterView!: MonsterView;

  // Online multiplayer session state (El Otro Lado)
  private mpClient: MultiplayerClient | null = null;
  private mpUnsubEvents: (() => void) | null = null;
  private mpOnReturnToLobby: (() => void) | null = null;
  private voiceChat!: VoiceChatManager;
  private voiceUi: VoiceUiSnapshot = {
    micActive: false,
    transmitting: false,
    canTransmit: false,
    speakingLocal: false,
    speakingIds: [],
    mutedIds: [],
    failedNames: [],
    error: null,
    notice: null,
    nivelVoz: 0,
    vozCalibrada: false,
  };
  private voicePttKeyHeld = false;
  private voicePttTouchHeld = false;
  private windowFocused = typeof document !== 'undefined' ? document.hasFocus() : true;
  private chatInputFocused = false;
  private voiceUiListener: ((snap: VoiceUiSnapshot) => void) | null = null;
  private isMultiplayer = false;
  private mpLoadSeq = 0;
  private mpLoadingActive = false;
  private soloLoadingActive = false;
  private otherSideLoadPromise: Promise<boolean> | null = null;
  private mpSendAccum = 0;
  private mpRemainingSec = 0;
  private mpLastMoveMag = 0;
  private mpLastSprinting = false;
  private mpNearPhonePost = false;
  private mpFlashlightLockTimer = 0;
  private mpRespawnFadeTimer = 0;
  private mpBlackoutCreakDelays: number[] = [];
  private localCarriedPieceId: PieceId | null = null;
  private localCarriedPieceNode: THREE.Object3D | null = null;
  private pendingMeow = false;
  private meowCooldown = 0;

  // Multiplayer synchronized intro state
  private mpIntroActive = false;
  private mpIntroIsPoolPhase = false;
  private mpIntroStartedAt = 0;
  private mpIntroDurationSec = MP_INTRO_DURATION_SEC;
  private mpIntroRole: PlayerRole | null = null;
  private mpIntroCastConfig: IntroCastConfig | null = null;
  private mpIntroLocalSpawn: { x: number; y: number; z: number; yaw: number } = {
    x: INICIO.x,
    y: INICIO.y,
    z: INICIO.z,
    yaw: INICIO.yaw,
  };
  private mpIntroRescuerSpeakerName = 'Rescatador';
  private mpIntroWakeEntered = false;
  private mpIntroWakeCueFlags = new Set<string>();
  private mpIntroCapturedBootSec: number | null = null;
  private mpIntroHudThrottle = 0;
  private readonly _mpWakeCamPos = new THREE.Vector3();
  private readonly _mpWakeCamLook = new THREE.Vector3();
  private readonly _mpWakeGoalPos = new THREE.Vector3();
  private readonly _mpWakeGoalLook = new THREE.Vector3();
  private readonly _mpWakeGoalForward = new THREE.Vector3();
  private readonly _mpWakeFlashTip = new THREE.Vector3();
  private readonly _mpWakeFlashDir = new THREE.Vector3();

  // Multiplayer playable prologue state (Parts 1 & 2)
  private prologueShadersWarmed = false;
  private prologueWarmPromise: Promise<void> | null = null;
  private prologoActive = false;
  private prologoFadeTimer = 0;
  private prologoPlayerCollision: WorldCollision | null = null;
  private prologoCamCollision: WorldCollision | null = null;
  private prologoPlayerWorld: CollisionWorldAdapter | null = null;
  private prologoCamWorld: CollisionWorldAdapter | null = null;
  private prologoCasetaDoorSynced = false;
  private prologoWaterDrainedSynced = false;
  private prologoCurrentVaciado = 0;
  private prologoEstado: EstadoPrologo | null = null;
  private prologoInterpVaciado = 0;
  private prologoPortalLightIntensity = 0;
  private prologoActiveValve: 'a' | 'b' | null = null;
  private prologoInteractHoldKey = false;
  private prologoInteractHoldTouch = false;
  private prologoInteractTarget: {
    kind: 'llave' | 'puerta' | 'tablero' | 'valvula_a' | 'valvula_b';
    label: string;
  } | null = null;
  private prologoNearTv = false;
  private prologoLatestCapturedMsg: string | null = null;
  private prologoSinking = false;
  private prologoSinkTimer = 0;
  private prologoSinkStartX = 0;
  private prologoSinkStartY = 0;
  private prologoSinkStartZ = 0;
  private prologoCrossed = false;
  private prologoCicadaLastGain = -1;
  private readonly _prologueBulbWorldPos = new THREE.Vector3();
  private readonly _daySkyColor = new THREE.Color(0x74c0f0);
  private readonly _overcastSkyColor = new THREE.Color(0x5b6774);
  private readonly _dayFogColor = new THREE.Color(0xa8d7f5);
  private readonly _overcastFogColor = new THREE.Color(0x687584);
  private readonly _dayHemiSkyColor = new THREE.Color(0xb4dcf8);
  private readonly _overcastHemiSkyColor = new THREE.Color(0x98a6b5);
  private readonly _dayHemiGroundColor = new THREE.Color(0x4b6b3e);
  private readonly _overcastHemiGroundColor = new THREE.Color(0x3a434c);
  private readonly _daySunColor = new THREE.Color(0xffe9c2);
  private readonly _overcastSunColor = new THREE.Color(0xbac6d3);

  // Multiplayer Valdeluna (pueblo) zone state
  private townStage: TownStage | null = null;
  private townActive = false;
  private townEstado: EstadoPueblo | null = null;
  private townPortonCollisionOpened = false;
  private townReadySent = false;
  private townWaitingOthers = false;
  private townTransitioning = false;
  private townFadeInTimer = 0;
  private townTransitionTitle: string | null = null;
  private townTransitionLabel = '';
  private townTransitionProgress: number | null = null;
  private townLoadingError: string | null = null;
  private townPrefetchTriggered = false;
  private readonly townFog = new THREE.Fog(0x0a1426, 25, 95);
  private townLastZonaInicio: {
    zona: ZonaPartida;
    room: RoomSnapshot;
    spawns: Record<string, { x: number; y: number; z: number; yaw: number }>;
    playersState: Record<string, RemotePlayerSnapshot>;
    estado: EstadoPueblo;
    remainingSec: number;
    serverTime: number;
  } | null = null;

  // Laboratorio Meridiano. Usa los mismos campos de transicion del pueblo (town...): nunca estan activos los dos
  private labStage: LabStage | null = null;
  private labActive = false;
  private labEstado: EstadoLab | null = null;
  private labUltimoInicio: LabInicioPayload | null = null;
  private labCamara: string | null = null;
  private labCabina: LabCabina | null = null;
  /** La escena final: de vuelta en la casa, de dia */
  private regreso: RegresoCasa | null = null;
  private regresoSeq = 0;
  // Armas de juguete: pueblo y laboratorio
  private armasVista: ArmasVista | null = null;
  private armas: ArmasEstado = { sueltas: [], mia: null };
  private armaTocada = false;
  private armaMouse = false;
  private usandoArma = false;
  private sigSoplo = 0;
  private acecho: { texto: string; mio: boolean; hasta: number } | null = null;
  private readonly _armaMano = new THREE.Vector3();
  private readonly _armaDir = new THREE.Vector3();
  private labMonitorEn = 0;
  private labBocinaOida = '';
  /** Lo pone la interfaz: abrir el chat al levantar el telefono del escritorio */
  public onTelefonoLab: (() => void) | null = null;
  private labPanel: 'montacargas' | null = null;
  private labObjetivo: ObjetivoLab | null = null;
  private labSostiene: { modo: 'mantener' | 'bocina'; id: string; nota: number; desde: number } | null = null;
  private labToqueSostenido = false;
  /** Hora exacta en que se oprimio y se solto, sin depender de los cuadros por segundo */
  private labOprimioEn = 0;
  private labSoltoEn = 0;
  private labAviso: string | null = null;
  private labAvisoHasta = 0;
  /** 0 afuera, 1 adentro */
  private labDentro = 0;
  private readonly labFog = new THREE.Fog(0x0a1426, 25, 120);
  private readonly labColorFuera = new THREE.Color(0x0a1426);
  private readonly labColorDentro = new THREE.Color(0x04060b);

  // Runtime state
  private screen: GameScreen = 'title';
  private levelId: LevelId = 'level1_pool';
  private playerPos = new THREE.Vector3();
  private playerVelY = 0;
  private playerYaw = Math.PI; // Facing -Z (down the forest trail)
  private cameraYaw = 0;
  private cameraPitch = 0.24;
  private cameraCurrentPos = new THREE.Vector3(0, 4, 10);
  private cameraLookAtCurrent = new THREE.Vector3(0, 1.4, 0);
  private viewBlend = 0; // 0 = third_person, 1 = first_person (0.3 s smooth transition)

  private health: number = PLAYER_BALANCE.maxHealth;
  private readonly maxHealth = PLAYER_BALANCE.maxHealth;
  private stamina: number = PLAYER_BALANCE.maxStamina;
  private readonly maxStamina = PLAYER_BALANCE.maxStamina;
  private exhausted = false;
  private agitatedBreathTimer = 0;
  private postura: Postura = 'de_pie';
  private crouchWeight = 0;
  private proneWeight = 0;
  private lowCeilingSquish = 0; // 0..1; auto-driven in low-ceiling spaces like under beds
  private visualWallPullback = 0; // Smooth visual-only pullback for 4-legged cat near walls
  private postureBlockedCueCooldown = 0;
  private oculto = false;
  private hidingState: 'none' | 'entering' | 'hidden' = 'none';
  private activeHidingSpot: HidingSpotController | null = null;
  private readonly hidingGlideStartPos = new THREE.Vector3();
  private hidingGlideStartYaw = 0;
  private hidingGlideT = 0;
  private hidingExitHoldTimer = 0;
  private hidingCameraMode: 'none' | 'wardrobe' | 'under' = 'none';
  private showedHidingTip = false;
  private readonly mpHidingOccupancy = new Map<string, string>(); // spotId -> playerId
  private battery: number = FLASHLIGHT_BALANCE.maxBattery;
  private readonly maxBattery = FLASHLIGHT_BALANCE.maxBattery;
  private flashlightOn = true;
  private flashlightFocused = false;
  private currentAimTwistYaw = 0;
  private currentAimPitch = 0.24;
  private hasBat = false;
  private batSwingTimer = 0;
  private batHitEvaluated = false;
  private batCooldown = 0;
  private readonly batMaxCooldown = BAT_BALANCE.cooldown;
  private readonly batSwingForward = new THREE.Vector3(0, 0, -1);
  private playerAnimPhase = 0;
  private lastFootstepStep = 0;
  private enemyAudioTimers = new Map<string, number>();
  private damageFlash = 0;
  private damageShakeTimer = 0;
  private cameraShakeEnabled = true;
  private cameraObstacleFactor = 1.0;
  private playerNearOpacity = 1.0;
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
  private cinematicFade = 0;
  private introDaylightActive = false;
  private introAssetsShadersWarmed = false;
  private introAssetsWarmPromise: Promise<void> | null = null;
  private storyStartSeq = 0;
  private isTouchDevice: boolean;
  private reducedMotion = false;
  private reducedMotionQuery: MediaQueryList | null = null;
  private readonly _forestBaseSky = new THREE.Color(0x050912);
  private readonly _forestBaseFog = new THREE.Color(0x060d18);
  private readonly _lightningRedSky = new THREE.Color(0x3a0c14);
  private readonly _lightningRedFog = new THREE.Color(0x4a1019);
  private readonly _camPivot = new THREE.Vector3();
  private readonly _camForwardDir = new THREE.Vector3();
  private readonly _toInteractTarget = new THREE.Vector3();
  private readonly _enemyTrailScratch: ActiveEnemyTrailInput[] = [];

  // Input buffers
  private keys = new Set<string>();
  private virtualMoveX = 0;
  private virtualMoveY = 0;
  private virtualSprintHeld = false;
  // Salto: un brinco corto. Los pies de la fisica siguen en el piso, asi que no sirve para trepar ni atravesar nada
  private jumpY = 0;
  private jumpVel = 0;
  private pendingJump = false;
  private virtualFocusHeld = false;
  private mouseFocusHeld = false;
  private pendingLookX = 0;
  private pendingLookY = 0;
  private pendingAttack = false;
  private pendingDistract = false;
  private pendingFlashlightToggle = false;
  private pendingCrouchToggle = false;
  private pendingProneToggle = false;
  private pendingViewToggle = false;
  private pendingInteract = false;
  private activeInteractPrompt: string | null = null;
  private activeInteractTarget:
    | { kind: 'door'; doorIndex: number }
    | { kind: 'hiding'; spotIndex: number }
    | { kind: 'exit_hiding' }
    | { kind: 'ladder'; goUp: boolean }
    | { kind: 'puzzle'; payload: PuzzleActionPayload }
    | { kind: 'torn_map_box'; zona: Zona }
    | { kind: 'torn_map_stash_open' }
    | { kind: 'torn_map_stash_battery' }
    | { kind: 'pueblo'; accion: AccionPueblo; key: string }
    | null = null;
  private tornMapOpenZona: Zona | null = null;
  private tornMapMelodiaFlashIndex: number | null = null;
  private tornMapMelodiaFlashNonce = 0;
  private tornMapMelodiaPlaying = false;
  private tornMapErrorNonce = 0;
  private tornMapMelodiaTimers: number[] = [];
  private holdingMap = false;
  private townMapOpen = false;
  private townMapHudSyncAccum = 0;
  private localCarriedFuseNode: THREE.Object3D | null = null;
  private lastTownActionKey = '';
  private lastTownActionAtMs = 0;
  private localHoldingMapNode: THREE.Object3D | null = null;
  private localHoldingWalkieNode: THREE.Object3D | null = null;
  private walkieSignalTimer = 0;
  private readonly tornMapTexManager = new TornMapTextureManager();
  private lastMapMarkNoticeAt = 0;
  private showDebugStats = false;
  private liveFps = 60;
  private liveFpsAccum = 0;
  private liveFpsFrames = 0;
  private notifiedOtherSidePortal = false;
  private readonly _allyAvoidBoxes: THREE.Box3[] = [];
  private readonly _playerHeadWorld = new THREE.Vector3();
  private isMouseDragging = false;
  private pendingPointerLockDrag = false;
  private pointerLockFailed = false;
  private wasPointerLocked = false;
  private suppressPointerLockPause = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Loop & lifecycle
  private settings: GameSettings;
  private activeQuality: QualityLevel;
  private activeSceneTarget: LevelId | 'character_select' | 'title' | null = null;
  private resScaleIndex = 0;
  private lastScaleChangeAtSec = -999;
  private lastResActionWasUp = false;
  private resUpscaleBlockedUntilSec = 0;
  private sceneSettledAtSec = 0;
  private wasMapLoading = false;
  private fpsSampleTime = 0;
  private fpsSampleFrames = 0;
  private lowFpsSeconds = 0;
  private highFpsSeconds = 0;
  private tierLowFpsSeconds = 0;
  private readonly _monsterNearestBuf: MonsterSnapshot[] = [];
  private readonly _monsterDistBuf: number[] = [];
  private disposed = false;
  private isWarmingShaders = false;
  private readonly bootPerfMs = performance.now();
  private level2ForestWarmedUp = false;
  private otherSideWarmedUp = false;
  private controlRoomWarmedUp = false;
  private poolGpuReleaseTimer: number | null = null;
  private mpMetrics5sTimer: number | null = null;
  private titleReadyLogged = false;
  private pendingWakeMetricLog = false;
  private readonly matchMomentsLogged = new Set<string>();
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
  private readonly _fpPos = new THREE.Vector3();
  private readonly _fpLook = new THREE.Vector3();
  private readonly _fpForward = new THREE.Vector3();
  private readonly _fpScreenTarget = new THREE.Vector3();
  private readonly _camBlendedPos = new THREE.Vector3();
  private readonly _camBlendedLook = new THREE.Vector3();
  private readonly _lightOrigin = new THREE.Vector3();
  private readonly _lightDir = new THREE.Vector3();
  private readonly _toEnemy = new THREE.Vector3();
  private readonly _knockDir = new THREE.Vector3();
  private readonly _selectTipWorld = new THREE.Vector3();
  private readonly _selectBeamTarget = new THREE.Vector3();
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

    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = this.reducedMotionQuery.matches;
    }

    const saved = loadProgress();
    this.settings = loadSettings(this.isSoftwareGl, this.isTouchDevice);
    this.activeQuality = this.isSoftwareGl ? 'low' : this.settings.quality;
    this.sceneSettledAtSec = performance.now() / 1000 + ADAPTIVE_RES.sceneSettleSeconds;
    this.cameraShakeEnabled = this.settings.cameraShake;
    this.selectedCatId = saved.selectedCat;
    this.appliedCatId = saved.selectedCat;
    this.playerName = getCatProfile(this.selectedCatId).name;
    this.allyCatId = getAllyCatId(this.selectedCatId);
    this.allyName = getCatProfile(this.allyCatId).name;

    this.audio = new RetroSynthAudio(
      saved.muted,
      this.settings.musicVolume,
      this.settings.sfxVolume,
      this.settings.voiceVolume,
    );
    this.audio.escucharGestos(true);

    this.voiceChat = new VoiceChatManager({
      audio: this.audio,
      sendSignal: (toId, datos) => {
        this.mpClient?.sendVozSenal(toId, datos);
      },
      sendMicState: (activa) => {
        this.mpClient?.sendVozEstado(activa);
      },
      sendRuido: (nivel) => {
        this.mpClient?.sendVozRuido(nivel);
      },
      onUiChange: (snap) => {
        this.voiceUi = snap;
        this.voiceUiListener?.(snap);
        this.remotePlayers?.setSpeakingIds(snap.speakingIds);
        this.emitHud();
      },
    });

    // 1. Renderer setup with modern PBR pipeline & software-WebGL guard
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    const initW = container.clientWidth || window.innerWidth;
    const initH = container.clientHeight || window.innerHeight;
    const initPreset = getQualityPreset(this.activeQuality, this.isTouchDevice);
    const initPr = computeEffectivePixelRatio(
      initW,
      initH,
      typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
      initPreset,
      RESOLUTION_SCALE_STEPS[this.resScaleIndex],
      this.isSoftwareGl,
    );
    this.renderer.setPixelRatio(initPr);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(initW, initH, false);

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    // 2. Scene, Camera, RoomEnvironment IBL
    this.scene = new THREE.Scene();
    this.scene.background = this.sceneBgColor;
    this.scene.fog = this.sceneFog;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.24;
    pmrem.dispose();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(62, width / Math.max(1, height), 0.1, 140);

    // 2b. MSAA Post-Processing Composer (never created on software WebGL)
    if (!this.isSoftwareGl) {
      this.postProcess = new HorrorPostProcess(
        this.renderer,
        this.scene,
        this.camera,
        width,
        height,
        this.renderer.getPixelRatio(),
        4,
      );
    }

    // 3. Procedural textures
    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());

    // 4. Atmospheric 3-point horror lighting rig (cool hemisphere + pale moonlight key)
    this.hemiLight = new THREE.HemisphereLight(0x1e3a5f, 0x070a12, 0.65);
    this.scene.add(this.hemiLight);

    this.moonLight = new THREE.DirectionalLight(0x8bb8e8, 0.9);
    this.moonLight.position.set(16, 26, 12);
    this.moonLight.castShadow = !this.isSoftwareGl;
    const initMoonShadowSize = initPreset.moonShadowSize;
    this.moonLight.shadow.mapSize.set(initMoonShadowSize, initMoonShadowSize);
    this.moonLight.shadow.camera.near = 1;
    this.moonLight.shadow.camera.far = 95;
    const d = 28;
    this.moonLight.shadow.camera.left = -d;
    this.moonLight.shadow.camera.right = d;
    this.moonLight.shadow.camera.top = d;
    this.moonLight.shadow.camera.bottom = -d;
    this.moonLight.shadow.bias = -0.0004;
    this.moonLight.shadow.normalBias = 0.025;
    this.scene.add(this.moonLight);
    this.scene.add(this.moonLight.target);

    // 5. Build Level 1, Level 2, 3D Title Scene & Pool-Deck 3D Character Select Showcase
    this.level1Scene = new Level1PoolScene(
      this.textures,
      this.library,
      this.selectedCatId,
    );
    this.prologueStage = new PrologueStage();
    this.level1Scene.group.add(this.prologueStage.group);
    this.level2Scene = new Level2ForestScene(this.textures);
    this.titleScene = new TitleScene(
      this.library,
      this.textures.contactShadow,
      this.selectedCatId,
      this.isSoftwareGl,
    );
    this.buildCharacterSelectScene();
    this.scene.add(this.level1Scene.group);
    this.scene.add(this.level2Scene.group);
    this.scene.add(this.gameplayActorsGroup);
    this.scene.add(this.titleScene.group);
    this.scene.add(this.characterSelectGroup);

    // 6. Player character (chosen cat) + First-Person cat paw viewmodel + Flashlight Spotlight
    this.playerRig = this.library.createCatRig(this.selectedCatId, this.textures.contactShadow, {
      withBat: true,
      showFlashlight: true,
      castShadow: false,
    });
    this.playerCastsShadow = false;
    this.gameplayActorsGroup.add(this.playerRig.root);

    this.fpHandRig = this.library.createFirstPersonHandRig(this.selectedCatId);
    this.fpHandRig.root.visible = false;
    this.gameplayActorsGroup.add(this.fpHandRig.root);

    this.flashlight = new THREE.SpotLight(0xdbeafe, 24, 34, Math.PI / 5.4, 0.52, 1.35);
    this.flashlight.castShadow = !this.isSoftwareGl;
    this.flashlight.shadow.mapSize.set(512, 512);
    this.flashlight.shadow.bias = -0.0004;
    this.flashlightTarget = new THREE.Object3D();
    this.gameplayActorsGroup.add(this.flashlight, this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    // Apply initial graphics quality tier (pixelRatio, MSAA/bloom post-processing, shadows, particle density)
    this.applyQualityTier(this.settings.quality);

    // Subtle volumetric cone mesh extending from flashlightTip (+Z forward for Mesh.lookAt)
    const coneGeo = new THREE.ConeGeometry(2.3, 14, 18, 1, true);
    coneGeo.translate(0, -7, 0);
    coneGeo.rotateX(-Math.PI / 2);
    const coneMat = createVolumetricBeamMaterial({
      color: 0xbae6fd,
      opacity: 0.13,
      waterClip: false,
    });
    this.flashlightBeamCone = new THREE.Mesh(coneGeo, coneMat);
    this.gameplayActorsGroup.add(this.flashlightBeamCone);

    // 7. Feline AI companion & 3D GLB Enemies
    this.ally = new AllyAgent(
      this.library,
      this.textures.contactShadow,
      this.gameplayActorsGroup,
      this.allyCatId,
      this.allyName,
      this.playerName,
    );
    this.enemies = this.level2Scene.enemySpawns.map((spawn) => {
      const agent = new EnemyAgent(
        spawn,
        this.library,
        this.textures.contactShadow,
        this.level2Scene.world,
      );
      this.level2Scene.group.add(agent.rig.root);
      return agent;
    });

    this.remotePlayers = new RemotePlayerManager(
      this.library,
      this.textures.contactShadow,
      this.isSoftwareGl,
      this.activeQuality,
    );
    this.gameplayActorsGroup.add(this.remotePlayers.group);
    this.monsterView = new MonsterView(this.activeQuality, this.isSoftwareGl);

    // 8. Shot-based 42s intro & lair rescue player
    this.introContext = {
      camera: this.camera,
      audio: this.audio,
      level1: this.level1Scene,
      level2: this.level2Scene,
      getPlayerRig: () => this.playerRig,
      ally: this.ally,
      flashlight: this.flashlight,
      flashlightTarget: this.flashlightTarget,
      flashlightBeamCone: this.flashlightBeamCone,
      playerStart: this.level2Scene.playerStart,
      getPlayerName: () => this.playerName,
      getAllyName: () => this.allyName,
      getIntroCastConfig: () =>
        this.mpIntroActive && this.mpIntroCastConfig
          ? this.mpIntroCastConfig
          : buildSinglePlayerIntroCast(this.selectedCatId),
      isReducedMotion: () => this.reducedMotion,
      setSceneMode: (mode) => this.setIntroSceneMode(mode),
      computeGameplayChaseCamera: (outPos, outLook) =>
        this.computeChaseCamera(
          this.level2Scene.playerStart,
          0,
          0.24,
          this.playerRig.height,
          0,
          0,
          false,
          outPos,
          outLook,
        ),
      setFade: (alpha) => {
        this.cinematicFade = THREE.MathUtils.clamp(alpha, 0, 1);
      },
      setDanger: (level) => {
        this.dangerLevel = THREE.MathUtils.clamp(level, 0, 1);
      },
    };
    this.introPlayer = new CinematicPlayer(createIntroShots());
    this.mpIntroPlayer = new CinematicPlayer(createMultiplayerPoolIntroShots());

    // Show 3D cover scene (diving board cat + demon water reflection) on launch
    this.restoreLevel2FromProgress(saved.checkpointId, saved.hasBat);
    this.setActiveSceneVisibility('title');
    this.titleScene.update(
      0.016,
      this.level1Scene,
      this.camera,
      this.audio,
      width,
      height,
      this.reducedMotion,
    );

    this.bindEvents();
    this.emitHud();

    this.lastTimestamp = performance.now();
    this.scheduleNextFrame();
  }

  /**
   * Compiles the active scene matching the real draw target: when post-processing is active,
   * activates HorrorPostProcess's scene render target synchronously for compileAsync and
   * immediately restores the previous render target before awaiting completion.
   */
  private compilarEscena(): Promise<void> {
    const compileNow = (): Promise<void> => {
      if (typeof this.renderer.compileAsync === 'function') {
        return this.renderer.compileAsync(this.scene, this.camera).then(() => undefined);
      }
      this.renderer.compile(this.scene, this.camera);
      return Promise.resolve();
    };
    if (this.postProcess?.isEnabled()) {
      return this.postProcess.withSceneRenderTarget(compileNow);
    }
    return compileNow();
  }

  private esperarCuadro(): Promise<void> {
    if (document.hidden) {
      return new Promise<void>((resolve) => {
        window.setTimeout(resolve, 0);
      });
    }
    return new Promise<void>((resolve) => {
      let settled = false;
      let rafId: number | null = null;
      let timerId: number | null = null;
      const done = () => {
        if (settled) return;
        settled = true;
        if (rafId !== null) window.cancelAnimationFrame(rafId);
        if (timerId !== null) window.clearTimeout(timerId);
        resolve();
      };
      rafId = window.requestAnimationFrame(done);
      timerId = window.setTimeout(done, 120);
    });
  }

  private logGpuMetrics(momento: string, dedupeKey?: string): void {
    if (dedupeKey) {
      if (this.matchMomentsLogged.has(dedupeKey)) return;
      this.matchMomentsLogged.add(dedupeKey);
    }
    const elapsedSec = ((performance.now() - this.bootPerfMs) / 1000).toFixed(2);
    const { geometries, textures } = this.renderer.info.memory;
    const programs = this.renderer.info.programs?.length ?? 0;
    console.info(
      `[Umbral84][GPU] ${momento} | t=${elapsedSec}s | geo=${geometries} | tex=${textures} | prog=${programs}`,
    );
  }

  private cancelPoolGpuRelease(): void {
    if (this.poolGpuReleaseTimer !== null) {
      window.clearTimeout(this.poolGpuReleaseTimer);
      this.poolGpuReleaseTimer = null;
    }
  }

  private cancelMatch5sMetricLog(): void {
    if (this.mpMetrics5sTimer !== null) {
      window.clearTimeout(this.mpMetrics5sTimer);
      this.mpMetrics5sTimer = null;
    }
  }

  private scheduleMatch5sMetricLog(): void {
    this.cancelMatch5sMetricLog();
    this.mpMetrics5sTimer = window.setTimeout(() => {
      this.mpMetrics5sTimer = null;
      if (this.disposed || !this.isMultiplayer || this.screen !== 'playing') return;
      this.logGpuMetrics('5 s después de iniciar la partida', 'partida_5s');
    }, 5000);
  }

  private collectObjectGpuRefs(
    root: THREE.Object3D | null | undefined,
    out: Set<THREE.BufferGeometry | THREE.Texture>,
  ): void {
    if (!root) return;
    const addMaterialTextures = (mat: THREE.Material | null | undefined) => {
      if (!mat) return;
      for (const value of Object.values(mat as unknown as Record<string, unknown>)) {
        if (value instanceof THREE.Texture) {
          out.add(value);
        }
      }
      const uniforms = (mat as THREE.ShaderMaterial).uniforms;
      if (uniforms && typeof uniforms === 'object') {
        for (const u of Object.values(uniforms)) {
          if (u && typeof u === 'object' && (u as { value?: unknown }).value instanceof THREE.Texture) {
            out.add((u as { value: THREE.Texture }).value);
          }
        }
      }
    };

    root.traverse((obj) => {
      const geo = (obj as THREE.Mesh).geometry;
      if (geo instanceof THREE.BufferGeometry) {
        out.add(geo);
      }
      const rawMat = (obj as THREE.Mesh).material;
      if (Array.isArray(rawMat)) {
        for (const m of rawMat) addMaterialTextures(m);
      } else if (rawMat) {
        addMaterialTextures(rawMat);
      }
    });
  }

  /**
   * Releases GPU buffers and textures under `raiz` without duplicates, skipping anything
   * referenced in `excluidos`. Never disposes materials or removes objects/references so
   * Three.js automatically re-uploads geometry/textures on the next draw.
   */
  private liberarGpu(
    raiz: THREE.Object3D,
    excluidos: Set<THREE.BufferGeometry | THREE.Texture>,
    vistos: Set<THREE.BufferGeometry | THREE.Texture> = new Set(),
  ): void {
    const releaseMaterialTextures = (mat: THREE.Material | null | undefined) => {
      if (!mat) return;
      const disposeTex = (val: unknown) => {
        if (!(val instanceof THREE.Texture)) return;
        if ((val as unknown as { isRenderTargetTexture?: boolean }).isRenderTargetTexture) return;
        if (excluidos.has(val) || vistos.has(val)) return;
        vistos.add(val);
        val.dispose();
        // Guarantee Three.js re-uploads on next draw even if version was 0
        if (val.image != null && val.version === 0) {
          val.needsUpdate = true;
        }
      };

      for (const value of Object.values(mat as unknown as Record<string, unknown>)) {
        disposeTex(value);
      }
      const uniforms = (mat as THREE.ShaderMaterial).uniforms;
      if (uniforms && typeof uniforms === 'object') {
        for (const u of Object.values(uniforms)) {
          if (u && typeof u === 'object') {
            disposeTex((u as { value?: unknown }).value);
          }
        }
      }
    };

    raiz.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.geometry && !excluidos.has(obj.geometry) && !vistos.has(obj.geometry)) {
        vistos.add(obj.geometry);
        obj.geometry.dispose();
      }
      const rawMat = obj.material;
      if (Array.isArray(rawMat)) {
        for (const m of rawMat) releaseMaterialTextures(m);
      } else if (rawMat) {
        releaseMaterialTextures(rawMat);
      }
    });
  }

  private releasePoolGpuResources(): void {
    if (this.disposed || this.isWarmingShaders) return;
    if (!this.isMultiplayer || this.screen !== 'playing') return;
    if (
      this.level1Scene.group.visible ||
      this.prologueStage.group.visible ||
      this.titleScene.group.visible
    ) {
      return;
    }

    const excluidos = new Set<THREE.BufferGeometry | THREE.Texture>();
    // Shared procedural textures and scene environment
    excluidos.add(this.textures.forestGround);
    excluidos.add(this.textures.poolTiles);
    excluidos.add(this.textures.concreteDeck);
    excluidos.add(this.textures.bark);
    excluidos.add(this.textures.sporeParticle);
    excluidos.add(this.textures.contactShadow);
    excluidos.add(this.textures.softHalo);
    if (this.scene.environment instanceof THREE.Texture) {
      excluidos.add(this.scene.environment);
    }

    // Cats (by reference)
    this.collectObjectGpuRefs(this.playerRig.root, excluidos);
    this.collectObjectGpuRefs(this.ally.rig.root, excluidos);
    this.collectObjectGpuRefs(this.fpHandRig.root, excluidos);
    this.collectObjectGpuRefs(this.remotePlayers.group, excluidos);
    this.collectObjectGpuRefs(this.characterSelectGroup, excluidos);
    this.collectObjectGpuRefs(this.level1Scene.introActorsGroup, excluidos);
    for (const catRoot of this.titleScene.getCatRoots()) {
      this.collectObjectGpuRefs(catRoot, excluidos);
    }

    // Everything used by El Otro Lado, Valdeluna, MonsterView, and the 3D control room
    this.collectObjectGpuRefs(this.level2OtherSide?.group, excluidos);
    this.collectObjectGpuRefs(this.townStage?.group, excluidos);
    this.collectObjectGpuRefs(this.labStage?.group, excluidos);
    this.collectObjectGpuRefs(this.controlRoom?.group, excluidos);
    this.collectObjectGpuRefs(this.monsterView.group, excluidos);
    for (const templateRoot of this.monsterView.getTemplateRoots()) {
      this.collectObjectGpuRefs(templateRoot, excluidos);
    }

    const vistos = new Set<THREE.BufferGeometry | THREE.Texture>();
    const targets: THREE.Object3D[] = [
      ...this.level1Scene.getPoolReleaseRoots(),
      this.titleScene.getDemonReflectionRoot(),
      this.prologueStage.group,
    ];
    for (const root of targets) {
      this.liberarGpu(root, excluidos, vistos);
    }
  }

  private releaseForestGpuForTown(): void {
    if (this.disposed) return;

    const excluidos = new Set<THREE.BufferGeometry | THREE.Texture>();
    excluidos.add(this.textures.forestGround);
    excluidos.add(this.textures.poolTiles);
    excluidos.add(this.textures.concreteDeck);
    excluidos.add(this.textures.bark);
    excluidos.add(this.textures.sporeParticle);
    excluidos.add(this.textures.contactShadow);
    excluidos.add(this.textures.softHalo);
    if (this.scene.environment instanceof THREE.Texture) {
      excluidos.add(this.scene.environment);
    }

    this.collectObjectGpuRefs(this.playerRig.root, excluidos);
    this.collectObjectGpuRefs(this.ally.rig.root, excluidos);
    this.collectObjectGpuRefs(this.fpHandRig.root, excluidos);
    this.collectObjectGpuRefs(this.remotePlayers.group, excluidos);
    this.collectObjectGpuRefs(this.characterSelectGroup, excluidos);
    this.collectObjectGpuRefs(this.level1Scene.introActorsGroup, excluidos);
    for (const catRoot of this.titleScene.getCatRoots()) {
      this.collectObjectGpuRefs(catRoot, excluidos);
    }
    this.collectObjectGpuRefs(this.townStage?.group, excluidos);
    this.collectObjectGpuRefs(this.labStage?.group, excluidos);
    this.collectObjectGpuRefs(this.controlRoom?.group, excluidos);
    this.collectObjectGpuRefs(this.monsterView.group, excluidos);
    for (const templateRoot of this.monsterView.getTemplateRoots()) {
      this.collectObjectGpuRefs(templateRoot, excluidos);
    }

    const vistos = new Set<THREE.BufferGeometry | THREE.Texture>();
    const targets: THREE.Object3D[] = [
      ...this.level1Scene.getPoolReleaseRoots(),
      this.titleScene.getDemonReflectionRoot(),
      this.prologueStage.group,
    ];
    if (this.level2OtherSide) {
      this.level2OtherSide.group.visible = false;
      targets.push(this.level2OtherSide.group);
    }
    for (const root of targets) {
      this.liberarGpu(root, excluidos, vistos);
    }
  }

  private triggerTownPrefetchIfNeeded(): void {
    if (this.townPrefetchTriggered || this.disposed) return;
    this.townPrefetchTriggered = true;
    prefetchTownBuffers();
  }

  private schedulePoolGpuRelease(delayMs = 2000): void {
    this.cancelPoolGpuRelease();
    this.poolGpuReleaseTimer = window.setTimeout(() => {
      this.poolGpuReleaseTimer = null;
      this.releasePoolGpuResources();
    }, delayMs);
  }

  private async awaitWithDeadline(promise: Promise<void>, deadlineMs: number): Promise<boolean> {
    const remaining = Math.max(0, deadlineMs - performance.now());
    if (remaining <= 0) return false;
    let timer: number | null = null;
    try {
      const completed = await Promise.race<boolean>([
        promise.then(
          () => true,
          () => false,
        ),
        new Promise<boolean>((resolve) => {
          timer = window.setTimeout(() => resolve(false), remaining);
        }),
      ]);
      return completed;
    } finally {
      if (timer !== null) {
        window.clearTimeout(timer);
      }
    }
  }

  private async warmUpLevel2ForestShaders(): Promise<void> {
    if (this.disposed || this.isSoftwareGl || this.level2ForestWarmedUp || this.isWarmingShaders) {
      return;
    }

    const savedL1Vis = this.level1Scene.group.visible;
    const savedL2Vis = this.level2Scene.group.visible;
    const savedOtherVis = this.level2OtherSide?.group.visible ?? false;
    const savedControlVis = this.controlRoom?.group.visible ?? false;
    const savedPrologueVis = this.prologueStage.group.visible;
    const savedActorsVis = this.gameplayActorsGroup.visible;
    const savedSelectVis = this.characterSelectGroup.visible;
    const savedTitleVis = this.titleScene.group.visible;
    const savedRemoteVis = this.remotePlayers.group.visible;
    const savedEnemyVis = this.enemies.map((e) => e.rig.root.visible);
    const savedBg = this.sceneBgColor.clone();
    const savedFogColor = this.sceneFog.color.clone();
    const savedFogDensity = this.sceneFog.density;
    const savedEnvInt = this.scene.environmentIntensity;
    const savedHemiColor = this.hemiLight.color.clone();
    const savedHemiGround = this.hemiLight.groundColor.clone();
    const savedHemiInt = this.hemiLight.intensity;
    const savedMoonColor = this.moonLight.color.clone();
    const savedMoonInt = this.moonLight.intensity;
    const savedMoonPos = this.moonLight.position.clone();
    const savedMoonTarget = this.moonLight.target.position.clone();
    const savedFlashInt = this.flashlight.intensity;
    const savedBeamVis = this.flashlightBeamCone.visible;
    const savedCamPos = this.camera.position.clone();
    const savedCamQuat = this.camera.quaternion.clone();
    const savedCamFov = this.camera.fov;
    const savedCamNear = this.camera.near;
    const savedLevelId = this.levelId;
    const savedSceneTarget = this.activeSceneTarget;

    this.isWarmingShaders = true;
    try {
      this.setActiveSceneVisibility('level2_forest');
      this.level2Scene.setLairRootsState(true, 0, 1);
      for (const enemy of this.enemies) {
        enemy.rig.root.visible = true;
      }
      this.flashlight.intensity = 24;
      this.flashlightBeamCone.visible = true;
      this.camera.position.copy(this.cameraCurrentPos);
      this.camera.lookAt(this.cameraLookAtCurrent);
      await this.compilarEscena();
      if (!this.disposed) {
        this.level2ForestWarmedUp = true;
      }
    } catch {
      // Non-fatal fallback
    } finally {
      this.level2Scene.setLairRootsState(false, 0, 0);
      this.enemies.forEach((e, i) => {
        e.rig.root.visible = savedEnemyVis[i] ?? false;
      });
      this.level1Scene.group.visible = savedL1Vis;
      this.level2Scene.group.visible = savedL2Vis;
      if (this.level2OtherSide) this.level2OtherSide.group.visible = savedOtherVis;
      if (this.controlRoom) this.controlRoom.group.visible = savedControlVis;
      this.prologueStage.setVisible(savedPrologueVis);
      this.gameplayActorsGroup.visible = savedActorsVis;
      this.characterSelectGroup.visible = savedSelectVis;
      this.titleScene.group.visible = savedTitleVis;
      this.remotePlayers.group.visible = savedRemoteVis;
      this.sceneBgColor.copy(savedBg);
      this.sceneFog.color.copy(savedFogColor);
      this.sceneFog.density = savedFogDensity;
      this.scene.environmentIntensity = savedEnvInt;
      this.hemiLight.color.copy(savedHemiColor);
      this.hemiLight.groundColor.copy(savedHemiGround);
      this.hemiLight.intensity = savedHemiInt;
      this.moonLight.color.copy(savedMoonColor);
      this.moonLight.intensity = savedMoonInt;
      this.moonLight.position.copy(savedMoonPos);
      this.moonLight.target.position.copy(savedMoonTarget);
      this.moonLight.target.updateMatrixWorld();
      this.flashlight.intensity = savedFlashInt;
      this.flashlightBeamCone.visible = savedBeamVis;
      this.camera.fov = savedCamFov;
      this.camera.near = savedCamNear;
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(savedCamPos);
      this.camera.quaternion.copy(savedCamQuat);
      this.levelId = savedLevelId;
      this.activeSceneTarget = savedSceneTarget;
      this.isWarmingShaders = false;
    }
  }

  private async warmUpOtherSideForMatch(seq: number): Promise<void> {
    if (
      this.disposed ||
      this.isSoftwareGl ||
      this.otherSideWarmedUp ||
      !this.level2OtherSide?.isLoaded ||
      this.isWarmingShaders
    ) {
      return;
    }

    const deadline = performance.now() + 6000;
    const isAborted = () => this.disposed || seq !== this.mpLoadSeq;

    const savedL1Vis = this.level1Scene.group.visible;
    const savedL2Vis = this.level2Scene.group.visible;
    const savedOtherVis = this.level2OtherSide.group.visible;
    const savedControlVis = this.controlRoom?.group.visible ?? false;
    const savedPrologueVis = this.prologueStage.group.visible;
    const savedActorsVis = this.gameplayActorsGroup.visible;
    const savedSelectVis = this.characterSelectGroup.visible;
    const savedTitleVis = this.titleScene.group.visible;
    const savedRemoteVis = this.remotePlayers.group.visible;
    const savedMonsterVis = this.monsterView.group.visible;
    const savedPlayerVis = this.playerRig.root.visible;
    const savedPlayerPos = this.playerRig.root.position.clone();
    const savedPlayerRot = this.playerRig.root.rotation.clone();
    const savedAllyVis = this.ally.rig.root.visible;
    const savedFpHandVis = this.fpHandRig.root.visible;
    const savedFlashPivotVis = this.playerRig.flashlightPivot?.visible ?? true;
    const savedBg = this.sceneBgColor.clone();
    const savedFogColor = this.sceneFog.color.clone();
    const savedFogDensity = this.sceneFog.density;
    const savedEnvInt = this.scene.environmentIntensity;
    const savedHemiColor = this.hemiLight.color.clone();
    const savedHemiGround = this.hemiLight.groundColor.clone();
    const savedHemiInt = this.hemiLight.intensity;
    const savedMoonColor = this.moonLight.color.clone();
    const savedMoonInt = this.moonLight.intensity;
    const savedMoonPos = this.moonLight.position.clone();
    const savedMoonTarget = this.moonLight.target.position.clone();
    const savedMoonShadowAuto = this.moonLight.shadow.autoUpdate;
    const savedFlashInt = this.flashlight.intensity;
    const savedFlashAngle = this.flashlight.angle;
    const savedFlashPenumbra = this.flashlight.penumbra;
    const savedFlashDist = this.flashlight.distance;
    const savedFlashPos = this.flashlight.position.clone();
    const savedFlashTarget = this.flashlight.target.position.clone();
    const savedFlashShadowAuto = this.flashlight.shadow.autoUpdate;
    const savedBeamVis = this.flashlightBeamCone.visible;
    const savedBeamPos = this.flashlightBeamCone.position.clone();
    const savedBeamQuat = this.flashlightBeamCone.quaternion.clone();
    const savedCamPos = this.camera.position.clone();
    const savedCamQuat = this.camera.quaternion.clone();
    const savedCamFov = this.camera.fov;
    const savedCamNear = this.camera.near;

    let cleanupShowcase: (() => void) | null = null;
    this.isWarmingShaders = true;
    try {
      // Show ONLY El Otro Lado + local cat + empty remote light pool + temporary monster showcase
      this.level1Scene.group.visible = false;
      this.level2Scene.group.visible = false;
      this.prologueStage.setVisible(false);
      if (this.controlRoom) this.controlRoom.group.visible = false;
      this.characterSelectGroup.visible = false;
      this.titleScene.group.visible = false;

      this.level2OtherSide.setQuality(this.activeQuality);
      this.remotePlayers.applyQuality(this.activeQuality);
      this.monsterView.applyQuality(this.activeQuality);
      this.level2OtherSide.group.visible = true;
      this.monsterView.group.visible = true;
      // Keep remotePlayers group visible (with 0 actors) so NUM_SPOT_LIGHTS matches the real match
      this.remotePlayers.group.visible = true;
      this.gameplayActorsGroup.visible = true;
      this.playerRig.root.visible = true;
      this.playerRig.root.position.set(INICIO.x, INICIO.y, INICIO.z);
      this.playerRig.root.rotation.set(0, INICIO.yaw, 0);
      if (this.playerRig.flashlightPivot) {
        this.playerRig.flashlightPivot.visible = true;
      }
      this.ally.rig.root.visible = false;
      this.fpHandRig.root.visible = false;

      const mood = LEVEL_BLUEPRINTS.level2_other_side.environmentMood;
      this.sceneBgColor.setHex(mood.skyColor);
      this.sceneFog.color.setHex(mood.fogColor);
      this.sceneFog.density = mood.fogDensity;
      this.scene.environmentIntensity = 0.24;
      this.hemiLight.color.setHex(mood.hemiSkyColor);
      this.hemiLight.groundColor.setHex(mood.hemiGroundColor);
      this.hemiLight.intensity = 0.58;
      this.moonLight.color.setHex(mood.keyLightColor);
      this.moonLight.intensity = 0.85;
      this.moonLight.shadow.autoUpdate = true;
      this.flashlight.shadow.autoUpdate = true;
      this.flashlight.intensity = 22;
      this.flashlight.angle = Math.PI / 5.4;
      this.flashlight.penumbra = 0.52;
      this.flashlight.distance = 34;
      this.flashlightBeamCone.visible = true;

      this.camera.fov = CAMERA_BALANCE.thirdPersonFov;
      this.camera.near = CAMERA_BALANCE.thirdPersonNear;
      this.camera.clearViewOffset();
      this.camera.updateProjectionMatrix();

      cleanupShowcase = this.monsterView.showWarmupShowcase(
        new THREE.Vector3(INICIO.x, 0, INICIO.z - 10),
      );

      const viewpoints = [
        {
          pos: new THREE.Vector3(INICIO.x, Math.max(1.8, INICIO.y + 3.2), INICIO.z + 2.8),
          look: new THREE.Vector3(INICIO.x, 0.8, INICIO.z - 11),
        },
        {
          pos: new THREE.Vector3(0, 2.2, 13.5),
          look: new THREE.Vector3(0, 1.8, 0),
        },
        {
          pos: new THREE.Vector3(LAGO.x + 36, 3.2, LAGO.z + 16),
          look: new THREE.Vector3(LAGO.x + 8, -0.2, LAGO.z - 2),
        },
      ];

      this.camera.position.copy(viewpoints[0].pos);
      this.camera.lookAt(viewpoints[0].look);
      this.level2OtherSide.updateAtmosphere(0, this.elapsed, viewpoints[0].look, [], this.reducedMotion);

      if (!isAborted() && performance.now() < deadline) {
        await this.awaitWithDeadline(this.compilarEscena(), deadline);
      }

      for (const vp of viewpoints) {
        if (isAborted() || performance.now() >= deadline) break;
        this.level2OtherSide.updateAtmosphere(0, this.elapsed, vp.look, [], this.reducedMotion);
        this.camera.position.copy(vp.pos);
        this.camera.lookAt(vp.look);
        this.moonLight.position.set(vp.look.x + 14, vp.look.y + 24, vp.look.z + 10);
        this.moonLight.target.position.copy(vp.look);
        this.moonLight.target.updateMatrixWorld();
        this.moonLight.shadow.needsUpdate = true;

        this.flashlight.position.set(vp.pos.x, Math.max(0.8, vp.pos.y - 0.3), vp.pos.z);
        this.flashlight.target.position.copy(vp.look);
        this.flashlight.target.updateMatrixWorld();
        this.flashlight.shadow.needsUpdate = true;
        this.flashlightBeamCone.position.copy(this.flashlight.position);
        this.flashlightBeamCone.lookAt(vp.look);

        if (this.postProcess?.isEnabled()) {
          this.postProcess.render(0, 0.14, this.reducedMotion, false);
        } else {
          this.renderer.render(this.scene, this.camera);
        }
      }

      if (!isAborted()) {
        this.otherSideWarmedUp = true;
      }
    } catch {
      // Optional warmup: never block match entry
    } finally {
      cleanupShowcase?.();
      this.level2OtherSide.updateAtmosphere(
        0,
        this.elapsed,
        new THREE.Vector3(INICIO.x, INICIO.y, INICIO.z),
        [],
        this.reducedMotion,
      );
      this.level1Scene.group.visible = savedL1Vis;
      this.level2Scene.group.visible = savedL2Vis;
      this.level2OtherSide.group.visible = savedOtherVis;
      if (this.controlRoom) this.controlRoom.group.visible = savedControlVis;
      this.prologueStage.setVisible(savedPrologueVis);
      this.gameplayActorsGroup.visible = savedActorsVis;
      this.characterSelectGroup.visible = savedSelectVis;
      this.titleScene.group.visible = savedTitleVis;
      this.remotePlayers.group.visible = savedRemoteVis;
      this.monsterView.group.visible = savedMonsterVis;
      this.playerRig.root.visible = savedPlayerVis;
      this.playerRig.root.position.copy(savedPlayerPos);
      this.playerRig.root.rotation.copy(savedPlayerRot);
      this.ally.rig.root.visible = savedAllyVis;
      this.fpHandRig.root.visible = savedFpHandVis;
      if (this.playerRig.flashlightPivot) {
        this.playerRig.flashlightPivot.visible = savedFlashPivotVis;
      }
      this.sceneBgColor.copy(savedBg);
      this.sceneFog.color.copy(savedFogColor);
      this.sceneFog.density = savedFogDensity;
      this.scene.environmentIntensity = savedEnvInt;
      this.hemiLight.color.copy(savedHemiColor);
      this.hemiLight.groundColor.copy(savedHemiGround);
      this.hemiLight.intensity = savedHemiInt;
      this.moonLight.color.copy(savedMoonColor);
      this.moonLight.intensity = savedMoonInt;
      this.moonLight.position.copy(savedMoonPos);
      this.moonLight.target.position.copy(savedMoonTarget);
      this.moonLight.target.updateMatrixWorld();
      this.moonLight.shadow.autoUpdate = savedMoonShadowAuto;
      this.flashlight.intensity = savedFlashInt;
      this.flashlight.angle = savedFlashAngle;
      this.flashlight.penumbra = savedFlashPenumbra;
      this.flashlight.distance = savedFlashDist;
      this.flashlight.position.copy(savedFlashPos);
      this.flashlight.target.position.copy(savedFlashTarget);
      this.flashlight.target.updateMatrixWorld();
      this.flashlight.shadow.autoUpdate = savedFlashShadowAuto;
      this.flashlightBeamCone.visible = savedBeamVis;
      this.flashlightBeamCone.position.copy(savedBeamPos);
      this.flashlightBeamCone.quaternion.copy(savedBeamQuat);
      this.camera.fov = savedCamFov;
      this.camera.near = savedCamNear;
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(savedCamPos);
      this.camera.quaternion.copy(savedCamQuat);
      this.isWarmingShaders = false;
    }
  }

  private async warmUpControlRoomForMatch(seq: number): Promise<void> {
    if (
      this.disposed ||
      this.isSoftwareGl ||
      this.controlRoomWarmedUp ||
      !this.controlRoom?.isLoaded ||
      this.isWarmingShaders
    ) {
      return;
    }

    const deadline = performance.now() + 6000;
    const isAborted = () => this.disposed || seq !== this.mpLoadSeq;
    const room = this.controlRoom;

    const savedL1Vis = this.level1Scene.group.visible;
    const savedL2Vis = this.level2Scene.group.visible;
    const savedOtherVis = this.level2OtherSide?.group.visible ?? false;
    const savedControlVis = room.group.visible;
    const savedPrologueVis = this.prologueStage.group.visible;
    const savedActorsVis = this.gameplayActorsGroup.visible;
    const savedSelectVis = this.characterSelectGroup.visible;
    const savedTitleVis = this.titleScene.group.visible;
    const savedRemoteVis = this.remotePlayers.group.visible;
    const savedMonsterVis = this.monsterView.group.visible;
    const savedPlayerVis = this.playerRig.root.visible;
    const savedPlayerPos = this.playerRig.root.position.clone();
    const savedPlayerRot = this.playerRig.root.rotation.clone();
    const savedAllyVis = this.ally.rig.root.visible;
    const savedFpHandVis = this.fpHandRig.root.visible;
    const savedFlashPivotVis = this.playerRig.flashlightPivot?.visible ?? true;
    const savedBg = this.sceneBgColor.clone();
    const savedFogColor = this.sceneFog.color.clone();
    const savedFogDensity = this.sceneFog.density;
    const savedEnvInt = this.scene.environmentIntensity;
    const savedHemiInt = this.hemiLight.intensity;
    const savedMoonInt = this.moonLight.intensity;
    const savedMoonShadowAuto = this.moonLight.shadow.autoUpdate;
    const savedFlashInt = this.flashlight.intensity;
    const savedFlashShadowAuto = this.flashlight.shadow.autoUpdate;
    const savedBeamVis = this.flashlightBeamCone.visible;
    const savedCamPos = this.camera.position.clone();
    const savedCamQuat = this.camera.quaternion.clone();
    const savedCamFov = this.camera.fov;
    const savedCamNear = this.camera.near;

    this.isWarmingShaders = true;
    try {
      this.level1Scene.group.visible = false;
      this.level2Scene.group.visible = false;
      if (this.level2OtherSide) this.level2OtherSide.group.visible = false;
      this.prologueStage.setVisible(false);
      this.characterSelectGroup.visible = false;
      this.titleScene.group.visible = false;
      this.remotePlayers.group.visible = false;
      this.monsterView.group.visible = false;
      room.group.visible = true;

      this.gameplayActorsGroup.visible = true;
      this.playerRig.root.visible = true;
      this.ally.rig.root.visible = false;
      this.fpHandRig.root.visible = false;
      if (this.playerRig.flashlightPivot) {
        this.playerRig.flashlightPivot.visible = false;
      }

      const spawn = room.getSpawnPoint();
      this.playerRig.root.position.set(spawn.x, spawn.y, spawn.z);
      this.playerRig.root.rotation.set(0, spawn.yaw, 0);

      this.hemiLight.intensity = 0;
      this.moonLight.intensity = 0;
      this.moonLight.shadow.autoUpdate = false;
      this.flashlight.shadow.autoUpdate = false;
      this.flashlight.intensity = 0;
      this.flashlightBeamCone.visible = false;
      this.scene.environmentIntensity = 0.08;
      this.sceneBgColor.setHex(0x020504);
      this.sceneFog.color.setHex(0x020504);
      this.sceneFog.density = 0.012;

      this.camera.fov = CAMERA_BALANCE.thirdPersonFov;
      this.camera.near = CAMERA_BALANCE.thirdPersonNear;
      this.camera.clearViewOffset();
      this.camera.updateProjectionMatrix();
      this.camera.position.set(spawn.x, spawn.y + 1.55, spawn.z + 1.8);
      this.camera.lookAt(spawn.x, spawn.y + 1.15, spawn.z - 2.2);

      if (!isAborted() && performance.now() < deadline) {
        await this.awaitWithDeadline(this.compilarEscena(), deadline);
      }

      if (!isAborted() && performance.now() < deadline) {
        if (this.postProcess?.isEnabled()) {
          this.postProcess.render(0, 0, this.reducedMotion, false);
        } else {
          this.renderer.render(this.scene, this.camera);
        }
      }

      if (!isAborted()) {
        this.controlRoomWarmedUp = true;
      }
    } catch {
      // Optional warmup: never block match entry
    } finally {
      this.level1Scene.group.visible = savedL1Vis;
      this.level2Scene.group.visible = savedL2Vis;
      if (this.level2OtherSide) this.level2OtherSide.group.visible = savedOtherVis;
      room.group.visible = savedControlVis;
      this.prologueStage.setVisible(savedPrologueVis);
      this.gameplayActorsGroup.visible = savedActorsVis;
      this.characterSelectGroup.visible = savedSelectVis;
      this.titleScene.group.visible = savedTitleVis;
      this.remotePlayers.group.visible = savedRemoteVis;
      this.monsterView.group.visible = savedMonsterVis;
      this.playerRig.root.visible = savedPlayerVis;
      this.playerRig.root.position.copy(savedPlayerPos);
      this.playerRig.root.rotation.copy(savedPlayerRot);
      this.ally.rig.root.visible = savedAllyVis;
      this.fpHandRig.root.visible = savedFpHandVis;
      if (this.playerRig.flashlightPivot) {
        this.playerRig.flashlightPivot.visible = savedFlashPivotVis;
      }
      this.sceneBgColor.copy(savedBg);
      this.sceneFog.color.copy(savedFogColor);
      this.sceneFog.density = savedFogDensity;
      this.scene.environmentIntensity = savedEnvInt;
      this.hemiLight.intensity = savedHemiInt;
      this.moonLight.intensity = savedMoonInt;
      this.moonLight.shadow.autoUpdate = savedMoonShadowAuto;
      this.flashlight.intensity = savedFlashInt;
      this.flashlight.shadow.autoUpdate = savedFlashShadowAuto;
      this.flashlightBeamCone.visible = savedBeamVis;
      this.camera.fov = savedCamFov;
      this.camera.near = savedCamNear;
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(savedCamPos);
      this.camera.quaternion.copy(savedCamQuat);
      this.isWarmingShaders = false;
    }
  }

  /**
   * Pre-warms GPU shaders asynchronously during the loading screen for startup scenes
   * (portada, selección, intro base) matching the real render target so there are zero first-frame hitches.
   */
  public async warmUpShaders(): Promise<void> {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      if (!this.titleReadyLogged) {
        this.titleReadyLogged = true;
        this.logGpuMetrics('portada lista');
      }
      // Do not block the title screen waiting for casa_ruina, forest trees, or demonio
      this.startBackgroundIntroPreload();
      return;
    }

    this.isWarmingShaders = true;
    try {
      // 1. Portada (titleScene + level1Scene lights)
      this.setActiveSceneVisibility('title');
      this.titleScene.update(
        0.016,
        this.level1Scene,
        this.camera,
        this.audio,
        this.container.clientWidth || window.innerWidth,
        this.container.clientHeight || window.innerHeight,
        this.reducedMotion,
        false,
      );
      await this.compilarEscena();
      if (this.disposed) return;

      // 2. Selección (characterSelectGroup + pool backdrop + showcase lights)
      this.titleScene.leave(this.level1Scene, this.camera);
      this.setActiveSceneVisibility('character_select');
      this.selectBeamCone.visible = true;
      this.camera.position.set(0, 1.06, 12.48);
      this.camera.lookAt(0, 0.46, 9.25);
      await this.compilarEscena();
      if (this.disposed) return;

      // 3. Intro base pool shaders (day + night)
      this.setIntroSceneMode('pool_day');
      this.level1Scene.setCastVisible(true);
      this.camera.position.set(6, 2.5, 5);
      this.camera.lookAt(0, 0, 0);
      await this.compilarEscena();
      if (this.disposed) return;

      this.setIntroSceneMode('pool');
      this.level1Scene.setAllLamps(7.5, 2.6);
      this.level1Scene.setUnderwaterLight(5.5);
      this.level1Scene.setEmergencyLight(4.8, 3.2);
      await this.compilarEscena();
      if (this.disposed) return;

      // 4. Warm up MSAA EffectComposer + Bloom + FilmGrain/Vignette/Chromatic + OutputPass shaders
      if (this.postProcess?.isEnabled()) {
        this.postProcess.warmUp();
      }
    } catch {
      // Non-fatal fallback if compileAsync is interrupted on context loss
    } finally {
      this.isWarmingShaders = false;
      if (!this.disposed) {
        this.selectBeamCone.visible = false;
        this.setActiveSceneVisibility('title');
        const w = this.container.clientWidth || window.innerWidth;
        const h = this.container.clientHeight || window.innerHeight;
        this.titleScene.update(
          0.016,
          this.level1Scene,
          this.camera,
          this.audio,
          w,
          h,
          this.reducedMotion,
        );
        if (!this.titleReadyLogged) {
          this.titleReadyLogged = true;
          this.logGpuMetrics('portada lista');
        }
        // Kick off casa_piscina, forest trees, and demonio load + shader compile in background
        this.startBackgroundIntroPreload();
      }
    }
  }

  /**
   * Starts loading casa_piscina, InstancedMesh forest trees, and the animated demonio GLB
   * in the background after the title menu is open, compiling their shaders as soon as ready.
   */
  public startBackgroundIntroPreload(): void {
    if (this.disposed) return;
    void this.ensureIntroAssetsReady();
  }

  public async ensureIntroAssetsReady(
    onProgress?: (progress: number, label: string) => void,
    forceShaderCompile = false,
  ): Promise<void> {
    if (this.disposed) return;
    if (this.level1Scene.isIntroAssetsLoaded() && (this.introAssetsShadersWarmed || this.isSoftwareGl)) {
      onProgress?.(1, 'Escena lista');
      return;
    }

    await this.level1Scene.loadIntroAssets(
      this.settings.quality,
      this.renderer.capabilities.getMaxAnisotropy(),
      (p, label) => {
        onProgress?.(p * 0.88, label);
      },
    );
    if (this.disposed) return;

    if (!this.isSoftwareGl && !this.introAssetsShadersWarmed) {
      onProgress?.(0.92, 'Preparando shaders de la piscina...');
      await this.warmUpLoadedIntroAssetsShaders(forceShaderCompile);
    }
    if (!this.disposed) {
      onProgress?.(1, 'Escena lista');
    }
  }

  private warmUpLoadedIntroAssetsShaders(force = false): Promise<void> {
    if (this.disposed || this.isSoftwareGl || this.introAssetsShadersWarmed) {
      return Promise.resolve();
    }
    if (this.introAssetsWarmPromise) {
      return this.introAssetsWarmPromise;
    }
    // Avoid disrupting active gameplay if background load finishes after player jumped straight into Level 2
    if (!force && this.screen === 'playing') {
      return Promise.resolve();
    }

    this.introAssetsWarmPromise = (async () => {
      if (this.disposed || this.isWarmingShaders) return;
      const savedL1Vis = this.level1Scene.group.visible;
      const savedL2Vis = this.level2Scene.group.visible;
      const savedOtherVis = this.level2OtherSide?.group.visible ?? false;
      const savedActorsVis = this.gameplayActorsGroup.visible;
      const savedSelectVis = this.characterSelectGroup.visible;
      const savedTitleVis = this.titleScene.group.visible;
      const savedTitleCover = this.level1Scene.isTitleCoverMode();
      const savedWaterDarkness = this.level1Scene.getWaterDarkness();
      const savedWaterOpacity = this.level1Scene.waterMat.opacity;
      const savedIntroActorsVis = this.level1Scene.introActorsGroup.visible;
      const savedDemonVis = this.level1Scene.demonRoot.visible;
      const savedDaylight = this.level1Scene.isDaylight();
      const savedBg = this.sceneBgColor.clone();
      const savedFogColor = this.sceneFog.color.clone();
      const savedFogDensity = this.sceneFog.density;
      const savedHemiColor = this.hemiLight.color.clone();
      const savedHemiGround = this.hemiLight.groundColor.clone();
      const savedHemiInt = this.hemiLight.intensity;
      const savedMoonColor = this.moonLight.color.clone();
      const savedMoonInt = this.moonLight.intensity;
      const savedMoonPos = this.moonLight.position.clone();
      const savedMoonTarget = this.moonLight.target.position.clone();
      const savedCamPos = this.camera.position.clone();
      const savedCamQuat = this.camera.quaternion.clone();
      const savedCamFov = this.camera.fov;

      this.isWarmingShaders = true;
      try {
        this.level1Scene.group.visible = true;
        this.level2Scene.group.visible = false;
        if (this.level2OtherSide) this.level2OtherSide.group.visible = false;
        this.gameplayActorsGroup.visible = false;
        this.characterSelectGroup.visible = false;
        this.titleScene.group.visible = false;
        this.level1Scene.setDaylight(true);
        this.level1Scene.setCastVisible(true);
        this.level1Scene.setDemonVisible(true);
        this.camera.position.set(8, 3.2, 8);
        this.camera.lookAt(0, 0.5, -6);
        await this.compilarEscena();

        // Also compile title cover mode with the real demon reflection visible so the first flicker never hitches
        if (!this.disposed) {
          this.level1Scene.setDaylight(false);
          this.level1Scene.setWaterDarkness(0.92);
          this.level1Scene.setTitleCoverMode(true);
          this.level1Scene.setAllLamps(0, 0);
          this.level1Scene.setUnderwaterLight(0);
          this.level1Scene.setEmergencyLight(0, 0);
          this.level1Scene.setWaterOpacity(0.38);
          this.level1Scene.setCastVisible(false);
          this.level1Scene.setDemonVisible(false);
          this.titleScene.group.visible = true;
          this.titleScene.forceWarmDemonVisible(true, this.level1Scene);
          const snap = this.titleScene.getCameraSnapshot();
          this.camera.fov = snap.fov;
          this.camera.clearViewOffset();
          this.camera.updateProjectionMatrix();
          this.camera.position.copy(snap.position);
          this.camera.lookAt(snap.lookAt);
          await this.compilarEscena();
        }

        if (!this.disposed) {
          this.introAssetsShadersWarmed = true;
        }
      } catch {
        // Non-fatal fallback
      } finally {
        this.titleScene.forceWarmDemonVisible(false);
        this.titleScene.group.visible = savedTitleVis;
        this.level1Scene.group.visible = savedL1Vis;
        this.level2Scene.group.visible = savedL2Vis;
        if (this.level2OtherSide) this.level2OtherSide.group.visible = savedOtherVis;
        this.gameplayActorsGroup.visible = savedActorsVis;
        this.characterSelectGroup.visible = savedSelectVis;
        this.level1Scene.setDaylight(savedDaylight);
        this.level1Scene.introActorsGroup.visible = savedIntroActorsVis;
        this.level1Scene.demonRoot.visible = savedDemonVis;
        // Restore title cover ONLY if the player is still on the title screen and not transitioning out
        if (savedTitleCover && this.screen === 'title' && !this.titleToSelectActive) {
          this.level1Scene.setWaterDarkness(savedWaterDarkness);
          this.level1Scene.setTitleCoverMode(true);
          this.level1Scene.setAllLamps(0, 0);
          this.level1Scene.setUnderwaterLight(0);
          this.level1Scene.setEmergencyLight(0, 0);
          this.level1Scene.setWaterOpacity(savedWaterOpacity);
        }
        this.sceneBgColor.copy(savedBg);
        this.sceneFog.color.copy(savedFogColor);
        this.sceneFog.density = savedFogDensity;
        this.hemiLight.color.copy(savedHemiColor);
        this.hemiLight.groundColor.copy(savedHemiGround);
        this.hemiLight.intensity = savedHemiInt;
        this.moonLight.color.copy(savedMoonColor);
        this.moonLight.intensity = savedMoonInt;
        this.moonLight.position.copy(savedMoonPos);
        this.moonLight.target.position.copy(savedMoonTarget);
        this.camera.fov = savedCamFov;
        this.camera.updateProjectionMatrix();
        this.camera.position.copy(savedCamPos);
        this.camera.quaternion.copy(savedCamQuat);
        this.isWarmingShaders = false;
      }
    })().finally(() => {
      this.introAssetsWarmPromise = null;
    });

    return this.introAssetsWarmPromise;
  }

  private buildCharacterSelectScene(): void {
    this.characterSelectGroup.visible = false;

    // Soft radial halo on the south concrete deck tinted with the selected cat's accentHex
    const haloGeo = new THREE.PlaneGeometry(2.15, 2.15);
    haloGeo.rotateX(-Math.PI / 2);
    this.selectHaloMat = new THREE.MeshBasicMaterial({
      map: this.textures.softHalo,
      color: new THREE.Color(getCatProfile(this.selectedCatId).accentHex),
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.selectHaloMesh = new THREE.Mesh(haloGeo, this.selectHaloMat);
    this.selectHaloMesh.position.set(0, 0.018, 9.5);
    this.characterSelectGroup.add(this.selectHaloMesh);

    // Soft warm key spotlight tracking the selected cat (gently brighter than unselected cats without washing out Kira)
    this.selectSpotLight = new THREE.SpotLight(0xfff0db, 4.8, 15, Math.PI / 5.2, 0.78, 1.35);
    this.selectSpotLight.position.set(0, 4.3, 12.5);
    this.selectSpotLight.castShadow = !this.isSoftwareGl;
    this.selectSpotLight.shadow.mapSize.set(512, 512);
    this.selectSpotLight.shadow.bias = -0.0005;
    this.selectSpotLight.target = this.selectSpotTarget;
    this.characterSelectGroup.add(this.selectSpotLight, this.selectSpotTarget);

    // Gentle cool twilight fill so unselected cats stay recognizable in penumbra
    const twilightFill = new THREE.PointLight(0x6c94c8, 3.6, 18, 1.5);
    twilightFill.position.set(0, 2.9, 13.8);
    this.characterSelectGroup.add(twilightFill);

    // Subtle red rim tucked far back among the pines behind the pool (not on the floor)
    const distantPineRim = new THREE.PointLight(0xdc2626, 6.2, 24, 1.5);
    distantPineRim.position.set(6.5, 4.6, -13.5);
    this.characterSelectGroup.add(distantPineRim);

    // Subtle volumetric cone for the selected cat's active flashlight
    const selConeGeo = new THREE.ConeGeometry(0.62, 3.6, 14, 1, true);
    selConeGeo.translate(0, -1.8, 0);
    selConeGeo.rotateX(-Math.PI / 2);
    const selConeMat = createVolumetricBeamMaterial({
      color: 0xe0f2fe,
      opacity: 0.065,
      waterClip: false,
    });
    this.selectBeamCone = new THREE.Mesh(selConeGeo, selConeMat);
    this.selectBeamCone.visible = false;
    this.characterSelectGroup.add(this.selectBeamCone);

    // All 5 cats standing on the south pool deck (z ≈ 9.3, y = 0) in a gentle arc facing +Z
    const arcPositions: [number, number, number][] = [
      [-2.75, 9.58, 0.3],
      [-1.38, 9.28, 0.14],
      [0.0, 9.16, 0.0],
      [1.38, 9.28, -0.14],
      [2.75, 9.58, -0.3],
    ];

    const hitboxMat = new THREE.MeshBasicMaterial({ visible: false });
    const hitboxGeo = new THREE.CylinderGeometry(0.56, 0.56, 1.75, 10);

    CAT_ROSTER.forEach((profile, index) => {
      const [bx, bz, yaw] = arcPositions[index];
      const isInitSelected = profile.id === this.selectedCatId;
      const rig = this.library.createCatRig(profile.id, this.textures.contactShadow, {
        withBat: false,
        showFlashlight: true,
      });
      if (rig.flashlightPivot) {
        rig.flashlightPivot.visible = isInitSelected;
      }
      rig.root.position.set(bx, 0, bz + (isInitSelected ? 0.46 : 0));
      rig.root.rotation.y = yaw;
      rig.root.traverse((obj) => {
        obj.userData.selectCatId = profile.id;
      });
      this.characterSelectGroup.add(rig.root);

      const hitbox = new THREE.Mesh(hitboxGeo, hitboxMat);
      hitbox.position.set(bx, 0.88, bz + (isInitSelected ? 0.46 : 0));
      hitbox.userData.selectCatId = profile.id;
      this.characterSelectGroup.add(hitbox);

      this.selectPickTargets.push(hitbox, rig.root);
      this.showcaseCats.push({
        id: profile.id,
        accentColor: new THREE.Color(profile.accentHex),
        rig,
        hitbox,
        baseX: bx,
        baseZ: bz,
        baseYaw: yaw,
        selectWeight: isInitSelected ? 1 : 0,
      });
    });

    const initialEntry =
      this.showcaseCats.find((c) => c.id === this.selectedCatId) ?? this.showcaseCats[0];
    if (initialEntry) {
      this.selectHaloMesh.position.set(initialEntry.baseX, 0.018, initialEntry.baseZ + 0.46);
      this.selectSpotTarget.position.set(initialEntry.baseX, 0.72, initialEntry.baseZ + 0.46);
      this.selectSpotLight.position.set(initialEntry.baseX * 0.7, 4.3, 12.6);
      this.selectCamX = initialEntry.baseX;
      this.selectLookX = initialEntry.baseX;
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

    // Skip rebuilding Level 1 & Level 2 rigs if already matching
    if (catId === this.appliedCatId) return;
    this.appliedCatId = catId;

    // Rebuild Level 2 player cat rig in place with full material/geometry disposal
    const prevPos = this.playerRig.root.position.clone();
    const prevRot = this.playerRig.root.rotation.clone();
    this.gameplayActorsGroup.remove(this.playerRig.root);
    disposeCharacterRig(this.playerRig);

    this.playerRig = this.library.createCatRig(this.selectedCatId, this.textures.contactShadow, {
      withBat: true,
      showFlashlight: true,
      castShadow: this.playerCastsShadow,
    });
    this.playerRig.root.position.copy(prevPos);
    this.playerRig.root.rotation.copy(prevRot);
    if (this.playerRig.batMesh) {
      this.playerRig.batMesh.visible = this.hasBat && this.postura === 'de_pie';
    }
    if (this.playerHiddenInFp) {
      setCharacterRigFirstPersonHidden(this.playerRig, true);
    }
    this.gameplayActorsGroup.add(this.playerRig.root);

    // Rebuild first-person cat paw + flashlight/bat viewmodel for the newly chosen cat
    const prevFpVisible = this.fpHandRig.root.visible;
    this.gameplayActorsGroup.remove(this.fpHandRig.root);
    disposeFirstPersonHandRig(this.fpHandRig);
    this.fpHandRig = this.library.createFirstPersonHandRig(this.selectedCatId);
    this.fpHandRig.root.visible = prevFpVisible;
    this.gameplayActorsGroup.add(this.fpHandRig.root);

    // Sync ally & Level 1 pool scene (each disposes its replaced rig internally)
    this.ally.setCharacters(this.allyCatId, this.allyName, this.playerName);
    this.level1Scene.setCharacters(this.selectedCatId);
  }

  private setCameraProjection(fov: number, near: number = CAMERA_BALANCE.thirdPersonNear): void {
    const fovChanged = Math.abs(this.camera.fov - fov) >= 0.01;
    const nearChanged = Math.abs(this.camera.near - near) >= 0.001;
    if (!fovChanged && !nearChanged) return;
    this.camera.fov = fov;
    this.camera.near = near;
    this.camera.updateProjectionMatrix();
  }

  private setCameraFov(fov: number): void {
    this.setCameraProjection(fov, CAMERA_BALANCE.thirdPersonNear);
  }

  private setPlayerFirstPersonVisibility(hidden: boolean): void {
    if (hidden === this.playerHiddenInFp) return;
    this.playerHiddenInFp = hidden;
    setCharacterRigFirstPersonHidden(this.playerRig, hidden);
  }

  private isInOtherSide(): boolean {
    return this.levelId === 'level2_other_side' && this.level2OtherSide !== null;
  }

  private isInTown(): boolean {
    return (
      this.townActive &&
      this.levelId === 'level3_town' &&
      this.townStage !== null &&
      this.townStage.isLoaded
    );
  }

  private isInLab(): boolean {
    return this.labActive && this.levelId === 'level4_lab' && this.labStage !== null && this.labStage.isLoaded;
  }

  /** Ya no es el bosque: pueblo o laboratorio. */
  private zonaNueva(): boolean {
    return this.townActive || this.labActive;
  }

  private getActiveWorld(): WorldAdapter {
    if (this.prologoActive && this.prologoPlayerWorld) {
      return this.prologoPlayerWorld;
    }
    if (this.isInTown()) {
      return this.townStage!.world;
    }
    if (this.isInLab()) {
      return this.labStage!.world;
    }
    return this.isInOtherSide() ? this.level2OtherSide!.world : this.level2Scene.world;
  }

  private getActivePortalPosition(): THREE.Vector3 {
    return this.isInOtherSide()
      ? this.level2OtherSide!.portalPosition
      : this.level2Scene.portalPosition;
  }

  private setIntroSceneMode(mode: IntroSceneMode): void {
    this.titleToSelectActive = false;
    this.titleScene.leave(this.level1Scene, this.camera);
    this.characterSelectGroup.visible = false;
    this.fpHandRig.root.visible = false;
    this.setPlayerFirstPersonVisibility(false);
    this.setCameraProjection(CAMERA_BALANCE.thirdPersonFov, CAMERA_BALANCE.thirdPersonNear);
    this.scene.fog = this.sceneFog;
    if (this.level2OtherSide) {
      this.level2OtherSide.group.visible = false;
    }
    if (this.townStage) {
      this.townStage.setVisible(false);
    }

    if (mode === 'pool_day') {
      this.introDaylightActive = true;
      this.levelId = 'level1_pool';
      this.level1Scene.group.visible = true;
      this.level1Scene.setDaylight(true);
      this.level2Scene.group.visible = false;
      this.gameplayActorsGroup.visible = false;
      // Crisp sunlit summer afternoon with clear directional shadows & balanced fill (Kira stays non-blown-out)
      this.sceneBgColor.setHex(0x74c0f0);
      this.sceneFog.color.setHex(0xa8d7f5);
      this.sceneFog.density = 0.0056;
      this.hemiLight.color.setHex(0xb4dcf8);
      this.hemiLight.groundColor.setHex(0x4b6b3e);
      this.hemiLight.intensity = 1.05;
      this.moonLight.color.setHex(0xffe9c2);
      this.moonLight.intensity = 2.05;
      this.moonLight.position.set(24, 21, 15);
      this.moonLight.target.position.set(0, 0, -6);
      this.moonLight.target.updateMatrixWorld();
      this.moonLight.shadow.camera.updateProjectionMatrix();
    } else if (mode === 'underwater_day') {
      this.introDaylightActive = false;
      this.levelId = 'level1_pool';
      this.level1Scene.group.visible = true;
      this.level1Scene.setDaylight(true);
      this.level2Scene.group.visible = false;
      this.gameplayActorsGroup.visible = false;
      this.sceneBgColor.setHex(0x0c4a6e);
      this.sceneFog.color.setHex(0x0b4363);
      this.sceneFog.density = 0.115;
      this.hemiLight.color.setHex(0x67e8f9);
      this.hemiLight.groundColor.setHex(0x020612);
      this.hemiLight.intensity = 1.15;
      this.moonLight.color.setHex(0xa5f3fc);
      this.moonLight.intensity = 0.95;
      this.moonLight.position.set(12, 26, 8);
      this.moonLight.target.position.set(0, -1, 0);
    } else if (mode === 'pool') {
      this.introDaylightActive = false;
      this.levelId = 'level1_pool';
      this.level1Scene.group.visible = true;
      this.level1Scene.setDaylight(false);
      this.level2Scene.group.visible = false;
      this.gameplayActorsGroup.visible = false;
      const mood = LEVEL_BLUEPRINTS.level1_pool.environmentMood;
      this.sceneBgColor.setHex(mood.skyColor);
      this.sceneFog.color.setHex(mood.fogColor);
      this.sceneFog.density = mood.fogDensity;
      this.hemiLight.color.setHex(mood.hemiSkyColor);
      this.hemiLight.groundColor.setHex(mood.hemiGroundColor);
      this.hemiLight.intensity = 0.65;
      this.moonLight.color.setHex(mood.keyLightColor);
      this.moonLight.intensity = 0.9;
      this.moonLight.position.set(16, 26, 12);
      this.moonLight.target.position.set(0, 0, 0);
    } else if (mode === 'underwater') {
      this.introDaylightActive = false;
      this.levelId = 'level1_pool';
      this.level1Scene.group.visible = true;
      this.level1Scene.setDaylight(false);
      this.level2Scene.group.visible = false;
      this.gameplayActorsGroup.visible = false;
      this.sceneBgColor.setHex(0x02121f);
      this.sceneFog.color.setHex(0x031829);
      this.sceneFog.density = 0.19;
      this.hemiLight.color.setHex(0x0e4d6c);
      this.hemiLight.groundColor.setHex(0x010409);
      this.hemiLight.intensity = 0.55;
      this.moonLight.color.setHex(0x38bdf8);
      this.moonLight.intensity = 0.35;
      this.moonLight.position.set(16, 26, 12);
      this.moonLight.target.position.set(0, 0, 0);
    } else {
      this.introDaylightActive = false;
      this.levelId = 'level2_forest';
      this.level1Scene.group.visible = false;
      this.level1Scene.setDaylight(false);
      this.level2Scene.group.visible = true;
      this.gameplayActorsGroup.visible = true;
      const mood = LEVEL_BLUEPRINTS.level2_forest.environmentMood;
      this.sceneBgColor.setHex(mood.skyColor);
      this.sceneFog.color.setHex(mood.fogColor);
      this.sceneFog.density = mood.fogDensity;
      this.hemiLight.color.setHex(mood.hemiSkyColor);
      this.hemiLight.groundColor.setHex(mood.hemiGroundColor);
      this.hemiLight.intensity = 0.65;
      this.moonLight.color.setHex(mood.keyLightColor);
      this.moonLight.intensity = 0.9;
      this.moonLight.position.set(16, 26, 12);
      this.moonLight.target.position.set(0, 0, 0);
    }
  }

  private setActiveSceneVisibility(target: LevelId | 'character_select' | 'title'): void {
    if (this.activeSceneTarget !== target) {
      this.activeSceneTarget = target;
      this.sceneSettledAtSec = performance.now() / 1000 + ADAPTIVE_RES.sceneSettleSeconds;
      this.resetAdaptiveFpsCounters();
    }
    this.introDaylightActive = false;
    this.level1Scene.setDaylight(false);
    const isPlayableLevel2 =
      target === 'level2_forest' || target === 'level2_other_side' || target === 'level3_town' || target === 'level4_lab';
    if (!isPlayableLevel2) {
      this.fpHandRig.root.visible = false;
      this.setPlayerFirstPersonVisibility(false);
    }

    if (target === 'title') {
      this.titleToSelectActive = false;
      this.characterSelectGroup.visible = false;
      this.levelId = 'level1_pool';
      this.level1Scene.group.visible = true;
      this.level2Scene.group.visible = false;
      if (this.level2OtherSide) this.level2OtherSide.group.visible = false;
      if (this.townStage) this.townStage.setVisible(false);
      this.labStage?.setVisible(false);
      if (this.controlRoom) this.controlRoom.group.visible = false;
      this.scene.fog = this.sceneFog;
      this.remotePlayers.group.visible = true;
      this.scene.environmentIntensity = 0.24;
      this.gameplayActorsGroup.visible = false;
      this.setCameraProjection(this.camera.fov, CAMERA_BALANCE.thirdPersonNear);
      this.titleScene.setCharacter(this.selectedCatId);
      this.titleScene.enter(this.level1Scene, this.reducedMotion);

      this.sceneBgColor.setHex(0x030710);
      this.sceneFog.color.setHex(0x040915);
      this.sceneFog.density = 0.025;
      this.hemiLight.color.setHex(0x162b4d);
      this.hemiLight.groundColor.setHex(0x02050c);
      this.hemiLight.intensity = 0.28;
      // Side moonlight carving house facade silhouette with shadows (zero new shadow lights)
      this.moonLight.color.setHex(0x8ab6e8);
      this.moonLight.intensity = 1.15;
      this.moonLight.position.set(18, 13, -10);
      this.moonLight.target.position.set(0, 1.5, -18);
      return;
    }

    if (typeof document !== 'undefined') {
      delete document.documentElement.dataset.titleFlicker;
      document.documentElement.style.removeProperty('--title-lamp-opacity');
    }
    this.scene.environmentIntensity = 0.24;
    this.audio.setTitleFlickerState(false, 1.0, false);
    this.level1Scene.setTitleCoverLampFactor(1.0);
    if (!this.titleToSelectActive) {
      this.titleScene.leave(this.level1Scene, this.camera, this.audio);
    }
    this.characterSelectGroup.visible = target === 'character_select';

    if (target === 'character_select') {
      // Use the Level 1 pool scene as the backdrop with swimmer & demon hidden
      this.level1Scene.group.visible = true;
      this.level1Scene.setTitleCoverMode(false);
      if (!this.titleToSelectActive) {
        this.level1Scene.reset();
      }
      this.level1Scene.setCastVisible(false);
      this.level1Scene.setDemonVisible(false);
      this.level1Scene.setAllLamps(4.4, 2.0);
      this.level1Scene.setUnderwaterLightPosition(0, -1.4, -2);
      this.level1Scene.setUnderwaterLight(4.4);
      this.level1Scene.setEmergencyLight(0.18, 0.25);
      this.level1Scene.setWaterDarkness(0.2);

      this.level2Scene.group.visible = false;
      if (this.level2OtherSide) this.level2OtherSide.group.visible = false;
      if (this.townStage) this.townStage.setVisible(false);
      this.labStage?.setVisible(false);
      this.scene.fog = this.sceneFog;
      this.gameplayActorsGroup.visible = false;
      if (!this.titleToSelectActive) {
        this.setCameraFov(54);
      }
      this.sceneBgColor.setHex(0x050b16);
      this.sceneFog.color.setHex(0x060d1b);
      this.sceneFog.density = 0.028;
      this.hemiLight.color.setHex(0x284770);
      this.hemiLight.groundColor.setHex(0x060a14);
      this.hemiLight.intensity = 0.52;
      this.moonLight.color.setHex(0x88b4e6);
      this.moonLight.intensity = 0.58;
      this.moonLight.position.set(14, 22, 16);
      this.moonLight.target.position.set(0, 0, 9.3);
      return;
    }

    this.titleToSelectActive = false;
    if (isPlayableLevel2) {
      const easedV = easeInOutCubic(this.viewBlend);
      this.setCameraProjection(
        THREE.MathUtils.lerp(CAMERA_BALANCE.thirdPersonFov, CAMERA_BALANCE.firstPersonFov, easedV),
        THREE.MathUtils.lerp(CAMERA_BALANCE.thirdPersonNear, CAMERA_BALANCE.firstPersonNear, easedV),
      );
    } else {
      this.setCameraProjection(CAMERA_BALANCE.thirdPersonFov, CAMERA_BALANCE.thirdPersonNear);
    }
    this.levelId = target;
    this.level1Scene.group.visible = target === 'level1_pool';
    if (target === 'level1_pool') {
      this.level1Scene.setCastVisible(true);
    }
    this.level2Scene.group.visible = target === 'level2_forest';
    if (this.level2OtherSide) {
      this.level2OtherSide.group.visible = target === 'level2_other_side' && !this.controlRoomActive;
    }
    if (this.townStage) {
      this.townStage.setVisible(target === 'level3_town' && !this.controlRoomActive);
    }
    this.labStage?.setVisible(target === 'level4_lab' && !this.controlRoomActive);
    if (this.controlRoom) {
      this.controlRoom.group.visible = this.controlRoomActive;
    }
    this.remotePlayers.group.visible = !this.controlRoomActive;
    this.scene.environmentIntensity = this.controlRoomActive ? 0.08 : 0.24;
    this.gameplayActorsGroup.visible = isPlayableLevel2;

    if (target === 'level3_town' && !this.controlRoomActive) {
      this.scene.fog = this.townFog;
      this.sceneBgColor.setHex(0x0a1426);
      this.townFog.color.setHex(0x0a1426);
      this.hemiLight.color.setHex(0x1f365c);
      this.hemiLight.groundColor.setHex(0x090f1a);
      this.hemiLight.intensity = 0.56;
      this.moonLight.color.setHex(0x9bc4f2);
      this.moonLight.intensity = 0.86;
      this.moonLight.shadow.autoUpdate = true;
      this.flashlight.shadow.autoUpdate = true;
      return;
    }

    if (target === 'level4_lab' && !this.controlRoomActive) {
      this.scene.fog = this.labFog;
      this.hemiLight.color.setHex(0x1f365c);
      this.hemiLight.groundColor.setHex(0x090f1a);
      this.moonLight.color.setHex(0x9bc4f2);
      this.flashlight.shadow.autoUpdate = true;
      this.aplicarLuzLab(10, this.labDentro > 0.5);
      return;
    }

    this.scene.fog = this.sceneFog;
    const mood = LEVEL_BLUEPRINTS[target].environmentMood;
    this.sceneBgColor.setHex(mood.skyColor);
    this.sceneFog.color.setHex(mood.fogColor);
    this.sceneFog.density = mood.fogDensity;
    this.hemiLight.color.setHex(mood.hemiSkyColor);
    this.hemiLight.groundColor.setHex(mood.hemiGroundColor);
    this.hemiLight.intensity = target === 'level2_other_side' ? 0.58 : 0.65;
    this.moonLight.color.setHex(mood.keyLightColor);
    this.moonLight.intensity = target === 'level2_other_side' ? 0.85 : 0.9;
  }

  private computeChaseCamera(
    playerPos: THREE.Vector3,
    cameraYaw: number,
    cameraPitch: number,
    catH: number,
    crouchWeight: number,
    proneWeight: number,
    flashlightFocused: boolean,
    outPos: THREE.Vector3,
    outLook: THREE.Vector3,
  ): void {
    const postureDrop =
      catH *
      (CAMERA_BALANCE.crouchDropRatio * crouchWeight +
        CAMERA_BALANCE.proneDropRatio * proneWeight);
    const standW = Math.max(0, 1 - crouchWeight - proneWeight);
    const postureDist =
      CAMERA_BALANCE.distNormal * standW +
      CAMERA_BALANCE.distCrouch * crouchWeight +
      CAMERA_BALANCE.distProne * proneWeight;
    let camDist = flashlightFocused ? Math.min(CAMERA_BALANCE.distFocus, postureDist) : postureDist;
    const indoors =
      this.isInOtherSide() && this.level2OtherSide!.isPointIndoors(playerPos);
    if (indoors) {
      camDist = Math.min(camDist, 1.8);
    }
    const baseCamHeight = Math.max(CAMERA_BALANCE.heightMin, catH * CAMERA_BALANCE.heightRatio);
    const camHeight =
      (indoors ? Math.min(baseCamHeight, 1.48) : baseCamHeight) -
      postureDrop +
      Math.sin(cameraPitch) * (indoors ? CAMERA_BALANCE.pitchHeightScale * 0.65 : CAMERA_BALANCE.pitchHeightScale);
    const shoulderOffset = indoors ? CAMERA_BALANCE.shoulderOffset * 0.65 : CAMERA_BALANCE.shoulderOffset;

    outPos.set(
      playerPos.x + Math.sin(cameraYaw) * camDist + Math.cos(cameraYaw) * shoulderOffset,
      playerPos.y + camHeight,
      playerPos.z + Math.cos(cameraYaw) * camDist - Math.sin(cameraYaw) * shoulderOffset,
    );
    const minGroundY =
      this.getActiveWorld().floorHeightAt(outPos.x, outPos.z, playerPos.y) +
      (this.isInOtherSide() || this.isInTown() || this.isInLab() ? 0.34 : 0.55);
    if (outPos.y < minGroundY) outPos.y = minGroundY;

    outLook.set(
      playerPos.x - Math.sin(cameraYaw) * 5.0,
      playerPos.y +
        catH * CAMERA_BALANCE.lookHeightRatio -
        postureDrop * 0.68 -
        Math.sin(cameraPitch) * 1.15,
      playerPos.z - Math.cos(cameraYaw) * 5.0,
    );
  }

  private computeFirstPersonCamera(
    playerPos: THREE.Vector3,
    cameraYaw: number,
    cameraPitch: number,
    crouchWeight: number,
    proneWeight: number,
    outPos: THREE.Vector3,
    outLook: THREE.Vector3,
    outForward: THREE.Vector3,
  ): void {
    const standW = Math.max(0, 1 - crouchWeight - proneWeight);
    const weightSum = Math.max(0.0001, standW + crouchWeight + proneWeight);
    const proneEye = THREE.MathUtils.lerp(
      PLAYER_BALANCE.firstPersonEyeHeight.acostado,
      0.19,
      this.lowCeilingSquish,
    );
    let eyeHeight =
      (PLAYER_BALANCE.firstPersonEyeHeight.de_pie * standW +
        PLAYER_BALANCE.firstPersonEyeHeight.agachado * crouchWeight +
        proneEye * proneWeight) /
      weightSum;

    // Prevent 1P camera from clipping into ceilings, tables, or bed frames in enclosed spaces
    if (this.isInOtherSide() || this.isInTown() || this.isInLab()) {
      const world = this.getActiveWorld();
      const maxCheck = eyeHeight + 0.14;
      const ceilClear = world.raycastDistance(
        playerPos.x,
        playerPos.y + 0.08,
        playerPos.z,
        0,
        1,
        0,
        maxCheck,
        0.12,
      );
      const maxSafeEye = Math.max(0.15, ceilClear + 0.08 - 0.11);
      eyeHeight = Math.min(eyeHeight, maxSafeEye);

      // Also check thin horizontal colliders (tabletops, bed frames) via fitsHeight
      if (!world.fitsHeight(playerPos.x, playerPos.z, playerPos.y, 0.22, eyeHeight + 0.1)) {
        let lo = 0.15;
        let hi = eyeHeight;
        for (let iter = 0; iter < 5; iter++) {
          const mid = (lo + hi) * 0.5;
          if (world.fitsHeight(playerPos.x, playerPos.z, playerPos.y, 0.22, mid + 0.1)) {
            lo = mid;
          } else {
            hi = mid;
          }
        }
        eyeHeight = lo;
      }
    }

    const cosPitch = Math.cos(cameraPitch);
    outForward
      .set(
        -Math.sin(cameraYaw) * cosPitch,
        -Math.sin(cameraPitch),
        -Math.cos(cameraYaw) * cosPitch,
      )
      .normalize();

    outPos.set(playerPos.x, playerPos.y + eyeHeight, playerPos.z);
    outLook.copy(outPos).addScaledVector(outForward, 10);
  }

  private setPlayerNearFade(opacity: number): void {
    const clamped = THREE.MathUtils.clamp(opacity, 0.16, 1.0);
    if (Math.abs(clamped - this.playerNearOpacity) < 0.008) return;
    this.playerNearOpacity = clamped;
    const faded = clamped < 0.99;

    this.playerRig.root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj === this.playerRig.contactShadow) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (let i = 0; i < mats.length; i++) {
        const mat = mats[i];
        if (!mat) continue;
        if (mat.userData.__origTransparent === undefined) {
          mat.userData.__origTransparent = mat.transparent;
          mat.userData.__origOpacity = mat.opacity;
        }
        const origTrans = Boolean(mat.userData.__origTransparent);
        const origOp = typeof mat.userData.__origOpacity === 'number' ? mat.userData.__origOpacity : 1;
        mat.transparent = faded || origTrans;
        mat.opacity = faded ? origOp * clamped : origOp;
      }
    });
  }

  private restoreLevel2FromProgress(checkpointId: string | null, savedHasBat: boolean): void {
    this.health = this.maxHealth;
    this.stamina = this.maxStamina;
    this.exhausted = false;
    this.agitatedBreathTimer = 0;
    this.postura = 'de_pie';
    this.crouchWeight = 0;
    this.proneWeight = 0;
    this.lowCeilingSquish = 0;
    this.visualWallPullback = 0;
    this.resetHidingState();
    this.playerVelY = 0;
    this.postureBlockedCueCooldown = 0;
    this.activeInteractPrompt = null;
    this.activeInteractTarget = null;
    this.showDebugStats = false;
    this.battery = this.maxBattery;
    this.flashlightOn = true;
    this.flashlightFocused = false;
    this.hasBat = savedHasBat;
    if (this.playerRig.batMesh) {
      this.playerRig.batMesh.visible = this.hasBat;
    }
    if (this.playerRig.flashlightPivot) {
      this.playerRig.flashlightPivot.visible = true;
    }
    this.viewBlend = this.settings.cameraView === 'first_person' ? 1 : 0;
    const startInFp = this.viewBlend > 0.5;
    this.setPlayerFirstPersonVisibility(startInFp);
    this.fpHandRig.root.visible = startInFp;
    this.playerCastsShadow = startInFp;
    setCharacterRigCastShadow(this.playerRig, startInFp);

    this.damageFlash = 0;
    this.damageShakeTimer = 0;
    this.cameraObstacleFactor = 1.0;
    this.setPlayerNearFade(1.0);
    this.lastFootstepStep = 0;
    this.enemyAudioTimers.clear();
    this.batCooldown = 0;
    this.batSwingTimer = 0;
    this.batHitEvaluated = false;
    this.enemiesStunnedCount = 0;
    this.showedUnstunnedTip = false;
    this.showedPhantomBatTip = false;
    this.audio.setSilence(false);
    this.audio.setUnderwaterFilter(false);
    this.level2Scene.setLairRootsState(false, 0, 0);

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

    // Place protagonist & snap camera behind (3P) or at eye height (1P) facing -Z
    const y = this.level2Scene.world.floorHeightAt(spawnX, spawnZ, 0);
    this.playerPos.set(spawnX, y, spawnZ);
    this.playerRig.root.position.copy(this.playerPos);
    this.playerYaw = Math.PI;
    this.playerRig.root.rotation.set(0, this.playerYaw, 0);
    resetCharacterRigPose(this.playerRig);
    this.cameraYaw = 0;
    this.cameraPitch = startInFp ? 0.04 : 0.24;
    this.currentAimTwistYaw = 0;
    this.currentAimPitch = this.cameraPitch;

    this.computeChaseCamera(
      this.playerPos,
      this.cameraYaw,
      this.cameraPitch,
      this.playerRig.height,
      0,
      0,
      false,
      this.cameraCurrentPos,
      this.cameraLookAtCurrent,
    );

    // Reset ally, enemies & scripted pacing events
    this.ally.resetNear(this.playerPos, this.level2Scene.world, checkpointId !== null);
    for (const enemy of this.enemies) {
      enemy.reset();
      enemy.rig.root.visible = true;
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
    const comingFromTitle = this.screen === 'title';
    this.audio.unlock();
    this.audio.setUnderwaterFilter(false);
    this.audio.setMode('title');
    this.clearInputs();
    this.cinematicFade = 0;
    this.selectedDragYaw = 0;

    // Target camera framing on south pool deck for selected cat
    const entry =
      this.showcaseCats.find((c) => c.id === this.selectedCatId) ?? this.showcaseCats[0];
    const aspect = this.camera.aspect || 1.6;
    const isPortrait = aspect < 0.85;
    const targetCamX = entry && isPortrait ? entry.baseX : 0;
    const targetLookX = entry && isPortrait ? entry.baseX : 0;
    const targetCamZ = entry && isPortrait ? entry.baseZ + 3.08 : 12.48;
    const targetCamY = isPortrait ? 1.08 : 1.06;
    const targetLookY = isPortrait ? 0.44 : 0.46;

    if (entry) {
      this.selectCamX = targetCamX;
      this.selectLookX = targetLookX;
      this.selectCamZ = targetCamZ;
      this.selectHaloMat.color.copy(entry.accentColor);
    }

    if (comingFromTitle && !this.reducedMotion) {
      // Smooth continuous camera glide from diving-board cover to south-deck character selector
      const snap = this.titleScene.getCameraSnapshot();
      this.glideStartPos.copy(snap.position);
      this.glideStartLook.copy(snap.lookAt);
      this.glideEndPos.set(targetCamX, targetCamY, targetCamZ);
      this.glideEndLook.set(targetLookX, targetLookY, 9.25);
      // Sweeping arc across the east side of the pool so we never clip through water or characters
      this.glideMidPos.set(4.8, 2.1, 8.2);
      this.glideStartFov = snap.fov;
      this.glideStartOffsetX = 0;
      this.glideStartOffsetY = 0;
      this.titleToSelectElapsed = 0;
      this.titleToSelectActive = true;
    } else {
      this.titleToSelectActive = false;
    }

    this.setActiveSceneVisibility('character_select');
    this.screen = 'character_select';
    this.subtitle = null;
    this.emitHud();
  }

  public selectCat(catId: CatModelId): void {
    this.audio.unlock();
    const changed = catId !== this.selectedCatId;
    const profile = getCatProfile(catId);
    const allyId = getAllyCatId(catId);
    const allyProfile = getCatProfile(allyId);

    this.selectedCatId = profile.id;
    this.playerName = profile.name;
    this.allyCatId = allyProfile.id;
    this.allyName = allyProfile.name;
    this.selectedDragYaw = 0;

    saveProgress({ selectedCat: profile.id });
    if (changed) {
      this.audio.playSelectTick();
    }
    // Do NOT rebuild Level 1 & Level 2 rigs here; rebuild once on confirm
    this.emitHud();
  }

  public cycleCat(delta: number): void {
    const idx = CAT_ROSTER.findIndex((c) => c.id === this.selectedCatId);
    const nextIdx = (idx + delta + CAT_ROSTER.length) % CAT_ROSTER.length;
    this.selectCat(CAT_ROSTER[nextIdx].id);
  }

  public confirmCharacterAndStartStory(): void {
    this.audio.unlock();
    this.clearInputs();
    const seq = ++this.storyStartSeq;

    const needsIntro =
      !this.level1Scene.isIntroAssetsLoaded() ||
      (!this.introAssetsShadersWarmed && !this.isSoftwareGl);
    const needsForest = !this.level2ForestWarmedUp && !this.isSoftwareGl;

    if (!needsIntro && !needsForest) {
      this.launchSinglePlayerIntro();
      return;
    }

    // Show opaque loading overlay while preparing intro assets and/or single-player forest shaders
    this.mapLoadingProgress = needsIntro ? 0.06 : 0.86;
    this.mapLoadingLabel = needsIntro ? 'Cargando piscina y bosque...' : 'Preparando el bosque...';
    this.emitHud();

    void (async () => {
      if (needsIntro) {
        await this.ensureIntroAssetsReady((progress, label) => {
          if (this.disposed || this.storyStartSeq !== seq) return;
          this.mapLoadingProgress = Math.max(0.06, Math.min(0.84, progress * 0.84));
          this.mapLoadingLabel = label;
          this.emitHud();
        }, true);
        if (this.disposed || this.storyStartSeq !== seq) return;
      }

      if (!this.level2ForestWarmedUp && !this.isSoftwareGl) {
        this.mapLoadingProgress = 0.92;
        this.mapLoadingLabel = 'Preparando el bosque...';
        this.emitHud();
        await this.esperarCuadro();
        if (this.disposed || this.storyStartSeq !== seq) return;
        await this.warmUpLevel2ForestShaders();
      }
    })()
      .catch(() => {
        // Non-fatal: proceed even if an optional asset failed
      })
      .finally(() => {
        if (this.disposed || this.storyStartSeq !== seq) return;
        this.mapLoadingProgress = null;
        this.mapLoadingLabel = '';
        this.launchSinglePlayerIntro();
      });
  }

  private launchSinglePlayerIntro(): void {
    this.audio.setUnderwaterFilter(false);
    this.audio.stopIntroSummerAudio();
    this.audio.setMode('pool_day');
    clearCheckpointProgress('level1_pool');

    // Rebuild Level 1 & Level 2 rigs once on confirmation
    this.applySelectedCharacters(this.selectedCatId);
    const introCast = buildSinglePlayerIntroCast(this.selectedCatId);
    this.level1Scene.setIntroCast(introCast.catIds, introCast.capturedCatId);
    this.restoreLevel2FromProgress(null, false);
    for (const enemy of this.enemies) {
      enemy.rig.root.visible = false;
    }

    this.level1Scene.reset();
    this.level1Scene.setCastVisible(true);
    this.level2Scene.setLairRootsState(false, 0, 0);
    this.cinematicFade = 0;
    this.cinematicProgress = 0;
    this.cinematicPhaseLabel = 'Valdeluna · Verano de 1984';
    this.introPlayer.reset();
    this.setIntroSceneMode('pool_day');
    this.screen = 'cinematic_pool';
    this.subtitle = null;
    this.emitHud();
  }

  public startNewCampaign(): void {
    this.openCharacterSelect();
  }

  public startLevel2Direct(fromCheckpoint = false): void {
    this.audio.unlock();
    this.audio.setUnderwaterFilter(false);
    this.audio.setMode('forest');
    this.cinematicFade = 0;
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

  public attachMultiplayerClient(
    client: MultiplayerClient,
    onReturnToLobby: () => void,
  ): void {
    this.mpUnsubEvents?.();
    this.mpClient = client;
    this.mpOnReturnToLobby = onReturnToLobby;

    this.mpUnsubEvents = client.addEventListener({
      onVozSenal: ({ de, datos }) => {
        void this.voiceChat.handleSignal(de, datos);
      },

      onMatchLoading: ({ room }) => {
        void this.preloadMultiplayerMap(room);
      },

      onMatchIntro: ({ room, intro, spawns, doors, playersState, puzzleState, tornMap, serverTime }) => {
        const curState = client.getState();
        if (!curState.room || curState.room.code !== room.code) return;
        this.mpRemainingSec = room.remainingSec;
        this.startMultiplayerIntro(
          room,
          intro,
          spawns,
          doors,
          playersState,
          serverTime,
          puzzleState,
          tornMap,
        );
      },

      onMatchStarted: ({ room, spawns, doors, hidingSpots, playersState, puzzleState, tornMap, remainingSec, serverTime }) => {
        const curState = client.getState();
        if (!curState.room || curState.room.code !== room.code) return;
        const myId = curState.playerId;
        const mySpawn = (myId && spawns[myId]) || {
          x: INICIO.x,
          y: INICIO.y,
          z: INICIO.z,
          yaw: INICIO.yaw,
        };
        this.mpRemainingSec = remainingSec;
        this.mpHidingOccupancy.clear();
        for (const [spotId, pid] of Object.entries(hidingSpots)) {
          this.mpHidingOccupancy.set(spotId, pid);
        }
        void this.startMultiplayerMatch(
          room,
          mySpawn,
          doors,
          playersState,
          serverTime,
          puzzleState,
          tornMap,
        );
      },

      onPrologoInicio: ({ room, posiciones, playersState, estado, serverTime }) => {
        const curState = client.getState();
        if (!curState.room || curState.room.code !== room.code) return;
        this.mpRemainingSec = room.remainingSec;
        const meInfo = room.players.find((p) => p.id === curState.playerId);
        const role = curState.myRole ?? meInfo?.role ?? 'rescatador';
        if (!this.arePrologueAssetsReady(role)) {
          void this.preloadMultiplayerMap(room);
          return;
        }
        this.enterPrologue(room, posiciones, playersState, estado, serverTime);
      },

      onPrologoEstado: ({ estado }) => {
        if (!this.isMultiplayer || !this.prologoActive) return;
        this.prologoEstado = estado;
        this.syncPrologueCollisions(estado);
        this.prologueStage.syncFromEstado(estado, false);
        if (estado.cruzaron.length > 0) {
          this.remotePlayers.removeActorsByIds(estado.cruzaron);
        }
        const myId = client.getState().playerId;
        if (myId && estado.cruzaron.includes(myId) && !this.prologoCrossed && !this.prologoSinking) {
          this.releasePrologueValveHold();
          this.prologoCrossed = true;
          this.cinematicFade = 1;
        }
        if (
          this.prologoActiveValve &&
          (estado.vaciado > 0 ||
            estado.corriente ||
            (this.prologoActiveValve === 'a' ? estado.a >= 1 : estado.b >= 1))
        ) {
          this.releasePrologueValveHold();
        }
        this.syncCapturedPrologueScreen(estado);
        this.emitHud();
      },

      onPrologoEvento: ({ evento }) => {
        if (!this.isMultiplayer || !this.prologoActive) return;
        this.handlePrologueEvent(evento);
      },

      onRejoinedPrologo: ({ room }) => {
        const curState = client.getState();
        if (!curState.room || curState.room.code !== room.code) return;
        this.mpRemainingSec = room.remainingSec;
        const meInfo = room.players.find((p) => p.id === curState.playerId);
        const role = curState.myRole ?? meInfo?.role ?? 'rescatador';
        if (!meInfo?.loaded || !this.arePrologueAssetsReady(role)) {
          void this.preloadMultiplayerMap(room);
        }
      },

      onRejoinedIntro: ({ room, intro, spawn, doors, playersState, puzzleState, tornMap, serverTime }) => {
        const curState = client.getState();
        if (!curState.room || curState.room.code !== room.code) return;
        this.mpRemainingSec = room.remainingSec;
        const meInfo = room.players.find((p) => p.id === curState.playerId);
        const introReady =
          this.level1Scene.isIntroAssetsLoaded() &&
          (this.introAssetsShadersWarmed || this.isSoftwareGl);
        const forestReady =
          curState.myRole === 'capturado'
            ? Boolean(this.controlRoom?.isLoaded || this.controlRoomFallback)
            : Boolean(this.level2OtherSide?.isLoaded && this.prologueStage.isLoaded);

        if (meInfo?.loaded && introReady && forestReady) {
          const spawns: Record<string, { x: number; y: number; z: number; yaw: number }> = {};
          for (const [pid, st] of Object.entries(playersState)) {
            spawns[pid] = { x: st.x, y: st.y, z: st.z, yaw: st.yaw };
          }
          if (curState.playerId && spawn) {
            spawns[curState.playerId] = spawn;
          }
          this.startMultiplayerIntro(
            room,
            intro,
            spawns,
            doors,
            playersState,
            serverTime,
            puzzleState,
            tornMap,
          );
        } else {
          void this.preloadMultiplayerMap(room);
        }
      },

      onRejoinedMatch: ({ room, spawn, doors, hidingSpots, playersState, puzzleState, tornMap, serverTime }) => {
        this.mpRemainingSec = room.remainingSec;
        this.mpHidingOccupancy.clear();
        for (const [spotId, pid] of Object.entries(hidingSpots)) {
          this.mpHidingOccupancy.set(spotId, pid);
        }
        const st = client.getState();
        if (st.myRole === 'capturado') {
          void this.startMultiplayerMatch(
            room,
            { x: INICIO.x, y: INICIO.y, z: INICIO.z, yaw: INICIO.yaw },
            doors,
            playersState,
            serverTime,
            puzzleState,
            tornMap,
          );
          return;
        }
        const meInfo = room.players.find((p) => p.id === st.playerId);
        const fallbackSpawn = spawn ?? {
          x: this.playerPos.x || INICIO.x,
          y: this.playerPos.y || INICIO.y,
          z: this.playerPos.z || INICIO.z,
          yaw: this.playerYaw,
        };
        if (
          meInfo?.loaded &&
          this.isMultiplayer &&
          this.level2OtherSide?.isLoaded &&
          this.levelId === 'level2_other_side' &&
          this.playerRig.root.visible
        ) {
          this.resetHidingState();
          this.closeTornMapPanel();
          this.playerPos.set(fallbackSpawn.x, fallbackSpawn.y, fallbackSpawn.z);
          this.playerVelY = 0;
          this.level2OtherSide.resetWorldCollisionForMatch();
          for (const d of doors) {
            this.level2OtherSide.setDoorStateFromServer(d.objectId, d.nodeName, d.closed, false);
          }
          if (puzzleState) {
            this.level2OtherSide.applyPuzzleState(puzzleState, true);
            this.syncCarriedPiecesVisuals(puzzleState);
          }
          this.level2OtherSide.syncTornMap(tornMap ?? st.tornMap ?? null, true);
          this.tornMapTexManager.sync(tornMap ?? st.tornMap ?? null);
          this.remotePlayers.syncFromSnapshot(playersState, st.playerId, serverTime);
          this.remotePlayers.resetInterpolationAfterTabResume(serverTime);
          this.syncHoldingMapVisuals();
          this.mpSendAccum = 0;
          this.showSubtitle(
            { speaker: 'Conexión', text: 'Reconectado a la sala.', tone: 'system' },
            2.6,
          );
          this.emitHud();
        } else {
          void this.preloadMultiplayerMap(room);
        }
      },

      onZonaInicio: (payload) => {
        const curState = client.getState();
        if (!curState.room || curState.room.code !== payload.room.code) return;
        if (payload.zona === 'pueblo') {
          void this.enterTownFromZonaInicio(payload);
        }
      },

      onPuebloEstado: ({ estado }) => {
        if (!this.isMultiplayer || !this.townActive) return;
        this.townEstado = estado;
        if (this.townStage?.isLoaded) {
          this.townStage.ponerLuz(estado.luz, false);
          this.townStage.ponerPorton(estado.porton, false);
          this.townStage.moverPalanca(estado.luz ? 1 : 0, false);
          this.townStage.ponerFusiblesPuestos(estado.puestos);
          this.townStage.syncSueltos(estado.sueltos);
          this.townStage.ponerSalidaVisible(estado.porton >= 1);
          if (estado.porton >= 1 && !this.townPortonCollisionOpened) {
            abrirPorton(this.townStage.collision);
            this.townPortonCollisionOpened = true;
          }
          this.syncTownCarriedFuseVisuals(estado);
        }
        if (this.townWaitingOthers && this.townReadySent) {
          this.townWaitingOthers = false;
          this.townTransitioning = false;
          if (this.reducedMotion) {
            this.townFadeInTimer = 0;
            this.cinematicFade = 0;
            this.townTransitionTitle = null;
          } else {
            this.townFadeInTimer = 0.6;
          }
        }
        this.emitHud();
      },

      onPuebloEvento: ({ evento }) => {
        if (!this.isMultiplayer || !this.townActive) return;
        this.handlePuebloEvento(evento);
      },

      onPista: (p) => {
        if (this.isMultiplayer) this.recibirPista(p);
      },

      onPuebloAviso: ({ texto }) => {
        if (!this.isMultiplayer || !this.townActive) return;
        this.showSubtitle({ speaker: 'Valdeluna', text: texto, tone: 'system' }, 3.2);
        this.emitHud();
      },

      onLabInicio: (payload) => {
        const curState = client.getState();
        if (!curState.room || curState.room.code !== payload.room.code) return;
        void this.entrarLaboratorio(payload);
      },

      onLabEstado: (estado) => {
        if (!this.isMultiplayer || !this.labActive) return;
        if (this.labEstado?.capturado && !this.labEstado.capturado.haySirena && estado.capturado?.haySirena) {
          this.audio.playRadioPowerUp();
          this.labAviso = 'Se prendió la sirena del escritorio. Sirve para llamar a los monstruos lejos de tu equipo.';
          this.labAvisoHasta = this.elapsed + 8;
        }
        this.labEstado = estado;
        this.labStage?.isLoaded && this.labStage.aplicarEstado(estado);
        this.labCabina?.aplicarEstado(estado);
        if (this.townWaitingOthers && this.townReadySent) {
          this.townWaitingOthers = false;
          this.townTransitioning = false;
          if (this.reducedMotion) {
            this.townFadeInTimer = 0;
            this.cinematicFade = 0;
            this.townTransitionTitle = null;
          } else {
            this.townFadeInTimer = 0.6;
          }
        }
        this.emitHud();
      },

      onLabEvento: (evento) => {
        if (!this.isMultiplayer || !this.labActive) return;
        this.manejarLabEvento(evento);
      },

      onArmasEstado: (estado) => {
        const antes = this.armas.mia?.tipo;
        this.armas = estado;
        if (estado.mia && estado.mia.tipo !== antes) {
          const a = ARMAS[estado.mia.tipo];
          this.audio.playItemPickup();
          this.showSubtitle({ speaker: a.nombre.charAt(0).toUpperCase() + a.nombre.slice(1), text: `${a.consejo} ${this.isTouchDevice ? 'Mantén su botón para usarla.' : 'Mantén E o clic derecho para usarla.'}`, tone: 'ally' }, 6);
        }
        this.emitHud();
      },

      onLabAviso: (texto) => {
        if (!this.isMultiplayer || !this.labActive) return;
        this.labAviso = texto;
        this.labAvisoHasta = this.elapsed + 3.2;
        if (client.getState().myRole !== 'capturado') {
          this.showSubtitle({ speaker: 'Laboratorio', text: texto, tone: 'system' }, 3.2);
        }
        this.emitHud();
      },

      onLabTraslado: (t) => {
        if (!this.isMultiplayer || !this.labActive) return;
        if (t.motivo === 'control') {
          this.soltarCapturadoLab();
          this.showSubtitle(
            { speaker: 'Laboratorio', text: 'Se abrió la sala de control. Ahora caminas con tu equipo.', tone: 'ally' },
            5,
          );
        } else {
          this.audio.playDoorSound(true, false);
        }
        this.ubicarJugador(t);
        this.mpRespawnFadeTimer = 1.5;
        this.cinematicFade = 1;
        this.emitHud();
      },

      onWorldSnapshot: ({ serverTime, remainingSec, players, heartBurnProgress, monsters, vida, guardian }) => {
        if (!this.isMultiplayer) return;
        this.mpRemainingSec = remainingSec;
        const st = client.getState();
        if (this.labActive) {
          if (guardian && this.labStage?.isLoaded) this.labStage.ponerGuardian(guardian);
          if (st.myRole === 'capturado') {
            // Por las camaras de seguridad si ve a los demas
            if (this.labCamara !== null) {
              this.remotePlayers.syncFromSnapshot(players, st.playerId, serverTime);
              this.syncMonstersFromSnapshot(monsters ?? [], serverTime);
            }
            return;
          }
        }
        if (st.myRole !== 'capturado') {
          if (this.prologoActive) {
            this.syncPrologueRemotePlayers(players, st.playerId, serverTime);
            return;
          }
          this.remotePlayers.syncFromSnapshot(players, st.playerId, serverTime);
          const pState = st.puzzleState;
          if (this.townActive && this.townStage?.isLoaded && this.townEstado) {
            this.syncTownCarriedFuseVisuals(this.townEstado);
          }
          if (!this.zonaNueva() && pState && this.level2OtherSide?.isLoaded) {
            this.remotePlayers.syncCarriedPieces(pState, (pid) =>
              this.level2OtherSide!.getPieceTemplate(pid),
            );
          }
          if (!this.zonaNueva() && this.level2OtherSide?.isLoaded) {
            this.syncHoldingMapVisuals();
          }
          if (!this.zonaNueva() && heartBurnProgress && this.level2OtherSide?.isLoaded) {
            this.level2OtherSide.updateHeartBurnProgress(heartBurnProgress);
          }
          if (typeof vida === 'number') {
            this.health = THREE.MathUtils.clamp(vida, 0, this.maxHealth);
          }
          if (monsters) {
            this.syncMonstersFromSnapshot(monsters, serverTime);
          }
        }
      },

      onMonsterEvent: (event: MonsterEvent) => {
        if (!this.isMultiplayer) return;
        const st = client.getState();
        if (st.myRole === 'capturado' && !(this.labActive && this.labCamara !== null)) return;
        if (event.tipo === 'vencido') {
          this.monsterView.vencer(event.id);
          this.armasVista?.nube(event.x, event.y, event.z, event.m === 'fantasma' ? 0xa8c9d8 : event.m === 'imitador' ? 0xb8527a : 0x4b4660);
        }
        if (event.tipo === 'acecha') {
          const mio = event.jugadorId === st.playerId;
          const cual = event.m === 'lobo' ? 'Un lobo' : event.m === 'fantasma' ? 'Un fantasma' : event.m === 'imitador' ? 'El Imitador' : 'Un demonio';
          const quien = st.room?.players.find((q) => q.id === event.jugadorId)?.name ?? 'tu amigo';
          this.acecho = { mio, texto: mio ? `${cual} te está rondando. ¡Pide ayuda!` : `${cual} ronda a ${quien}. ¡Maúlla y llámalo!`, hasta: this.elapsed + event.segundos };
          this.emitHud();
        }
        this.monsterView.evento(event, this.audio);

        if ('jugadorId' in event && event.jugadorId === st.playerId) {
          if (event.tipo === 'golpe') {
            this.health = THREE.MathUtils.clamp(event.vida, 0, this.maxHealth);
            this.damageFlash = 1.0;
            this.damageShakeTimer = 0.36;
            this.audio.playPlayerHit();
            this.audio.playCatMeow(this.selectedCatId, 'hurt');
            if (this.tornMapOpenZona) {
              this.closeTornMapPanel();
            }
            if (this.holdingMap) {
              this.setHoldingMap(false);
            }
            this.emitHud();
          } else if (event.tipo === 'apagar_linterna') {
            this.flashlightOn = false;
            this.flashlightFocused = false;
            this.mpFlashlightLockTimer = Math.max(this.mpFlashlightLockTimer, event.segundos);
            this.audio.playFlashlightClick(false);
            this.emitHud();
          } else if (event.tipo === 'descubierto') {
            if (this.hidingState !== 'none' || this.activeHidingSpot) {
              this.exitHidingSpot(false);
            }
            this.oculto = false;
            this.emitHud();
          } else if (event.tipo === 'derribado') {
            if (this.hidingState !== 'none' || this.activeHidingSpot) {
              this.resetHidingState();
            }
            this.oculto = false;
            if (this.tornMapOpenZona) {
              this.closeTornMapPanel();
            }
            if (this.holdingMap) {
              this.setHoldingMap(false);
            }
            this.emitHud();
          }
        }
      },

      onPlayerRespawn: ({ x, y, z, yaw }) => {
        if (!this.isMultiplayer) return;
        const st = client.getState();
        if (st.myRole === 'capturado') return;

        this.resetHidingState();
        this.oculto = false;
        this.clearInputs();

        this.playerPos.set(x, y, z);
        this.playerVelY = 0;
        this.postura = 'de_pie';
        this.crouchWeight = 0;
        this.proneWeight = 0;
        this.lowCeilingSquish = 0;
        this.playerYaw = yaw;
        this.playerRig.root.position.copy(this.playerPos);
        this.playerRig.root.rotation.set(0, yaw, 0);

        this.cameraYaw = normalizeAngle(yaw - Math.PI);
        this.cameraPitch = 0.24;
        this.computeChaseCamera(
          this.playerPos,
          this.cameraYaw,
          this.cameraPitch,
          this.playerRig.height,
          0,
          0,
          false,
          this.cameraCurrentPos,
          this.cameraLookAtCurrent,
        );

        this.health = VIDA_MAXIMA;
        this.stamina = this.maxStamina;
        this.exhausted = false;
        this.flashlightOn = true;
        this.flashlightFocused = false;
        this.mpFlashlightLockTimer = 0;
        this.damageFlash = 0;
        this.damageShakeTimer = 0;

        this.mpRespawnFadeTimer = 1.5;
        this.cinematicFade = 1;
        this.showSubtitle(
          this.labActive
            ? {
                speaker: 'Laboratorio',
                text: this.playerPos.z > 60 ? 'Volviste al camino del bosque.' : 'Volviste a la recepción.',
                tone: 'warning',
              }
            : this.townActive
            ? { speaker: 'Valdeluna', text: 'Volviste a la entrada del pueblo.', tone: 'warning' }
            : { speaker: 'El Otro Lado', text: 'El bosque te devolvió al agua.', tone: 'warning' },
          4.2,
        );
        this.emitHud();
      },

      onPlayerRespawnNotice: ({ playerId, playerName }) => {
        if (!this.isMultiplayer) return;
        if (playerId === client.getState().playerId) return;
        this.showSubtitle(
          {
            speaker: this.labActive ? 'Laboratorio' : this.townActive ? 'Valdeluna' : 'El Otro Lado',
            text: `${playerName} volvió al inicio.`,
            tone: 'system',
          },
          3.8,
        );
        this.emitHud();
      },

      onPuzzleState: (puzzleState, actorId, event) => {
        if (!this.isMultiplayer) return;
        const st = client.getState();
        const isCaptured = st.myRole === 'capturado';
        if (puzzleState.mainBarrierDown) {
          this.triggerTownPrefetchIfNeeded();
        }
        if (!this.zonaNueva() && !isCaptured && this.level2OtherSide?.isLoaded) {
          this.level2OtherSide.applyPuzzleState(puzzleState, false);
          this.syncCarriedPiecesVisuals(puzzleState);
        }
        if (!this.zonaNueva()) {
          this.handlePuzzleFeedback(event, actorId === st.playerId, isCaptured);
        }
        this.emitHud();
      },

      onTornMapState: (tornMap, event) => {
        if (!this.isMultiplayer) return;
        const st = client.getState();
        const isCaptured = st.myRole === 'capturado';
        this.tornMapTexManager.sync(tornMap);
        if (!isCaptured && this.level2OtherSide?.isLoaded) {
          this.level2OtherSide.syncTornMap(tornMap, false);
          this.syncHoldingMapVisuals();
        }
        if (this.tornMapOpenZona) {
          const openBox = tornMap.cajas.find((c) => c.zona === this.tornMapOpenZona);
          if (!openBox || openBox.abierta) {
            this.closeTornMapPanel();
          }
        }
        if (event?.tipo === 'fragmento_encontrado') {
          if (!isCaptured && this.level2OtherSide?.isLoaded) {
            const boxPos = this.level2OtherSide.getTornMapBoxPos(event.zona);
            this.audio.playMapBoxOpen(
              boxPos ? { x: boxPos.x, y: boxPos.y + 0.4, z: boxPos.z } : undefined,
            );
          }
          const text = event.completo
            ? `Fragmento del ${event.zona} encontrado (${event.total} de 3). El mapa está completo. Alguien dejó una equis`
            : `Fragmento del ${event.zona} encontrado (${event.total} de 3)`;
          this.showSubtitle(
            {
              speaker: event.catName,
              text,
              tone: 'ally',
            },
            event.completo ? 6.0 : 4.2,
          );
        } else if (event?.tipo === 'marca_capturado' && !isCaptured) {
          const nowMs = Date.now();
          if (nowMs - this.lastMapMarkNoticeAt >= 5000) {
            this.lastMapMarkNoticeAt = nowMs;
            this.showSubtitle(
              {
                speaker: 'Mapa',
                text: 'El capturado marcó un lugar en el mapa',
                tone: 'ally',
              },
              4.2,
            );
          }
        }
        this.emitHud();
      },

      onMapMelodiaClue: ({ zona, notes }) => {
        if (!this.isMultiplayer) return;
        if (this.tornMapOpenZona !== zona) return;
        this.playTornMapMelodySequence(notes);
      },

      onMapBoxFeedback: ({ zona, ok }) => {
        if (!this.isMultiplayer) return;
        if (!ok) {
          this.audio.playMapBoxError();
          this.damageShakeTimer = Math.max(this.damageShakeTimer, 0.22);
          if (this.tornMapOpenZona === zona) {
            this.tornMapErrorNonce += 1;
          }
          this.emitHud();
        }
      },

      onMapBatteryGranted: () => {
        if (!this.isMultiplayer) return;
        this.audio.playPickup();
        this.battery = Math.min(this.maxBattery, this.battery + FLASHLIGHT_BALANCE.batteryPickupRestore);
        this.showSubtitle(
          {
            speaker: 'Alijo',
            text: `Pila recogida (+${FLASHLIGHT_BALANCE.batteryPickupRestore}% batería de linterna).`,
            tone: 'ally',
          },
          2.6,
        );
        this.emitHud();
      },

      onHeartBurned: ({ heartId, burnedCount, heartsRequired, mainBarrierDown }) => {
        if (!this.isMultiplayer) return;
        const pos = this.level2OtherSide?.getObjectWorldPos(heartId) ?? undefined;
        const audioPos = pos ? { x: pos.x, y: pos.y, z: pos.z } : undefined;
        this.audio.playHeartBurnBurst(audioPos);
        if (mainBarrierDown) {
          this.triggerTownPrefetchIfNeeded();
          this.audio.playBarrierLower();
          this.showSubtitle(
            {
              speaker: 'Portal abierto',
              text: `¡Corazones quemados (${burnedCount}/${heartsRequired})! La barrera principal ha cedido. Reúnanse en el portal.`,
              tone: 'ally',
            },
            5.0,
          );
        } else {
          this.showSubtitle(
            {
              speaker: 'Progreso',
              text: `Corazón de raíz destruido (${burnedCount}/${heartsRequired}).`,
              tone: 'ally',
            },
            3.6,
          );
        }
        this.emitHud();
      },

      onMatchVictory: () => {
        if (!this.isMultiplayer) return;
        this.cancelPoolGpuRelease();
        this.cancelMatch5sMetricLog();
        this.audio.playPortalVictory();
        if (document.pointerLockElement) {
          document.exitPointerLock?.();
        }
        this.clearInputs();
        if (this.labActive && !client.getState().victory?.laboratorio?.atrapado) void this.volverACasa();
        this.emitHud();
      },

      onDoorUpdated: (door, actorId) => {
        if (!this.isMultiplayer || !this.level2OtherSide?.isLoaded) return;
        const applied = this.level2OtherSide.setDoorStateFromServer(
          door.objectId,
          door.nodeName,
          door.closed,
          false,
        );
        if (applied) {
          const ctrl = this.level2OtherSide.findDoor(door.objectId, door.nodeName);
          if (ctrl) {
            if (actorId === client.getState().playerId) {
              this.audio.playDoorSound(door.closed, ctrl.isFurniture);
            } else {
              this.audio.playDoorSound(door.closed, ctrl.isFurniture, {
                x: ctrl.worldCenter.x,
                y: ctrl.worldCenter.y,
                z: ctrl.worldCenter.z,
              });
            }
          }
        }
      },

      onHidingUpdated: (spotId, occupiedBy) => {
        if (!this.isMultiplayer) return;
        const myId = client.getState().playerId;
        if (occupiedBy) {
          this.mpHidingOccupancy.set(spotId, occupiedBy);
          if (this.activeHidingSpot?.id === spotId && occupiedBy !== myId) {
            this.playerPos.copy(this.hidingGlideStartPos);
            this.playerYaw = this.hidingGlideStartYaw;
            this.resetHidingState();
            this.showSubtitle(
              { speaker: 'Escondite', text: 'Ese escondite ya está ocupado.', tone: 'system' },
              2.2,
            );
          }
        } else {
          this.mpHidingOccupancy.delete(spotId);
        }
      },

      onPosCorrection: (x, y, z) => {
        if (!this.isMultiplayer) return;
        if (client.getState().myRole === 'capturado') return;
        this.playerPos.set(x, y, z);
        this.playerVelY = 0;
        this.playerRig.root.position.copy(this.playerPos);
      },

      onPlayerSound: ({ catId, kind, x, y, z, mood, on }) => {
        if (!this.isMultiplayer || (!this.isInOtherSide() && !this.isInTown() && !this.isInLab())) return;
        if (client.getState().myRole === 'capturado') return;
        const pos = { x, y, z };
        if (kind === 'meow') {
          this.audio.playCatMeow(catId, mood === 'calm' ? 'relief' : 'warn', pos);
        } else if (kind === 'flashlight') {
          this.audio.playFlashlightClick(Boolean(on), pos);
        }
      },

      onChatMessage: (message) => {
        if (!this.isMultiplayer) return;
        if (message.senderRole === 'capturado') {
          this.prologoLatestCapturedMsg = message.text;
        }
        const st = client.getState();
        if (message.senderId !== st.playerId) {
          this.walkieSignalTimer = WALKIE_SIGNAL_DURATION_SEC;
        }
        if (st.myRole !== 'capturado') return;
        if (message.senderId === st.playerId) return;
        if (this.labActive) this.audio.playWalkieCue();
        if (this.controlRoomActive && this.controlRoomStation !== 'phone') {
          this.audio.playWalkieCue();
          this.controlRoom?.triggerPhoneIncoming();
          this.showSubtitle(
            {
              speaker: 'Teléfono',
              text: `Mensaje de ${message.senderName}`,
              tone: 'ally',
            },
            3.8,
          );
          this.emitHud();
        }
      },

      onRoleChanged: ({ room, role }) => {
        if (role === 'capturado') {
          if (room.phase === 'loading') {
            this.mpLoadSeq += 1;
            this.mpLoadingActive = false;
            this.mapLoadingProgress = null;
            this.mapLoadingLabel = '';
            this.mapLoadingError = null;
            this.monsterView.clear();
            this.emitHud();
            return;
          }
          if (room.phase === 'playing') {
            void this.transitionToCapturedRoleMidMatch(room);
          }
        }
      },

      onTimeUp: () => {
        if (!this.isMultiplayer && !this.mpLoadingActive) return;
        this.exitMultiplayerMatch(true);
        this.emitHud();
      },

      onMatchEnded: ({ message }) => {
        if (!this.isMultiplayer && !this.mpLoadingActive) return;
        this.exitMultiplayerMatch(true);
        this.showSubtitle(
          { speaker: 'El Otro Lado', text: message, tone: 'warning' },
          4.5,
        );
        this.emitHud();
      },

      onError: (code, message) => {
        if (!this.isMultiplayer && !this.mpLoadingActive) return;
        if (code === 'DOOR_BLOCKED' || code === 'DOOR_TOO_FAR' || code === 'DOOR_LOCKED') {
          this.showSubtitle({ speaker: 'Puerta', text: message, tone: 'system' }, 2.6);
          this.emitHud();
        } else if (code === 'ACTION_TOO_FAR' || code === 'ACTION_INVALID' || code === 'WRONG_ROLE') {
          if (this.prologoActive) {
            this.releasePrologueValveHold();
          }
          this.showSubtitle(
            { speaker: 'Acción', text: message, tone: 'system' },
            this.prologoActive ? 4.0 : 2.4,
          );
          this.emitHud();
        } else if (code === 'HIDING_OCCUPIED' || code === 'HIDING_TOO_FAR') {
          if (this.hidingState !== 'none') {
            this.playerPos.copy(this.hidingGlideStartPos);
            this.playerYaw = this.hidingGlideStartYaw;
            this.resetHidingState();
          }
          this.showSubtitle({ speaker: 'Escondite', text: message, tone: 'system' }, 2.2);
          this.emitHud();
        } else if (code === 'CHAT_OUT_OF_RANGE') {
          if (this.prologoActive) {
            this.showSubtitle({ speaker: 'Tele', text: message, tone: 'system' }, 3.2);
            this.emitHud();
          }
        } else if (code === 'RECONNECT_EXPIRED' || code === 'ROOM_NOT_FOUND') {
          this.exitMultiplayerMatch(true);
          this.showSubtitle({ speaker: 'Conexión', text: message, tone: 'warning' }, 4.5);
          this.emitHud();
        }
      },

      onStateChange: (st) => {
        this.voiceChat.syncRoom(st.room, st.playerId, st.joinSeq);
        if (this.isMultiplayer && st.room?.phase === 'lobby') {
          this.exitMultiplayerMatch(true);
          return;
        }
        if (this.isMultiplayer) {
          this.emitHud();
        }
      },
    });
  }

  private handlePuzzleFeedback(event: string | undefined, isLocalActor: boolean, isCaptured: boolean): void {
    if (!event) return;
    if (event === 'key_collected') {
      if (isLocalActor) this.audio.playItemPickup();
      if (!isCaptured && this.level2OtherSide?.isLoaded) {
        this.level2OtherSide.triggerHouseBlackout(60);
        const frontDoorPos = this.level2OtherSide.getHouseFrontDoorPos();
        const doorAudioPos = frontDoorPos
          ? { x: frontDoorPos.x, y: frontDoorPos.y, z: frontDoorPos.z }
          : undefined;
        this.audio.playFrontDoorKnock(doorAudioPos);
        this.mpBlackoutCreakDelays = [1.8, 4.1, 7.2, 10.6];
        if (this.level2OtherSide.isPointInHouse(this.playerPos)) {
          this.showSubtitle(
            { speaker: 'Casa', text: 'Algo entró. Escóndanse.', tone: 'warning' },
            4.8,
          );
          return;
        }
      }
      this.showSubtitle({ speaker: 'Progreso', text: 'El grupo encontró la llave de la casa.', tone: 'ally' }, 3.2);
    } else if (event === 'back_door_unlocked') {
      this.showSubtitle({ speaker: 'Progreso', text: 'Puerta trasera destrabada. El bosque está abierto.', tone: 'ally' }, 3.2);
    } else if (event === 'walkie_collected') {
      if (isLocalActor) this.audio.playItemPickup();
      this.showSubtitle({ speaker: 'Progreso', text: 'Walkie recogido: comunicación directa disponible.', tone: 'ally' }, 3.2);
    } else if (event.startsWith('piece_picked:')) {
      if (isLocalActor) this.audio.playItemPickup();
    } else if (event.startsWith('piece_placed:')) {
      if (isLocalActor) this.audio.playItemPickup();
      this.showSubtitle({ speaker: 'Torre de radio', text: 'Pieza instalada en la torre de radio.', tone: 'system' }, 2.8);
    } else if (event === 'radio_powered') {
      const pos = this.level2OtherSide?.getObjectWorldPos('torre_radio');
      this.audio.playRadioPowerUp(!isCaptured && pos ? { x: pos.x, y: pos.y, z: pos.z } : undefined);
      this.showSubtitle(
        {
          speaker: 'Torre de radio',
          text: isCaptured
            ? '¡Señal recibida! Ya tienes las instrucciones en consola.'
            : '¡Torre de radio encendida! El capturado ya tiene señal.',
          tone: 'ally',
        },
        4.2,
      );
    } else if (event === 'valve_error') {
      this.audio.playValveErrorSlam();
      this.showSubtitle(
        { speaker: 'Válvulas', text: 'Orden incorrecto: las válvulas volvieron a su posición inicial.', tone: 'warning' },
        3.4,
      );
    } else if (event.startsWith('valve_turned:')) {
      const vid = event.split(':')[1];
      const pos = this.level2OtherSide?.getObjectWorldPos(vid);
      this.audio.playValveTurn(!isCaptured && pos ? { x: pos.x, y: pos.y, z: pos.z } : undefined);
    } else if (event === 'lake_drained') {
      const pos = this.level2OtherSide?.getObjectWorldPos('compuerta');
      this.audio.playValveTurn(!isCaptured && pos ? { x: pos.x, y: pos.y, z: pos.z } : undefined);
      this.audio.playBarrierLower();
      this.showSubtitle(
        { speaker: 'Lago', text: '¡Compuerta abierta! El agua del lago está bajando.', tone: 'ally' },
        4.2,
      );
    } else if (event.startsWith('clock_tick:')) {
      const cid = event.split(':')[1];
      const pos = this.level2OtherSide?.getObjectWorldPos(cid);
      this.audio.playClockTick(!isCaptured && pos ? { x: pos.x, y: pos.y, z: pos.z } : undefined);
    } else if (event === 'clocks_solved') {
      this.audio.playClockChimes();
      this.audio.playBarrierLower();
      this.showSubtitle(
        { speaker: 'Relojes', text: '¡Los tres relojes suenan al unísono! Se abrió el paso junto a la cabaña.', tone: 'ally' },
        4.4,
      );
    } else if (event.startsWith('crystal_rotated:')) {
      const idx = Number(event.split(':')[1] ?? 0);
      const pos = this.level2OtherSide?.getObjectWorldPos(`cristal_${idx + 1}`);
      this.audio.playCrystalRotate(!isCaptured && pos ? { x: pos.x, y: pos.y, z: pos.z } : undefined);
    } else if (event === 'mine_lamp_on') {
      this.audio.playRadioPowerUp();
      this.showSubtitle(
        { speaker: 'Mina', text: 'La lámpara de la mina se ha encendido.', tone: 'ally' },
        3.4,
      );
    } else if (event === 'mine_solved') {
      const pos = this.level2OtherSide?.getObjectWorldPos('receptor');
      this.audio.playMineSolved(!isCaptured && pos ? { x: pos.x, y: pos.y, z: pos.z } : undefined);
      this.showSubtitle(
        { speaker: 'Mina', text: '¡El rayo alcanzó el receptor! Los pétalos se abren.', tone: 'ally' },
        4.2,
      );
    }
  }

  private syncCarriedPiecesVisuals(puzzleState: PublicPuzzleState | null): void {
    if (!this.level2OtherSide?.isLoaded) return;
    const myId = this.mpClient?.getState().playerId ?? null;
    this.remotePlayers.syncCarriedPieces(puzzleState, (pid) =>
      this.level2OtherSide!.getPieceTemplate(pid),
    );

    let myDesired: PieceId | null = null;
    if (puzzleState && myId) {
      for (const pid of ['plato', 'varilla', 'bobina'] as const) {
        if (!puzzleState.pieces[pid].placed && puzzleState.pieces[pid].holderId === myId) {
          myDesired = pid;
          break;
        }
      }
    }

    if (this.localCarriedPieceId === myDesired) return;
    if (this.localCarriedPieceNode) {
      this.localCarriedPieceNode.parent?.remove(this.localCarriedPieceNode);
      this.localCarriedPieceNode = null;
    }
    this.localCarriedPieceId = myDesired;
    if (myDesired) {
      const tpl = this.level2OtherSide.getPieceTemplate(myDesired);
      if (tpl) {
        const clone = tpl.clone(true);
        clone.scale.setScalar(0.68);
        clone.position.set(0, 0.22, -0.24);
        clone.rotation.set(0.25, Math.PI, 0);
        clone.traverse((c) => {
          if (c instanceof THREE.Mesh) {
            c.castShadow = false;
            c.receiveShadow = true;
            c.userData.sharedGeometry = true;
          }
        });
        const attachParent = this.playerRig.body ?? this.playerRig.root;
        attachParent.add(clone);
        this.localCarriedPieceNode = clone;
      }
    }
  }

  private setHoldingMap(open: boolean): void {
    if (this.holdingMap === open) return;
    this.holdingMap = open;
    if (open) {
      this.flashlightFocused = false;
      this.batSwingTimer = 0;
    }
    this.syncHoldingMapVisuals();
  }

  public triggerToggleMap(): void {
    if (!this.isMultiplayer || !this.mpClient || this.screen !== 'playing') return;
    if (this.prologoActive) return;
    const st = this.mpClient.getState();
    if (st.myRole === 'capturado') return;
    if (this.labActive) {
      this.showSubtitle(
        { speaker: 'Plano', text: 'El plano lo tiene quien está en la sala de control. Pregúntale.', tone: 'system' },
        3,
      );
      this.emitHud();
      return;
    }
    if (this.townActive) {
      if (this.townWaitingOthers || this.townTransitioning) return;
      this.townMapOpen = !this.townMapOpen;
      this.townMapHudSyncAccum = 0;
      this.emitHud();
      return;
    }
    if (this.holdingMap) {
      this.setHoldingMap(false);
      this.emitHud();
      return;
    }
    // Cannot pull out while hidden or while a lock panel is open
    if (this.hidingState !== 'none' || this.activeHidingSpot || this.tornMapOpenZona) return;
    if (!hasAnyFragment(st.tornMap)) {
      this.showSubtitle(
        { speaker: 'Mapa', text: 'Aún no tienen ningún fragmento', tone: 'system' },
        2.6,
      );
      this.emitHud();
      return;
    }
    this.tornMapTexManager.sync(st.tornMap);
    this.setHoldingMap(true);
    this.emitHud();
  }

  public closeTornMapView(): void {
    if (!this.holdingMap) return;
    this.setHoldingMap(false);
    this.emitHud();
  }

  public closeTownMapView(): void {
    if (!this.townMapOpen) return;
    this.townMapOpen = false;
    this.emitHud();
  }

  private sendTownActionRateLimited(accion: AccionPueblo, key: string): void {
    const now = performance.now();
    if (key === this.lastTownActionKey && now - this.lastTownActionAtMs < 400) {
      return;
    }
    this.lastTownActionKey = key;
    this.lastTownActionAtMs = now;
    this.mpClient?.sendPuebloAccion(accion);
    this.audio.playSelectTick();
  }

  private syncTownCarriedFuseVisuals(estado: EstadoPueblo | null): void {
    if (!this.townStage?.isLoaded) return;
    const myId = this.mpClient?.getState().playerId ?? null;
    this.remotePlayers.syncTownCarriedFuses(estado?.llevan ?? null, () =>
      this.townStage?.cloneFuseForCarry() ?? null,
    );

    const localCarry = Boolean(
      myId && estado && (estado.llevan[myId] ?? 0) > 0 && !this.controlRoomActive,
    );
    if (localCarry) {
      if (!this.localCarriedFuseNode) {
        const fuse = this.townStage.cloneFuseForCarry();
        if (fuse) {
          fuse.position.set(0.18, 0.24, -0.22);
          fuse.rotation.set(0.18, 0.3, 0.35);
          const attachParent = this.playerRig.body ?? this.playerRig.root;
          attachParent.add(fuse);
          this.localCarriedFuseNode = fuse;
        }
      }
      if (this.localCarriedFuseNode) {
        this.localCarriedFuseNode.visible = this.settings.cameraView !== 'first_person';
      }
    } else if (this.localCarriedFuseNode) {
      this.localCarriedFuseNode.visible = false;
    }
  }

  private syncHoldingMapVisuals(): void {
    if (!this.level2OtherSide?.isLoaded) return;
    const getTpl = () => this.level2OtherSide?.getOpenMapTemplate() ?? null;
    const applyTex = (obj: THREE.Object3D) => this.tornMapTexManager.applyToObject(obj);

    this.remotePlayers.syncHoldingMapNodes(getTpl, applyTex);

    if (this.holdingMap) {
      if (!this.localHoldingMapNode) {
        const tpl = getTpl();
        if (tpl) {
          const clone = tpl.clone(true);
          clone.traverse((c) => {
            if (c instanceof THREE.Mesh) {
              c.castShadow = false;
              c.receiveShadow = false;
              c.userData.sharedGeometry = true;
              if (Array.isArray(c.material)) {
                c.material = c.material.map((m) => m.clone());
              } else if (c.material) {
                c.material = c.material.clone();
              }
            }
          });
          applyTex(clone);
          clone.scale.setScalar(0.8);
          clone.position.set(0, 0.06, 0.42);
          clone.rotation.set(-0.38, Math.PI, 0);
          const attachParent = this.playerRig.body ?? this.playerRig.root;
          attachParent.add(clone);
          this.localHoldingMapNode = clone;
        }
      }
      if (this.localHoldingMapNode) {
        this.localHoldingMapNode.visible = this.settings.cameraView !== 'first_person';
      }
    } else if (this.localHoldingMapNode) {
      this.localHoldingMapNode.visible = false;
    }
  }

  private syncHeldWalkieVisuals(dt: number): void {
    if (this.walkieSignalTimer > 0) {
      this.walkieSignalTimer = Math.max(0, this.walkieSignalTimer - dt);
    }
    const signalVisible = this.walkieSignalTimer > 0;
    const st = this.mpClient?.getState();
    const holderId = st?.puzzleState?.walkieHolderId ?? null;
    const myId = st?.playerId ?? null;

    this.remotePlayers.syncWalkieNodes(holderId, signalVisible);
    this.level2OtherSide?.setWalkieSignal(signalVisible && holderId === null);

    const localHasWalkie = Boolean(holderId && myId && holderId === myId && !this.controlRoomActive);
    if (localHasWalkie) {
      if (!this.localHoldingWalkieNode) {
        const walkie = createWalkieInstance({ held: true });
        if (walkie) {
          walkie.position.set(0, -0.14, 0.08);
          walkie.rotation.set(-0.35, 0, 0);
          const attachParent = this.playerRig.leftArm ?? this.playerRig.body ?? this.playerRig.root;
          attachParent.add(walkie);
          this.localHoldingWalkieNode = walkie;
        }
      }
      if (this.localHoldingWalkieNode) {
        this.localHoldingWalkieNode.visible = this.settings.cameraView !== 'first_person';
        setWalkieSignalVisible(this.localHoldingWalkieNode, signalVisible);
      }
    } else if (this.localHoldingWalkieNode) {
      this.localHoldingWalkieNode.visible = false;
      setWalkieSignalVisible(this.localHoldingWalkieNode, false);
    }
  }

  public cancelMultiplayerLoading(): void {
    this.mpLoadSeq += 1;
    this.mpLoadingActive = false;
    this.exitPrologue();
    this.disposeTownStage();
    this.resetMultiplayerIntroState();
    this.monsterView.clear();
    if (!this.soloLoadingActive) {
      this.mapLoadingProgress = null;
      this.mapLoadingLabel = '';
      this.mapLoadingError = null;
    }
    this.isMultiplayer = false;
    this.emitHud();
  }

  public retryTownLoad(): void {
    if (this.labUltimoInicio) {
      this.townLoadingError = null;
      this.emitHud();
      void this.entrarLaboratorio(this.labUltimoInicio);
      return;
    }
    if (!this.townLastZonaInicio) return;
    this.townLoadingError = null;
    this.emitHud();
    void this.enterTownFromZonaInicio(this.townLastZonaInicio);
  }

  // ---------- Laboratorio Meridiano ----------

  /** Todos cruzaron el anillo: se carga el patio de la casa y salen por un portal, de dia. */
  private async volverACasa(): Promise<void> {
    const seq = ++this.regresoSeq;
    const sala = this.mpClient?.getState().room;
    if (!sala) return;
    this.cinematicFade = 1;
    this.subtitle = null;
    this.subtitleTimer = 0;
    this.acecho = null;
    try {
      await this.level1Scene.loadIntroAssets(this.settings.quality, this.renderer.capabilities.getMaxAnisotropy());
      if (!this.prologueStage.isLoaded) await this.prologueStage.load(this.renderer.capabilities.getMaxAnisotropy());
    } catch {
      // Sin los modelos de la casa igual se ve el patio con la piscina
    }
    if (seq !== this.regresoSeq || this.disposed || !this.labActive) return;
    this.dejarCamaraLab();
    this.labStage?.setVisible(false);
    this.monsterView.clear();
    this.remotePlayers.clear();
    if (this.armasVista) { this.armasVista.dispose(); this.armasVista = null; }
    this.flashlight.intensity = 0;
    this.flashlightBeamCone.visible = false;
    this.setIntroSceneMode('pool_day');
    this.level1Scene.setCastVisible(false);
    this.level1Scene.setDemonVisible(false);
    this.level1Scene.setAbyssStain(0, 0);
    this.level1Scene.setWaterStill(true);
    this.applyPrologueSkyAndWater(0);
    this.moonLight.shadow.autoUpdate = true;
    this.scene.environmentIntensity = 0.3;
    if (this.prologueStage.isLoaded) {
      this.level1Scene.setOldShackMeshesVisible(false);
      this.level1Scene.setHouseDoorsOpenForPrologue(true);
      this.prologueStage.reset();
      this.prologueStage.setVisible(true);
    }
    const gatos = sala.players.slice(0, 5).map((p) =>
      this.library.createCatRig(p.catId, this.textures.contactShadow, { withBat: false, showFlashlight: false }),
    );
    this.regreso = new RegresoCasa(gatos);
    this.scene.add(this.regreso.grupo);
    this.audio.setMode('title');
    this.audio.setCicadasActive(true, false, 0.045);
    this.emitHud();
  }

  private actualizarRegreso(dt: number): void {
    const r = this.regreso;
    if (!r) return;
    this.cinematicFade = Math.max(0, this.cinematicFade - dt / 1.2);
    this.level1Scene.updateWater(this.elapsed, 0);
    const antes = r.listo;
    r.update(dt, this.elapsed, this.reducedMotion, this.camera, (s, i) => {
      if (s === 'sale') this.audio.playProloguePortalCross();
      else if (s === 'cierra') this.audio.playPolePowerDown();
      else this.audio.playCatMeow(this.mpClient?.getState().room?.players[i]?.catId ?? this.selectedCatId, 'relief');
    });
    if (antes !== r.listo) this.emitHud();
  }

  private cerrarRegreso(): void {
    this.regresoSeq++;
    if (!this.regreso) return;
    this.regreso.dispose();
    this.regreso = null;
    this.prologueStage.reset();
    this.prologueStage.setVisible(false);
    this.level1Scene.setCastVisible(true);
    this.level1Scene.setOldShackMeshesVisible(true);
    this.level1Scene.setHouseDoorsOpenForPrologue(false);
    this.level1Scene.setWaterStill(false);
    this.audio.stopIntroSummerAudio();
    this.introDaylightActive = false;
    this.level1Scene.setDaylight(false);
  }

  private cerrarLaboratorio(): void {
    this.cerrarRegreso();
    this.labActive = false;
    this.labEstado = null;
    this.labUltimoInicio = null;
    this.labPanel = null;
    this.labObjetivo = null;
    this.labSostiene = null;
    this.labToqueSostenido = false;
    this.labAviso = null;
    this.labDentro = 0;
    this.dejarCamaraLab();
    if (this.labStage) {
      if (this.monsterView.group.parent === this.labStage.group) this.labStage.group.remove(this.monsterView.group);
      this.labStage.dispose();
      this.labStage = null;
    }
    if (this.scene.fog === this.labFog) this.scene.fog = this.sceneFog;
  }

  /** Deja de mirar por una camara de seguridad y devuelve la camara del juego a la normalidad. */
  private dejarCamaraLab(): void {
    this.labCamara = null;
    if (!this.labCabina) return;
    this.labCabina.dispose();
    this.labCabina = null;
    this.applyResolutionSize();
    this.camera.aspect = (this.container.clientWidth || window.innerWidth) / Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.updateProjectionMatrix();
  }

  private yaCruceLab(): boolean {
    const id = this.mpClient?.getState().playerId;
    return this.labActive && Boolean(id && this.labEstado?.cruzaron.includes(id));
  }

  private ubicarJugador(p: { x: number; y: number; z: number; yaw: number }): void {
    this.clearInputs();
    this.playerPos.set(p.x, p.y, p.z);
    this.playerVelY = 0;
    this.postura = 'de_pie';
    this.crouchWeight = 0;
    this.proneWeight = 0;
    this.lowCeilingSquish = 0;
    this.visualWallPullback = 0;
    this.cameraObstacleFactor = 1.0;
    this.playerYaw = p.yaw;
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.set(0, p.yaw, 0);
    this.cameraYaw = normalizeAngle(p.yaw - Math.PI);
    this.cameraPitch = 0.22;
    this.computeChaseCamera(
      this.playerPos,
      this.cameraYaw,
      this.cameraPitch,
      this.playerRig.height,
      0,
      0,
      false,
      this.cameraCurrentPos,
      this.cameraLookAtCurrent,
    );
    this.camera.position.copy(this.cameraCurrentPos);
    this.camera.lookAt(this.cameraLookAtCurrent);
    this.camera.updateMatrixWorld(true);
  }

  private async entrarLaboratorio(payload: LabInicioPayload): Promise<void> {
    const seq = ++this.mpLoadSeq;
    const cancelado = (): boolean => seq !== this.mpLoadSeq || this.disposed;
    const targetCode = payload.room.code;

    this.cancelPoolGpuRelease();
    this.cancelMatch5sMetricLog();
    this.pendingWakeMetricLog = false;
    this.exitPrologue();
    this.resetMultiplayerIntroState();
    this.closeTornMapPanel();
    this.resetHidingState();
    this.clearInputs();

    this.isMultiplayer = true;
    this.mpLoadingActive = false;
    this.mapLoadingProgress = null;
    this.mapLoadingLabel = '';
    this.mapLoadingError = null;
    this.mpRemainingSec = payload.remainingSec;
    this.mpFlashlightLockTimer = 0;
    this.mpRespawnFadeTimer = 0;
    this.mpBlackoutCreakDelays.length = 0;
    this.mpNearPhonePost = false;

    const st = this.mpClient?.getState();
    const myId = st?.playerId ?? null;
    const myInfo = payload.room.players.find((p) => p.id === myId);
    if (myInfo) this.applySelectedCharacters(myInfo.catId);

    this.townReadySent = false;
    this.townWaitingOthers = false;
    this.townTransitioning = true;
    this.townFadeInTimer = 0;
    this.townLoadingError = null;
    this.townTransitionTitle = 'Laboratorio Meridiano';
    this.townTransitionLabel = 'Siguiendo el camino...';
    this.townTransitionProgress = 0;
    this.audio.unlock();
    this.audio.setUnderwaterFilter(false);
    this.audio.stopTownMissionAudio();

    // Fundido a negro antes de soltar el mapa anterior
    const animar = this.screen === 'playing' && !this.reducedMotion && this.cinematicFade < 0.99;
    this.screen = 'playing';
    if (animar) {
      const desde = this.cinematicFade;
      const t0 = performance.now();
      for (;;) {
        const u = Math.min(1, (performance.now() - t0) / 600);
        this.cinematicFade = THREE.MathUtils.lerp(desde, 1, u);
        this.emitHud();
        if (u >= 1) break;
        await this.esperarCuadro();
        if (cancelado()) return;
      }
    } else {
      this.cinematicFade = 1;
      this.emitHud();
    }

    // El pueblo, el bosque y la sala de control 3D salen de la memoria antes de cargar
    const titulo = this.townTransitionTitle;
    if (this.controlRoomActive || this.controlRoomFallback || this.controlRoom) this.disposeControlRoom();
    this.disposeTownStage();
    this.labUltimoInicio = payload;
    this.labActive = true;
    this.labEstado = this.mpClient?.getState().labState ?? payload.estado;
    this.levelId = 'level4_lab';
    this.townTransitioning = true;
    this.townTransitionTitle = titulo;
    this.townTransitionProgress = 0.02;
    this.releaseForestGpuForTown();
    if (this.localCarriedPieceNode) {
      this.localCarriedPieceNode.parent?.remove(this.localCarriedPieceNode);
      this.localCarriedPieceNode = null;
    }
    this.localCarriedPieceId = null;
    this.holdingMap = false;
    if (this.localHoldingMapNode) this.localHoldingMapNode.visible = false;
    this.remotePlayers.clear();
    this.monsterView.clear();
    this.emitHud();

    const inicio = performance.now();
    let etapa: LabStage | null = null;
    try {
      await Promise.all([loadWalkieTemplate().catch(() => null), this.monsterView.cargar()]);
      if (cancelado()) return;
      etapa = new LabStage();
      etapa.configurar(this.activeQuality, this.renderer.capabilities.getMaxAnisotropy(), !this.isSoftwareGl);
      await etapa.load((p, texto) => {
        if (cancelado()) return;
        this.townTransitionProgress = 0.08 + p * 0.82;
        this.townTransitionLabel = texto;
        this.emitHud();
      });
      if (cancelado()) {
        etapa.dispose();
        return;
      }
    } catch (err) {
      etapa?.dispose();
      if (cancelado()) return;
      this.townTransitionProgress = null;
      this.townTransitionLabel = '';
      this.townLoadingError =
        err instanceof Error && err.message
          ? `No se pudo cargar el laboratorio: ${err.message}`
          : 'No se pudo cargar el laboratorio. Intenta de nuevo.';
      this.cinematicFade = 1;
      this.emitHud();
      return;
    }

    const sala = this.mpClient?.getState().room;
    if (!sala || sala.code !== targetCode || sala.phase !== 'playing') {
      etapa.dispose();
      return;
    }

    this.labStage = etapa;
    this.scene.add(etapa.group);
    etapa.group.add(this.monsterView.group);
    this.monsterView.group.visible = true;
    this.labEstado = this.mpClient?.getState().labState ?? payload.estado;
    etapa.aplicarEstado(this.labEstado, true);
    etapa.ponerGuardian(this.labEstado.guardian);

    this.health = VIDA_MAXIMA;
    this.stamina = this.maxStamina;
    this.exhausted = false;
    this.battery = this.maxBattery;
    this.flashlightOn = true;
    this.flashlightFocused = false;
    this.damageFlash = 0;
    this.damageShakeTimer = 0;
    this.oculto = false;
    this.mpSendAccum = 0;
    this.ally.rig.root.visible = false;
    this.fpHandRig.root.visible = false;
    if (this.playerRig.flashlightPivot) this.playerRig.flashlightPivot.visible = true;
    this.remotePlayers.applyQuality(this.activeQuality);
    this.monsterView.applyQuality(this.activeQuality);
    this.ubicarJugador((myId && payload.spawns[myId]) || { ...INICIOS_LAB[0], y: 0 });
    const capturado = this.mpClient?.getState().myRole === 'capturado';
    this.remotePlayers.syncFromSnapshot(payload.playersState, myId, payload.serverTime);
    this.setActiveSceneVisibility('level4_lab');
    this.mostrarJugadorLab(!capturado);

    this.townTransitionLabel = 'Preparando el laboratorio...';
    this.townTransitionProgress = 0.94;
    this.emitHud();
    await this.esperarCuadro();
    if (cancelado()) return;
    const datos = await this.warmUpTownForMatch(seq);
    if (cancelado()) return;
    console.info(
      `[Umbral84][Laboratorio] listo en ${((performance.now() - inicio) / 1000).toFixed(2)} s · draw calls=${datos.calls} · triángulos=${datos.triangles}`,
    );

    this.audio.setMode('forest');
    this.townTransitionProgress = null;
    this.townTransitionLabel = '';
    this.townReadySent = true;
    this.townWaitingOthers = true;
    if (capturado) this.exitPointerLockSafely();
    this.emitHud();
    this.mpClient?.sendZonaLista('laboratorio');
  }

  private mostrarJugadorLab(si: boolean): void {
    this.gameplayActorsGroup.visible = si;
    this.playerRig.root.visible = si;
    if (!si) {
      this.flashlight.intensity = 0;
      this.flashlightBeamCone.visible = false;
    }
  }

  /** Un rescatador pasa al panel porque el capturado se fue. */
  private pasarACapturadoLab(): void {
    this.clearInputs();
    this.labPanel = null;
    this.labSostiene = null;
    this.labObjetivo = null;
    this.activeInteractPrompt = null;
    this.exitPointerLockSafely();
    this.mostrarJugadorLab(false);
    this.remotePlayers.clear();
    this.monsterView.clear();
    this.audio.playCrtBootStatic();
    if (this.labStage?.isLoaded) this.mpClient?.sendZonaLista('laboratorio');
    this.emitHud();
  }

  /** Cayo el Guardian: el capturado deja el panel y camina. */
  private soltarCapturadoLab(): void {
    this.dejarCamaraLab();
    this.setCameraProjection(CAMERA_BALANCE.thirdPersonFov, CAMERA_BALANCE.thirdPersonNear);
    this.remotePlayers.clear();
    this.monsterView.clear();
    this.health = VIDA_MAXIMA;
    this.stamina = this.maxStamina;
    this.battery = this.maxBattery;
    this.flashlightOn = true;
    this.mostrarJugadorLab(true);
    this.setActiveSceneVisibility('level4_lab');
    this.audio.playPrologueDoorOpen();
  }

  public elegirCamaraLab(id: string | null): void {
    if (!this.labActive || !this.labStage?.isLoaded || this.mpClient?.getState().myRole !== 'capturado') return;
    this.mpClient.sendLabCamara(id);
    this.remotePlayers.clear();
    this.monsterView.clear();
    this.labCabina?.ponerCamara(id);
    if (id === null) {
      this.labCamara = null;
    } else {
      const vista = this.labStage.vistaCamara(id);
      if (!vista) return;
      this.labCamara = id;
      this.setCameraProjection(72, 0.1);
      this.camera.position.copy(vista.pos);
      this.camera.lookAt(vista.mira);
      this.camera.updateMatrixWorld(true);
      this.audio.playSelectTick();
    }
    this.emitHud();
  }

  private abrirCabinaLab(): LabCabina {
    if (this.labCabina) return this.labCabina;
    const c = new LabCabina(this.activeQuality, {
      accion: (a) => this.mpClient?.sendLabAccion(a),
      camara: (id) => this.elegirCamaraLab(id),
      nota: (n, larga) => this.audio.playMaullidoNota(n, larga),
      telefono: () => this.onTelefonoLab?.(),
      tono: (t) => this.audio.playSirena(t, undefined, 0.22, 0.42),
      sonido: (s) => {
        if (s === 'palanca') this.audio.playPowerCutClick();
        else if (s === 'cinta') this.audio.playCrtBootStatic();
        else if (s === 'nada') this.audio.playMapBoxError();
        else this.audio.playSelectTick();
      },
    });
    this.labCabina = c;
    if (this.labEstado) c.aplicarEstado(this.labEstado);
    this.elegirCamaraLab(this.labCamara ?? 'camara_p1_recepcion');
    return c;
  }

  /** Lo que hace el capturado con el dedo, el mouse o el teclado. x, y de toque entre -1 y 1. */
  public cabinaLab(o: { girar?: [number, number]; tocar?: [number, number]; voltear?: number; zona?: ZonaCabina | null }): void {
    const c = this.labCabina;
    if (!c || !this.labActive) return;
    this.audio.unlock();
    if (o.girar) c.girar(o.girar[0], o.girar[1]);
    if (o.tocar) c.tocar(o.tocar[0], o.tocar[1]);
    if (o.voltear) c.voltear(o.voltear);
    if (o.zona !== undefined) c.irA(o.zona);
    if (!o.girar) this.emitHud();
  }

  /** La camara de seguridad va al monitor, unas veces por segundo; el cuarto, a toda la pantalla. */
  private dibujarCabinaLab(): void {
    const c = this.labCabina;
    if (!c) return;
    const cada = this.activeQuality === 'low' ? 1 / 12 : 1 / 24;
    if (this.labCamara !== null && this.elapsed - this.labMonitorEn >= cada) {
      this.labMonitorEn = this.elapsed;
      if (Math.abs(this.camera.aspect - 16 / 9) > 0.001) {
        this.camera.aspect = 16 / 9;
        this.camera.updateProjectionMatrix();
      }
      this.renderer.setRenderTarget(c.pantalla);
      this.renderer.clear();
      this.renderer.render(this.scene, this.camera);
      this.renderer.setRenderTarget(null);
    }
    this.renderer.render(c.escena, c.camara);
  }

  public accionLab(accion: AccionLab): void {
    if (!this.labActive) return;
    this.mpClient?.sendLabAccion(accion);
    this.audio.playSelectTick();
  }

  public cerrarPanelLab(): void {
    if (!this.labPanel) return;
    this.labPanel = null;
    this.clearInputs();
    this.emitHud();
  }

  /** Luz de afuera a adentro en 0,4 s. El edificio trae su propia luz calculada. */
  private aplicarLuzLab(dt: number, dentro: boolean): void {
    const paso = dt / 0.4;
    this.labDentro = THREE.MathUtils.clamp(this.labDentro + (dentro ? paso : -paso), 0, 1);
    const k = this.labDentro;
    this.sceneBgColor.copy(this.labColorFuera).lerp(this.labColorDentro, k);
    this.labFog.color.copy(this.sceneBgColor);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.56, 0.3, k);
    this.moonLight.intensity = THREE.MathUtils.lerp(0.86, 0, k);
    this.moonLight.shadow.autoUpdate = k < 0.99;
    this.scene.environmentIntensity = THREE.MathUtils.lerp(0.24, 0.1, k);
  }

  private actualizarLab(dt: number): void {
    if (!this.labStage?.isLoaded) return;
    this.aplicarLuzLab(dt, this.labStage.update(dt, this.elapsed, this.playerPos, this.reducedMotion));
  }

  private actualizarLabCapturado(dt: number): void {
    if (!this.labStage?.isLoaded || !this.mpClient) return;
    const lienzo = this.renderer.domElement;
    this.abrirCabinaLab().update(dt, this.elapsed, this.reducedMotion, lienzo.clientWidth / Math.max(1, lienzo.clientHeight));
    if (this.labCamara === null) return;
    const ahora = this.mpClient.getEstimatedServerTime();
    this.remotePlayers.update(dt, this.elapsed, ahora, this.camera.position, this.labStage.world, this.audio);
    this.monsterView.update(dt, ahora, this.camera.position, this.audio);
    // La camara cuelga del techo: el piso que hay que dibujar es el de abajo
    this._camForwardDir.copy(this.camera.position).y -= 2.6;
    this.aplicarLuzLab(10, this.labStage.update(dt, this.elapsed, this._camForwardDir, this.reducedMotion));
    // La camara de seguridad no lleva linterna: ve un poco mejor en lo oscuro
    this.hemiLight.intensity = 1.1;
    this.scene.environmentIntensity = 0.3;
  }

  /** Lo que el rescatador puede usar desde donde esta. El servidor revisa todo de nuevo. */
  private interactuarLab(oprimio: boolean): void {
    this.mpNearPhonePost = TELEFONOS.some(
      (t) => Math.hypot(t.x - this.playerPos.x, t.z - this.playerPos.z) < 3 && Math.abs(t.y - this.playerPos.y) < 2.2,
    );
    const yo = this.mpClient?.getState().playerId ?? null;
    const estado = this.labEstado;
    let mira: MiraLab | undefined;
    if (estado?.etapa === 'subestacion') {
      const d = this.camera.getWorldDirection(this._camForwardDir);
      mira = { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z, dx: d.x, dz: d.z };
    }
    const objetivo = estado && yo ? objetivoLab(estado, this.playerPos, yo, mira) : null;
    this.labStage?.resaltarCuchilla(objetivo?.cuchilla ?? null);
    // Cada bocina suelta su maullido cuando alguien se acerca: asi se sabe cual es cual
    const bocina = objetivo?.modo === 'bocina' ? objetivo.id : '';
    if (bocina && bocina !== this.labBocinaOida) this.audio.playMaullidoNota(objetivo!.nota ?? 0, false, BOCINAS[objetivo!.nota ?? 0], 0.6);
    this.labBocinaOida = bocina;
    const antes = this.activeInteractPrompt;
    this.labObjetivo = objetivo;
    this.activeInteractTarget = null;
    const arma = objetivo || this.labPanel ? null : this.objetivoArma();
    this.activeInteractPrompt = this.labPanel ? null : (objetivo?.texto ?? arma?.texto ?? null);
    if (arma && oprimio) this.mpClient?.sendArmaAccion(arma.accion);
    if (antes !== this.activeInteractPrompt) this.emitHud();

    if (this.labPanel && objetivo?.panel !== this.labPanel) this.cerrarPanelLab();

    // Soltar la tecla. Si se alejo no se avisa: el servidor suelta la turbina sin contarlo como error
    const s = this.labSostiene;
    if (s) {
      const sigue = this.keys.has('KeyR') || this.labToqueSostenido;
      if (objetivo?.id !== s.id) this.labSostiene = null;
      else if (!sigue) this.soltarAccionLab();
      return;
    }
    if (!oprimio || !objetivo || this.labPanel) return;
    switch (objetivo.modo) {
      case 'pulsar':
        if (objetivo.accion) this.accionLab(objetivo.accion);
        break;
      case 'mantener':
        if (!this.keys.has('KeyR') && !this.labToqueSostenido) break; // ya solto: fue solo un toque
        if (objetivo.accion) this.accionLab(objetivo.accion);
        this.labSostiene = { modo: 'mantener', id: objetivo.id, nota: 0, desde: performance.now() };
        break;
      case 'bocina':
        this.labSostiene = { modo: 'bocina', id: objetivo.id, nota: objetivo.nota ?? 0, desde: this.labOprimioEn };
        if (!this.keys.has('KeyR') && !this.labToqueSostenido) this.soltarAccionLab();
        break;
      case 'panel':
        this.labPanel = objetivo.panel ?? null;
        this.clearInputs();
        this.exitPointerLockSafely();
        this.audio.playSelectTick();
        this.emitHud();
        break;
      default:
        break;
    }
  }

  /** Se llama al soltar la tecla o el dedo, sin esperar al siguiente cuadro: en la turbina cada decima cuenta. */
  private soltarAccionLab(): void {
    const s = this.labSostiene;
    this.labSostiene = null;
    if (!s || !this.isInLab() || this.labObjetivo?.id !== s.id) return;
    if (s.modo === 'mantener') {
      this.mpClient?.sendLabAccion({ accion: 'soltar_turbina' });
      return;
    }
    this.mpClient?.sendLabAccion({
      accion: 'maullar_bocina',
      nota: s.nota,
      larga: this.labSoltoEn - s.desde >= LARGA_MS,
    });
  }

  private manejarLabEvento(ev: EventoLabCliente): void {
    const decir = (text: string, tone: SubtitleCue['tone'] = 'ally', seg = 4.5): void => {
      this.showSubtitle({ speaker: 'Laboratorio', text, tone }, seg);
      this.emitHud();
    };
    const nombre = (id: string): string =>
      this.mpClient?.getState().room?.players.find((p) => p.id === id)?.name ?? 'Alguien';
    const yo = this.mpClient?.getState().playerId;
    switch (ev.tipo) {
      case 'l_chispa':
        this.labStage?.saltoCuchillas(this.elapsed);
        this.audio.playValveErrorSlam(SUBESTACION);
        break;
      case 'l_entrada':
        this.audio.playRadioPowerUp();
        decir('La entrada tiene luz. Ya pueden pasar.');
        break;
      case 'l_alarma':
        this.audio.playMapBoxError();
        decir('Sonó la alarma. Algo la oyó.', 'warning');
        break;
      case 'l_escaleras':
        this.audio.playPrologueDoorOpen();
        decir('Se abrieron las escaleras. Bajen al sótano.');
        break;
      case 'l_turbina': {
        const t = TURBINAS[ev.n];
        if (ev.bien) this.audio.playValveTurn(t);
        else this.audio.playValveErrorSlam(t);
        break;
      }
      case 'l_energia':
        this.audio.playRadioPowerUp();
        decir('Volvió la energía al laboratorio.');
        break;
      case 'l_sello':
        this.audio.playCheckpoint();
        if (ev.sello !== 'energia') decir(ev.sello === 'quimico' ? 'Se abrió el sello químico.' : 'Se abrió el sello de sonido.');
        break;
      case 'l_humo':
        this.audio.playValveErrorSlam();
        decir('Mezcla equivocada. ¡Salgan de Biología!', 'warning');
        break;
      case 'l_vertido':
        this.audio.playItemPickup();
        break;
      case 'l_nota':
        this.audio.playMaullidoNota(ev.nota, ev.larga, BOCINAS[ev.nota]);
        break;
      case 'l_eco':
        this.audio.playMonsterGrowl(BOCINAS[ev.nota]);
        break;
      case 'l_pozo_abierto':
        this.audio.playBarrierLower();
        decir('El Pozo está abierto. Bajen todos al sótano.', 'warning');
        break;
      case 'l_pelea':
        this.audio.playDemonRevealThump();
        decir('El Guardián está aquí. Alumbren todos sus núcleos a la vez.', 'warning', 5.5);
        break;
      case 'l_control_abierto':
        this.audio.playPrologueDoorOpen();
        decir('¡El Guardián cayó! El anillo quedó abierto: por ahí se vuelve a casa.', 'ally', 6);
        break;
      case 'l_palancas':
        decir('Suban las tres palancas para abrir el portal.');
        break;
      case 'l_palanca':
        this.audio.playPowerCutClick();
        break;
      case 'l_portal_inestable':
        this.audio.playRadioPowerUp();
        decir('El portal está abierto, pero no aguanta mucho.', 'warning');
        break;
      case 'l_cruzo':
        this.audio.playProloguePortalCross();
        if (ev.jugadorId !== yo) decir(`${nombre(ev.jugadorId)} cruzó el portal.`);
        break;
      case 'l_ultimo':
        decir(ev.jugadorId === yo ? '¡Solo faltas tú! Suelta todo y corre al portal.' : `Solo falta ${nombre(ev.jugadorId)}.`, 'warning');
        break;
      case 'l_sirena':
        if (this.labCabina) this.audio.playSirena(ev.tono, undefined, 0.5);
        else this.audio.playSirena(ev.tono, { x: ev.x, y: ev.y + 2, z: ev.z });
        break;
      case 'l_portal_cerrado':
        this.audio.playPolePowerDown();
        decir('Se cerró un portal.');
        break;
      case 'g_fase':
        this.audio.playDemonRevealThump();
        if (ev.fase === 2) decir('El Guardián se protegió y abrió portales. ¡Acaben con lo que salga!', 'warning', 5.5);
        else decir('¡Creció! Luz a los núcleos y agua encima.', 'warning', 5.5);
        break;
      case 'l_telefono':
        this.audio.playClockChimes({ x: ev.x, y: ev.y, z: ev.z });
        break;
      case 'g_despierta':
        decir('Algo grande se despertó en el sótano.', 'warning');
        break;
      case 'g_aullido':
        this.audio.playDistantGrowl({ x: ev.x, y: ev.y, z: ev.z });
        break;
      case 'g_anuncia':
        this.audio.playMonsterGrowl(this.labEstado?.guardian);
        break;
      case 'g_aturdido':
        this.audio.playMonsterStun(this.labEstado?.guardian);
        decir('¡Está en el piso! Que enciendan el anillo.', 'warning');
        break;
      case 'g_se_levanta':
        decir('Se levantó. Alúmbrenlo otra vez.', 'warning');
        break;
      case 'g_arrastrado':
        this.audio.playHeartBurnBurst();
        break;
      default:
        break;
    }
  }

  private handlePuebloEvento(evento: EventoPuebloCliente): void {
    if (evento.tipo === 'porton_abierto') {
      if (this.townStage?.isLoaded) {
        this.townStage.ponerPorton(1, false);
        this.townStage.ponerSalidaVisible(true);
        if (!this.townPortonCollisionOpened) {
          abrirPorton(this.townStage.collision);
          this.townPortonCollisionOpened = true;
        }
      }
      this.audio.playBarrierLower();
      this.showSubtitle(
        { speaker: 'Valdeluna', text: 'El portón del norte se abrió por completo.', tone: 'ally' },
        4.2,
      );
      this.emitHud();
    } else if (evento.tipo === 'luz') {
      this.townStage?.ponerLuz(true, false);
      this.townStage?.moverPalanca(1, false);
      this.audio.playRadioPowerUp();
      this.showSubtitle(
        { speaker: 'Valdeluna', text: 'Volvió la luz al pueblo. El portón comenzó a abrirse.', tone: 'ally' },
        4.5,
      );
      this.emitHud();
    } else if (evento.tipo === 'campana') {
      this.townStage?.sonarCampana();
      const bellPos = this.townStage?.getIglesiaCampanaWorldPos() ?? {
        x: PUNTO_CAMPANA.x,
        y: PUNTO_CAMPANA.y + 8.5,
        z: PUNTO_CAMPANA.z,
      };
      this.audio.playChurchBell(bellPos);
    } else if (evento.tipo === 'pista') {
      this.showSubtitle({ speaker: 'Valdeluna', text: evento.texto, tone: 'ally' }, 4.5);
      this.emitHud();
    }
  }

  private disposeTownStage(): void {
    this.audio.stopTownMissionAudio();
    this.townActive = false;
    this.townMapOpen = false;
    this.townMapHudSyncAccum = 0;
    this.lastTownActionKey = '';
    this.lastTownActionAtMs = 0;
    this.townEstado = null;
    this.townPortonCollisionOpened = false;
    this.townReadySent = false;
    this.townWaitingOthers = false;
    this.townTransitioning = false;
    this.townFadeInTimer = 0;
    this.townTransitionTitle = null;
    this.townTransitionLabel = '';
    this.townTransitionProgress = null;
    this.townLoadingError = null;
    this.townLastZonaInicio = null;
    this.townPrefetchTriggered = false;
    if (this.localCarriedFuseNode) {
      this.localCarriedFuseNode.parent?.remove(this.localCarriedFuseNode);
      this.localCarriedFuseNode = null;
    }
    this.remotePlayers.clearTownCarriedFuses();
    if (this.townStage) {
      if (this.monsterView.group.parent === this.townStage.group) {
        this.townStage.group.remove(this.monsterView.group);
      }
      this.townStage.group.parent?.remove(this.townStage.group);
      this.townStage.dispose();
      this.townStage = null;
    }
    this.scene.fog = this.sceneFog;
    this.cerrarLaboratorio();
  }

  private async warmUpTownForMatch(seq: number): Promise<{ calls: number; triangles: number }> {
    let calls = 0;
    let triangles = 0;
    const etapa = this.labActive ? this.labStage : this.townStage;
    if (this.disposed || this.isSoftwareGl || !etapa?.isLoaded || this.isWarmingShaders) {
      return { calls, triangles };
    }
    const deadline = performance.now() + 6000;
    const isAborted = () => this.disposed || seq !== this.mpLoadSeq;
    let cleanupShowcase: (() => void) | null = null;
    this.isWarmingShaders = true;
    try {
      this.monsterView.group.visible = true;
      this.remotePlayers.group.visible = true;
      const forwardX = Math.sin(this.playerYaw);
      const forwardZ = Math.cos(this.playerYaw);
      cleanupShowcase = this.monsterView.showWarmupShowcase(
        new THREE.Vector3(
          this.playerPos.x + forwardX * 9,
          this.playerPos.y,
          this.playerPos.z + forwardZ * 9,
        ),
      );
      etapa.update(0.016, this.elapsed, this.playerPos, this.reducedMotion);
      this.camera.updateMatrixWorld(true);
      await this.awaitWithDeadline(this.compilarEscena(), deadline);
      if (isAborted()) return { calls, triangles };
      if (this.postProcess?.isEnabled()) {
        this.postProcess.withSceneRenderTarget(() => {
          this.renderer.render(this.scene, this.camera);
        });
        calls = this.renderer.info.render.calls;
        triangles = this.renderer.info.render.triangles;
        this.postProcess.render(this.elapsed, 0, this.reducedMotion, false);
      } else {
        this.renderer.render(this.scene, this.camera);
        calls = this.renderer.info.render.calls;
        triangles = this.renderer.info.render.triangles;
      }
    } catch {
      // Non-fatal fallback
    } finally {
      cleanupShowcase?.();
      this.isWarmingShaders = false;
    }
    return { calls, triangles };
  }

  private async enterTownFromZonaInicio(payload: {
    zona: ZonaPartida;
    room: RoomSnapshot;
    spawns: Record<string, { x: number; y: number; z: number; yaw: number }>;
    playersState: Record<string, RemotePlayerSnapshot>;
    estado: EstadoPueblo;
    remainingSec: number;
    serverTime: number;
  }): Promise<void> {
    this.cerrarLaboratorio();
    this.townLastZonaInicio = payload;
    const seq = ++this.mpLoadSeq;
    const targetCode = payload.room.code;

    this.cancelPoolGpuRelease();
    this.cancelMatch5sMetricLog();
    this.pendingWakeMetricLog = false;
    this.exitPrologue();
    this.resetMultiplayerIntroState();
    this.closeTornMapPanel();
    this.resetHidingState();
    this.clearInputs();

    this.isMultiplayer = true;
    this.mpLoadingActive = false;
    this.mapLoadingProgress = null;
    this.mapLoadingLabel = '';
    this.mapLoadingError = null;
    this.mpRemainingSec = payload.remainingSec;
    this.mpFlashlightLockTimer = 0;
    this.mpRespawnFadeTimer = 0;
    this.mpBlackoutCreakDelays.length = 0;
    this.mpNearPhonePost = false;

    this.townEstado = payload.estado;
    this.townPortonCollisionOpened = false;
    this.townReadySent = false;
    this.townWaitingOthers = false;
    this.townTransitioning = true;
    this.townFadeInTimer = 0;
    this.townLoadingError = null;
    this.townTransitionTitle = 'Valdeluna';
    this.townTransitionLabel = 'Entrando a Valdeluna...';
    this.townTransitionProgress = 0;

    this.audio.unlock();
    this.audio.setUnderwaterFilter(false);

    const st = this.mpClient?.getState();
    const myId = st?.playerId ?? null;
    const myInfo = payload.room.players.find((p) => p.id === myId);
    if (myInfo) {
      this.applySelectedCharacters(myInfo.catId);
    }
    const isCaptured = (myInfo?.role ?? st?.myRole) === 'capturado';

    const shouldAnimateFadeOut =
      this.screen === 'playing' && !this.reducedMotion && this.cinematicFade < 0.99;
    this.screen = 'playing';
    if (shouldAnimateFadeOut) {
      const startFade = this.cinematicFade;
      const fadeStartMs = performance.now();
      while (true) {
        const u = Math.min(1, (performance.now() - fadeStartMs) / 600);
        this.cinematicFade = THREE.MathUtils.lerp(startFade, 1, u);
        this.emitHud();
        if (u >= 1) break;
        await this.esperarCuadro();
        if (seq !== this.mpLoadSeq || this.disposed) return;
      }
    } else {
      this.cinematicFade = 1;
      this.emitHud();
    }

    if (seq !== this.mpLoadSeq || this.disposed) return;

    // Release forest/pool/prologue GPU memory before uploading town meshes & textures
    this.releaseForestGpuForTown();
    if (this.localCarriedPieceNode) {
      this.localCarriedPieceNode.parent?.remove(this.localCarriedPieceNode);
      this.localCarriedPieceNode = null;
    }
    this.localCarriedPieceId = null;
    this.holdingMap = false;
    if (this.localHoldingMapNode) {
      this.localHoldingMapNode.visible = false;
    }
    this.remotePlayers.clear();
    this.monsterView.clear();

    const loadStartMs = performance.now();

    if (isCaptured) {
      this.townActive = true;
      this.levelId = 'level3_town';
      this.townStage?.setVisible(false);
      this.townTransitionLabel = 'Cargando sala de control...';
      this.townTransitionProgress = 0.25;
      this.emitHud();

      const ok = await this.ensureControlRoomLoaded();
      if (seq !== this.mpLoadSeq || this.disposed) return;

      if (!this.controlRoomWarmedUp && !this.isSoftwareGl && this.controlRoom?.isLoaded) {
        this.townTransitionLabel = 'Preparando sala de control...';
        this.townTransitionProgress = 0.8;
        this.emitHud();
        await this.esperarCuadro();
        if (seq !== this.mpLoadSeq || this.disposed) return;
        await this.warmUpControlRoomForMatch(seq);
        if (seq !== this.mpLoadSeq || this.disposed) return;
      }

      this.ally.rig.root.visible = false;
      this.fpHandRig.root.visible = false;
      if (ok && this.controlRoom?.isLoaded) {
        this.enterControlRoomScene(false);
        this.controlRoom.setMainScreenText(null);
      } else {
        this.enterControlRoomFallback();
      }
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }

      const currentRoom = this.mpClient?.getState().room;
      if (!currentRoom || currentRoom.code !== targetCode || currentRoom.phase !== 'playing') {
        return;
      }
      this.townTransitionProgress = null;
      this.townTransitionLabel = '';
      this.townReadySent = true;
      this.townWaitingOthers = true;
      this.emitHud();
      this.mpClient?.sendZonaLista('pueblo');
      return;
    }

    // Rescuer path: load common assets (walkie + monsters) and TownStage without touching level2OtherSide
    let nextStage: TownStage | null = null;
    try {
      this.townTransitionLabel = 'Cargando criaturas y equipo...';
      this.townTransitionProgress = 0.08;
      this.emitHud();

      await Promise.all([loadWalkieTemplate().catch(() => null), this.monsterView.cargar()]);
      if (seq !== this.mpLoadSeq || this.disposed) return;

      if (this.localCarriedFuseNode) {
        this.localCarriedFuseNode.parent?.remove(this.localCarriedFuseNode);
        this.localCarriedFuseNode = null;
      }
      this.remotePlayers.clearTownCarriedFuses();
      if (this.townStage) {
        this.townStage.group.parent?.remove(this.townStage.group);
        this.townStage.dispose();
        this.townStage = null;
      }

      nextStage = new TownStage();
      nextStage.setRendererCapabilities(
        this.renderer.capabilities.getMaxAnisotropy(),
        !this.isSoftwareGl,
        this.isTouchDevice,
      );
      nextStage.setQuality(this.activeQuality);

      await nextStage.load((info) => {
        if (seq !== this.mpLoadSeq || this.disposed) return;
        this.townTransitionProgress = 0.12 + info.progress * 0.78;
        this.townTransitionLabel = info.label;
        this.emitHud();
      });
      if (seq !== this.mpLoadSeq || this.disposed) {
        nextStage.dispose();
        return;
      }
    } catch (err) {
      nextStage?.dispose();
      if (seq !== this.mpLoadSeq || this.disposed) return;
      this.townTransitionProgress = null;
      this.townTransitionLabel = '';
      this.townLoadingError =
        err instanceof Error && err.message
          ? `No se pudo cargar Valdeluna: ${err.message}`
          : 'No se pudo cargar Valdeluna. Intenta de nuevo.';
      this.cinematicFade = 1;
      this.emitHud();
      return;
    }

    const currentRoom = this.mpClient?.getState().room;
    if (!currentRoom || currentRoom.code !== targetCode || currentRoom.phase !== 'playing') {
      nextStage.dispose();
      return;
    }

    this.townStage = nextStage;
    this.scene.add(nextStage.group);
    nextStage.group.add(this.monsterView.group);
    this.monsterView.group.visible = true;
    this.townActive = true;
    this.townMapOpen = false;
    this.levelId = 'level3_town';

    // Apply initial town mission visual & collision state (including reconnect / late-join)
    nextStage.ponerLuz(payload.estado.luz, true);
    nextStage.ponerPorton(payload.estado.porton, true);
    nextStage.moverPalanca(payload.estado.luz ? 1 : 0, true);
    nextStage.ponerFusiblesPuestos(payload.estado.puestos);
    nextStage.syncSueltos(payload.estado.sueltos);
    nextStage.ponerSalidaVisible(payload.estado.porton >= 1);
    if (payload.estado.porton >= 1) {
      abrirPorton(nextStage.collision);
      this.townPortonCollisionOpened = true;
    }

    const mySpawn = (myId && payload.spawns[myId]) || {
      x: INICIOS_PUEBLO[0].x,
      y: INICIOS_PUEBLO[0].y,
      z: INICIOS_PUEBLO[0].z,
      yaw: INICIOS_PUEBLO[0].yaw,
    };
    this.playerPos.set(mySpawn.x, mySpawn.y, mySpawn.z);
    this.playerVelY = 0;
    this.playerYaw = mySpawn.yaw;
    this.cameraYaw = normalizeAngle(mySpawn.yaw - Math.PI);
    this.cameraPitch = 0.22;
    this.postura = 'de_pie';
    this.crouchWeight = 0;
    this.proneWeight = 0;
    this.lowCeilingSquish = 0;
    this.visualWallPullback = 0;
    this.cameraObstacleFactor = 1.0;
    this.oculto = false;
    this.health = VIDA_MAXIMA;
    this.stamina = this.maxStamina;
    this.exhausted = false;
    this.battery = this.maxBattery;
    this.flashlightOn = true;
    this.flashlightFocused = false;
    this.damageFlash = 0;
    this.damageShakeTimer = 0;
    this.mpSendAccum = 0;

    this.playerRig.root.visible = true;
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.set(0, this.playerYaw, 0);
    if (this.playerRig.flashlightPivot) {
      this.playerRig.flashlightPivot.visible = true;
    }
    this.ally.rig.root.visible = false;

    this.remotePlayers.applyQuality(this.activeQuality);
    this.monsterView.applyQuality(this.activeQuality);
    this.remotePlayers.syncFromSnapshot(payload.playersState, myId, payload.serverTime);
    this.syncTownCarriedFuseVisuals(payload.estado);
    this.syncHeldWalkieVisuals(0);

    this.setActiveSceneVisibility('level3_town');
    this.computeChaseCamera(
      this.playerPos,
      this.cameraYaw,
      this.cameraPitch,
      this.playerRig.height,
      0,
      0,
      false,
      this.cameraCurrentPos,
      this.cameraLookAtCurrent,
    );
    this.camera.position.copy(this.cameraCurrentPos);
    this.camera.lookAt(this.cameraLookAtCurrent);
    this.camera.updateMatrixWorld(true);

    // Prewarm shaders before signaling zona_lista
    this.townTransitionLabel = 'Preparando Valdeluna...';
    this.townTransitionProgress = 0.94;
    this.emitHud();
    await this.esperarCuadro();
    if (seq !== this.mpLoadSeq || this.disposed) return;
    const warmupStats = await this.warmUpTownForMatch(seq);
    if (seq !== this.mpLoadSeq || this.disposed) return;

    const loadSec = ((performance.now() - loadStartMs) / 1000).toFixed(2);
    console.info(
      `[Umbral84][Pueblo] listo en ${loadSec} s · draw calls=${warmupStats.calls || this.renderer.info.render.calls} · triángulos=${warmupStats.triangles || this.renderer.info.render.triangles}`,
    );

    this.audio.setMode('forest');
    this.townTransitionProgress = null;
    this.townTransitionLabel = '';
    this.townReadySent = true;
    this.townWaitingOthers = true;
    this.emitHud();
    this.mpClient?.sendZonaLista('pueblo');
  }

  public retryMultiplayerLoad(): void {
    const room = this.mpClient?.getState().room;
    if (!room) return;
    this.mapLoadingError = null;
    this.emitHud();
    void this.preloadMultiplayerMap(room);
  }

  private resetMultiplayerIntroState(): void {
    this.mpIntroActive = false;
    this.mpIntroIsPoolPhase = false;
    this.mpIntroStartedAt = 0;
    this.mpIntroDurationSec = MP_INTRO_DURATION_SEC;
    this.mpIntroRole = null;
    this.mpIntroCastConfig = null;
    this.mpIntroWakeEntered = false;
    this.mpIntroWakeCueFlags.clear();
    this.mpIntroCapturedBootSec = null;
    this.mpIntroHudThrottle = 0;
    this.mpIntroPlayer.reset();
  }

  private async ensureOtherSideLoaded(): Promise<boolean> {
    if (!this.level2OtherSide) {
      this.level2OtherSide = new Level2OtherSideScene();
      this.level2OtherSide.setRendererCapabilities(
        this.renderer.capabilities.getMaxAnisotropy(),
        !this.isSoftwareGl,
        this.isTouchDevice,
      );
      this.level2OtherSide.group.add(this.monsterView.group);
      this.scene.add(this.level2OtherSide.group);
    }

    if (this.monsterView.group.parent !== this.level2OtherSide.group) {
      this.level2OtherSide.group.add(this.monsterView.group);
    }

    if (this.level2OtherSide.isLoaded) {
      return true;
    }

    if (this.otherSideLoadPromise) {
      if (this.mpLoadingActive || this.soloLoadingActive) {
        if (this.mapLoadingProgress === null) {
          this.mapLoadingProgress = 0.05;
          this.mapLoadingLabel = 'Cargando El Otro Lado...';
          this.emitHud();
        }
      }
      return this.otherSideLoadPromise;
    }

    const sceneRef = this.level2OtherSide;
    if (this.mpLoadingActive || this.soloLoadingActive) {
      this.mapLoadingProgress = 0.02;
      this.mapLoadingLabel = 'Cargando El Otro Lado...';
      this.emitHud();
    }

    this.otherSideLoadPromise = (async () => {
      try {
        await sceneRef.load((info) => {
          if (this.mpLoadingActive || this.soloLoadingActive) {
            this.mapLoadingProgress = info.progress;
            this.mapLoadingLabel = info.label;
            this.emitHud();
          }
        });
        return true;
      } catch (err) {
        if (this.mpLoadingActive || this.soloLoadingActive) {
          this.mapLoadingProgress = null;
          this.mapLoadingLabel = '';
          this.showSubtitle(
            {
              speaker: 'Error de carga',
              text:
                err instanceof Error
                  ? err.message
                  : 'No se pudo cargar el mapa nuevo de exploración.',
              tone: 'warning',
            },
            5.0,
          );
          this.emitHud();
        }
        return false;
      } finally {
        this.otherSideLoadPromise = null;
        if (!this.mpLoadingActive && !this.soloLoadingActive) {
          this.mapLoadingProgress = null;
          this.mapLoadingLabel = '';
        }
      }
    })();

    const ok = await this.otherSideLoadPromise;
    if (ok) {
      this.mapLoadingProgress = null;
      this.mapLoadingLabel = '';
      this.emitHud();
    }
    return ok;
  }

  private arePrologueAssetsReady(role: PlayerRole): boolean {
    if (role === 'capturado') {
      return Boolean(this.controlRoom?.isLoaded || this.controlRoomFallback);
    }
    return this.level1Scene.isIntroAssetsLoaded() && this.prologueStage.isLoaded;
  }

  private warmUpPrologueStageShaders(): Promise<void> {
    if (this.disposed || this.isSoftwareGl || this.prologueShadersWarmed || !this.prologueStage.isLoaded) {
      return Promise.resolve();
    }
    if (this.prologueWarmPromise) {
      return this.prologueWarmPromise;
    }

    this.prologueWarmPromise = (async () => {
      let enteredWarm = false;
      let savedL1Vis = false;
      let savedL2Vis = false;
      let savedOtherVis = false;
      let savedActorsVis = false;
      let savedSelectVis = false;
      let savedTitleVis = false;
      let savedTitleCover = false;
      let savedWaterDarkness = 0;
      let savedWaterOpacity = 0.82;
      let savedIntroActorsVis = false;
      let savedDemonVis = false;
      let savedDaylight = false;
      let savedPrologueVis = false;
      let savedCamPos: THREE.Vector3 | null = null;
      let savedCamQuat: THREE.Quaternion | null = null;
      let savedCamFov = this.camera.fov;

      try {
        if (this.disposed || this.isWarmingShaders) return;
        enteredWarm = true;
        savedL1Vis = this.level1Scene.group.visible;
        savedL2Vis = this.level2Scene.group.visible;
        savedOtherVis = this.level2OtherSide?.group.visible ?? false;
        savedActorsVis = this.gameplayActorsGroup.visible;
        savedSelectVis = this.characterSelectGroup.visible;
        savedTitleVis = this.titleScene.group.visible;
        savedTitleCover = this.level1Scene.isTitleCoverMode();
        savedWaterDarkness = this.level1Scene.getWaterDarkness();
        savedWaterOpacity = this.level1Scene.waterMat.opacity;
        savedIntroActorsVis = this.level1Scene.introActorsGroup.visible;
        savedDemonVis = this.level1Scene.demonRoot.visible;
        savedDaylight = this.level1Scene.isDaylight();
        savedPrologueVis = this.prologueStage.group.visible;
        savedCamPos = this.camera.position.clone();
        savedCamQuat = this.camera.quaternion.clone();
        savedCamFov = this.camera.fov;

        this.isWarmingShaders = true;
        this.level1Scene.group.visible = true;
        this.level2Scene.group.visible = false;
        if (this.level2OtherSide) this.level2OtherSide.group.visible = false;
        this.gameplayActorsGroup.visible = false;
        this.characterSelectGroup.visible = false;
        this.titleScene.group.visible = false;
        this.level1Scene.setDaylight(true);
        this.level1Scene.setCastVisible(false);
        this.level1Scene.setDemonVisible(false);
        this.prologueStage.setVisible(true);
        this.camera.fov = CAMERA_BALANCE.thirdPersonFov;
        this.camera.updateProjectionMatrix();
        this.camera.position.set(7.5, 3.2, 10.5);
        this.camera.lookAt(-3.5, 0.8, -6.0);
        await this.compilarEscena();
        if (!this.disposed) {
          this.prologueShadersWarmed = true;
        }
      } catch {
        // Non-fatal fallback
      } finally {
        if (enteredWarm) {
          this.prologueStage.setVisible(savedPrologueVis);
          this.titleScene.group.visible = savedTitleVis;
          this.level1Scene.group.visible = savedL1Vis;
          this.level2Scene.group.visible = savedL2Vis;
          if (this.level2OtherSide) this.level2OtherSide.group.visible = savedOtherVis;
          this.gameplayActorsGroup.visible = savedActorsVis;
          this.characterSelectGroup.visible = savedSelectVis;
          this.level1Scene.setDaylight(savedDaylight);
          this.level1Scene.introActorsGroup.visible = savedIntroActorsVis;
          this.level1Scene.demonRoot.visible = savedDemonVis;
          if (savedTitleCover && this.screen === 'title' && !this.titleToSelectActive) {
            this.level1Scene.setWaterDarkness(savedWaterDarkness);
            this.level1Scene.setTitleCoverMode(true);
            this.level1Scene.setAllLamps(0, 0);
            this.level1Scene.setUnderwaterLight(0);
            this.level1Scene.setEmergencyLight(0, 0);
            this.level1Scene.setWaterOpacity(savedWaterOpacity);
          }
          if (savedCamPos) this.camera.position.copy(savedCamPos);
          if (savedCamQuat) this.camera.quaternion.copy(savedCamQuat);
          this.camera.fov = savedCamFov;
          this.camera.updateProjectionMatrix();
          this.isWarmingShaders = false;
        }
        this.prologueWarmPromise = null;
      }
    })();

    return this.prologueWarmPromise;
  }

  private async preloadMultiplayerMap(room: RoomSnapshot): Promise<void> {
    const seq = ++this.mpLoadSeq;
    const targetCode = room.code;
    if (room.phase === 'loading') {
      this.matchMomentsLogged.clear();
    }
    this.mpLoadingActive = true;
    this.mapLoadingError = null;
    this.clearInputs();

    const st = this.mpClient?.getState();
    const myId = st?.playerId ?? null;
    const myInfo = room.players.find((p) => p.id === myId);
    if (myInfo) {
      this.applySelectedCharacters(myInfo.catId);
    }

    const isCaptured = myInfo?.role === 'capturado';

    // 1. Both capturado and rescuers need the daytime pool intro assets + shaders ready
    const needsIntroAssets =
      !this.level1Scene.isIntroAssetsLoaded() || (!this.introAssetsShadersWarmed && !this.isSoftwareGl);
    if (needsIntroAssets) {
      this.mapLoadingProgress = 0.03;
      this.mapLoadingLabel = 'Preparando escena de la piscina...';
      this.emitHud();
      await this.ensureIntroAssetsReady((p, label) => {
        if (seq !== this.mpLoadSeq || !this.mpLoadingActive) return;
        this.mapLoadingProgress = isCaptured ? p * 0.68 : Math.min(0.22, p * 0.22);
        this.mapLoadingLabel = label;
        this.emitHud();
      }, true);
      if (seq !== this.mpLoadSeq) {
        return;
      }
    }

    // 2. Captured player loads the 3D control room (with console fallback on failure) before map_loaded
    if (isCaptured) {
      this.mapLoadingProgress = 0.72;
      this.mapLoadingLabel = 'Cargando sala de control...';
      this.emitHud();
      await this.ensureControlRoomLoaded();
      if (seq !== this.mpLoadSeq) {
        return;
      }
      if (!this.controlRoomWarmedUp && !this.isSoftwareGl && this.controlRoom?.isLoaded) {
        this.mapLoadingProgress = 0.92;
        this.mapLoadingLabel = 'Preparando sala de control...';
        this.emitHud();
        await this.esperarCuadro();
        if (seq !== this.mpLoadSeq) {
          return;
        }
        await this.warmUpControlRoomForMatch(seq);
        if (seq !== this.mpLoadSeq) {
          return;
        }
      }
      this.mpLoadingActive = false;
      this.mapLoadingProgress = null;
      this.mapLoadingLabel = '';
      this.mapLoadingError = null;
      this.emitHud();
      const currentRoom = this.mpClient?.getState().room;
      if (
        currentRoom &&
        currentRoom.code === targetCode &&
        (currentRoom.phase === 'loading' ||
          currentRoom.phase === 'intro' ||
          currentRoom.phase === 'prologo' ||
          currentRoom.phase === 'playing')
      ) {
        this.logGpuMetrics('carga terminada', 'carga_terminada');
        this.mpClient?.sendMapLoaded();
      }
      return;
    }

    // 2b. Rescuers load the playable prologue stage GLB once & optionally compile its shaders
    if (!this.prologueStage.isLoaded) {
      this.mapLoadingProgress = 0.24;
      this.mapLoadingLabel = 'Cargando escenario del prólogo...';
      this.emitHud();
      try {
        await this.prologueStage.load(this.renderer.capabilities.getMaxAnisotropy());
        if (seq !== this.mpLoadSeq) {
          return;
        }
        this.mapLoadingProgress = 0.30;
        this.mapLoadingLabel = 'Compilando escenario del prólogo...';
        this.emitHud();
        await this.warmUpPrologueStageShaders();
      } catch (err) {
        if (seq !== this.mpLoadSeq) return;
        this.mpLoadingActive = false;
        this.mapLoadingProgress = null;
        this.mapLoadingLabel = '';
        this.mapLoadingError =
          err instanceof Error && err.message
            ? `No se pudo cargar el escenario del prólogo: ${err.message}`
            : 'No se pudo cargar el escenario del prólogo. Intenta de nuevo.';
        this.emitHud();
        return;
      }
      if (seq !== this.mpLoadSeq) {
        return;
      }
    }

    // 3. Rescuers load the full El Otro Lado forest AND monster models before signaling ready
    const loaded = await this.ensureOtherSideLoaded();
    if (seq !== this.mpLoadSeq) {
      return;
    }
    if (!loaded) {
      this.mpLoadingActive = false;
      this.mapLoadingProgress = null;
      this.mapLoadingLabel = '';
      this.mapLoadingError = 'No se pudo cargar el mapa de El Otro Lado. Intenta de nuevo.';
      this.emitHud();
      return;
    }

    this.mapLoadingProgress = 0.94;
    this.mapLoadingLabel = 'Cargando criaturas del bosque...';
    this.emitHud();
    try {
      await this.monsterView.cargar();
    } catch (err) {
      if (seq !== this.mpLoadSeq) return;
      this.mpLoadingActive = false;
      this.mapLoadingProgress = null;
      this.mapLoadingLabel = '';
      this.mapLoadingError =
        err instanceof Error && err.message
          ? `No se pudieron cargar los modelos del bosque: ${err.message}`
          : 'No se pudieron cargar los modelos de criaturas. Intenta de nuevo.';
      this.emitHud();
      return;
    }
    if (seq !== this.mpLoadSeq) {
      return;
    }

    if (!this.otherSideWarmedUp && !this.isSoftwareGl && this.level2OtherSide?.isLoaded) {
      this.mapLoadingProgress = 0.96;
      this.mapLoadingLabel = 'Preparando el bosque...';
      this.emitHud();
      await this.esperarCuadro();
      if (seq !== this.mpLoadSeq) {
        return;
      }
      await this.warmUpOtherSideForMatch(seq);
      if (seq !== this.mpLoadSeq) {
        return;
      }
    }

    this.mpLoadingActive = false;
    this.mapLoadingProgress = null;
    this.mapLoadingLabel = '';
    this.mapLoadingError = null;
    this.emitHud();

    if (!this.mpClient) return;
    const currentRoom = this.mpClient.getState().room;
    if (!currentRoom || currentRoom.code !== targetCode) {
      return;
    }
    if (
      currentRoom.phase !== 'loading' &&
      currentRoom.phase !== 'intro' &&
      currentRoom.phase !== 'prologo' &&
      currentRoom.phase !== 'playing'
    ) {
      return;
    }
    this.logGpuMetrics('carga terminada', 'carga_terminada');
    this.mpClient.sendMapLoaded();
  }

  private syncPrologueCollisions(estado: EstadoPrologo): void {
    this.prologoCurrentVaciado = estado.vaciado;
    if (estado.casetaAbierta && !this.prologoCasetaDoorSynced) {
      this.prologoCasetaDoorSynced = true;
      this.prologoPlayerCollision?.cerrarPuerta('caseta', 'puerta_bombas', false);
      this.prologoCamCollision?.cerrarPuerta('caseta', 'puerta_bombas', false);
    }
    if (estado.vaciado >= 1 && !this.prologoWaterDrainedSynced) {
      this.prologoWaterDrainedSynced = true;
      if (this.prologoPlayerCollision) {
        vaciar(this.prologoPlayerCollision);
      }
    }
  }

  private syncCapturedPrologueScreen(estado: EstadoPrologo | null): void {
    if (!this.controlRoomActive || !this.controlRoom) return;
    if (!this.prologoActive || !estado) {
      this.controlRoom.setMainScreenText(null);
      return;
    }
    const text =
      estado.corriente === false
        ? 'Se cortó la señal. Ya casi llegan'
        : (estado.pistaCapturado ?? 'Ayuda a tus amigos por el teléfono.');
    this.controlRoom.setMainScreenText(text);
  }

  private syncPrologueRemotePlayers(
    players: Record<string, RemotePlayerSnapshot>,
    localPlayerId: string | null,
    serverTime: number,
  ): void {
    const crossed = this.prologoEstado?.cruzaron;
    if (!crossed || crossed.length === 0) {
      this.remotePlayers.syncFromSnapshot(players, localPlayerId, serverTime);
      return;
    }
    const crossedSet = new Set(crossed);
    const filtered: Record<string, RemotePlayerSnapshot> = {};
    for (const [pid, snap] of Object.entries(players)) {
      if (!crossedSet.has(pid)) {
        filtered[pid] = snap;
      }
    }
    this.remotePlayers.syncFromSnapshot(filtered, localPlayerId, serverTime);
  }

  private getPrologueCapturedCatId(): CatModelId {
    const room = this.mpClient?.getState().room;
    const cap = room?.players.find((p) => p.role === 'capturado');
    return cap?.catId ?? this.allyCatId;
  }

  private computePrologueInteractTarget(): {
    kind: 'llave' | 'puerta' | 'tablero' | 'valvula_a' | 'valvula_b';
    label: string;
  } | null {
    if (!this.prologoActive || !this.prologoEstado || this.prologoCrossed || this.prologoSinking) {
      return null;
    }
    const estado = this.prologoEstado;
    const px = this.playerPos.x;
    const py = this.playerPos.y;
    const pz = this.playerPos.z;

    type PrologueInteractKind = 'llave' | 'puerta' | 'tablero' | 'valvula_a' | 'valvula_b';
    const candidates: Array<{
      kind: PrologueInteractKind;
      label: string;
      pt: { x: number; y: number; z: number };
      reach: number;
    }> = [];

    if (estado.llavePos && !estado.llave) {
      candidates.push({ kind: 'llave', label: 'Tomar la llave', pt: estado.llavePos, reach: ALCANCE });
    }
    if (!estado.casetaAbierta) {
      candidates.push({ kind: 'puerta', label: 'Abrir la caseta', pt: PUNTO_PUERTA, reach: ALCANCE });
    }
    if (estado.corriente) {
      candidates.push({ kind: 'tablero', label: 'Cortar la corriente', pt: PUNTO_TABLERO, reach: ALCANCE });
    }
    if (estado.casetaAbierta && estado.vaciado === 0) {
      if (estado.a < 1) {
        candidates.push({
          kind: 'valvula_a',
          label: 'Mantén para girar',
          pt: PUNTO_VALVULA.a,
          reach: ALCANCE_VALVULA,
        });
      }
      if (estado.b < 1) {
        candidates.push({
          kind: 'valvula_b',
          label: 'Mantén para girar',
          pt: PUNTO_VALVULA.b,
          reach: ALCANCE_VALVULA,
        });
      }
    }

    let bestKind: PrologueInteractKind | null = null;
    let bestLabel = '';
    let bestDist = Infinity;

    for (const c of candidates) {
      if (Math.abs(py - c.pt.y) >= 1.6) continue;
      const dist = Math.hypot(px - c.pt.x, pz - c.pt.z);
      if (dist <= c.reach && dist < bestDist) {
        bestDist = dist;
        bestKind = c.kind;
        bestLabel = c.label;
      }
    }

    return bestKind ? { kind: bestKind, label: bestLabel } : null;
  }

  private handlePrologueInteractStart(): void {
    if (!this.prologoActive || !this.mpClient || this.prologoCrossed || this.prologoSinking) return;
    if (this.mpClient.getState().myRole === 'capturado') return;
    const target = this.computePrologueInteractTarget();
    this.prologoInteractTarget = target;
    if (!target) return;

    if (target.kind === 'llave') {
      this.mpClient.sendPrologoAccion({ accion: 'recoger_llave' });
      return;
    }
    if (target.kind === 'puerta') {
      this.mpClient.sendPrologoAccion({ accion: 'abrir_caseta' });
      return;
    }
    if (target.kind === 'tablero') {
      this.mpClient.sendPrologoAccion({ accion: 'cortar_corriente' });
      return;
    }

    const valvula: 'a' | 'b' = target.kind === 'valvula_a' ? 'a' : 'b';
    if (this.prologoActiveValve === valvula) return;
    if (this.prologoActiveValve !== null) {
      this.releasePrologueValveHold();
    }
    const payload: AccionPrologo = { accion: 'girar', valvula, activo: true };
    this.mpClient.sendPrologoAccion(payload);
    // Only lock walking / display ring when power is cut; otherwise server replies with the hint message
    if (this.prologoEstado && !this.prologoEstado.corriente && this.prologoEstado.vaciado === 0) {
      this.prologoActiveValve = valvula;
      this.emitHud();
    }
  }

  private releasePrologueValveHold(): void {
    this.prologoInteractHoldKey = false;
    this.prologoInteractHoldTouch = false;
    if (this.prologoActiveValve === null) return;
    const prev = this.prologoActiveValve;
    this.prologoActiveValve = null;
    this.mpClient?.sendPrologoAccion({ accion: 'girar', valvula: prev, activo: false });
    if (this.prologoActive) {
      this.emitHud();
    }
  }

  private handlePrologueEvent(evento: EventoPrologo): void {
    const st = this.mpClient?.getState();
    const myId = st?.playerId ?? null;
    const isCaptured = st?.myRole === 'capturado';

    switch (evento.tipo) {
      case 'llave':
        if (!isCaptured && evento.jugadorId === myId) {
          this.audio.playItemPickup();
        }
        break;
      case 'caseta_abierta':
        if (!isCaptured) {
          this.audio.playPrologueDoorOpen(PUNTO_PUERTA);
        }
        break;
      case 'corriente_cortada':
        if (isCaptured) {
          this.controlRoomStaticBurst = 1.0;
          this.audio.playCrtBootStatic();
        } else {
          this.prologueStage.triggerBlackoutFlicker(this.reducedMotion);
          this.audio.playProloguePowerCut(PUNTO_TABLERO);
        }
        break;
      case 'valvula_lista':
        if (!isCaptured) {
          this.audio.playPrologueValveComplete(PUNTO_VALVULA[evento.valvula]);
          if (this.prologoActiveValve === evento.valvula) {
            this.releasePrologueValveHold();
          }
        }
        break;
      case 'vaciando':
        this.releasePrologueValveHold();
        break;
      case 'piscina_seca':
        break;
      case 'cruzo':
        if (!isCaptured && evento.jugadorId === myId) {
          if (!this.prologoCrossed && !this.prologoSinking) {
            this.releasePrologueValveHold();
            this.prologoSinking = true;
            this.prologoSinkTimer = 0;
            this.prologoSinkStartX = this.playerPos.x;
            this.prologoSinkStartY = this.playerPos.y;
            this.prologoSinkStartZ = this.playerPos.z;
            const dxPortal = PORTAL_FONDO.x - this.playerPos.x;
            const dzPortal = PORTAL_FONDO.z - this.playerPos.z;
            if (Math.hypot(dxPortal, dzPortal) > 0.01) {
              this.playerYaw = Math.atan2(dxPortal, dzPortal);
              this.playerRig.root.rotation.set(0, this.playerYaw, 0);
            }
            this.audio.playProloguePortalCross();
            if (this.reducedMotion) {
              this.prologoSinking = false;
              this.prologoCrossed = true;
              this.cinematicFade = 1;
            }
            this.emitHud();
          }
        } else {
          this.remotePlayers.removeActorsByIds([evento.jugadorId]);
        }
        break;
      case 'pista':
        this.showSubtitle({ speaker: 'Pista', text: evento.texto, tone: 'system' }, 4.6);
        this.emitHud();
        break;
      case 'fin':
        this.releasePrologueValveHold();
        break;
    }
  }

  private applyPrologueSkyAndWater(vac: number): void {
    const t = THREE.MathUtils.clamp(vac, 0, 1);
    const waterY = THREE.MathUtils.lerp(this.level1Scene.waterSurfaceY, -2.36, t);
    const waterVisible = t < 0.998;
    this.level1Scene.setWaterLevel(waterY, waterVisible);
    this.level1Scene.setWaterDarkness(1 - 0.7 * t);

    // Cold overcast gray transition as the pool drains; sun drops to 35% while staying clear to walk
    this.sceneBgColor.lerpColors(this._daySkyColor, this._overcastSkyColor, t);
    this.sceneFog.color.lerpColors(this._dayFogColor, this._overcastFogColor, t);
    this.sceneFog.density = THREE.MathUtils.lerp(0.0056, 0.0112, t);
    this.hemiLight.color.lerpColors(this._dayHemiSkyColor, this._overcastHemiSkyColor, t);
    this.hemiLight.groundColor.lerpColors(this._dayHemiGroundColor, this._overcastHemiGroundColor, t);
    this.hemiLight.intensity = THREE.MathUtils.lerp(1.05, 0.88, t);
    this.moonLight.color.lerpColors(this._daySunColor, this._overcastSunColor, t);
    this.moonLight.intensity = THREE.MathUtils.lerp(2.05, 2.05 * 0.35, t);

    // Cicadas fade down and stop once draining takes hold
    const cicadaGain = t >= 0.35 ? 0 : 0.045 * (1 - t / 0.35);
    if (Math.abs(cicadaGain - this.prologoCicadaLastGain) > 0.003 || (cicadaGain === 0 && this.prologoCicadaLastGain > 0)) {
      this.prologoCicadaLastGain = cicadaGain;
      this.audio.setCicadasActive(cicadaGain > 0.002, false, Math.max(0.005, cicadaGain));
    }
  }

  private enterPrologue(
    room: RoomSnapshot,
    posiciones: Record<string, { x: number; y: number; z: number; yaw: number }>,
    playersState: Record<string, RemotePlayerSnapshot>,
    estado: EstadoPrologo,
    serverTime: number,
  ): void {
    const st = this.mpClient?.getState();
    const myId = st?.playerId ?? null;
    const myInfo = room.players.find((p) => p.id === myId);
    if (myInfo) {
      this.applySelectedCharacters(myInfo.catId);
    }
    const role = st?.myRole ?? myInfo?.role ?? 'rescatador';

    this.mpLoadSeq += 1;
    this.mpLoadingActive = false;
    this.mapLoadingProgress = null;
    this.mapLoadingLabel = '';
    this.mapLoadingError = null;
    this.resetMultiplayerIntroState();
    this.isMultiplayer = true;
    this.mpRemainingSec = room.remainingSec;
    this.prologoEstado = estado;
    this.clearInputs();
    this.exitPointerLockSafely();
    this.audio.unlock();
    this.audio.setSilence(false);
    this.audio.setUnderwaterFilter(false);

    // Restore latest captured player chat message for TV (supports reconnect)
    const msgs = st?.chatMessages ?? [];
    this.prologoLatestCapturedMsg = null;
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].senderRole === 'capturado') {
        this.prologoLatestCapturedMsg = msgs[i].text;
        break;
      }
    }

    // Captured player plays the prologue inside the 3D control room (or CRT fallback)
    if (role === 'capturado') {
      const alreadyInControlRoom =
        this.prologoActive && (this.controlRoomActive || this.controlRoomFallback);
      this.prologoActive = true;
      this.prologoFadeTimer = 0;
      this.cinematicFade = 0;
      this.introDaylightActive = false;
      this.audio.stopIntroSummerAudio();
      this.audio.stopPrologueAudio();
      this.level1Scene.setDaylight(false);
      this.level1Scene.group.visible = false;
      this.prologueStage.setVisible(false);
      this.levelId = 'level2_other_side';
      this.remotePlayers.clear();
      this.monsterView.clear();
      this.resetHidingState();
      this.closeTornMapPanel();
      if (!alreadyInControlRoom) {
        if (this.controlRoom?.isLoaded) {
          this.enterControlRoomScene(true);
        } else {
          this.enterControlRoomFallback();
        }
      }
      this.syncCapturedPrologueScreen(estado);
      this.screen = 'playing';
      this.logGpuMetrics('inicio del prólogo', 'inicio_prologo');
      this.schedulePoolGpuRelease(2000);
      this.emitHud();
      return;
    }

    // Rescuer enters the daytime pool yard + prologue stage (idempotent if prologo_inicio arrives twice)
    this.cancelPoolGpuRelease();
    this.logGpuMetrics('inicio del prólogo', 'inicio_prologo');
    const alreadyInPrologo =
      this.prologoActive && this.levelId === 'level1_pool' && !this.controlRoomActive;
    const alreadyCrossed = Boolean(myId && estado.cruzaron.includes(myId));
    this.prologoActive = true;
    this.prologoActiveValve = null;
    this.prologoInteractHoldKey = false;
    this.prologoInteractHoldTouch = false;
    this.prologoSinking = false;
    this.prologoSinkTimer = 0;
    this.prologoCrossed = alreadyCrossed;

    if (alreadyCrossed) {
      this.prologoFadeTimer = 0;
      this.cinematicFade = 1.0;
    } else if (!alreadyInPrologo) {
      this.prologoFadeTimer = 0.6;
      this.cinematicFade = 1.0;
    }

    this.setIntroSceneMode('pool_day');
    this.level1Scene.setCastVisible(false);
    this.level1Scene.setDemonVisible(false);
    this.level1Scene.setAbyssStain(0, 0);
    this.level1Scene.setWaterStill(true);
    this.level1Scene.setOldShackMeshesVisible(false);
    this.level1Scene.setHouseDoorsOpenForPrologue(true);
    this.level1Scene.setProloguePortalFloorHole(true);

    if (!alreadyInPrologo) {
      this.prologueStage.reset();
    }
    this.prologueStage.setVisible(true);
    this.prologueStage.syncFromEstado(estado, true);

    this.level1Scene.group.updateMatrixWorld(true);
    if (this.prologueStage.getPumpBulbWorldPos(this._prologueBulbWorldPos)) {
      this.level1Scene.configureEmergencyLightForPrologue(this._prologueBulbWorldPos);
    }
    const powerFactor = estado.corriente ? 1 : 0;
    this.level1Scene.setPrologueHouseLights(estado.corriente, powerFactor);
    this.level1Scene.setPrologueEmergencyIntensity(1.5 * powerFactor);

    this.prologoInterpVaciado = estado.vaciado;
    this.prologoPortalLightIntensity = estado.portal
      ? 6
      : estado.vaciado > 0.75
        ? ((estado.vaciado - 0.75) / 0.25) * 2.4
        : 0;
    this.level1Scene.configurePortalLightForPrologue(this.prologoPortalLightIntensity);
    this.prologoCicadaLastGain = -1;
    this.applyPrologueSkyAndWater(this.prologoInterpVaciado);

    this.gameplayActorsGroup.visible = true;
    this.playerRig.root.visible = true;
    this.ally.rig.root.visible = false;
    this.remotePlayers.group.visible = true;
    this.fpHandRig.root.visible = false;
    this.setPlayerFirstPersonVisibility(false);
    this.setPlayerNearFade(1.0);
    if (this.playerRig.flashlightPivot) {
      this.playerRig.flashlightPivot.visible = false;
    }
    if (this.playerRig.batMesh) {
      this.playerRig.batMesh.visible = false;
    }
    this.flashlightOn = false;
    this.flashlightFocused = false;
    this.flashlight.intensity = 0;
    this.flashlightBeamCone.visible = false;
    this.hasBat = false;
    this.holdingMap = false;
    if (this.localHoldingMapNode) {
      this.localHoldingMapNode.visible = false;
    }
    if (this.localCarriedPieceNode) {
      this.localCarriedPieceNode.visible = false;
    }
    this.resetHidingState();
    this.closeTornMapPanel();
    this.monsterView.clear();

    // Subtle summer ambient audio (no laughter, no upbeat pop radio)
    this.audio.stopIntroSummerAudio();
    this.audio.stopPrologueAudio();
    this.audio.setMode('pool_day');
    this.audio.setRadioMusicState('off');
    this.prologoCicadaLastGain = -1;
    this.applyPrologueSkyAndWater(this.prologoInterpVaciado);

    if (!alreadyInPrologo || !this.prologoPlayerCollision || !this.prologoCamCollision) {
      this.prologoPlayerCollision = crearColisionesPrologo();
      this.prologoCamCollision = crearColisionesPrologo();
      vaciar(this.prologoCamCollision);
      this.prologoPlayerWorld = new CollisionWorldAdapter(this.prologoPlayerCollision, () => false);
      this.prologoCamWorld = new CollisionWorldAdapter(this.prologoCamCollision, () => false);
      this.prologoCasetaDoorSynced = false;
      this.prologoWaterDrainedSynced = false;
      this.prologoCurrentVaciado = 0;
    }
    this.syncPrologueCollisions(estado);

    if (!alreadyInPrologo) {
      const mySpawn =
        (myId && posiciones[myId]) ||
        (myId && playersState[myId]
          ? {
              x: playersState[myId].x,
              y: playersState[myId].y,
              z: playersState[myId].z,
              yaw: playersState[myId].yaw,
            }
          : { x: 6.2, y: 0, z: 0.75, yaw: Math.atan2(-6.2, 0.45 - 0.75) });

      this.postura = 'de_pie';
      this.crouchWeight = 0;
      this.proneWeight = 0;
      this.lowCeilingSquish = 0;
      this.playerVelY = 0;
      this.viewBlend = 0;
      this.cameraObstacleFactor = 1.0;

      this.playerPos.set(mySpawn.x, mySpawn.y, mySpawn.z);
      this.playerYaw = mySpawn.yaw;
      this.playerRig.root.position.copy(this.playerPos);
      this.playerRig.root.rotation.set(0, this.playerYaw, 0);

      this.cameraYaw = normalizeAngle(mySpawn.yaw - Math.PI);
      this.cameraPitch = 0.22;
      this.setCameraProjection(CAMERA_BALANCE.thirdPersonFov, CAMERA_BALANCE.thirdPersonNear);
      this.computeChaseCamera(
        this.playerPos,
        this.cameraYaw,
        this.cameraPitch,
        this.playerRig.height,
        0,
        0,
        false,
        this.cameraCurrentPos,
        this.cameraLookAtCurrent,
      );
      if (
        this.prologoCurrentVaciado < 1 &&
        this.cameraCurrentPos.x >= PISCINA.x0 &&
        this.cameraCurrentPos.x <= PISCINA.x1 &&
        this.cameraCurrentPos.z >= PISCINA.z0 &&
        this.cameraCurrentPos.z <= PISCINA.z1 &&
        this.cameraCurrentPos.y < 0.34
      ) {
        this.cameraCurrentPos.y = 0.34;
      }
      this.camera.position.copy(this.cameraCurrentPos);
      this.camera.lookAt(this.cameraLookAtCurrent);
      this.camera.updateMatrixWorld(true);
      this.remotePlayers.clear();
    }

    // Immediate stage visual sync for current drained/portal state on reconnect
    const waterY = THREE.MathUtils.lerp(this.level1Scene.waterSurfaceY, -2.36, this.prologoInterpVaciado);
    this.prologueStage.update(
      0,
      this.elapsed,
      waterY,
      this.prologoInterpVaciado,
      this.camera.position,
      this.getPrologueCapturedCatId(),
      this.prologoLatestCapturedMsg,
      this.reducedMotion,
    );

    this.remotePlayers.applyQuality(this.activeQuality);
    this.syncPrologueRemotePlayers(playersState, myId, serverTime);
    if (estado.cruzaron.length > 0) {
      this.remotePlayers.removeActorsByIds(estado.cruzaron);
    }
    this.prologoInteractTarget = this.computePrologueInteractTarget();
    this.prologoNearTv = Boolean(
      estado.corriente &&
        !this.prologoCrossed &&
        Math.abs(this.playerPos.y - PUNTO_TELE.y) < 1.5 &&
        Math.hypot(this.playerPos.x - PUNTO_TELE.x, this.playerPos.z - PUNTO_TELE.z) < RADIO_TELE,
    );
    this.mpSendAccum = 0;
    this.dangerLevel = 0;
    this.damageFlash = 0;
    this.subtitle = null;
    this.subtitleTimer = 0;
    this.screen = 'playing';
    this.emitHud();
  }

  private exitPrologue(keepBlackFade = false): void {
    const wasActive = this.prologoActive;
    this.releasePrologueValveHold();
    this.prologoActive = false;
    this.prologoFadeTimer = 0;
    this.prologoPlayerCollision = null;
    this.prologoCamCollision = null;
    this.prologoPlayerWorld = null;
    this.prologoCamWorld = null;
    this.prologoCasetaDoorSynced = false;
    this.prologoWaterDrainedSynced = false;
    this.prologoCurrentVaciado = 0;
    this.prologoEstado = null;
    this.prologoInterpVaciado = 0;
    this.prologoPortalLightIntensity = 0;
    this.prologoInteractTarget = null;
    this.prologoNearTv = false;
    this.prologoLatestCapturedMsg = null;
    this.prologoSinking = false;
    this.prologoSinkTimer = 0;
    this.prologoCrossed = false;
    this.prologoCicadaLastGain = -1;

    this.prologueStage.reset();
    this.prologueStage.setVisible(false);
    this.audio.stopPrologueAudio();

    if (wasActive) {
      this.level1Scene.setOldShackMeshesVisible(true);
      this.level1Scene.setHouseDoorsOpenForPrologue(false);
      this.level1Scene.restoreEmergencyLight();
      this.level1Scene.restoreUnderwaterLight();
      this.level1Scene.setProloguePortalFloorHole(false);
      this.level1Scene.setWaterLevel(this.level1Scene.waterSurfaceY, true);
      this.level1Scene.setWaterStill(false);
      this.level1Scene.setWaterDarkness(0);
      this.level1Scene.setCastVisible(true);
      this.level1Scene.setDaylight(false);
      this.level1Scene.applyHouseLightingState();
      this.introDaylightActive = false;
      this.audio.stopIntroSummerAudio();
      if (!this.controlRoomActive && this.playerRig.flashlightPivot) {
        this.playerRig.flashlightPivot.visible = true;
      }
      this.controlRoom?.setMainScreenText(null);
      this.remotePlayers.clear();
      this.cinematicFade = keepBlackFade ? 1 : 0;
    }
  }

  private updatePrologueFrame(dt: number, pausedOverlay: boolean): void {
    const world = this.prologoPlayerWorld;
    const camWorld = this.prologoCamWorld;
    if (!world || !camWorld) return;

    const estado = this.prologoEstado;

    // 1. Fade from black on entry, or jump-into-portal arc + fade to black when crossing
    if (this.prologoSinking) {
      this.prologoSinkTimer += dt;
      const u = THREE.MathUtils.clamp(this.prologoSinkTimer / 0.7, 0, 1);
      const m = Math.min(1, u / 0.55);
      this.playerPos.x = THREE.MathUtils.lerp(this.prologoSinkStartX, PORTAL_FONDO.x, m);
      this.playerPos.z = THREE.MathUtils.lerp(this.prologoSinkStartZ, PORTAL_FONDO.z, m);
      if (u < 0.55) {
        this.playerPos.y = this.prologoSinkStartY + Math.sin((Math.PI * u) / 0.55) * 0.45;
      } else {
        const d = (u - 0.55) / 0.45;
        this.playerPos.y = this.prologoSinkStartY - 1.45 * d * d;
      }
      this.playerRig.root.position.copy(this.playerPos);
      this.playerRig.root.rotation.set(0, this.playerYaw, 0);
      this.cinematicFade = THREE.MathUtils.clamp((u - 0.45) / 0.55, 0, 1);
      if (u >= 1) {
        this.prologoSinking = false;
        this.prologoCrossed = true;
        this.cinematicFade = 1;
      }
      this.emitHud();
    } else if (this.prologoCrossed) {
      if (this.cinematicFade !== 1) {
        this.cinematicFade = 1;
        this.emitHud();
      }
    } else if (this.prologoFadeTimer > 0) {
      const prevFade = this.cinematicFade;
      this.prologoFadeTimer = Math.max(0, this.prologoFadeTimer - dt);
      this.cinematicFade = smoothstep(0, 0.6, this.prologoFadeTimer);
      if (Math.abs(this.cinematicFade - prevFade) >= 0.03 || this.prologoFadeTimer === 0) {
        this.emitHud();
      }
    } else if (this.cinematicFade !== 0) {
      this.cinematicFade = 0;
      this.emitHud();
    }

    // 2. Smooth water draining, overcast sky, portal light & 3D stage animation
    const targetVac = estado ? estado.vaciado : 0;
    if (this.reducedMotion) {
      this.prologoInterpVaciado = targetVac;
    } else {
      const follow = 1 - Math.exp(-7.5 * dt);
      this.prologoInterpVaciado += (targetVac - this.prologoInterpVaciado) * follow;
      if (Math.abs(targetVac - this.prologoInterpVaciado) < 0.0005) {
        this.prologoInterpVaciado = targetVac;
      }
    }
    this.applyPrologueSkyAndWater(this.prologoInterpVaciado);

    const waterY = THREE.MathUtils.lerp(
      this.level1Scene.waterSurfaceY,
      -2.36,
      this.prologoInterpVaciado,
    );
    this.prologueStage.update(
      dt,
      this.elapsed,
      waterY,
      this.prologoInterpVaciado,
      this.camera.position,
      this.getPrologueCapturedCatId(),
      this.prologoLatestCapturedMsg,
      this.reducedMotion,
    );

    const powerFactor = this.prologueStage.getPowerLightFactor();
    this.level1Scene.setPrologueHouseLights(powerFactor > 0.01, powerFactor);
    this.level1Scene.setPrologueEmergencyIntensity(1.5 * powerFactor);

    const targetPortalLight = estado?.portal
      ? 6.0
      : this.prologoInterpVaciado > 0.75
        ? ((this.prologoInterpVaciado - 0.75) / 0.25) * 2.4
        : 0;
    this.prologoPortalLightIntensity +=
      (targetPortalLight - this.prologoPortalLightIntensity) * (1 - Math.exp(-5.0 * dt));
    this.level1Scene.configurePortalLightForPrologue(this.prologoPortalLightIntensity);

    // Spatial prologue audio beds
    this.audio.updatePrologueTvStatic(
      powerFactor > 0.02 && !this.prologoCrossed,
      TELE,
      powerFactor,
    );
    this.audio.setPrologueDrainActive(
      this.prologoInterpVaciado > 0.002 && this.prologoInterpVaciado < 0.995 && !this.prologoCrossed,
      this.prologoInterpVaciado,
    );
    this.audio.updateProloguePortalHum(Boolean(estado?.portal) && !this.prologoCrossed, PORTAL_FONDO);

    // Keep flashlight strictly off & animate clouds/wind while water stays still
    this.flashlight.intensity = 0;
    this.flashlightBeamCone.visible = false;
    this.level1Scene.updateWater(this.elapsed, 0);

    // Validate active valve hold range/state each frame
    if (this.prologoActiveValve !== null) {
      const vp = PUNTO_VALVULA[this.prologoActiveValve];
      const outOfRange =
        Math.abs(this.playerPos.y - vp.y) >= 1.6 ||
        Math.hypot(this.playerPos.x - vp.x, this.playerPos.z - vp.z) > ALCANCE_VALVULA;
      const doneOrInvalid =
        !estado ||
        estado.corriente ||
        estado.vaciado > 0 ||
        (this.prologoActiveValve === 'a' ? estado.a >= 1 : estado.b >= 1);
      if (pausedOverlay || outOfRange || doneOrInvalid || this.prologoSinking || this.prologoCrossed) {
        this.releasePrologueValveHold();
      }
    }

    const canControl = !pausedOverlay && !this.prologoSinking && !this.prologoCrossed;
    const isTurningValve = this.prologoActiveValve !== null;
    const input = canControl ? this.collectInput() : null;

    let moveMag = 0;
    let isSprinting = false;
    let movedHorizDist = 0;

    const postureHeight =
      this.postura === 'acostado'
        ? PLAYER_BALANCE.postureMaxHeight.acostado
        : this.postura === 'agachado'
          ? PLAYER_BALANCE.postureMaxHeight.agachado
          : PLAYER_BALANCE.postureMaxHeight.de_pie;

    let targetFloorY = world.floorHeightAt(this.playerPos.x, this.playerPos.z, this.playerPos.y);

    if (input) {
      this.cameraYaw -= input.lookDeltaX;
      this.cameraPitch = THREE.MathUtils.clamp(
        this.cameraPitch + input.lookDeltaY,
        CAMERA_BALANCE.thirdPersonPitchMin,
        CAMERA_BALANCE.thirdPersonPitchMax,
      );

      this.postureBlockedCueCooldown = Math.max(0, this.postureBlockedCueCooldown - dt);
      if (!isTurningValve) {
        if (input.crouchTogglePressed) {
          const targetPostura: Postura = this.postura === 'agachado' ? 'de_pie' : 'agachado';
          if (
            world.canChangePosture(
              targetPostura,
              this.playerPos.x,
              this.playerPos.z,
              this.playerPos.y,
              PLAYER_BALANCE.actorRadius,
            )
          ) {
            this.postura = targetPostura;
          } else if (this.postureBlockedCueCooldown <= 0) {
            this.postureBlockedCueCooldown = 1.2;
            this.showSubtitle({ speaker: 'Postura', text: 'No hay espacio', tone: 'system' }, 1.8);
            this.emitHud();
          }
        }
        if (input.proneTogglePressed) {
          const targetPostura: Postura = this.postura === 'acostado' ? 'de_pie' : 'acostado';
          if (
            world.canChangePosture(
              targetPostura,
              this.playerPos.x,
              this.playerPos.z,
              this.playerPos.y,
              PLAYER_BALANCE.actorRadius,
            )
          ) {
            this.postura = targetPostura;
          } else if (this.postureBlockedCueCooldown <= 0) {
            this.postureBlockedCueCooldown = 1.2;
            this.showSubtitle({ speaker: 'Postura', text: 'No hay espacio', tone: 'system' }, 1.8);
            this.emitHud();
          }
        }

        this._forward.set(-Math.sin(this.cameraYaw), 0, -Math.cos(this.cameraYaw));
        this._right.set(Math.cos(this.cameraYaw), 0, -Math.sin(this.cameraYaw));
        this._moveVec
          .set(0, 0, 0)
          .addScaledVector(this._forward, input.moveY)
          .addScaledVector(this._right, input.moveX);

        const rawMoveMag = Math.min(1, this._moveVec.length());
        moveMag = rawMoveMag;
        const isMoving = rawMoveMag > 0.04;
        isSprinting = input.sprint && isMoving && this.postura === 'de_pie';

        const prevX = this.playerPos.x;
        const prevZ = this.playerPos.z;
        if (isMoving) {
          this._moveVec.normalize();
          const moveSpeed = isSprinting
            ? PLAYER_BALANCE.sprintSpeed
            : this.postura === 'acostado'
              ? PLAYER_BALANCE.proneSpeed
              : this.postura === 'agachado'
                ? PLAYER_BALANCE.crouchSpeed
                : PLAYER_BALANCE.walkSpeed;
          const resolved = world.moveActor(
            this.playerPos.x,
            this.playerPos.z,
            this.playerPos.y,
            this._moveVec.x * moveSpeed * moveMag * dt,
            this._moveVec.z * moveSpeed * moveMag * dt,
            PLAYER_BALANCE.actorRadius,
            postureHeight,
          );
          this.playerPos.x = resolved.x;
          this.playerPos.z = resolved.z;
          targetFloorY = resolved.y;

          const moveYaw = Math.atan2(this._moveVec.x, this._moveVec.z);
          const diff = normalizeAngle(moveYaw - this.playerYaw);
          this.playerYaw = normalizeAngle(this.playerYaw + diff * Math.min(1, dt * 12));
        }

        this.remotePlayers.applySoftSeparation(
          this.playerPos,
          world,
          PLAYER_BALANCE.actorRadius,
          postureHeight,
          dt,
        );
        movedHorizDist = Math.hypot(this.playerPos.x - prevX, this.playerPos.z - prevZ);
      }
    }

    // Vertical resolution (skipped while sinking/crossed into the portal)
    if (!this.prologoSinking && !this.prologoCrossed) {
      if (targetFloorY < this.playerPos.y - 0.4 || this.playerVelY < 0) {
        this.playerVelY -= 18.0 * dt;
        const nextY = this.playerPos.y + this.playerVelY * dt;
        if (nextY <= targetFloorY) {
          this.playerPos.y = targetFloorY;
          this.playerVelY = 0;
        } else {
          this.playerPos.y = nextY;
        }
      } else {
        this.playerVelY = 0;
        const dy = targetFloorY - this.playerPos.y;
        if (Math.abs(dy) < 0.002 || this.reducedMotion) {
          this.playerPos.y = targetFloorY;
        } else {
          this.playerPos.y += dy * (1 - Math.exp(-24 * dt));
        }
      }
    }

    this.actualizarSalto(dt, world, !this.prologoSinking && !this.prologoCrossed);

    // Automatic low-ceiling squeeze while prone under ceilings < 0.66 m
    const targetSquish =
      this.postura === 'acostado' &&
      !world.fitsHeight(
        this.playerPos.x,
        this.playerPos.z,
        this.playerPos.y,
        PLAYER_BALANCE.actorRadius,
        0.66,
      )
        ? 1
        : 0;
    const squishStep = this.reducedMotion ? 1 : dt / 0.22;
    if (this.lowCeilingSquish < targetSquish) {
      this.lowCeilingSquish = Math.min(targetSquish, this.lowCeilingSquish + squishStep);
    } else if (this.lowCeilingSquish > targetSquish) {
      this.lowCeilingSquish = Math.max(targetSquish, this.lowCeilingSquish - squishStep);
    }

    // Smooth posture weights
    const postureStep = this.reducedMotion ? 1 : dt / PLAYER_BALANCE.postureTransitionDuration;
    const targetCrouch = this.postura === 'agachado' ? 1 : 0;
    const targetProne = this.postura === 'acostado' ? 1 : 0;
    this.crouchWeight +=
      Math.sign(targetCrouch - this.crouchWeight) *
      Math.min(Math.abs(targetCrouch - this.crouchWeight), postureStep);
    this.proneWeight +=
      Math.sign(targetProne - this.proneWeight) *
      Math.min(Math.abs(targetProne - this.proneWeight), postureStep);

    // Update cat rig & footsteps
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.position.y += this.jumpY;
    this.playerRig.root.rotation.set(0, this.playerYaw, 0);
    if (movedHorizDist > 0.0005) {
      const phasePerMeter = isSprinting
        ? 2.15
        : this.postura === 'acostado'
          ? 4.8
          : this.postura === 'agachado'
            ? 3.4
            : 2.55;
      this.playerAnimPhase += movedHorizDist * phasePerMeter;
      const currentStride = Math.floor(this.playerAnimPhase / Math.PI);
      if (currentStride !== this.lastFootstepStep) {
        this.lastFootstepStep = currentStride;
        const pace = isSprinting
          ? 'sprint'
          : this.postura === 'acostado'
            ? 'prone'
            : this.postura === 'agachado'
              ? 'crouch'
              : 'walk';
        this.audio.playCatFootstep(pace);
      }
    } else {
      this.playerAnimPhase += dt * 1.5;
      this.lastFootstepStep = Math.floor(this.playerAnimPhase / Math.PI);
    }

    animateCatRig(this.playerRig, {
      dt,
      elapsed: this.elapsed,
      animPhase: this.playerAnimPhase,
      moveMag,
      isSprinting,
      postura: this.postura,
      crouchWeight: this.crouchWeight,
      proneWeight: this.proneWeight,
      aplastado: this.lowCeilingSquish,
      dangerLevel: 0,
      holdingFlashlight: false,
      flashlightOn: false,
      flashlightFocused: false,
      aimTwistYaw: 0,
      aimPitch: 0,
    });

    // Recompute nearest interaction prompt & TV chat reach; emit HUD only on change
    const nextTarget = this.computePrologueInteractTarget();
    const prevTarget = this.prologoInteractTarget;
    const targetChanged =
      nextTarget?.kind !== prevTarget?.kind || nextTarget?.label !== prevTarget?.label;
    this.prologoInteractTarget = nextTarget;

    const nextNearTv = Boolean(
      estado?.corriente &&
        !this.prologoCrossed &&
        !this.prologoSinking &&
        Math.abs(this.playerPos.y - PUNTO_TELE.y) < 1.5 &&
        Math.hypot(this.playerPos.x - PUNTO_TELE.x, this.playerPos.z - PUNTO_TELE.z) < RADIO_TELE,
    );
    const nearTvChanged = nextNearTv !== this.prologoNearTv;
    this.prologoNearTv = nextNearTv;
    if (targetChanged || nearTvChanged) {
      this.emitHud();
    }

    // Third-person chase camera ONLY, using prologoCamWorld (water wall disabled)
    const catH = this.playerRig.height;
    const postureDrop =
      catH *
      (CAMERA_BALANCE.crouchDropRatio * this.crouchWeight +
        CAMERA_BALANCE.proneDropRatio * this.proneWeight);
    const tpPitch = THREE.MathUtils.clamp(
      this.cameraPitch,
      CAMERA_BALANCE.thirdPersonPitchMin,
      CAMERA_BALANCE.thirdPersonPitchMax,
    );
    this.computeChaseCamera(
      this.playerPos,
      this.cameraYaw,
      tpPitch,
      catH,
      this.crouchWeight,
      this.proneWeight,
      false,
      this._camDesiredPos,
      this._camDesiredLook,
    );
    this._camPivot.set(
      this.playerPos.x,
      this.playerPos.y + Math.max(0.24, catH * 0.72 - postureDrop * 0.5),
      this.playerPos.z,
    );
    const targetObsFactor = camWorld.resolveCameraFactor(
      this._camPivot.x,
      this._camPivot.y,
      this._camPivot.z,
      this._camDesiredPos.x,
      this._camDesiredPos.y,
      this._camDesiredPos.z,
      0.2,
      0.16,
    );
    const obsSpeed = targetObsFactor < this.cameraObstacleFactor ? 18.0 : 5.5;
    this.cameraObstacleFactor +=
      (targetObsFactor - this.cameraObstacleFactor) * (1 - Math.exp(-obsSpeed * dt));
    if (this.cameraObstacleFactor < 0.995) {
      this._camDesiredPos.lerpVectors(
        this._camPivot,
        this._camDesiredPos,
        this.cameraObstacleFactor,
      );
    }

    const clampCameraOverWater = (pos: THREE.Vector3) => {
      if (this.prologoSinking || this.prologoCrossed) return;
      const floorMinY = world.floorHeightAt(pos.x, pos.z, this.playerPos.y) + 0.34;
      if (pos.y < floorMinY) {
        pos.y = floorMinY;
      }
      if (
        this.prologoCurrentVaciado < 1 &&
        pos.x >= PISCINA.x0 &&
        pos.x <= PISCINA.x1 &&
        pos.z >= PISCINA.z0 &&
        pos.z <= PISCINA.z1 &&
        pos.y < 0.34
      ) {
        pos.y = 0.34;
      }
    };
    clampCameraOverWater(this._camDesiredPos);

    const dampFactor = 1 - Math.exp(-9.5 * dt);
    this.cameraCurrentPos.lerp(this._camDesiredPos, dampFactor);
    this.cameraLookAtCurrent.lerp(this._camDesiredLook, dampFactor);
    clampCameraOverWater(this.cameraCurrentPos);

    this.camera.position.copy(this.cameraCurrentPos);
    this.camera.lookAt(this.cameraLookAtCurrent);
    this.camera.updateMatrixWorld(true);

    // Remote rescuers & 15 Hz state broadcast (stopped once player sinks/crosses into portal)
    const estServerTime = this.mpClient ? this.mpClient.getEstimatedServerTime() : Date.now();
    this.remotePlayers.update(
      dt,
      this.elapsed,
      estServerTime,
      this.camera.position,
      world,
      this.audio,
    );

    if (this.mpClient && !document.hidden && !this.prologoSinking && !this.prologoCrossed) {
      this.mpSendAccum += dt;
      const sendInterval = 1 / SNAPSHOT_HZ;
      if (this.mpSendAccum >= sendInterval) {
        this.mpSendAccum = this.mpSendAccum % sendInterval;
        this.mpClient.sendPlayerState({
          x: this.playerPos.x,
          y: this.playerPos.y + this.jumpY,
          z: this.playerPos.z,
          yaw: this.playerYaw,
          pitch: 0,
          postura: this.postura,
          cameraView: 'third_person',
          flashlightOn: false,
          flashlightFocused: false,
          animPhase: this.playerAnimPhase,
          moveMag,
          isSprinting,
          aplastado: this.lowCeilingSquish,
          oculto: false,
          holdingMap: false,
        });
      }
    }

    this.audio.updateAmbience(dt, 0, false);
    if (this.subtitleTimer > 0) {
      this.subtitleTimer -= dt;
      if (this.subtitleTimer <= 0) {
        this.subtitle = null;
      }
    }
  }

  private startMultiplayerIntro(
    room: RoomSnapshot,
    intro: IntroSyncState,
    spawns: Record<string, { x: number; y: number; z: number; yaw: number }>,
    doors: DoorSyncState[],
    playersState: Record<string, RemotePlayerSnapshot>,
    serverTime: number,
    puzzleState?: PublicPuzzleState,
    tornMap?: PublicTornMapState,
  ): void {
    const st = this.mpClient?.getState();
    const myId = st?.playerId ?? null;
    const myInfo = room.players.find((p) => p.id === myId);
    if (myInfo) {
      this.applySelectedCharacters(myInfo.catId);
    }

    const isPoolPhase = serverTime - intro.startedAt < MP_INTRO_POOL_DURATION_SEC * 1000;
    const resolvedRole = st?.myRole ?? myInfo?.role ?? 'rescatador';

    if (isPoolPhase) {
      this.cancelPoolGpuRelease();
    }

    // Capturado already inside control room from prologue: stay in control room during wake-up intro
    if (!isPoolPhase && resolvedRole === 'capturado' && (this.controlRoomActive || this.controlRoomFallback)) {
      this.exitPrologue();
      this.mpLoadSeq += 1;
      this.mpLoadingActive = false;
      this.mapLoadingProgress = null;
      this.mapLoadingLabel = '';
      this.resetMultiplayerIntroState();
      this.isMultiplayer = true;
      this.mpIntroRole = 'capturado';
      this.controlRoom?.setMainScreenText(null);
      this.screen = 'playing';
      this.pendingWakeMetricLog = true;
      this.emitHud();
      return;
    }

    // Leave prologue cleanly before playing wake-up intro (keep black fade so daytime garden never flashes)
    this.exitPrologue(!isPoolPhase);
    if (!isPoolPhase) {
      this.level1Scene.group.visible = false;
    }

    this.mpLoadSeq += 1;
    this.mpLoadingActive = false;
    this.mapLoadingProgress = null;
    this.mapLoadingLabel = '';

    this.audio.unlock();
    this.audio.setSilence(false);
    this.audio.stopIntroSummerAudio();
    this.audio.setUnderwaterFilter(false);
    this.clearInputs();
    this.exitPointerLockSafely();

    this.resetMultiplayerIntroState();
    this.mpIntroIsPoolPhase = isPoolPhase;

    const castIds = intro.cast.map((c) => c.catId);
    const capturedEntry =
      intro.cast.find((c) => c.id === intro.capturedPlayerId || c.isCaptured) ?? intro.cast[0];
    const customNames: Partial<Record<CatModelId, string>> = {};
    for (const entry of intro.cast) {
      customNames[entry.catId] = entry.name;
    }
    this.mpIntroCastConfig = {
      catIds: castIds.length >= 2 ? castIds : buildSinglePlayerIntroCast(this.selectedCatId).catIds,
      capturedCatId: capturedEntry ? capturedEntry.catId : this.selectedCatId,
      customNames,
    };

    const firstRescuer = intro.cast.find((c) => c.id !== intro.capturedPlayerId && !c.isCaptured);
    this.mpIntroRescuerSpeakerName = firstRescuer?.name ?? this.playerName;

    this.mpIntroRole = resolvedRole;
    this.mpIntroStartedAt = intro.startedAt;
    this.mpIntroDurationSec = Math.max(MP_INTRO_POOL_DURATION_SEC + 1, intro.durationSec);

    const mySpawn =
      (myId && spawns[myId]) ||
      (myId && playersState[myId]
        ? {
            x: playersState[myId].x,
            y: playersState[myId].y,
            z: playersState[myId].z,
            yaw: playersState[myId].yaw,
          }
        : { x: INICIO.x, y: INICIO.y, z: INICIO.z, yaw: INICIO.yaw });
    this.mpIntroLocalSpawn = { ...mySpawn };

    // Pre-apply doors, puzzles, torn map, and fellow rescuers in El Otro Lado so the 8s wake-up is instant
    if (this.mpIntroRole !== 'capturado' && this.level2OtherSide?.isLoaded) {
      this.level2OtherSide.resetWorldCollisionForMatch();
      for (const d of doors) {
        this.level2OtherSide.setDoorStateFromServer(d.objectId, d.nodeName, d.closed, true);
      }
      const activePuzzle = puzzleState ?? st?.puzzleState ?? null;
      if (activePuzzle) {
        this.level2OtherSide.applyPuzzleState(activePuzzle, true);
      }
      const activeTornMap = tornMap ?? st?.tornMap ?? null;
      this.level2OtherSide.syncTornMap(activeTornMap, true);
      this.remotePlayers.clear();
      this.remotePlayers.syncFromSnapshot(playersState, myId, serverTime);
    }

    this.isMultiplayer = true;
    this.mpIntroActive = true;
    this.cinematicFade = isPoolPhase ? 0 : 1;
    this.cinematicProgress = 0;
    this.cinematicPhaseLabel = isPoolPhase ? 'Valdeluna · Verano de 1984' : 'El Otro Lado · La Piscina';
    this.subtitle = null;
    this.subtitleTimer = 0;
    this.dangerLevel = 0;
    this.screen = 'cinematic_pool';

    // Immediately evaluate the exact server-clock frame so there is never a stale frame flash
    this.updateMultiplayerIntro(0.016);
    this.emitHud();
  }

  private updateMultiplayerIntro(dt: number): void {
    const serverNow = this.mpClient ? this.mpClient.getEstimatedServerTime() : Date.now();
    const rawElapsed = Math.max(0, (serverNow - this.mpIntroStartedAt) / 1000);
    const poolDur = MP_INTRO_POOL_DURATION_SEC;
    const elapsedSec = this.mpIntroIsPoolPhase
      ? Math.min(poolDur - 0.001, rawElapsed)
      : Math.min(this.mpIntroDurationSec, rawElapsed);
    const wakeDur = Math.max(1, this.mpIntroDurationSec - poolDur);

    const prevPhaseLabel = this.cinematicPhaseLabel;
    const prevSubText = this.subtitle?.text ?? '';

    if (elapsedSec < poolDur) {
      const state = this.mpIntroPlayer.updateAtTime(
        elapsedSec,
        dt,
        this.introContext,
        () => this.dangerLevel,
        () => this.cinematicFade,
      );
      this.cinematicProgress = Math.min(1, elapsedSec / this.mpIntroDurationSec);
      this.cinematicPhaseLabel = state.phaseLabel;
      this.subtitle = state.subtitle;
      this.dangerLevel = state.dangerLevel;
      this.cinematicFade = state.fadeAlpha;
      this.mpIntroCapturedBootSec = null;
      this.audio.updateAmbience(dt, state.dangerLevel);
    } else {
      const wakeT = Math.max(0, Math.min(wakeDur, elapsedSec - poolDur));

      if (!this.mpIntroWakeEntered) {
        this.mpIntroWakeEntered = true;
        this.pendingWakeMetricLog = true;
        this.introDaylightActive = false;
        this.audio.stopIntroSummerAudio();
        this.audio.setUnderwaterFilter(false);
        this.level1Scene.setDaylight(false);
        this.level1Scene.group.visible = false;

        if (this.mpIntroRole === 'capturado') {
          this.audio.setMode('paused');
          this.level2Scene.group.visible = false;
          if (this.level2OtherSide) {
            this.level2OtherSide.group.visible = false;
          }
          this.gameplayActorsGroup.visible = false;
          // Suppress stale cell cues if the player reconnected partway through the 8 s wake-up
          const cellCues = [
            { id: 'drip_1', at: 0.45 },
            { id: 'breath_1', at: 0.95 },
            { id: 'drip_2', at: 2.05 },
            { id: 'crt_boot', at: 2.2 },
            { id: 'breath_2', at: 3.4 },
            { id: 'drip_3', at: 4.6 },
            { id: 'breath_3', at: 5.8 },
            { id: 'drip_4', at: 6.5 },
          ];
          for (const cue of cellCues) {
            if (wakeT - cue.at > 0.45) {
              this.mpIntroWakeCueFlags.add(cue.id);
            }
          }
        } else if (this.level2OtherSide?.isLoaded) {
          this.audio.setMode('forest');
          this.level2OtherSide.setQuality(this.activeQuality);
          this.remotePlayers.applyQuality(this.activeQuality);
          this.resetOtherSideState();
          this.playerPos.set(
            this.mpIntroLocalSpawn.x,
            this.mpIntroLocalSpawn.y,
            this.mpIntroLocalSpawn.z,
          );
          this.playerYaw = this.mpIntroLocalSpawn.yaw;
          this.playerRig.root.position.copy(this.playerPos);
          this.playerRig.root.rotation.set(0, this.playerYaw, 0);
          this.playerRig.root.visible = true;
          this.ally.rig.root.visible = false;
          this.setPlayerFirstPersonVisibility(false);
          this.fpHandRig.root.visible = false;
          this.setActiveSceneVisibility('level2_other_side');
          this.setCameraProjection(CAMERA_BALANCE.thirdPersonFov, CAMERA_BALANCE.thirdPersonNear);
          this.flashlightOn = true;
          this.flashlightFocused = false;
        }
      }

      if (this.mpIntroRole === 'capturado') {
        this.cinematicFade = 1;
        this.cinematicPhaseLabel = 'Instalación Meridiano · Celda';
        this.subtitle = null;
        this.dangerLevel = 0.22;
        this.mpIntroCapturedBootSec = wakeT;
        this.cinematicProgress = Math.min(1, elapsedSec / this.mpIntroDurationSec);

        const triggerCue = (id: string, at: number, fn: () => void) => {
          if (wakeT >= at && !this.mpIntroWakeCueFlags.has(id)) {
            this.mpIntroWakeCueFlags.add(id);
            fn();
          }
        };
        triggerCue('drip_1', 0.45, () => this.audio.playCellDrip());
        triggerCue('breath_1', 0.95, () => this.audio.playCellBreath());
        triggerCue('drip_2', 2.05, () => this.audio.playCellDrip());
        triggerCue('crt_boot', 2.2, () => this.audio.playCrtBootStatic());
        triggerCue('breath_2', 3.4, () => this.audio.playCellBreath());
        triggerCue('drip_3', 4.6, () => this.audio.playCellDrip());
        triggerCue('breath_3', 5.8, () => this.audio.playCellBreath());
        triggerCue('drip_4', 6.5, () => this.audio.playCellDrip());
      } else if (this.level2OtherSide?.isLoaded) {
        this.mpIntroCapturedBootSec = null;
        this.cinematicPhaseLabel = 'El Otro Lado · La Piscina';
        this.cinematicProgress = Math.min(1, elapsedSec / this.mpIntroDurationSec);
        this.dangerLevel = 0.14;
        this.cinematicFade = 1 - smoothstep(0, 0.9, wakeT);
        this.subtitle =
          wakeT >= 3.1 && wakeT <= 6.5
            ? {
                speaker: this.mpIntroRescuerSpeakerName,
                text: 'Es la misma casa... pero parece muerta.',
                tone: 'ally',
              }
            : null;

        // Animate local cat waking up inside the empty pool basin
        const wakePostura: Postura = wakeT < 1.25 ? 'agachado' : 'de_pie';
        const lookSwing = Math.sin(wakeT * 0.9) * 0.16 * (1 - smoothstep(5.2, 7.6, wakeT));
        animateCatRig(this.playerRig, {
          dt,
          elapsed: this.elapsed,
          animPhase: this.elapsed * 1.4,
          moveMag: 0,
          isSprinting: false,
          postura: wakePostura,
          dangerLevel: 0.18,
          holdingFlashlight: true,
          flashlightOn: true,
          flashlightFocused: false,
          aimTwistYaw: lookSwing,
          aimPitch: 0.1,
        });

        // Position local player flashlight beam illuminating the empty pool & stairs
        this.playerRig.root.updateMatrixWorld(true);
        if (this.playerRig.flashlightTip) {
          this.playerRig.flashlightTip.getWorldPosition(this._mpWakeFlashTip);
        } else {
          this._mpWakeFlashTip.set(
            this.playerPos.x,
            this.playerPos.y + this.playerRig.height * 0.65,
            this.playerPos.z,
          );
        }
        this._mpWakeFlashDir.set(Math.sin(lookSwing) * 0.35, 0.1, -1).normalize();
        this.flashlight.color.setHex(0xdbeafe);
        this.flashlight.position.copy(this._mpWakeFlashTip);
        this.flashlightTarget.position
          .copy(this._mpWakeFlashTip)
          .addScaledVector(this._mpWakeFlashDir, 12);
        this.flashlight.intensity = 22;
        this.flashlight.angle = Math.PI / 5.2;
        this.flashlight.distance = 28;
        this.flashlightBeamCone.visible = true;
        this.flashlightBeamCone.position.copy(this._mpWakeFlashTip);
        this.flashlightBeamCone.lookAt(this.flashlightTarget.position);
        this.flashlightBeamCone.scale.set(1, 1, 0.95);
        setBeamMaterialOpacity(this.flashlightBeamCone.material, 0.11);

        // Compute exact gameplay end-camera for seamless handoff at wakeT = 8 s
        const startInFp = this.settings.cameraView === 'first_person';
        const endPitch = startInFp ? 0.04 : 0.22;
        if (startInFp) {
          this.computeFirstPersonCamera(
            this.playerPos,
            0,
            endPitch,
            0,
            0,
            this._mpWakeGoalPos,
            this._mpWakeGoalLook,
            this._mpWakeGoalForward,
          );
        } else {
          this.computeChaseCamera(
            this.playerPos,
            0,
            endPitch,
            this.playerRig.height,
            0,
            0,
            false,
            this._mpWakeGoalPos,
            this._mpWakeGoalLook,
          );
          const pivotY = this.playerRig.height * 0.72;
          this._camPivot.set(this.playerPos.x, this.playerPos.y + pivotY, this.playerPos.z);
          const obsFactor = this.level2OtherSide.world.resolveCameraFactor(
            this._camPivot.x,
            this._camPivot.y,
            this._camPivot.z,
            this._mpWakeGoalPos.x,
            this._mpWakeGoalPos.y,
            this._mpWakeGoalPos.z,
          );
          if (obsFactor < 0.995) {
            this._mpWakeGoalPos.lerpVectors(this._camPivot, this._mpWakeGoalPos, obsFactor);
            const minY =
              this.level2OtherSide.world.floorHeightAt(
                this._mpWakeGoalPos.x,
                this._mpWakeGoalPos.z,
                this.playerPos.y,
              ) + 0.34;
            if (this._mpWakeGoalPos.y < minY) {
              this._mpWakeGoalPos.y = minY;
            }
          }
        }

        // Camera arc:
        // 0..2.2 s: low inside empty pool among the waking rescuers
        // 2.2..5.4 s: rises north up the pool steps revealing the pristine lit house at (0, 0, 3)
        // 5.4..8.0 s: glides back to the local player's exact gameplay camera with zero cut
        const s0x = THREE.MathUtils.clamp(this.playerPos.x + 1.1, -3.8, 3.8);
        const s0z = THREE.MathUtils.clamp(this.playerPos.z - 2.35, 23.0, 31.5);
        if (wakeT < 2.2) {
          const u = easeInOutCubic(wakeT / 2.2);
          this._mpWakeCamPos.set(
            THREE.MathUtils.lerp(s0x, 0.35, u),
            THREE.MathUtils.lerp(-1.66, -1.25, u),
            THREE.MathUtils.lerp(s0z, 24.4, u),
          );
          this._mpWakeCamLook.set(
            0,
            THREE.MathUtils.lerp(-1.72, -0.45, u),
            THREE.MathUtils.lerp(30.0, 19.6, u),
          );
          this.setCameraProjection(CAMERA_BALANCE.thirdPersonFov, CAMERA_BALANCE.thirdPersonNear);
        } else if (wakeT < 5.4) {
          const u = easeInOutCubic((wakeT - 2.2) / 3.2);
          this._mpWakeCamPos.set(
            THREE.MathUtils.lerp(0.35, 0.0, u),
            THREE.MathUtils.lerp(-1.25, 1.9, u),
            THREE.MathUtils.lerp(24.4, 16.2, u),
          );
          this._mpWakeCamLook.set(
            0,
            THREE.MathUtils.lerp(-0.45, 2.75, u),
            THREE.MathUtils.lerp(19.6, 5.0, u),
          );
          this.setCameraProjection(CAMERA_BALANCE.thirdPersonFov, CAMERA_BALANCE.thirdPersonNear);
        } else {
          const u = easeInOutCubic((wakeT - 5.4) / Math.max(0.5, wakeDur - 5.4));
          this._mpWakeCamPos.set(
            THREE.MathUtils.lerp(0.0, this._mpWakeGoalPos.x, u),
            THREE.MathUtils.lerp(1.9, this._mpWakeGoalPos.y, u),
            THREE.MathUtils.lerp(16.2, this._mpWakeGoalPos.z, u),
          );
          this._mpWakeCamLook.set(
            THREE.MathUtils.lerp(0.0, this._mpWakeGoalLook.x, u),
            THREE.MathUtils.lerp(2.75, this._mpWakeGoalLook.y, u),
            THREE.MathUtils.lerp(5.0, this._mpWakeGoalLook.z, u),
          );
          if (startInFp) {
            const fpFade = smoothstep(0.72, 0.98, u);
            this.setCameraProjection(
              THREE.MathUtils.lerp(CAMERA_BALANCE.thirdPersonFov, CAMERA_BALANCE.firstPersonFov, fpFade),
              THREE.MathUtils.lerp(CAMERA_BALANCE.thirdPersonNear, CAMERA_BALANCE.firstPersonNear, fpFade),
            );
            const hideBody = u > 0.92;
            this.setPlayerFirstPersonVisibility(hideBody);
            this.fpHandRig.root.visible = hideBody;
          }
        }

        this.camera.position.copy(this._mpWakeCamPos);
        this.camera.lookAt(this._mpWakeCamLook);
        this.cameraCurrentPos.copy(this._mpWakeCamPos);
        this.cameraLookAtCurrent.copy(this._mpWakeCamLook);

        this.level2OtherSide.updateAtmosphere(
          dt,
          this.elapsed,
          this.playerPos,
          [],
          this.reducedMotion,
        );
        this.remotePlayers.update(
          dt,
          this.elapsed,
          serverNow,
          this.camera.position,
          this.level2OtherSide.world,
          this.audio,
        );
        this.audio.updateAmbience(dt, 0.14);
      }
    }

    this.mpIntroHudThrottle += dt;
    const subChanged = (this.subtitle?.text ?? '') !== prevSubText;
    const labelChanged = this.cinematicPhaseLabel !== prevPhaseLabel;
    if (this.mpIntroHudThrottle >= 0.065 || subChanged || labelChanged) {
      this.mpIntroHudThrottle = 0;
      this.emitHud();
    }
  }

  private async startMultiplayerMatch(
    room: RoomSnapshot,
    spawn: { x: number; y: number; z: number; yaw: number },
    doors: DoorSyncState[],
    playersState: Record<string, RemotePlayerSnapshot>,
    serverTime: number,
    puzzleState?: PublicPuzzleState,
    tornMap?: PublicTornMapState,
  ): Promise<void> {
    const stPre = this.mpClient?.getState();
    const myIdPre = stPre?.playerId ?? null;
    const myInfoPre = room.players.find((p) => p.id === myIdPre);
    if (
      myInfoPre?.role === 'capturado' &&
      (this.controlRoomActive || this.controlRoomFallback)
    ) {
      // Capturado is already inside the control room from prologue: stay in place with no static burst
      this.exitPrologue();
      this.resetMultiplayerIntroState();
      this.mpLoadSeq += 1;
      this.mpLoadingActive = false;
      this.mapLoadingProgress = null;
      this.mapLoadingLabel = '';
      this.mapLoadingError = null;
      this.isMultiplayer = true;
      this.mpRemainingSec = room.remainingSec;
      this.controlRoom?.setMainScreenText(null);
      this.screen = 'playing';
      this.scheduleMatch5sMetricLog();
      this.emitHud();
      return;
    }

    const seamlessAtEnd =
      this.mpIntroActive &&
      this.mpIntroWakeEntered &&
      this.mpIntroRole !== 'capturado' &&
      this.cinematicProgress >= 0.95;

    this.exitPrologue();
    this.resetMultiplayerIntroState();
    this.introDaylightActive = false;
    this.level1Scene.setDaylight(false);
    this.level1Scene.reset();
    this.audio.stopIntroSummerAudio();

    const seq = ++this.mpLoadSeq;
    const targetCode = room.code;
    this.mpLoadingActive = true;

    this.audio.unlock();
    this.audio.setUnderwaterFilter(false);
    this.audio.setMode('forest');
    this.cinematicFade = 0;
    this.clearInputs();

    const st = this.mpClient?.getState();
    const myId = st?.playerId ?? null;
    const myInfo = room.players.find((p) => p.id === myId);
    if (myInfo) {
      this.applySelectedCharacters(myInfo.catId);
    }

    // Captured player enters the 3D control room (or full-screen CRT console fallback if loading failed)
    if (myInfo?.role === 'capturado') {
      const ok = await this.ensureControlRoomLoaded();
      if (seq !== this.mpLoadSeq) {
        return;
      }
      this.mpLoadingActive = false;
      this.mapLoadingProgress = null;
      this.mapLoadingLabel = '';
      this.mapLoadingError = null;
      this.isMultiplayer = true;
      this.mpRemainingSec = room.remainingSec;
      this.levelId = 'level2_other_side';
      this.remotePlayers.clear();
      this.monsterView.clear();
      this.ally.rig.root.visible = false;
      this.fpHandRig.root.visible = false;
      this.resetHidingState();
      this.closeTornMapPanel();
      if (ok && this.controlRoom?.isLoaded) {
        this.enterControlRoomScene(true);
      } else {
        this.enterControlRoomFallback();
      }
      this.screen = 'playing';
      this.schedulePoolGpuRelease(2000);
      this.scheduleMatch5sMetricLog();
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
      this.emitHud();
      return;
    }

    this.mapLoadingError = null;
    const loaded = await this.ensureOtherSideLoaded();
    if (seq !== this.mpLoadSeq) {
      return;
    }
    if (loaded) {
      try {
        await this.monsterView.cargar();
      } catch (err) {
        if (seq !== this.mpLoadSeq) return;
        this.mpLoadingActive = false;
        this.mapLoadingProgress = null;
        this.mapLoadingLabel = '';
        this.mapLoadingError =
          err instanceof Error && err.message
            ? `No se pudieron cargar los modelos del bosque: ${err.message}`
            : 'No se pudieron cargar los modelos de criaturas. Intenta de nuevo.';
        this.emitHud();
        return;
      }
    }
    if (seq !== this.mpLoadSeq) {
      return;
    }
    this.mpLoadingActive = false;
    this.mapLoadingProgress = null;
    this.mapLoadingLabel = '';
    this.mapLoadingError = null;

    const currentRoom = this.mpClient?.getState().room;
    if (!loaded || !this.level2OtherSide || !currentRoom || currentRoom.code !== targetCode || currentRoom.phase !== 'playing') {
      if (!loaded) {
        this.mapLoadingError = 'No se pudo cargar el mapa de El Otro Lado. Intenta de nuevo.';
      }
      this.emitHud();
      return;
    }

    const savedCamPos = seamlessAtEnd ? this.cameraCurrentPos.clone() : null;
    const savedCamLook = seamlessAtEnd ? this.cameraLookAtCurrent.clone() : null;

    this.isMultiplayer = true;
    this.mpRemainingSec = room.remainingSec;
    this.mpSendAccum = 0;
    this.mpFlashlightLockTimer = 0;
    this.mpRespawnFadeTimer = 0;
    this.mpBlackoutCreakDelays.length = 0;
    this.level2OtherSide.setQuality(this.activeQuality);
    this.remotePlayers.applyQuality(this.activeQuality);
    this.monsterView.applyQuality(this.activeQuality);
    this.monsterView.clear();
    this.resetOtherSideState();
    this.playerRig.root.visible = true;

    // Hide AI ally whenever real players are in the match
    this.ally.rig.root.visible = false;

    // Place local cat at server-assigned spawn/current position
    this.playerPos.set(spawn.x, spawn.y, spawn.z);
    this.playerRig.root.position.copy(this.playerPos);
    this.playerYaw = spawn.yaw;
    this.playerRig.root.rotation.set(0, this.playerYaw, 0);
    this.cameraYaw = 0;
    if (savedCamPos && savedCamLook) {
      this.cameraCurrentPos.copy(savedCamPos);
      this.cameraLookAtCurrent.copy(savedCamLook);
    } else {
      this.computeChaseCamera(
        this.playerPos,
        this.cameraYaw,
        this.cameraPitch,
        this.playerRig.height,
        0,
        0,
        false,
        this.cameraCurrentPos,
        this.cameraLookAtCurrent,
      );
    }

    // Apply authoritative current doors, puzzles, torn map & remote players
    this.level2OtherSide.resetWorldCollisionForMatch();
    for (const d of doors) {
      this.level2OtherSide.setDoorStateFromServer(d.objectId, d.nodeName, d.closed, true);
    }
    const activePuzzle = puzzleState ?? this.mpClient?.getState().puzzleState ?? null;
    if (activePuzzle) {
      this.level2OtherSide.applyPuzzleState(activePuzzle, true);
      if (activePuzzle.mainBarrierDown) {
        this.triggerTownPrefetchIfNeeded();
      }
    }
    if (this.monsterView.group.parent !== this.level2OtherSide.group) {
      this.level2OtherSide.group.add(this.monsterView.group);
    }
    const activeTornMap = tornMap ?? this.mpClient?.getState().tornMap ?? null;
    this.tornMapTexManager.sync(activeTornMap);
    this.level2OtherSide.syncTornMap(activeTornMap, true);
    this.remotePlayers.clear();
    this.remotePlayers.syncFromSnapshot(playersState, myId, serverTime);
    this.syncCarriedPiecesVisuals(activePuzzle);
    this.syncHoldingMapVisuals();

    this.setActiveSceneVisibility('level2_other_side');
    this.screen = 'playing';
    this.schedulePoolGpuRelease(2000);
    this.scheduleMatch5sMetricLog();
    this.showSubtitle(
      {
        speaker: 'El Otro Lado',
        text: 'Es la misma casa, pero no es la misma.',
        tone: 'system',
      },
      5.2,
    );
    this.emitHud();
  }

  public closeTornMapPanel(): void {
    this.clearTornMapMelodyTimers();
    this.tornMapOpenZona = null;
    this.tornMapMelodiaFlashIndex = null;
    this.tornMapMelodiaPlaying = false;
    this.emitHud();
  }

  public sendTornMapBoxAction(payload: MapBoxActionPayload): void {
    if (!this.isMultiplayer || !this.mpClient) return;
    this.mpClient.sendMapBoxAction(payload);
  }

  public playTornMapChime(noteIndex: number): void {
    this.audio.playMapChime(noteIndex);
    this.tornMapMelodiaFlashIndex = noteIndex;
    this.tornMapMelodiaFlashNonce += 1;
    this.emitHud();
    const tid = window.setTimeout(() => {
      this.tornMapMelodiaTimers = this.tornMapMelodiaTimers.filter((id) => id !== tid);
      if (this.tornMapMelodiaFlashIndex === noteIndex && !this.tornMapMelodiaPlaying) {
        this.tornMapMelodiaFlashIndex = null;
        this.emitHud();
      }
    }, 280);
    this.tornMapMelodiaTimers.push(tid);
  }

  private clearTornMapMelodyTimers(): void {
    for (const id of this.tornMapMelodiaTimers) {
      window.clearTimeout(id);
    }
    this.tornMapMelodiaTimers.length = 0;
  }

  private playTornMapMelodySequence(notes: number[]): void {
    this.clearTornMapMelodyTimers();
    this.tornMapMelodiaPlaying = true;
    this.tornMapMelodiaFlashIndex = null;
    this.emitHud();

    notes.forEach((n, idx) => {
      const startMs = idx * 580;
      const tOn = window.setTimeout(() => {
        if (this.disposed || !this.tornMapOpenZona) return;
        this.audio.playMapChime(n);
        this.tornMapMelodiaFlashIndex = n;
        this.tornMapMelodiaFlashNonce += 1;
        this.emitHud();
      }, startMs);
      const tOff = window.setTimeout(() => {
        if (this.disposed) return;
        this.tornMapMelodiaFlashIndex = null;
        if (idx === notes.length - 1) {
          this.tornMapMelodiaPlaying = false;
        }
        this.emitHud();
      }, startMs + 420);
      this.tornMapMelodiaTimers.push(tOn, tOff);
    });
  }

  private async ensureControlRoomLoaded(): Promise<boolean> {
    if (this.controlRoom?.isLoaded) {
      this.controlRoomFallback = false;
      return true;
    }
    if (this.controlRoomLoadPromise) {
      return this.controlRoomLoadPromise;
    }
    const room = new ControlRoomLevel(this.isSoftwareGl);
    this.controlRoom = room;
    this.controlRoomLoadPromise = room
      .load()
      .then(() => {
        if (this.disposed || this.controlRoom !== room) {
          room.dispose();
          return false;
        }
        this.scene.add(room.group);
        this.controlRoomFallback = false;
        return true;
      })
      .catch((err) => {
        console.error('[ControlRoom] Error cargando la sala de control 3D. Usando consola completa.', err);
        if (this.controlRoom === room) {
          this.controlRoom = null;
        }
        room.dispose();
        this.controlRoomFallback = true;
        return false;
      })
      .finally(() => {
        this.controlRoomLoadPromise = null;
      });
    return this.controlRoomLoadPromise;
  }

  private enterControlRoomScene(withArrivalStatic: boolean): void {
    const room = this.controlRoom;
    if (!room || !room.isLoaded) {
      this.enterControlRoomFallback();
      return;
    }
    this.controlRoomActive = true;
    this.controlRoomFallback = false;
    this.controlRoomConsoleOpen = false;
    this.controlRoomStation = null;
    this.controlRoomLastStation = null;
    this.controlRoomLastClientMarkMs = 0;
    this.controlRoomLastSeenServerMarkAt = this.mpClient?.getState().tornMap?.marcaCapturado?.at ?? null;
    this.controlRoomZoomT = 0;
    this.controlRoomInteractTarget = null;
    this.controlRoomInteractPrompt = null;
    this.controlRoomStaticBurst = withArrivalStatic ? 1.0 : 0;

    // Hide forest and other scenes; keep only control room & local cat visible
    this.level1Scene.group.visible = false;
    this.level2Scene.group.visible = false;
    if (this.level2OtherSide) {
      this.level2OtherSide.group.visible = false;
    }
    if (this.townStage) {
      this.townStage.setVisible(false);
    }
    this.characterSelectGroup.visible = false;
    room.group.visible = true;

    this.gameplayActorsGroup.visible = true;
    this.playerRig.root.visible = true;
    this.ally.rig.root.visible = false;
    this.remotePlayers.group.visible = false;
    this.fpHandRig.root.visible = false;
    this.setPlayerFirstPersonVisibility(false);
    this.setPlayerNearFade(1.0);
    if (this.playerRig.flashlightPivot) {
      this.playerRig.flashlightPivot.visible = false;
    }
    if (this.playerRig.batMesh) {
      this.playerRig.batMesh.visible = false;
    }
    this.flashlightOn = false;
    this.flashlightFocused = false;
    this.flashlight.intensity = 0;
    this.flashlightBeamCone.visible = false;
    this.hasBat = false;
    this.holdingMap = false;
    if (this.localHoldingMapNode) {
      this.localHoldingMapNode.visible = false;
    }
    if (this.localCarriedPieceNode) {
      this.localCarriedPieceNode.visible = false;
    }

    // Keep room dimly lit by its own 3 real lights only and skip unused shadow map passes
    this.hemiLight.intensity = 0;
    this.moonLight.intensity = 0;
    this.moonLight.shadow.autoUpdate = false;
    this.flashlight.shadow.autoUpdate = false;
    this.scene.environmentIntensity = 0.08;
    this.sceneBgColor.setHex(0x020504);
    this.scene.fog = this.sceneFog;
    this.sceneFog.color.setHex(0x020504);
    this.sceneFog.density = 0.012;

    this.setCameraProjection(CAMERA_BALANCE.thirdPersonFov, CAMERA_BALANCE.thirdPersonNear);
    this.viewBlend = 0;
    this.postura = 'de_pie';
    this.crouchWeight = 0;
    this.proneWeight = 0;
    this.lowCeilingSquish = 0;
    this.playerVelY = 0;
    this.visualWallPullback = 0;
    this.cameraObstacleFactor = 1.0;

    const spawn = room.getSpawnPoint();
    this.playerPos.set(spawn.x, spawn.y, spawn.z);
    this.playerYaw = spawn.yaw;
    this.cameraYaw = normalizeAngle(spawn.yaw - Math.PI);
    this.cameraPitch = 0.2;
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.set(0, this.playerYaw, 0);

    this.computeChaseCamera(
      this.playerPos,
      this.cameraYaw,
      this.cameraPitch,
      this.playerRig.height,
      0,
      0,
      false,
      this.cameraCurrentPos,
      this.cameraLookAtCurrent,
    );
    this.cameraCurrentPos.y = THREE.MathUtils.clamp(
      this.cameraCurrentPos.y,
      CONTROL_ROOM_LIMITS.CAMERA_MIN_Y,
      CONTROL_ROOM_LIMITS.CAMERA_MAX_Y,
    );
    this.camera.position.copy(this.cameraCurrentPos);
    this.camera.lookAt(this.cameraLookAtCurrent);
    this.camera.updateMatrixWorld(true);

    this.audio.setMode('paused');
    if (withArrivalStatic) {
      this.audio.playCrtBootStatic();
    }
  }

  private enterControlRoomFallback(): void {
    this.controlRoomActive = false;
    this.controlRoomFallback = true;
    this.controlRoomConsoleOpen = true;
    this.controlRoomStation = null;
    this.controlRoomLastStation = null;
    this.controlRoomZoomT = 0;
    this.controlRoomStaticBurst = 0;
    this.controlRoomInteractTarget = null;
    this.controlRoomInteractPrompt = null;
    this.playerRig.root.visible = false;
    this.ally.rig.root.visible = false;
    this.fpHandRig.root.visible = false;
    this.remotePlayers.group.visible = false;
    if (this.level2OtherSide) {
      this.level2OtherSide.group.visible = false;
    }
    if (this.townStage) {
      this.townStage.setVisible(false);
    }
    this.scene.fog = this.sceneFog;
    this.flashlight.intensity = 0;
    this.flashlightBeamCone.visible = false;
  }

  private async transitionToCapturedRoleMidMatch(room: RoomSnapshot): Promise<void> {
    if (room.zona === 'laboratorio') {
      this.pasarACapturadoLab();
      return;
    }
    if (this.controlRoomRoleSwitching) return;
    this.controlRoomRoleSwitching = true;
    const seq = ++this.mpLoadSeq;
    const isPueblo = room.zona === 'pueblo';
    this.mpLoadingActive = false;
    this.mapLoadingProgress = null;
    this.mapLoadingLabel = '';
    this.mapLoadingError = null;
    this.mpFlashlightLockTimer = 0;
    this.mpRespawnFadeTimer = 0;
    this.mpBlackoutCreakDelays.length = 0;
    this.townTransitioning = false;
    this.townWaitingOthers = false;
    this.townFadeInTimer = 0;
    this.townTransitionTitle = null;
    this.townTransitionLabel = '';
    this.townTransitionProgress = null;
    this.townLoadingError = null;
    this.cinematicFade = 0;
    this.resetHidingState();
    this.closeTornMapPanel();
    this.clearInputs();
    this.isMultiplayer = true;
    this.mpRemainingSec = room.remainingSec;
    this.townActive = isPueblo;
    this.townMapOpen = false;
    if (isPueblo && !this.townEstado) {
      this.townEstado = this.mpClient?.getState().puebloState ?? null;
    }
    this.audio.stopTownMissionAudio();
    this.levelId = isPueblo ? 'level3_town' : 'level2_other_side';
    if (this.townStage) {
      this.townStage.setVisible(false);
    }
    this.remotePlayers.clear();
    this.monsterView.clear();
    this.ally.rig.root.visible = false;
    this.fpHandRig.root.visible = false;
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }

    // Show CRT static transition immediately while loading the control room before hiding forest
    this.controlRoomStaticBurst = 1.0;
    this.screen = 'playing';
    this.audio.playCrtBootStatic();
    this.emitHud();

    const ok = await this.ensureControlRoomLoaded();
    this.controlRoomRoleSwitching = false;
    if (seq !== this.mpLoadSeq || this.disposed) return;

    if (ok && this.controlRoom?.isLoaded) {
      this.enterControlRoomScene(true);
      if (isPueblo) {
        this.controlRoom.setMainScreenText(null);
      }
    } else {
      this.enterControlRoomFallback();
    }
    if (isPueblo) {
      this.townReadySent = true;
      this.mpClient?.sendZonaLista('pueblo');
    }
    this.emitHud();
  }

  public openControlRoomStation(station: Exclude<ControlRoomActiveStation, null>): void {
    if (!this.controlRoomActive || this.controlRoomStation === station) return;
    if (!this.controlRoomStation) {
      this._ctrlSavedWalkCamPos.copy(this.cameraCurrentPos);
      this._ctrlSavedWalkCamLook.copy(this.cameraLookAtCurrent);
    }
    this.controlRoomStation = station;
    this.controlRoomLastStation = station;
    this.controlRoomConsoleOpen = true;
    this.controlRoomInteractTarget = null;
    this.controlRoomInteractPrompt = null;
    this.clearInputs();
    this.exitPointerLockSafely();
    this.audio.playWalkieCue();
    this.emitHud();
  }

  public openControlRoomConsole(): void {
    this.openControlRoomStation('console');
  }

  public closeControlRoomConsole(): void {
    if (!this.controlRoomActive || !this.controlRoomConsoleOpen) return;
    this.controlRoomConsoleOpen = false;
    this.controlRoomStation = null;
    this.clearInputs();
    this.emitHud();
  }

  public triggerControlRoomChatSent(): void {
    this.controlRoom?.triggerPhoneDialSpin();
  }

  private disposeControlRoom(): void {
    this.controlRoomActive = false;
    this.controlRoomConsoleOpen = false;
    this.controlRoomStation = null;
    this.controlRoomLastStation = null;
    this.controlRoomFallback = false;
    this.controlRoomZoomT = 0;
    this.controlRoomStaticBurst = 0;
    this.controlRoomInteractTarget = null;
    this.controlRoomInteractPrompt = null;
    this.controlRoomRoleSwitching = false;
    this.controlRoomLoadPromise = null;
    if (this.controlRoom) {
      this.controlRoom.dispose();
      this.controlRoom = null;
    }
    this.remotePlayers.group.visible = true;
    this.scene.environmentIntensity = 0.24;
    this.moonLight.shadow.autoUpdate = true;
    this.moonLight.shadow.needsUpdate = true;
    this.flashlight.shadow.autoUpdate = true;
    this.flashlight.shadow.needsUpdate = true;
    if (this.playerRig.flashlightPivot) {
      this.playerRig.flashlightPivot.visible = true;
    }
  }

  private updateControlRoomFrame(dt: number, pausedOverlay: boolean): void {
    const room = this.controlRoom;
    if (!room || !room.isLoaded) return;

    // Fade arrival static burst smoothly (held at 1 while mid-match role switch is loading)
    if (!this.controlRoomRoleSwitching && this.controlRoomStaticBurst > 0) {
      const prev = this.controlRoomStaticBurst;
      this.controlRoomStaticBurst = Math.max(0, this.controlRoomStaticBurst - dt * 1.15);
      if (Math.floor(prev * 12) !== Math.floor(this.controlRoomStaticBurst * 12) || this.controlRoomStaticBurst === 0) {
        this.emitHud();
      }
    }

    // Keep room lights dim and flashlight strictly off
    this.flashlight.intensity = 0;
    this.flashlightBeamCone.visible = false;
    this.hemiLight.intensity = 0;
    this.moonLight.intensity = 0;

    // Consume inputs strictly when walking (no console overlay, no pause modal)
    const canControl = !pausedOverlay && !this.controlRoomConsoleOpen && !this.controlRoomRoleSwitching;
    const input = canControl ? this.collectInput() : null;

    let moveMag = 0;
    let isSprinting = false;
    let movedHorizDist = 0;

    if (input) {
      this.cameraYaw -= input.lookDeltaX;
      this.cameraPitch = THREE.MathUtils.clamp(
        this.cameraPitch + input.lookDeltaY,
        CAMERA_BALANCE.thirdPersonPitchMin,
        CAMERA_BALANCE.thirdPersonPitchMax,
      );

      this.postureBlockedCueCooldown = Math.max(0, this.postureBlockedCueCooldown - dt);
      if (input.crouchTogglePressed) {
        const targetPostura: Postura = this.postura === 'agachado' ? 'de_pie' : 'agachado';
        if (room.world.canChangePosture(targetPostura, this.playerPos.x, this.playerPos.z, this.playerPos.y, PLAYER_BALANCE.actorRadius)) {
          this.postura = targetPostura;
        } else {
          this.showSubtitle({ speaker: 'Postura', text: 'No hay espacio', tone: 'system' }, 1.8);
        }
      }
      if (input.proneTogglePressed) {
        const targetPostura: Postura = this.postura === 'acostado' ? 'de_pie' : 'acostado';
        if (room.world.canChangePosture(targetPostura, this.playerPos.x, this.playerPos.z, this.playerPos.y, PLAYER_BALANCE.actorRadius)) {
          this.postura = targetPostura;
        } else {
          this.showSubtitle({ speaker: 'Postura', text: 'No hay espacio', tone: 'system' }, 1.8);
        }
      }

      this._forward.set(-Math.sin(this.cameraYaw), 0, -Math.cos(this.cameraYaw));
      this._right.set(Math.cos(this.cameraYaw), 0, -Math.sin(this.cameraYaw));
      this._moveVec
        .set(0, 0, 0)
        .addScaledVector(this._forward, input.moveY)
        .addScaledVector(this._right, input.moveX);

      const rawMoveMag = Math.min(1, this._moveVec.length());
      moveMag = rawMoveMag;
      const isMoving = rawMoveMag > 0.04;
      isSprinting = input.sprint && isMoving && this.postura === 'de_pie';

      const postureHeight =
        this.postura === 'acostado'
          ? PLAYER_BALANCE.postureMaxHeight.acostado
          : this.postura === 'agachado'
            ? PLAYER_BALANCE.postureMaxHeight.agachado
            : PLAYER_BALANCE.postureMaxHeight.de_pie;

      const prevX = this.playerPos.x;
      const prevZ = this.playerPos.z;
      if (isMoving) {
        this._moveVec.normalize();
        const moveSpeed = isSprinting
          ? PLAYER_BALANCE.sprintSpeed
          : this.postura === 'acostado'
            ? PLAYER_BALANCE.proneSpeed
            : this.postura === 'agachado'
              ? PLAYER_BALANCE.crouchSpeed
              : PLAYER_BALANCE.walkSpeed;
        const resolved = room.world.moveActor(
          this.playerPos.x,
          this.playerPos.z,
          this.playerPos.y,
          this._moveVec.x * moveSpeed * moveMag * dt,
          this._moveVec.z * moveSpeed * moveMag * dt,
          PLAYER_BALANCE.actorRadius,
          postureHeight,
        );
        this.playerPos.set(resolved.x, resolved.y, resolved.z);
        const moveYaw = Math.atan2(this._moveVec.x, this._moveVec.z);
        const diff = normalizeAngle(moveYaw - this.playerYaw);
        this.playerYaw = normalizeAngle(this.playerYaw + diff * Math.min(1, dt * 12));
      }
      movedHorizDist = Math.hypot(this.playerPos.x - prevX, this.playerPos.z - prevZ);

      // Update nearest interaction target strictly within < 1.3 m
      const radioPoweredNow = Boolean(this.mpClient?.getState().puzzleState?.radioPowered);
      const target = room.getInteractTarget(this.playerPos, radioPoweredNow, this.townActive);
      const prevId = this.controlRoomInteractTarget?.id ?? null;
      const nextId = target?.id ?? null;
      const nextPrompt = target?.prompt ?? null;
      if (nextId !== prevId || nextPrompt !== this.controlRoomInteractPrompt) {
        this.controlRoomInteractTarget = target;
        this.controlRoomInteractPrompt = nextPrompt;
        this.emitHud();
      }

      if (input.interactPressed && target) {
        if (target.kind === 'mine_lever') {
          if (!radioPoweredNow) {
            this.showSubtitle(
              { speaker: 'Palanca de la mina', text: 'No responde', tone: 'warning' },
              2.2,
            );
            this.emitHud();
          } else {
            this.mpClient?.sendPuzzleAction({ action: 'toggle_mine_lamp' });
            const currentlyOn = Boolean(this.mpClient?.getState().puzzleState?.mineLampOn);
            this.showSubtitle(
              {
                speaker: 'Mina',
                text: currentlyOn ? 'Apagando lámpara de la mina...' : 'Encendiendo lámpara de la mina...',
                tone: 'ally',
              },
              2.0,
            );
            this.emitHud();
          }
        } else if (target.kind === 'cell_door') {
          this.showSubtitle(
            { speaker: 'Puerta', text: 'Está cerrada por fuera.', tone: 'system' },
            2.6,
          );
          this.emitHud();
        } else if (target.kind === 'offline') {
          this.showSubtitle(
            { speaker: 'Estación', text: 'Sin conexión', tone: 'system' },
            2.0,
          );
          this.emitHud();
        } else if (target.station) {
          this.openControlRoomStation(target.station);
        }
      }
    }

    // Smooth posture weights
    const postureStep = this.reducedMotion ? 1 : dt / PLAYER_BALANCE.postureTransitionDuration;
    const targetCrouch = this.postura === 'agachado' ? 1 : 0;
    const targetProne = this.postura === 'acostado' ? 1 : 0;
    this.crouchWeight += Math.sign(targetCrouch - this.crouchWeight) * Math.min(Math.abs(targetCrouch - this.crouchWeight), postureStep);
    this.proneWeight += Math.sign(targetProne - this.proneWeight) * Math.min(Math.abs(targetProne - this.proneWeight), postureStep);

    // Update cat rig & footsteps
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.set(0, this.playerYaw, 0);
    if (movedHorizDist > 0.0005) {
      const phasePerMeter = isSprinting
        ? 2.15
        : this.postura === 'acostado'
          ? 4.8
          : this.postura === 'agachado'
            ? 3.4
            : 2.55;
      this.playerAnimPhase += movedHorizDist * phasePerMeter;
      const currentStride = Math.floor(this.playerAnimPhase / Math.PI);
      if (currentStride !== this.lastFootstepStep) {
        this.lastFootstepStep = currentStride;
        const pace = isSprinting
          ? 'sprint'
          : this.postura === 'acostado'
            ? 'prone'
            : this.postura === 'agachado'
              ? 'crouch'
              : 'walk';
        this.audio.playCatFootstep(pace);
      }
    } else {
      this.playerAnimPhase += dt * 1.5;
      this.lastFootstepStep = Math.floor(this.playerAnimPhase / Math.PI);
    }

    animateCatRig(this.playerRig, {
      dt,
      elapsed: this.elapsed,
      animPhase: this.playerAnimPhase,
      moveMag,
      isSprinting,
      postura: this.postura,
      crouchWeight: this.crouchWeight,
      proneWeight: this.proneWeight,
      aplastado: 0,
      dangerLevel: 0.1,
      holdingFlashlight: false,
      flashlightOn: false,
      flashlightFocused: false,
      aimTwistYaw: 0,
      aimPitch: 0,
    });

    // 3P chase camera with room wall/ceiling clamping
    const catH = this.playerRig.height;
    const postureDrop =
      catH *
      (CAMERA_BALANCE.crouchDropRatio * this.crouchWeight +
        CAMERA_BALANCE.proneDropRatio * this.proneWeight);
    const tpPitch = THREE.MathUtils.clamp(
      this.cameraPitch,
      CAMERA_BALANCE.thirdPersonPitchMin,
      CAMERA_BALANCE.thirdPersonPitchMax,
    );
    this.computeChaseCamera(
      this.playerPos,
      this.cameraYaw,
      tpPitch,
      catH,
      this.crouchWeight,
      this.proneWeight,
      false,
      this._camDesiredPos,
      this._camDesiredLook,
    );
    this._camPivot.set(
      this.playerPos.x,
      this.playerPos.y + Math.max(0.24, catH * 0.72 - postureDrop * 0.5),
      this.playerPos.z,
    );
    const targetObsFactor = room.world.resolveCameraFactor(
      this._camPivot.x,
      this._camPivot.y,
      this._camPivot.z,
      this._camDesiredPos.x,
      this._camDesiredPos.y,
      this._camDesiredPos.z,
      0.2,
      0.16,
    );
    const obsSpeed = targetObsFactor < this.cameraObstacleFactor ? 18.0 : 5.5;
    this.cameraObstacleFactor +=
      (targetObsFactor - this.cameraObstacleFactor) * (1 - Math.exp(-obsSpeed * dt));
    if (this.cameraObstacleFactor < 0.995) {
      this._camDesiredPos.lerpVectors(this._camPivot, this._camDesiredPos, this.cameraObstacleFactor);
    }
    this._camDesiredPos.x = THREE.MathUtils.clamp(this._camDesiredPos.x, -4.85, 4.85);
    this._camDesiredPos.z = THREE.MathUtils.clamp(this._camDesiredPos.z, -3.85, 3.85);
    this._camDesiredPos.y = THREE.MathUtils.clamp(
      this._camDesiredPos.y,
      CONTROL_ROOM_LIMITS.CAMERA_MIN_Y,
      CONTROL_ROOM_LIMITS.CAMERA_MAX_Y,
    );

    const dampFactor = 1 - Math.exp(-9.5 * dt);
    if (!this.controlRoomConsoleOpen && this.controlRoomZoomT <= 0.001) {
      this.cameraCurrentPos.lerp(this._camDesiredPos, dampFactor);
      this.cameraLookAtCurrent.lerp(this._camDesiredLook, dampFactor);
      this.cameraCurrentPos.y = THREE.MathUtils.clamp(
        this.cameraCurrentPos.y,
        CONTROL_ROOM_LIMITS.CAMERA_MIN_Y,
        CONTROL_ROOM_LIMITS.CAMERA_MAX_Y,
      );
      this.camera.position.copy(this.cameraCurrentPos);
      this.camera.lookAt(this.cameraLookAtCurrent);
    }

    // Smooth 0.4 s camera zoom to/from active station
    const zoomTarget = this.controlRoomConsoleOpen ? 1 : 0;
    const zoomStep = this.reducedMotion ? 1 : dt / CONTROL_ROOM_LIMITS.CONSOLE_ZOOM_DURATION_SEC;
    if (this.controlRoomZoomT < zoomTarget) {
      this.controlRoomZoomT = Math.min(zoomTarget, this.controlRoomZoomT + zoomStep);
    } else if (this.controlRoomZoomT > zoomTarget) {
      this.controlRoomZoomT = Math.max(zoomTarget, this.controlRoomZoomT - zoomStep);
    }
    if (this.controlRoomZoomT > 0.001) {
      const eased = easeInOutCubic(this.controlRoomZoomT);
      const activePoseStation = this.controlRoomStation ?? this.controlRoomLastStation ?? 'console';
      const pose = room.getStationCameraPose(activePoseStation, this.camera.aspect || 1.6);
      this._ctrlZoomPos.lerpVectors(this._ctrlSavedWalkCamPos, pose.position, eased);
      this._ctrlZoomLook.lerpVectors(this._ctrlSavedWalkCamLook, pose.lookAt, eased);
      this._ctrlZoomPos.y = THREE.MathUtils.clamp(
        this._ctrlZoomPos.y,
        CONTROL_ROOM_LIMITS.CAMERA_MIN_Y,
        CONTROL_ROOM_LIMITS.CAMERA_MAX_Y,
      );
      this.camera.position.copy(this._ctrlZoomPos);
      this.camera.lookAt(this._ctrlZoomLook);
    }
    this.camera.updateMatrixWorld(true);

    // Sync client-clock cooldown token when a new mark arrives from server
    const mpState = this.mpClient?.getState();
    const serverMarkAt = mpState?.tornMap?.marcaCapturado?.at ?? null;
    if (serverMarkAt !== null && serverMarkAt !== this.controlRoomLastSeenServerMarkAt) {
      this.controlRoomLastSeenServerMarkAt = serverMarkAt;
      this.controlRoomLastClientMarkMs = Date.now();
    } else if (serverMarkAt === null) {
      this.controlRoomLastSeenServerMarkAt = null;
    }

    // Update control room stations, lights, and frustum-gated <= 8 Hz / 1 Hz screens
    room.update(
      dt,
      this.elapsed,
      this.camera,
      {
        puzzleState: mpState?.puzzleState ?? null,
        tornMap: mpState?.tornMap ?? null,
        capturedSecrets: mpState?.capturedSecrets ?? null,
        activeStation: this.controlRoomStation,
        remainingSec: this.mpRemainingSec,
        isPueblo: this.townActive,
        puebloState: this.townEstado ?? mpState?.puebloState ?? null,
      },
      this.reducedMotion,
    );
  }

  private exitMultiplayerMatch(reopenLobby: boolean): void {
    this.cancelPoolGpuRelease();
    this.cancelMatch5sMetricLog();
    this.pendingWakeMetricLog = false;
    this.mpLoadSeq += 1;
    this.mpLoadingActive = false;
    this.exitPrologue();
    this.disposeTownStage();
    this.resetMultiplayerIntroState();
    this.closeTornMapPanel();
    this.mapLoadingProgress = null;
    this.mapLoadingLabel = '';
    this.mapLoadingError = null;
    this.isMultiplayer = false;
    this.pista = null;
    this.mpNearPhonePost = false;
    this.mpFlashlightLockTimer = 0;
    this.mpRespawnFadeTimer = 0;
    this.mpBlackoutCreakDelays.length = 0;
    this.cinematicFade = 0;
    if (this.localCarriedPieceNode) {
      this.localCarriedPieceNode.parent?.remove(this.localCarriedPieceNode);
      this.localCarriedPieceNode = null;
    }
    this.localCarriedPieceId = null;
    this.holdingMap = false;
    this.lastMapMarkNoticeAt = 0;
    if (this.localHoldingMapNode) {
      this.localHoldingMapNode.traverse((c) => {
        if (c instanceof THREE.Mesh) {
          if (!c.userData?.sharedGeometry) {
            c.geometry?.dispose();
          }
          const mats = Array.isArray(c.material) ? c.material : [c.material];
          for (const m of mats) m?.dispose();
        }
      });
      this.localHoldingMapNode.parent?.remove(this.localHoldingMapNode);
      this.localHoldingMapNode = null;
    }
    if (this.localHoldingWalkieNode) {
      this.localHoldingWalkieNode.parent?.remove(this.localHoldingWalkieNode);
      this.localHoldingWalkieNode = null;
    }
    this.walkieSignalTimer = 0;
    this.tornMapTexManager.sync(null);
    this.disposeControlRoom();
    this.playerRig.root.visible = true;
    this.remotePlayers.clear();
    this.monsterView.clear();
    this.level2OtherSide?.clearHouseBlackout();
    this.level2OtherSide?.clearTornMap(true);
    this.ally.rig.root.visible = true;
    this.returnToTitle();
    if (reopenLobby) {
      this.logGpuMetrics('regreso a la sala', 'regreso_sala');
      this.matchMomentsLogged.clear();
      this.mpOnReturnToLobby?.();
    } else {
      this.matchMomentsLogged.clear();
    }
  }

  public async startOtherSideExploration(): Promise<void> {
    this.audio.unlock();
    this.audio.setUnderwaterFilter(false);
    this.audio.setMode('forest');
    this.cinematicFade = 0;
    this.clearInputs();

    this.mpLoadSeq += 1;
    this.mpLoadingActive = false;
    this.soloLoadingActive = true;
    this.isMultiplayer = false;
    this.mpFlashlightLockTimer = 0;
    this.mpRespawnFadeTimer = 0;
    this.mpBlackoutCreakDelays.length = 0;
    this.remotePlayers.clear();
    this.monsterView.clear();
    this.ally.rig.root.visible = true;
    this.playerRig.root.visible = true;

    const saved = loadProgress();
    this.applySelectedCharacters(saved.selectedCat);

    const loaded = await this.ensureOtherSideLoaded();
    this.soloLoadingActive = false;
    if (!loaded || !this.level2OtherSide) return;

    this.level2OtherSide.setQuality(this.activeQuality);
    this.level2OtherSide.setExplorationMode();
    this.resetOtherSideState();
    this.setActiveSceneVisibility('level2_other_side');
    this.screen = 'playing';
    this.showSubtitle(
      {
        speaker: 'El Otro Lado · Exploración',
        text: 'Modo de prueba: recorre la piscina, la casa y el bosque hacia el portal. No guarda progreso.',
        tone: 'system',
      },
      4.8,
    );
    this.emitHud();
  }

  private rebuildAllyAvoidBoxes(): void {
    this._allyAvoidBoxes.length = 0;
    if (!this.level2OtherSide) return;
    for (const door of this.level2OtherSide.doors) {
      const box = door.worldBox.clone();
      box.min.x -= 0.55;
      box.max.x += 0.55;
      box.min.z -= 0.55;
      box.max.z += 0.55;
      this._allyAvoidBoxes.push(box);
    }
    if (this.level2OtherSide.ladder) {
      const { bottomPos, topPos } = this.level2OtherSide.ladder;
      this._allyAvoidBoxes.push(
        new THREE.Box3(
          new THREE.Vector3(bottomPos.x - 0.75, bottomPos.y - 0.5, bottomPos.z - 0.75),
          new THREE.Vector3(bottomPos.x + 0.75, bottomPos.y + 2.0, bottomPos.z + 0.75),
        ),
        new THREE.Box3(
          new THREE.Vector3(topPos.x - 0.75, topPos.y - 0.5, topPos.z - 0.75),
          new THREE.Vector3(topPos.x + 0.75, topPos.y + 2.0, topPos.z + 0.75),
        ),
      );
    }
  }

  private resetHidingState(): void {
    this.hidingState = 'none';
    this.activeHidingSpot = null;
    this.hidingGlideT = 0;
    this.hidingExitHoldTimer = 0;
    this.hidingCameraMode = 'none';
    this.oculto = false;
  }

  private startEnteringHidingSpot(spot: HidingSpotController): void {
    if (!this.level2OtherSide) return;
    if (this.isMultiplayer && this.mpClient) {
      const myId = this.mpClient.getState().playerId;
      const occupant = this.mpHidingOccupancy.get(spot.id);
      if (occupant && occupant !== myId) {
        this.showSubtitle(
          { speaker: 'Escondite', text: 'Ese escondite ya está ocupado.', tone: 'system' },
          2.2,
        );
        return;
      }
      this.mpClient.sendEnterHiding(spot.id);
    }

    if (this.holdingMap) {
      this.setHoldingMap(false);
    }
    this.hidingState = 'entering';
    this.activeHidingSpot = spot;
    this.hidingGlideStartPos.copy(this.playerPos);
    this.hidingGlideStartYaw = this.playerYaw;
    this.hidingGlideT = 0;
    this.hidingExitHoldTimer = 0;
    this.visualWallPullback = 0;
    this.postura = spot.postura;
    this.hidingCameraMode = spot.wardrobeDoor
      ? 'wardrobe'
      : spot.kind === 'acostado' || spot.kind === 'agachado'
        ? 'under'
        : 'none';

    // Face outward through the wardrobe slats or out from under the bed/table
    this.cameraYaw = normalizeAngle(spot.outwardYaw - Math.PI);
    this.cameraPitch = spot.wardrobeDoor ? 0.02 : 0.05;
    this.oculto = !(this.flashlightOn && this.battery > 0.5);

    if (!this.isMultiplayer && spot.wardrobeDoor) {
      const changed = this.level2OtherSide.setDoorClosed(spot.wardrobeDoor, true);
      if (changed) {
        this.audio.playDoorSound(true, true, {
          x: spot.wardrobeDoor.worldCenter.x,
          y: spot.wardrobeDoor.worldCenter.y,
          z: spot.wardrobeDoor.worldCenter.z,
        });
      }
    }

    if (!this.showedHidingTip) {
      this.showedHidingTip = true;
      this.showSubtitle(
        {
          speaker: 'Escondite',
          text: 'Estás escondido. Apaga la linterna (L) para pasar desapercibido. Pulsa R o muévete para salir.',
          tone: 'system',
        },
        5.0,
      );
    }
    this.emitHud();
  }

  private exitHidingSpot(notifyServer = true): void {
    const spot = this.activeHidingSpot;
    if (!spot) {
      this.resetHidingState();
      return;
    }

    const activeWorld = this.getActiveWorld();
    const baseY = spot.worldPos.y;
    const angles = [
      spot.outwardYaw,
      spot.outwardYaw + 0.45,
      spot.outwardYaw - 0.45,
      spot.outwardYaw + 0.95,
      spot.outwardYaw - 0.95,
      spot.outwardYaw + Math.PI * 0.5,
      spot.outwardYaw - Math.PI * 0.5,
      spot.outwardYaw + Math.PI,
    ];
    const radii = [0.95, 1.25, 1.55];

    let exitX = this.hidingGlideStartPos.x;
    let exitY = this.hidingGlideStartPos.y;
    let exitZ = this.hidingGlideStartPos.z;
    let exitPostura: Postura = 'de_pie';
    let found = false;

    // 1st pass: prefer standing exit point near the hiding spot
    for (const r of radii) {
      if (found) break;
      for (const ang of angles) {
        const cx = spot.worldPos.x + Math.sin(ang) * r;
        const cz = spot.worldPos.z + Math.cos(ang) * r;
        const cy = activeWorld.floorHeightAt(cx, cz, baseY + 0.25);
        if (Math.abs(cy - baseY) > 0.65) continue;
        if (activeWorld.fitsHeight(cx, cz, cy, PLAYER_BALANCE.actorRadius, PLAYER_BALANCE.postureMaxHeight.de_pie)) {
          exitX = cx;
          exitY = cy;
          exitZ = cz;
          exitPostura = 'de_pie';
          found = true;
          break;
        }
      }
    }

    // 2nd pass: fall back to crouched exit if ceiling/furniture nearby is low
    if (!found) {
      for (const r of radii) {
        if (found) break;
        for (const ang of angles) {
          const cx = spot.worldPos.x + Math.sin(ang) * r;
          const cz = spot.worldPos.z + Math.cos(ang) * r;
          const cy = activeWorld.floorHeightAt(cx, cz, baseY + 0.25);
          if (Math.abs(cy - baseY) > 0.65) continue;
          if (activeWorld.fitsHeight(cx, cz, cy, PLAYER_BALANCE.actorRadius, PLAYER_BALANCE.postureMaxHeight.agachado)) {
            exitX = cx;
            exitY = cy;
            exitZ = cz;
            exitPostura = 'agachado';
            found = true;
            break;
          }
        }
      }
    }

    if (!found) {
      // Final fallback: return to entry point in the tallest posture that fits there
      if (activeWorld.fitsHeight(exitX, exitZ, exitY, PLAYER_BALANCE.actorRadius, PLAYER_BALANCE.postureMaxHeight.de_pie)) {
        exitPostura = 'de_pie';
      } else if (activeWorld.fitsHeight(exitX, exitZ, exitY, PLAYER_BALANCE.actorRadius, PLAYER_BALANCE.postureMaxHeight.agachado)) {
        exitPostura = 'agachado';
      } else {
        exitPostura = 'acostado';
      }
    }

    if (this.isMultiplayer && this.mpClient) {
      if (notifyServer) {
        this.mpClient.sendExitHiding();
      }
    } else if (this.level2OtherSide && spot.wardrobeDoor) {
      const changed = this.level2OtherSide.setDoorClosed(spot.wardrobeDoor, false);
      if (changed) {
        this.audio.playDoorSound(false, true, {
          x: spot.wardrobeDoor.worldCenter.x,
          y: spot.wardrobeDoor.worldCenter.y,
          z: spot.wardrobeDoor.worldCenter.z,
        });
      }
    }

    this.playerPos.set(exitX, exitY, exitZ);
    this.playerVelY = 0;
    this.postura = exitPostura;
    this.playerYaw = spot.outwardYaw;
    this.cameraYaw = normalizeAngle(spot.outwardYaw - Math.PI);
    this.resetHidingState();
    this.emitHud();
  }

  private resetOtherSideState(): void {
    if (!this.level2OtherSide) return;
    this.health = this.maxHealth;
    this.stamina = this.maxStamina;
    this.exhausted = false;
    this.postura = 'de_pie';
    this.crouchWeight = 0;
    this.proneWeight = 0;
    this.lowCeilingSquish = 0;
    this.visualWallPullback = 0;
    this.resetHidingState();
    this.playerVelY = 0;
    this.postureBlockedCueCooldown = 0;
    this.activeInteractPrompt = null;
    this.activeInteractTarget = null;
    this.notifiedOtherSidePortal = false;
    this.rebuildAllyAvoidBoxes();
    const startInFp = this.settings.cameraView === 'first_person';
    this.viewBlend = startInFp ? 1 : 0;
    this.fpHandRig.root.visible = startInFp;
    this.setPlayerFirstPersonVisibility(startInFp);
    this.battery = this.maxBattery;
    this.flashlightOn = true;
    this.flashlightFocused = false;
    this.hasBat = false;
    if (this.playerRig.batMesh) {
      this.playerRig.batMesh.visible = false;
    }
    this.dangerLevel = 0;
    this.damageFlash = 0;
    this.damageShakeTimer = 0;
    this.cameraObstacleFactor = 1.0;
    this.setPlayerNearFade(1.0);
    this.activeCheckpointId = null;
    this.activeCheckpointLabel = 'Piscina vacía';
    this.audio.setSilence(false);
    this.audio.setUnderwaterFilter(false);

    this.playerPos.copy(this.level2OtherSide.playerStart);
    this.playerRig.root.position.copy(this.playerPos);
    this.playerYaw = this.level2OtherSide.playerStartYaw;
    this.playerRig.root.rotation.set(0, this.playerYaw, 0);
    resetCharacterRigPose(this.playerRig);
    this.cameraYaw = 0;
    this.cameraPitch = startInFp ? 0.04 : 0.22;
    this.currentAimTwistYaw = 0;
    this.currentAimPitch = this.cameraPitch;

    this.levelId = 'level2_other_side';
    this.computeChaseCamera(
      this.playerPos,
      this.cameraYaw,
      this.cameraPitch,
      this.playerRig.height,
      0,
      0,
      false,
      this.cameraCurrentPos,
      this.cameraLookAtCurrent,
    );
    this.ally.resetNear(this.playerPos, this.level2OtherSide.world, true);
  }

  private teleportOtherSideTestPoint(slot: number): void {
    if (!this.isInOtherSide() || this.screen !== 'playing' || !this.level2OtherSide) return;
    const world = this.level2OtherSide.world;
    const pt = PUNTOS_PRUEBA.find((p) => p.tecla === slot);
    if (!pt) return;
    const x = pt.x;
    const y = pt.y;
    const z = pt.z;
    const camYaw = pt.cameraYaw;
    const label = `${pt.tecla} · ${pt.titulo}`;

    this.resetHidingState();
    this.playerPos.set(x, y, z);
    this.playerVelY = 0;
    this.postura = 'de_pie';
    this.crouchWeight = 0;
    this.proneWeight = 0;
    this.lowCeilingSquish = 0;
    this.visualWallPullback = 0;
    this.cameraYaw = camYaw;
    this.playerYaw = normalizeAngle(camYaw + Math.PI);
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.set(0, this.playerYaw, 0);
    this.activeCheckpointLabel = label.replace(/^\d+\s*·\s*/, '');
    this.cameraObstacleFactor = 1.0;

    this.computeChaseCamera(
      this.playerPos,
      this.cameraYaw,
      this.cameraPitch,
      this.playerRig.height,
      0,
      0,
      false,
      this.cameraCurrentPos,
      this.cameraLookAtCurrent,
    );
    this.ally.resetNear(this.playerPos, world, true);
    this.showSubtitle(
      { speaker: 'Teletransporte (prueba)', text: label, tone: 'system' },
      2.2,
    );
    this.emitHud();
  }

  public skipIntro(): void {
    if ((this.mpIntroActive || this.prologoActive || this.isMultiplayer) && this.mpClient) {
      this.mpClient.voteSkipIntro();
      return;
    }
    this.cinematicFade = 0;
    this.introDaylightActive = false;
    this.introPlayer.reset();
    this.level1Scene.setDaylight(false);
    this.level1Scene.reset();
    this.audio.stopIntroSummerAudio();
    this.audio.setUnderwaterFilter(false);
    this.level2Scene.setLairRootsState(false, 1, 0);
    this.ally.setFlashlightVisible(false, 0);
    if (this.playerRig.flashlightPivot) {
      this.playerRig.flashlightPivot.visible = true;
    }
    for (const enemy of this.enemies) {
      enemy.rig.root.visible = true;
    }
    saveProgress({ completedIntro: true, levelId: 'level2_forest', selectedCat: this.selectedCatId });
    this.startLevel2Direct(false);
  }

  public retryFromCheckpoint(): void {
    if (this.isInOtherSide()) {
      this.resetOtherSideState();
      this.setActiveSceneVisibility('level2_other_side');
      this.screen = 'playing';
      this.showSubtitle(
        {
          speaker: 'El Otro Lado · Exploración',
          text: 'Regresaste a la piscina vacía.',
          tone: 'system',
        },
        3.2,
      );
      this.emitHud();
      return;
    }

    this.audio.unlock();
    this.audio.setUnderwaterFilter(false);
    this.audio.setMode('forest');
    this.cinematicFade = 0;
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
    this.pendingJump = false;
    this.virtualFocusHeld = false;
    this.armaTocada = false;
    this.armaMouse = false;
    this.mouseFocusHeld = false;
    this.isMouseDragging = false;
    this.pendingPointerLockDrag = false;
    this.selectPointerActive = false;
    this.selectPointerId = -1;
    this.selectDidDrag = false;
    this.pendingLookX = 0;
    this.pendingLookY = 0;
    this.pendingAttack = false;
    this.pendingDistract = false;
    this.pendingFlashlightToggle = false;
    this.pendingCrouchToggle = false;
    this.pendingProneToggle = false;
    this.pendingViewToggle = false;
    this.pendingInteract = false;
    this.labToqueSostenido = false;
    this.releasePrologueValveHold();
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
    // In multiplayer, opening the pause overlay never pauses the live match or its audio
    const audioMode =
      paused && !this.isMultiplayer
        ? 'paused'
        : this.controlRoomActive || this.controlRoomFallback
          ? 'paused'
          : this.prologoActive
            ? 'pool_day'
            : 'forest';
    this.audio.setMode(audioMode);
    if (paused) {
      this.clearInputs();
      this.exitPointerLockSafely();
    }
    this.emitHud();
  }

  public returnToTitle(): void {
    this.cancelPoolGpuRelease();
    this.cancelMatch5sMetricLog();
    this.pendingWakeMetricLog = false;
    this.storyStartSeq += 1;
    this.mapLoadingProgress = null;
    this.mapLoadingLabel = '';
    this.clearInputs();
    this.exitPointerLockSafely();
    this.mpLoadSeq += 1;
    this.mpLoadingActive = false;
    this.exitPrologue();
    this.disposeTownStage();
    this.resetMultiplayerIntroState();
    this.isMultiplayer = false;
    this.voicePttKeyHeld = false;
    this.voicePttTouchHeld = false;
    if (!this.mpClient?.getState().room) {
      this.voiceChat.teardownRoom();
    }
    this.disposeControlRoom();
    this.mpHidingOccupancy.clear();
    this.resetHidingState();
    this.remotePlayers.clear();
    this.ally.rig.root.visible = true;
    this.titleToSelectActive = false;
    this.cinematicFade = 0;
    this.dangerLevel = 0;
    this.damageFlash = 0;
    this.subtitle = null;
    this.subtitleTimer = 0;
    this.audio.setSilence(false);
    this.audio.stopIntroSummerAudio();
    this.audio.setUnderwaterFilter(false);
    this.introDaylightActive = false;
    this.introPlayer.reset();
    this.level1Scene.setDaylight(false);
    this.level1Scene.reset();
    this.level2Scene.setLairRootsState(false, 0, 0);
    this.ally.setFlashlightVisible(false, 0);
    if (this.playerRig.flashlightPivot) {
      this.playerRig.flashlightPivot.visible = true;
    }
    for (const enemy of this.enemies) {
      enemy.rig.root.visible = true;
    }
    this.camera.clearViewOffset();
    this.setActiveSceneVisibility('title');
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.titleScene.update(
      0.016,
      this.level1Scene,
      this.camera,
      this.audio,
      w,
      h,
      this.reducedMotion,
    );
    this.screen = 'title';
    this.audio.setMode('title');
    this.emitHud();
  }

  public unlockAudio(): void {
    this.audio.unlock();
  }

  public toggleMute(): void {
    this.audio.unlock();
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    saveProgress({ muted: next });
    this.emitHud();
  }

  public updateSettings(patch: Partial<GameSettings>): void {
    this.audio.unlock();
    const nextPatch: Partial<GameSettings> = { ...patch };
    if (nextPatch.quality !== undefined) {
      if (this.isSoftwareGl) {
        nextPatch.quality = 'low';
      }
      if (nextPatch.qualityAuto === undefined) {
        nextPatch.qualityAuto = false;
      }
    }

    const prevPostEnabled = Boolean(this.postProcess?.isEnabled());
    this.settings = saveSettings(nextPatch, this.settings);

    if (nextPatch.quality !== undefined) {
      const nextActive: QualityLevel = this.isSoftwareGl ? 'low' : this.settings.quality;
      const scaleWasLowered = this.resScaleIndex !== 0;
      if (nextActive !== this.activeQuality || scaleWasLowered) {
        this.resScaleIndex = 0;
        this.lastResActionWasUp = false;
        this.resUpscaleBlockedUntilSec = 0;
        this.lastScaleChangeAtSec = performance.now() / 1000;
        this.applyQualityTier(nextActive);
        if (!prevPostEnabled && this.postProcess?.isEnabled()) {
          this.postProcess.warmUp();
        }
      }
    }
    if (nextPatch.musicVolume !== undefined) {
      this.audio.setMusicVolume(this.settings.musicVolume);
    }
    if (nextPatch.sfxVolume !== undefined) {
      this.audio.setSfxVolume(this.settings.sfxVolume);
    }
    if (nextPatch.voiceVolume !== undefined) {
      this.audio.setVoiceVolume(this.settings.voiceVolume);
    }
    if (nextPatch.cameraShake !== undefined) {
      this.cameraShakeEnabled = this.settings.cameraShake;
    }

    this.emitHud();
  }

  private resetAdaptiveFpsCounters(): void {
    this.fpsSampleTime = 0;
    this.fpsSampleFrames = 0;
    this.lowFpsSeconds = 0;
    this.highFpsSeconds = 0;
    this.tierLowFpsSeconds = 0;
  }

  /** Resizes ONLY renderer, post-processing, and particles for the current quality + adaptive scale. */
  private applyResolutionSize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const deviceDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const preset = getQualityPreset(this.activeQuality, this.isTouchDevice);
    const pixelRatio = computeEffectivePixelRatio(
      w,
      h,
      deviceDpr,
      preset,
      RESOLUTION_SCALE_STEPS[this.resScaleIndex],
      this.isSoftwareGl,
    );
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(w, h, false);
    if (this.postProcess?.isEnabled()) {
      this.postProcess.setSize(w, h, pixelRatio);
    }
    this.level1Scene.setParticlePixelRatio(pixelRatio);
    this.level2Scene.setParticlePixelRatio(pixelRatio);
  }

  private applyQualityTier(quality: QualityLevel): void {
    const tier: QualityLevel = this.isSoftwareGl ? 'low' : quality;
    this.activeQuality = tier;
    const preset = getQualityPreset(tier, this.isTouchDevice);

    const enablePost = preset.enablePost && !this.isSoftwareGl;
    const moonShadow = preset.moonShadow && !this.isSoftwareGl;
    const moonShadowSize = preset.moonShadowSize;
    const flashShadow = preset.flashShadow && !this.isSoftwareGl;
    const selectShadow = preset.selectShadow && !this.isSoftwareGl;

    this.moonLight.castShadow = moonShadow;
    if (
      moonShadow &&
      (this.moonLight.shadow.mapSize.x !== moonShadowSize ||
        this.moonLight.shadow.mapSize.y !== moonShadowSize)
    ) {
      this.moonLight.shadow.mapSize.set(moonShadowSize, moonShadowSize);
      this.moonLight.shadow.map?.dispose();
      this.moonLight.shadow.map = null;
      this.moonLight.shadow.needsUpdate = true;
    }
    this.flashlight.castShadow = flashShadow;
    if (this.selectSpotLight) {
      this.selectSpotLight.castShadow = selectShadow;
    }

    if (this.postProcess) {
      this.postProcess.setEnabled(enablePost);
      if (enablePost) {
        this.postProcess.setQualityMode(preset.msaaSamples, preset.bloomScale);
      }
    }

    this.applyResolutionSize();
    this.level1Scene.setParticleQualityScale(preset.particleScale);
    this.level2Scene.setParticleQualityScale(preset.particleScale);
    this.level2OtherSide?.setQuality(tier);
    this.townStage?.setQuality(tier);
    this.labStage?.setCalidad(tier);
    this.remotePlayers?.applyQuality(tier);
    this.monsterView?.applyQuality(tier);

    this.resetAdaptiveFpsCounters();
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
    const sens = this.settings.cameraSensitivity;
    this.pendingLookX += dx * sens;
    this.pendingLookY += dy * sens;
  }

  public setVirtualFocus(held: boolean): void {
    this.audio.unlock();
    this.virtualFocusHeld = held;
    if (held && !this.flashlightOn && this.mpFlashlightLockTimer <= 0) {
      this.flashlightOn = true;
      this.audio.playFlashlightClick(true);
    }
  }

  /**
   * Checks whether the character can transition into the target posture (e.g. standing up under a low ceiling).
   */
  public puedeCambiarA(postura: Postura): boolean {
    return this.getActiveWorld().canChangePosture(
      postura,
      this.playerPos.x,
      this.playerPos.z,
      this.playerPos.y,
      PLAYER_BALANCE.actorRadius,
    );
  }

  /**
   * Sets low-ceiling vertical squeeze amount (0 = open sky, 1 = full <= 0.33 m compression).
   */
  public setLowCeilingSquish(aplastado: number): void {
    this.lowCeilingSquish = THREE.MathUtils.clamp(aplastado, 0, 1);
  }

  /**
   * Measures the player cat's current world-space bounding height via THREE.Box3.
   */
  public getPlayerBoundingHeight(): number {
    return measureRigWorldHeight(this.playerRig);
  }

  public triggerToggleFlashlight(): void {
    this.audio.unlock();
    this.pendingFlashlightToggle = true;
  }

  public triggerJump(): void {
    this.audio.unlock();
    this.pendingJump = true;
  }

  private actualizarSalto(dt: number, world: WorldAdapter, puede: boolean): void {
    if (this.pendingJump) {
      this.pendingJump = false;
      if (puede && this.jumpY <= 0 && this.playerVelY === 0) {
        if (this.postura !== 'de_pie') {
          // Agachado o acostado, el primer salto solo lo pone de pie
          if (this.puedeCambiarA('de_pie')) this.postura = 'de_pie';
        } else if (
          !this.exhausted &&
          world.fitsHeight(this.playerPos.x, this.playerPos.z, this.playerPos.y, PLAYER_BALANCE.actorRadius, 1.95)
        ) {
          this.jumpVel = 4;
          this.stamina = Math.max(0, this.stamina - 5);
          this.audio.playCatFootstep('sprint');
        }
      }
    }
    if (this.jumpVel === 0 && this.jumpY <= 0) return;
    // Misma altura con cualquier cantidad de cuadros por segundo
    this.jumpY += (this.jumpVel - 7.5 * dt) * dt;
    this.jumpVel -= 15 * dt;
    if (this.jumpY <= 0 || !puede) {
      this.jumpY = 0;
      this.jumpVel = 0;
      if (puede) this.audio.playCatFootstep('walk');
    }
  }

  public triggerToggleCrouch(): void {
    this.audio.unlock();
    this.pendingCrouchToggle = true;
  }

  public triggerToggleProne(): void {
    this.audio.unlock();
    this.pendingProneToggle = true;
  }

  public triggerToggleView(): void {
    this.audio.unlock();
    this.pendingViewToggle = true;
  }

  public triggerBatAttack(): void {
    this.audio.unlock();
    this.pendingAttack = true;
  }

  public triggerAllyDistract(): void {
    this.audio.unlock();
    this.pendingDistract = true;
  }

  public triggerInteract(): void {
    this.audio.unlock();
    if (this.prologoActive) {
      const target = this.computePrologueInteractTarget();
      if (target && target.kind !== 'valvula_a' && target.kind !== 'valvula_b') {
        this.handlePrologueInteractStart();
      }
      return;
    }
    this.pendingInteract = true;
  }

  public setPrologueInteractHold(held: boolean): void {
    this.audio.unlock();
    if (this.labActive) {
      if (held && !this.labToqueSostenido) {
        this.pendingInteract = true;
        this.labOprimioEn = performance.now();
      } else if (!held) {
        this.labSoltoEn = performance.now();
      }
      this.labToqueSostenido = held;
      if (!held && this.labSostiene && !this.keys.has('KeyR')) this.soltarAccionLab();
      return;
    }
    if (!this.prologoActive) return;
    if (held) {
      if (this.prologoInteractHoldTouch) return;
      this.prologoInteractHoldTouch = true;
      this.handlePrologueInteractStart();
    } else {
      this.prologoInteractHoldTouch = false;
      if (!this.prologoInteractHoldKey) {
        this.releasePrologueValveHold();
      }
    }
  }

  public notifyChatFocus(focused: boolean): void {
    this.chatInputFocused = focused;
    if (focused) {
      this.voicePttKeyHeld = false;
      this.clearInputs();
    }
  }

  public async enableVoiceMic(): Promise<boolean> {
    this.audio.unlock();
    return this.voiceChat.enableMic();
  }

  public disableVoiceMic(): void {
    this.voicePttKeyHeld = false;
    this.voicePttTouchHeld = false;
    this.voiceChat.disableMic();
  }

  public async calibrarVoz(alMedir: (m: MedidaVoz) => void): Promise<ResultadoCalibracion> {
    this.audio.unlock();
    return this.voiceChat.calibrarVoz(alMedir);
  }

  public async probarVoz(alMedir: (m: MedidaVoz) => void): Promise<ResultadoCalibracion> {
    this.audio.unlock();
    return this.voiceChat.probarVoz(alMedir);
  }

  public cancelarPruebaVoz(): void {
    this.voiceChat.cancelarPruebaVoz();
  }

  public setVoiceTouchHold(held: boolean): void {
    this.voicePttTouchHeld = held;
  }

  public toggleVoiceMutePeer(peerId: string): void {
    this.voiceChat.toggleMutePeer(peerId);
  }

  public clearVoiceError(): void {
    this.voiceChat.clearError();
  }

  public getVoiceUiSnapshot(): VoiceUiSnapshot {
    return this.voiceUi;
  }

  public setVoiceUiListener(listener: ((snap: VoiceUiSnapshot) => void) | null): void {
    this.voiceUiListener = listener;
    if (listener) {
      listener(this.voiceUi);
    }
  }

  public triggerMeow(): void {
    this.audio.unlock();
    this.pendingMeow = true;
  }

  private showSubtitle(cue: SubtitleCue, duration = 4.2): void {
    this.subtitle = cue;
    this.subtitleTimer = duration;
  }

  // --- Event Listeners ---

  private readonly onReducedMotionChange = (e: MediaQueryListEvent) => {
    this.reducedMotion = e.matches;
    this.emitHud();
  };

  private readonly onResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    if (this.screen !== 'title' && !this.titleToSelectActive) {
      this.camera.clearViewOffset();
    }
    this.camera.updateProjectionMatrix();
    this.applyResolutionSize();
  };

  private readonly onKeyDown = (e: KeyboardEvent) => {
    // Ignore game hotkeys whenever typing in chat/lobby inputs or operating the captured console
    const targetEl = e.target as HTMLElement | null;
    if (
      targetEl &&
      (targetEl.tagName === 'INPUT' ||
        targetEl.tagName === 'TEXTAREA' ||
        targetEl.tagName === 'SELECT' ||
        targetEl.isContentEditable)
    ) {
      return;
    }
    // Push-to-talk (hold G) works across lobby, prologue, match, control room, and pause menu
    if (e.code === 'KeyG' && !this.chatInputFocused && this.mpClient?.getState().room) {
      if (!e.repeat) {
        this.audio.unlock();
        this.voicePttKeyHeld = true;
      }
      return;
    }
    if (this.isMultiplayer && this.mpClient?.getState().myRole === 'capturado') {
      if (this.controlRoomActive && this.screen === 'playing' && e.code === 'KeyP' && !e.repeat) {
        this.showDebugStats = !this.showDebugStats;
        this.emitHud();
        return;
      }
      if (!this.controlRoomActive || this.controlRoomConsoleOpen) {
        if (this.controlRoomActive && this.controlRoomConsoleOpen) {
          if ((e.code === 'Escape' || e.code === 'KeyR') && !e.repeat) {
            e.preventDefault();
            this.closeControlRoomConsole();
            return;
          }
        } else if (e.code === 'Escape') {
          if (this.screen === 'playing') this.setPaused(true);
          else if (this.screen === 'paused') this.setPaused(false);
        }
        return;
      }
      // Walking inside the 3D control room: allow movement, crouch, prone, R, Escape (no flashlight/bat/meow/view/map)
      if (
        ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(
          e.code,
        )
      ) {
        if (this.screen === 'playing') e.preventDefault();
      }
      this.keys.add(e.code);
      if (e.code === 'Escape') {
        if (this.screen === 'playing') this.setPaused(true);
        else if (this.screen === 'paused') this.setPaused(false);
        return;
      }
      if (this.screen !== 'playing') return;
      if (e.code === 'KeyC' && !e.repeat) this.pendingCrouchToggle = true;
      if (e.code === 'KeyX' && !e.repeat) this.pendingProneToggle = true;
      if (e.code === 'KeyR' && !e.repeat) this.pendingInteract = true;
      return;
    }

    if (this.screen === 'character_select') {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        this.cycleCat(-1);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        this.cycleCat(1);
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this.confirmCharacterAndStartStory();
      } else if (e.code === 'Escape') {
        e.preventDefault();
        this.returnToTitle();
      }
      return;
    }

    if (
      ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(
        e.code,
      )
    ) {
      if (this.screen === 'playing') e.preventDefault();
    }
    this.keys.add(e.code);

    if (e.code === 'Escape') {
      if (this.screen === 'playing' && this.tornMapOpenZona) {
        this.closeTornMapPanel();
        return;
      }
      if (this.screen === 'playing' && this.townMapOpen) {
        this.closeTownMapView();
        return;
      }
      if (this.screen === 'playing' && this.holdingMap) {
        this.closeTornMapView();
        return;
      }
      if (this.screen === 'playing') this.setPaused(true);
      else if (this.screen === 'paused') this.setPaused(false);
    }
    if (this.screen !== 'playing') return;

    if (this.labPanel) {
      if (e.code === 'KeyR' && !e.repeat) this.cerrarPanelLab();
      return;
    }

    if (this.tornMapOpenZona) {
      if (e.code === 'KeyR' && !e.repeat) {
        this.closeTornMapPanel();
      }
      return;
    }

    if (this.prologoActive) {
      if (this.isMultiplayer && e.code === 'KeyP' && !e.repeat) {
        this.showDebugStats = !this.showDebugStats;
        this.emitHud();
        return;
      }
      if (e.code === 'KeyC' && !e.repeat) {
        this.pendingCrouchToggle = true;
      }
      if (e.code === 'KeyX' && !e.repeat) {
        this.pendingProneToggle = true;
      }
      if (e.code === 'KeyR' && !e.repeat) {
        this.prologoInteractHoldKey = true;
        this.handlePrologueInteractStart();
      }
      return;
    }

    if (e.code === 'KeyL' || e.code === 'KeyT') {
      this.pendingFlashlightToggle = true;
    }
    if (e.code === 'KeyC' && !e.repeat) {
      this.pendingCrouchToggle = true;
    }
    if (e.code === 'KeyX' && !e.repeat) {
      this.pendingProneToggle = true;
    }
    if (e.code === 'KeyV' && !e.repeat) {
      this.pendingViewToggle = true;
    }
    if (e.code === 'Space') {
      // Con el bate en la mano, Espacio golpea; sin bate, salta
      if (this.hasBat && !this.prologoActive) this.pendingAttack = true;
      else if (!e.repeat) this.pendingJump = true;
    }
    if (e.code === 'KeyE') {
      this.pendingDistract = true;
    }
    if (e.code === 'KeyR' && !e.repeat) {
      this.pendingInteract = true;
      this.labOprimioEn = performance.now();
    }
    if (e.code === 'KeyM' && !e.repeat) {
      this.pendingMeow = true;
    }
    if (e.code === 'KeyN' && !e.repeat) {
      this.triggerToggleMap();
    }

    // Exploration test tools (P debug stats in Other Side / Valdeluna; Digit1..9 ONLY in solo El Otro Lado)
    if ((this.isInOtherSide() || this.isInTown() || this.isInLab()) && !e.repeat) {
      if (e.code === 'KeyP') {
        this.showDebugStats = !this.showDebugStats;
        this.emitHud();
      } else if (this.isInOtherSide() && !this.isMultiplayer && e.code.startsWith('Digit')) {
        const slot = Number(e.code.slice(5));
        if (slot >= 1 && slot <= 9) {
          this.teleportOtherSideTestPoint(slot);
        }
      }
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    if (e.code === 'KeyG') {
      this.voicePttKeyHeld = false;
    }
    if (e.code === 'KeyR') this.labSoltoEn = performance.now();
    if (e.code === 'KeyR' && this.labSostiene && !this.labToqueSostenido) this.soltarAccionLab();
    if (e.code === 'KeyR' && this.prologoActive) {
      this.prologoInteractHoldKey = false;
      if (!this.prologoInteractHoldTouch) {
        this.releasePrologueValveHold();
      }
    }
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

  private readonly onWindowFocus = () => {
    this.windowFocused = true;
  };

  private readonly onWindowBlur = () => {
    this.windowFocused = false;
    this.voicePttKeyHeld = false;
    this.voicePttTouchHeld = false;
    this.clearInputs();
    if (this.screen === 'playing' && !this.isMultiplayer) {
      this.setPaused(true);
    }
  };

  private readonly onVisibilityChange = () => {
    if (document.hidden) {
      this.voicePttKeyHeld = false;
      this.voicePttTouchHeld = false;
      this.clearInputs();
      if (this.screen === 'playing' && !this.isMultiplayer) {
        this.setPaused(true);
      }
      return;
    }
    this.windowFocused = document.hasFocus();
    // Returning from background tab: reset frame clock & remote interpolation smoothly so nobody speeds up or teleports
    this.lastTimestamp = performance.now();
    this.sceneSettledAtSec = this.lastTimestamp / 1000 + ADAPTIVE_RES.sceneSettleSeconds;
    this.resetAdaptiveFpsCounters();
    this.mpSendAccum = 0;
    if (this.isMultiplayer && this.mpClient) {
      this.remotePlayers.resetInterpolationAfterTabResume(
        this.mpClient.getEstimatedServerTime(),
      );
    }
  };

  private raycastSelectCatAt(clientX: number, clientY: number): CatModelId | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this._ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this._ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this._raycaster.setFromCamera(this._ndc, this.camera);
    const hits = this._raycaster.intersectObjects(this.selectPickTargets, true);
    for (const hit of hits) {
      const catId = hit.object.userData?.selectCatId as CatModelId | undefined;
      if (catId) return catId;
    }
    return null;
  }

  private readonly onCanvasPointerDown = (e: PointerEvent) => {
    // Allow touching/clicking the 3D table map sheet when zoomed into `table`
    if (
      this.controlRoomActive &&
      !this.zonaNueva() &&
      this.controlRoomStation === 'table' &&
      this.controlRoom?.isLoaded &&
      this.mpClient
    ) {
      const tornMap = this.mpClient.getState().tornMap;
      if (!hasAnyFragment(tornMap)) {
        this.showSubtitle(
          { speaker: 'Mapa', text: 'Tus amigos no han encontrado el mapa', tone: 'system' },
          2.6,
        );
        this.emitHud();
        return;
      }
      const now = Date.now();
      if (
        this.controlRoomLastClientMarkMs > 0 &&
        now - this.controlRoomLastClientMarkMs < MAP_MARK_COOLDOWN_MS
      ) {
        const waitSec = Math.ceil((MAP_MARK_COOLDOWN_MS - (now - this.controlRoomLastClientMarkMs)) / 1000);
        this.showSubtitle(
          { speaker: 'Mapa', text: `Espera ${waitSec} s para mover la marca`, tone: 'warning' },
          2.0,
        );
        this.emitHud();
        return;
      }
      const rect = this.renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      this._ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this._ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this._raycaster.setFromCamera(this._ndc, this.camera);
      const uv = this.controlRoom.raycastMapSheet(this._raycaster);
      if (!uv) return;
      const openZones = getOpenZones(tornMap);
      if (!isHojaPointVisible(openZones, uv.u, uv.v)) {
        this.showSubtitle(
          { speaker: 'Mapa', text: 'Solo puedes marcar sobre fragmentos encontrados', tone: 'warning' },
          2.2,
        );
        this.emitHud();
        return;
      }
      this.controlRoomLastClientMarkMs = now;
      this.mpClient.sendMapSetMark(uv.u, uv.v);
      this.audio.playWalkieCue();
      this.showSubtitle({ speaker: 'Mapa', text: 'Marca enviada al equipo', tone: 'ally' }, 2.0);
      this.emitHud();
      return;
    }

    if (this.screen !== 'character_select') return;
    this.selectPointerActive = true;
    this.selectPointerId = e.pointerId;
    this.selectDownX = e.clientX;
    this.selectDownY = e.clientY;
    this.selectLastX = e.clientX;
    this.selectDidDrag = false;
    const hitCat = this.raycastSelectCatAt(e.clientX, e.clientY);
    this.selectDragHitSelected = hitCat === this.selectedCatId;
  };

  private readonly onCanvasPointerMove = (e: PointerEvent) => {
    if (this.screen === 'title') {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      const nx = (e.clientX / w) * 2 - 1;
      const ny = (e.clientY / h) * 2 - 1;
      this.titleScene.setPointerNormalized(nx, ny);
      return;
    }

    if (this.screen !== 'character_select' || !this.selectPointerActive) return;
    if (e.pointerId !== this.selectPointerId) return;

    const totalDx = e.clientX - this.selectDownX;
    const totalDy = e.clientY - this.selectDownY;
    const stepDx = e.clientX - this.selectLastX;
    this.selectLastX = e.clientX;

    if (!this.selectDidDrag && Math.hypot(totalDx, totalDy) > 8) {
      this.selectDidDrag = true;
    }

    if (this.selectDidDrag) {
      const isPortrait = (this.camera.aspect || 1.6) < 0.85;
      // On desktop (or when dragging directly on the selected cat in portrait), rotate the selected cat
      if (!isPortrait || this.selectDragHitSelected) {
        this.selectedDragYaw += stepDx * 0.011;
      }
    }
  };

  private readonly onCanvasPointerUp = (e: PointerEvent) => {
    if (this.screen !== 'character_select' || !this.selectPointerActive) return;
    if (e.pointerId !== this.selectPointerId) return;

    const totalDx = e.clientX - this.selectDownX;
    const wasDrag = this.selectDidDrag;
    const hitSelectedOnDown = this.selectDragHitSelected;

    this.selectPointerActive = false;
    this.selectPointerId = -1;
    this.selectDidDrag = false;

    if (!wasDrag) {
      const clickedCat = this.raycastSelectCatAt(e.clientX, e.clientY);
      if (clickedCat) {
        this.selectCat(clickedCat);
      }
      return;
    }

    // In portrait mode, swiping outside the selected cat switches characters
    const isPortrait = (this.camera.aspect || 1.6) < 0.85;
    if (isPortrait && !hitSelectedOnDown && Math.abs(totalDx) > 46) {
      this.cycleCat(totalDx < 0 ? 1 : -1);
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
            const maybePromise =
              this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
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
      this.armaMouse = true;
    }
  };

  private readonly onMouseUp = (e: MouseEvent) => {
    if (e.button === 2) this.armaMouse = false;
    if (e.button === 0) {
      this.mouseFocusHeld = false;
      this.isMouseDragging = false;
      this.pendingPointerLockDrag = false;
    }
  };

  private readonly onMouseMove = (e: MouseEvent) => {
    if (this.screen !== 'playing') return;
    const sens = this.settings.cameraSensitivity;
    if (document.pointerLockElement === this.renderer.domElement) {
      this.pendingLookX += e.movementX * 0.0032 * sens;
      this.pendingLookY += e.movementY * 0.0024 * sens;
    } else if (this.isMouseDragging) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.pendingLookX += dx * 0.005 * sens;
      this.pendingLookY += dy * 0.0036 * sens;
    }
  };

  private readonly onContextMenu = (e: MouseEvent) => {
    if (this.screen === 'playing') e.preventDefault();
  };

  private readonly onContextLost = (e: Event) => {
    e.preventDefault();
  };

  private bindEvents(): void {
    this.reducedMotionQuery?.addEventListener?.('change', this.onReducedMotionChange);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('focus', this.onWindowFocus);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('pointerlockerror', this.onPointerLockError);
    this.renderer.domElement.addEventListener('pointerdown', this.onCanvasPointerDown);
    window.addEventListener('pointermove', this.onCanvasPointerMove);
    window.addEventListener('pointerup', this.onCanvasPointerUp);
    window.addEventListener('pointercancel', this.onCanvasPointerUp);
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
      proneTogglePressed: this.pendingProneToggle,
      viewTogglePressed: this.pendingViewToggle,
      lookDeltaX: this.pendingLookX,
      lookDeltaY: this.pendingLookY,
      flashlightTogglePressed: this.pendingFlashlightToggle,
      flashlightFocusHeld: this.virtualFocusHeld || this.mouseFocusHeld || this.keys.has('KeyF'),
      attackPressed: this.pendingAttack,
      distractPressed: this.pendingDistract,
      interactPressed: this.pendingInteract,
    };

    this.pendingLookX = 0;
    this.pendingLookY = 0;
    this.pendingFlashlightToggle = false;
    this.pendingCrouchToggle = false;
    this.pendingProneToggle = false;
    this.pendingViewToggle = false;
    this.pendingAttack = false;
    this.pendingDistract = false;
    this.pendingInteract = false;
    return input;
  }

  private updateCharacterSelectScene(dt: number): void {
    // Animate pool water & low mist in the background
    this.level1Scene.updateWater(this.elapsed, 0.55);
    this.level1Scene.updateSpores(dt, this.elapsed, 0.34);

    const aspect = this.camera.aspect || 1.6;
    const isPortrait = aspect < 0.85;
    const selectedEntry =
      this.showcaseCats.find((c) => c.id === this.selectedCatId) ?? this.showcaseCats[0];

    const stepRate = this.reducedMotion ? 100 : 1 / SELECT_TRANSITION_DURATION;
    const camSmooth = this.reducedMotion ? 1 : Math.min(1, dt / (SELECT_TRANSITION_DURATION * 0.48));

    // Camera framing: ~50% screen height, feet visible above bottom gradient; portrait shows 1 cat
    const desiredCamX = isPortrait ? selectedEntry.baseX : 0;
    const desiredLookX = isPortrait ? selectedEntry.baseX : 0;
    const desiredCamZ = isPortrait ? selectedEntry.baseZ + 3.08 : 12.48;
    const desiredCamY = isPortrait ? 1.08 : 1.06;
    const desiredLookY = isPortrait ? 0.44 : 0.46;
    const swayX = this.reducedMotion ? 0 : Math.sin(this.elapsed * 0.42) * (isPortrait ? 0.04 : 0.1);

    this.selectCamX += (desiredCamX - this.selectCamX) * camSmooth;
    this.selectLookX += (desiredLookX - this.selectLookX) * camSmooth;
    this.selectCamZ += (desiredCamZ - this.selectCamZ) * camSmooth;

    if (this.titleToSelectActive) {
      this.titleToSelectElapsed += dt;
      const rawP = Math.min(1, this.titleToSelectElapsed / this.titleToSelectDuration);
      const p = easeInOutCubic(rawP);

      // Hide diving-board cat cleanly once the camera swings away from the board
      if (rawP >= 0.45 && this.titleScene.group.visible) {
        this.titleScene.group.visible = false;
      }

      // Smoothly restore pool water opacity from cover (0.38) to selector (0.82)
      this.level1Scene.setWaterOpacity(THREE.MathUtils.lerp(0.38, 0.82, p));

      // Quadratic Bezier glide from diving-board vantage -> mid-pool arc -> south pool deck
      this.glideEndPos.set(this.selectCamX + swayX, desiredCamY, this.selectCamZ);
      this.glideEndLook.set(this.selectLookX, desiredLookY, 9.25);

      const inv = 1 - p;
      this.glideCurPos.set(
        inv * inv * this.glideStartPos.x + 2 * inv * p * this.glideMidPos.x + p * p * this.glideEndPos.x,
        inv * inv * this.glideStartPos.y + 2 * inv * p * this.glideMidPos.y + p * p * this.glideEndPos.y,
        inv * inv * this.glideStartPos.z + 2 * inv * p * this.glideMidPos.z + p * p * this.glideEndPos.z,
      );
      this.glideCurLook.lerpVectors(this.glideStartLook, this.glideEndLook, p);

      const fov = THREE.MathUtils.lerp(this.glideStartFov, 54, p);
      this.camera.fov = fov;
      this.camera.clearViewOffset();
      this.camera.updateProjectionMatrix();

      if (rawP >= 1) {
        this.titleToSelectActive = false;
        this.titleScene.leave(this.level1Scene, this.camera, this.audio);
        this.setCameraFov(54);
        this.camera.position.copy(this.glideEndPos);
        this.camera.lookAt(this.glideEndLook);
      } else {
        this.camera.position.copy(this.glideCurPos);
        this.camera.lookAt(this.glideCurLook);
      }
    } else {
      this.camera.position.set(this.selectCamX + swayX, desiredCamY, this.selectCamZ);
      this.camera.lookAt(this.selectLookX, desiredLookY, 9.25);
    }

    for (let i = 0; i < this.showcaseCats.length; i++) {
      const entry = this.showcaseCats[i];
      const isSelected = entry.id === this.selectedCatId;

      // 0.35s smooth transition weight (instant under prefers-reduced-motion)
      const targetWeight = isSelected ? 1 : 0;
      if (entry.selectWeight < targetWeight) {
        entry.selectWeight = Math.min(1, entry.selectWeight + dt * stepRate);
      } else if (entry.selectWeight > targetWeight) {
        entry.selectWeight = Math.max(0, entry.selectWeight - dt * stepRate);
      }
      const w = easeOutCubic(entry.selectWeight);

      // Selected cat steps forward toward camera
      const targetZ = entry.baseZ + 0.48 * w;
      entry.rig.root.position.set(entry.baseX, 0, targetZ);
      entry.hitbox.position.set(entry.baseX, 0.88, targetZ);

      // Selected cat turns toward camera + user drag rotation
      const yawToCam = Math.atan2(
        this.camera.position.x - entry.baseX,
        this.camera.position.z - targetZ,
      );
      const baseAndGestureYaw = isSelected ? yawToCam + this.selectedDragYaw : entry.baseYaw;
      const curYaw = entry.rig.root.rotation.y;
      const yawDiff = normalizeAngle(baseAndGestureYaw - curYaw);
      entry.rig.root.rotation.y = this.reducedMotion
        ? baseAndGestureYaw
        : curYaw + yawDiff * Math.min(1, dt * 10);

      // Flashlight visibility & lens glow
      const showLight = w > 0.28;
      if (entry.rig.flashlightPivot) {
        entry.rig.flashlightPivot.visible = showLight;
      }
      if (entry.rig.flashlightLensMat) {
        entry.rig.flashlightLensMat.emissiveIntensity = showLight ? 1.35 * w : 0;
      }

      // Per-cat distinct idle gestures + selected flashlight raise & camera gaze
      const rest = entry.rig.rest;
      const t = this.elapsed;
      const motion = this.reducedMotion ? 0.15 : 1.0;

      let bodyRotX = 0;
      let bodyRotY = 0;
      let bodyRotZ = 0;
      let headRotX = 0;
      let headRotY = 0;
      let headRotZ = 0;
      let leftArmX = 0;
      let leftArmZ = 0;
      let rightArmX = 0;
      let rightArmZ = 0;
      let tailX = 0.06;
      let tailY = Math.sin(t * 2.0 + i) * 0.2 * motion;

      if (entry.id === 'gato_naranja') {
        // Mono: looks around everywhere with restless energy
        headRotY = (Math.sin(t * 1.35) * 0.52 + Math.sin(t * 2.9) * 0.22) * motion;
        headRotX = Math.sin(t * 1.9 + 0.5) * 0.16 * motion;
        bodyRotY = Math.sin(t * 1.1) * 0.14 * motion;
        tailX = 0.24 + Math.sin(t * 3.1) * 0.08 * motion;
        tailY = Math.sin(t * 4.2) * 0.42 * motion;
      } else if (entry.id === 'gato_gris') {
        // Ares: watches whoever stands next to him (Mono left, Kira right)
        const watchSide = Math.sin(t * 0.65) > 0 ? 0.58 : -0.52;
        headRotY = watchSide * (0.85 + Math.sin(t * 1.4) * 0.15) * motion;
        headRotX = -0.04;
        bodyRotY = watchSide * 0.18 * motion;
        tailX = 0.12;
        tailY = Math.sin(t * 1.7) * 0.18 * motion;
      } else if (entry.id === 'gato_blanco') {
        // Kira: bobs head rhythmically to headphones (~116 BPM)
        const beat = Math.sin(t * 12.15);
        const halfBeat = Math.sin(t * 6.075);
        headRotX = (Math.abs(beat) * 0.19 - 0.06) * motion;
        headRotZ = halfBeat * 0.09 * motion;
        bodyRotZ = halfBeat * 0.045 * motion;
        leftArmX = -0.14 + beat * 0.05 * motion;
        tailY = halfBeat * 0.28 * motion;
      } else {
        // Canela: leans & glances back/down toward the pool water behind
        const glance = (Math.sin(t * 0.72 - 0.6) * 0.5 + 0.5) * motion;
        bodyRotY = -0.45 * glance;
        bodyRotX = 0.1 * glance;
        headRotY = -0.68 * glance;
        headRotX = 0.24 * glance;
        tailX = 0.15;
        tailY = Math.sin(t * 2.2) * 0.25 * motion;
      }

      // Blend idle gesture into focused selected pose (looking at camera, raising arm with flashlight)
      const idleBlend = 1 - w * 0.78;
      entry.rig.body.position.y =
        rest.body.position.y + Math.sin(t * 2.4 + i) * (0.014 + w * 0.008) * motion;
      entry.rig.body.rotation.set(
        rest.body.rotation.x + bodyRotX * idleBlend,
        rest.body.rotation.y + bodyRotY * idleBlend,
        rest.body.rotation.z + bodyRotZ * idleBlend,
      );
      entry.rig.head.rotation.set(
        rest.head.rotation.x + headRotX * idleBlend - 0.06 * w,
        rest.head.rotation.y + headRotY * idleBlend,
        rest.head.rotation.z + headRotZ * (1 - w * 0.5),
      );
      entry.rig.leftArm.rotation.set(
        rest.leftArm.rotation.x + leftArmX * idleBlend,
        rest.leftArm.rotation.y,
        rest.leftArm.rotation.z + leftArmZ,
      );
      // Raise right arm forward to aim flashlight when selected
      entry.rig.rightArm.rotation.set(
        rest.rightArm.rotation.x + rightArmX * idleBlend - 1.38 * w,
        rest.rightArm.rotation.y,
        rest.rightArm.rotation.z + rightArmZ - 0.08 * w,
      );
      entry.rig.leftLeg.rotation.copy(rest.leftLeg.rotation);
      entry.rig.rightLeg.rotation.copy(rest.rightLeg.rotation);
      entry.rig.tail.rotation.set(
        rest.tail.rotation.x + tailX + 0.14 * w,
        rest.tail.rotation.y + tailY,
        rest.tail.rotation.z,
      );

      if (isSelected) {
        this.selectHaloMesh.position.x += (entry.baseX - this.selectHaloMesh.position.x) * camSmooth;
        this.selectHaloMesh.position.z += (targetZ - this.selectHaloMesh.position.z) * camSmooth;
        this.selectHaloMat.color.lerp(entry.accentColor, camSmooth);

        this.selectSpotLight.position.x +=
          (entry.baseX * 0.85 - this.selectSpotLight.position.x) * camSmooth;
        this.selectSpotTarget.position.x += (entry.baseX - this.selectSpotTarget.position.x) * camSmooth;
        this.selectSpotTarget.position.z += (targetZ - this.selectSpotTarget.position.z) * camSmooth;

        // Position soft showcase flashlight beam cone from selected cat's flashlightTip
        if (showLight && entry.rig.flashlightTip) {
          entry.rig.root.updateMatrixWorld(true);
          entry.rig.flashlightTip.getWorldPosition(this._selectTipWorld);
          const forwardYaw = entry.rig.root.rotation.y;
          this._selectBeamTarget.set(
            this._selectTipWorld.x + Math.sin(forwardYaw) * 4.5,
            this._selectTipWorld.y - 0.25,
            this._selectTipWorld.z + Math.cos(forwardYaw) * 4.5,
          );
          this.selectBeamCone.visible = true;
          this.selectBeamCone.position.copy(this._selectTipWorld);
          this.selectBeamCone.lookAt(this._selectBeamTarget);
          setBeamMaterialOpacity(this.selectBeamCone.material, 0.065 * w);
        } else {
          this.selectBeamCone.visible = false;
        }
      }
    }

    const haloPulse = this.reducedMotion ? 1 : 0.96 + Math.sin(this.elapsed * 2.6) * 0.04;
    this.selectHaloMesh.scale.set(haloPulse, haloPulse, 1);
    this.audio.updateAmbience(dt, 0.12);
  }

  // --- Per-Frame Simulation ---

  private updateFrame(dt: number): void {
    this.elapsed += dt;

    if (this.screen === 'title') {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.titleScene.update(
        dt,
        this.level1Scene,
        this.camera,
        this.audio,
        w,
        h,
        this.reducedMotion,
        !this.isWarmingShaders && !this.titleToSelectActive,
      );
      const lf = this.reducedMotion ? 1.0 : this.titleScene.getLampFactor();
      const normLf = THREE.MathUtils.clamp((lf - 0.03) / 0.97, 0, 1);
      const hemiFactor = 0.2 + 0.8 * normLf;
      // Scale cover moonLight (to 12%), hemiLight & environmentIntensity (to 20%) over base cover values (1.15 / 0.28 / 0.24)
      this.moonLight.intensity = 1.15 * (0.12 + 0.88 * normLf);
      this.hemiLight.intensity = 0.28 * hemiFactor;
      this.scene.environmentIntensity = 0.24 * hemiFactor;

      if (typeof document !== 'undefined') {
        if (this.reducedMotion) {
          document.documentElement.style.setProperty('--title-lamp-opacity', '1');
        } else {
          // Title dims smoothly down to 25% in total blackout while menu stays 100% legible
          document.documentElement.style.setProperty(
            '--title-lamp-opacity',
            (0.25 + 0.75 * normLf).toFixed(3),
          );
        }
        const flk = this.titleScene.isLightsFlickering();
        if (flk) {
          if (document.documentElement.dataset.titleFlicker !== 'true') {
            document.documentElement.dataset.titleFlicker = 'true';
          }
        } else if (document.documentElement.dataset.titleFlicker) {
          delete document.documentElement.dataset.titleFlicker;
        }
      }
      this.audio.updateAmbience(dt, 0.14);
      return;
    }

    if (this.screen === 'character_select') {
      this.updateCharacterSelectScene(dt);
      return;
    }

    if (this.screen === 'cinematic_pool') {
      if (this.mpIntroActive) {
        this.updateMultiplayerIntro(dt);
        return;
      }

      const state = this.introPlayer.update(
        dt,
        this.introContext,
        () => this.dangerLevel,
        () => this.cinematicFade,
      );
      this.cinematicProgress = state.progress;
      this.cinematicPhaseLabel = state.phaseLabel;
      this.subtitle = state.subtitle;
      this.dangerLevel = state.dangerLevel;
      this.cinematicFade = state.fadeAlpha;
      this.audio.updateAmbience(dt, state.dangerLevel);

      if (state.finished) {
        // Seamless Shot 8 -> gameplay handoff with zero cut or camera snap
        this.cinematicFade = 0;
        this.introDaylightActive = false;
        this.level1Scene.setDaylight(false);
        this.level1Scene.reset();
        this.audio.stopIntroSummerAudio();
        this.audio.setUnderwaterFilter(false);
        this.audio.setMode('forest');
        this.level2Scene.setLairRootsState(false, 1, 0);
        this.ally.setFlashlightVisible(false, 0);
        if (this.playerRig.flashlightPivot) {
          this.playerRig.flashlightPivot.visible = true;
        }
        this.playerCastsShadow = false;
        setCharacterRigCastShadow(this.playerRig, false);

        for (const enemy of this.enemies) {
          enemy.rig.root.visible = true;
        }

        this.playerPos.copy(this.level2Scene.playerStart);
        this.playerRig.root.position.copy(this.playerPos);
        this.playerYaw = Math.PI;
        this.playerRig.root.rotation.set(0, Math.PI, 0);
        this.postura = 'de_pie';
        this.crouchWeight = 0;
        this.proneWeight = 0;
        this.lowCeilingSquish = 0;
        // Start from Shot 7's exact 3P chase framing and glide into 1P over 0.3 s if 1P is chosen
        this.viewBlend = 0;
        this.setPlayerFirstPersonVisibility(false);
        this.fpHandRig.root.visible = false;
        this.cameraYaw = 0;
        this.cameraPitch = 0.24;
        this.currentAimTwistYaw = 0;
        this.currentAimPitch = 0.24;
        this.flashlightOn = true;
        this.flashlightFocused = false;
        this.computeChaseCamera(
          this.playerPos,
          this.cameraYaw,
          this.cameraPitch,
          this.playerRig.height,
          0,
          0,
          false,
          this.cameraCurrentPos,
          this.cameraLookAtCurrent,
        );
        this.level2Scene.resetPacingEvents(this.playerPos.z);

        saveProgress({
          completedIntro: true,
          levelId: 'level2_forest',
          selectedCat: this.selectedCatId,
        });
        this.screen = 'playing';
        this.subtitle = null;
        this.subtitleTimer = 0;
        this.emitHud();
      }
      return;
    }

    if (this.regreso) {
      this.actualizarRegreso(dt);
      return;
    }

    // In multiplayer prologue, pause overlay never halts remote players or network sync
    if (
      this.screen === 'paused' &&
      this.isMultiplayer &&
      this.prologoActive &&
      this.mpClient?.getState().myRole !== 'capturado'
    ) {
      this.updatePrologueFrame(dt, true);
      return;
    }

    // In multiplayer, pause overlay never halts the live control room
    if (this.screen === 'paused' && this.isMultiplayer && this.controlRoomActive) {
      this.updateControlRoomFrame(dt, true);
      this.audio.updateAmbience(dt, 0, false);
      if (this.subtitleTimer > 0) {
        this.subtitleTimer -= dt;
        if (this.subtitleTimer <= 0) this.subtitle = null;
      }
      return;
    }

    // In multiplayer, pause overlay never halts remote players, doors, atmosphere, or network sync
    if (
      this.screen === 'paused' &&
      this.isMultiplayer &&
      this.mpClient?.getState().myRole !== 'capturado' &&
      (this.level2OtherSide?.isLoaded || this.townStage?.isLoaded || this.labStage?.isLoaded)
    ) {
      this.updateMultiplayerLive(dt, 0, false);
      if (this.isInTown()) {
        this.townStage!.update(dt, this.elapsed, this.playerPos, this.reducedMotion);
        this.audio.stopTownMissionAudio();
      } else if (this.isInLab()) {
        this.actualizarLab(dt);
      } else if (this.level2OtherSide?.isLoaded) {
        this.level2OtherSide.updateAtmosphere(
          dt,
          this.elapsed,
          this.playerPos,
          [],
          this.reducedMotion,
        );
        this.level2OtherSide.updateTornMap(
          dt,
          this.elapsed,
          this.playerPos,
          this.audio,
          this.reducedMotion,
        );
      }
      this.audio.updateAmbience(dt, 0, false);
      if (this.subtitleTimer > 0) {
        this.subtitleTimer -= dt;
        if (this.subtitleTimer <= 0) this.subtitle = null;
      }
      return;
    }

    if (this.screen === 'paused' && this.labActive && this.mpClient?.getState().myRole === 'capturado') {
      this.actualizarLabCapturado(dt);
      return;
    }

    if (this.screen !== 'playing') {
      return;
    }

    if (this.townFadeInTimer > 0) {
      this.townFadeInTimer = Math.max(0, this.townFadeInTimer - dt);
      this.cinematicFade = smoothstep(0, 0.6, this.townFadeInTimer);
      if (this.townFadeInTimer <= 0) {
        this.cinematicFade = 0;
        this.townTransitionTitle = null;
        this.emitHud();
      }
    }

    // Captured player operates the 3D control room (or fallback flat CRT console if GLB failed)
    if (this.isMultiplayer && this.mpClient?.getState().myRole === 'capturado') {
      if (this.labActive) {
        this.actualizarLabCapturado(dt);
      } else if (this.controlRoomActive && this.controlRoom?.isLoaded) {
        this.updateControlRoomFrame(dt, false);
      }
      this.audio.updateAmbience(dt, 0, false);
      if (this.subtitleTimer > 0) {
        this.subtitleTimer -= dt;
        if (this.subtitleTimer <= 0) this.subtitle = null;
      }
      return;
    }

    // Rescuer playable prologue in the daytime pool yard
    if (this.isMultiplayer && this.prologoActive) {
      this.updatePrologueFrame(dt, false);
      return;
    }

    // Hold controls and state transmission during Valdeluna transition or while waiting for other players
    if (this.isMultiplayer && this.zonaNueva() && (this.townTransitioning || this.townWaitingOthers)) {
      this.townStage?.update(dt, this.elapsed, this.playerPos, this.reducedMotion);
      if (this.isInLab()) this.actualizarLab(dt);
      this.audio.updateAmbience(dt, 0, false);
      if (this.subtitleTimer > 0) {
        this.subtitleTimer -= dt;
        if (this.subtitleTimer <= 0) this.subtitle = null;
      }
      return;
    }

    // --- Level 2: Inverted Forest Playable Update ---
    const input = this.collectInput();

    // 1. View mode toggle (V / touch button) & smooth 0.3 s 3P <-> 1P blend
    const isHiding = this.hidingState !== 'none';
    const forcedWardrobeFp = this.hidingCameraMode === 'wardrobe';
    if (input.viewTogglePressed && !forcedWardrobeFp) {
      const nextView: CameraViewMode =
        this.settings.cameraView === 'first_person' ? 'third_person' : 'first_person';
      this.settings = saveSettings({ cameraView: nextView }, this.settings);
      this.emitHud();
    }

    const effectiveCameraView: CameraViewMode = forcedWardrobeFp
      ? 'first_person'
      : this.settings.cameraView;
    const targetViewBlend = effectiveCameraView === 'first_person' ? 1 : 0;
    const viewStep = this.reducedMotion ? 1 : dt / CAMERA_BALANCE.viewTransitionDuration;
    if (this.viewBlend < targetViewBlend) {
      this.viewBlend = Math.min(targetViewBlend, this.viewBlend + viewStep);
    } else if (this.viewBlend > targetViewBlend) {
      this.viewBlend = Math.max(targetViewBlend, this.viewBlend - viewStep);
    }
    const easedViewBlend = easeInOutCubic(this.viewBlend);
    const inFirstPerson = this.viewBlend > 0.52;

    // Camera yaw / pitch updates (clamped to wardrobe slats when hidden inside a wardrobe)
    const pitchMin = forcedWardrobeFp
      ? -0.38
      : THREE.MathUtils.lerp(
          CAMERA_BALANCE.thirdPersonPitchMin,
          CAMERA_BALANCE.firstPersonPitchMin,
          easedViewBlend,
        );
    const pitchMax = forcedWardrobeFp
      ? 0.34
      : THREE.MathUtils.lerp(
          CAMERA_BALANCE.thirdPersonPitchMax,
          CAMERA_BALANCE.firstPersonPitchMax,
          easedViewBlend,
        );
    this.cameraYaw -= input.lookDeltaX;
    if (forcedWardrobeFp && this.activeHidingSpot) {
      const centerCamYaw = normalizeAngle(this.activeHidingSpot.outwardYaw - Math.PI);
      const relYaw = THREE.MathUtils.clamp(
        normalizeAngle(this.cameraYaw - centerCamYaw),
        -0.78,
        0.78,
      );
      this.cameraYaw = normalizeAngle(centerCamYaw + relYaw);
    }
    this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + input.lookDeltaY, pitchMin, pitchMax);

    // 2. Flashlight toggle, meow call (M), posture toggles & battery drain
    if (this.mpFlashlightLockTimer > 0) {
      this.mpFlashlightLockTimer = Math.max(0, this.mpFlashlightLockTimer - dt);
      this.flashlightOn = false;
      this.flashlightFocused = false;
      if (input.flashlightTogglePressed) {
        this.audio.playFlashlightClick(false);
      }
    } else if (input.flashlightTogglePressed) {
      this.flashlightOn = !this.flashlightOn;
      this.audio.playFlashlightClick(this.flashlightOn);
      if (this.isMultiplayer && this.mpClient) {
        this.mpClient.sendPlayerSound('flashlight', { on: this.flashlightOn });
      }
    }

    this.meowCooldown = Math.max(0, this.meowCooldown - dt);
    if (this.pendingMeow) {
      this.pendingMeow = false;
      if (this.meowCooldown <= 0) {
        this.meowCooldown = 0.85;
        this.audio.playCatMeow(this.selectedCatId, 'warn');
        if (this.isMultiplayer && this.mpClient) {
          this.mpClient.sendPlayerSound('meow', { mood: 'warn' });
        }
      }
    }

    this.postureBlockedCueCooldown = Math.max(0, this.postureBlockedCueCooldown - dt);

    if (!isHiding) {
      if (input.crouchTogglePressed) {
        const targetPostura: Postura = this.postura === 'agachado' ? 'de_pie' : 'agachado';
        if (this.puedeCambiarA(targetPostura)) {
          this.postura = targetPostura;
        } else {
          this.showSubtitle({ speaker: 'Postura', text: 'No hay espacio', tone: 'system' }, 1.8);
        }
      }

      if (input.proneTogglePressed) {
        const targetPostura: Postura = this.postura === 'acostado' ? 'de_pie' : 'acostado';
        if (this.puedeCambiarA(targetPostura)) {
          this.postura = targetPostura;
        } else {
          this.showSubtitle({ speaker: 'Postura', text: 'No hay espacio', tone: 'system' }, 1.8);
        }
      }
    }

    const wantFocus =
      !isHiding && !this.holdingMap && input.flashlightFocusHeld && this.flashlightOn && this.battery > 1.5;
    this.flashlightFocused = wantFocus;

    // En el pueblo no hay pilas para recoger: dura mas y se recarga completa apagada
    const sinPilas = this.isMultiplayer && this.zonaNueva();
    if (this.flashlightOn) {
      const drainRate = sinPilas
        ? wantFocus
          ? FLASHLIGHT_BALANCE.sinPilasFocusedDrainPerSec
          : FLASHLIGHT_BALANCE.sinPilasDrainPerSec
        : wantFocus
          ? FLASHLIGHT_BALANCE.focusedDrainPerSec
          : FLASHLIGHT_BALANCE.normalDrainPerSec;
      this.battery = Math.max(0, this.battery - drainRate * dt);
      if (this.battery <= 0) {
        this.flashlightFocused = false;
      }
    } else {
      // Very slow emergency dynamo trickles up to cap when switched off so player is never soft-locked
      const tope = sinPilas ? this.maxBattery : FLASHLIGHT_BALANCE.emergencyRechargeCap;
      if (this.battery < tope) {
        const ritmo = sinPilas ? FLASHLIGHT_BALANCE.sinPilasRechargeRate : FLASHLIGHT_BALANCE.emergencyRechargeRate;
        this.battery = Math.min(tope, this.battery + dt * ritmo);
      }
    }

    const lightActive = this.flashlightOn && this.battery > 0.5;
    // Hidden state for future enemy AI: oculto = true when hiding AND flashlight is OFF
    this.oculto = isHiding && !lightActive;

    // 3. Player movement, hiding glide/exit, postures, stamina & body orientation
    this._forward.set(-Math.sin(this.cameraYaw), 0, -Math.cos(this.cameraYaw));
    this._right.set(Math.cos(this.cameraYaw), 0, -Math.sin(this.cameraYaw));
    this._moveVec
      .set(0, 0, 0)
      .addScaledVector(this._forward, input.moveY)
      .addScaledVector(this._right, input.moveX);

    const rawMoveMag = Math.min(1, this._moveVec.length());
    const lockMovementForPanel = Boolean(this.tornMapOpenZona) || this.labPanel !== null || this.yaCruceLab();
    let moveMag = isHiding || lockMovementForPanel ? 0 : rawMoveMag;
    let isMoving = !isHiding && !lockMovementForPanel && rawMoveMag > 0.04;

    const wantsSprint = !isHiding && !lockMovementForPanel && input.sprint && isMoving && !this.flashlightFocused;
    let isSprinting = false;
    if (wantsSprint && !this.exhausted && this.stamina > 0) {
      if (this.postura !== 'de_pie') {
        if (this.puedeCambiarA('de_pie')) {
          this.postura = 'de_pie';
        } else if (this.postureBlockedCueCooldown <= 0) {
          this.postureBlockedCueCooldown = 1.6;
          this.showSubtitle({ speaker: 'Postura', text: 'No hay espacio', tone: 'system' }, 1.8);
        }
      }
      if (this.postura === 'de_pie') {
        isSprinting = true;
        this.stamina = Math.max(0, this.stamina - PLAYER_BALANCE.staminaDrainPerSec * dt);
        if (this.stamina <= 0) {
          this.exhausted = true;
          this.agitatedBreathTimer = 0;
        }
      }
    }
    if (!isSprinting) {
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

    // Smooth 0.25 s posture transition weights
    const postureStep = this.reducedMotion ? 1 : dt / PLAYER_BALANCE.postureTransitionDuration;
    const targetCrouch = this.postura === 'agachado' ? 1 : 0;
    const targetProne = this.postura === 'acostado' ? 1 : 0;
    if (this.crouchWeight < targetCrouch) {
      this.crouchWeight = Math.min(targetCrouch, this.crouchWeight + postureStep);
    } else if (this.crouchWeight > targetCrouch) {
      this.crouchWeight = Math.max(targetCrouch, this.crouchWeight - postureStep);
    }
    if (this.proneWeight < targetProne) {
      this.proneWeight = Math.min(targetProne, this.proneWeight + postureStep);
    } else if (this.proneWeight > targetProne) {
      this.proneWeight = Math.max(targetProne, this.proneWeight - postureStep);
    }

    // Hide & disable the improvised bat whenever crouched, prone, hidden, or holding the map
    const canUseBat = this.hasBat && this.postura === 'de_pie' && !isHiding && !this.holdingMap;
    if (this.playerRig.batMesh) {
      this.playerRig.batMesh.visible = canUseBat;
    }
    if (!canUseBat && this.batSwingTimer > 0) {
      this.batSwingTimer = 0;
      this.batHitEvaluated = true;
    }

    const aimYaw = normalizeAngle(this.cameraYaw + Math.PI);

    // Trigger bat melee swing (only while standing and not hidden)
    this.batCooldown = Math.max(0, this.batCooldown - dt);
    if (input.attackPressed && canUseBat && this.batCooldown <= 0) {
      this.batCooldown = this.batMaxCooldown;
      this.batSwingTimer = BAT_BALANCE.swingDuration;
      this.batHitEvaluated = false;
      this.batSwingForward.set(-Math.sin(this.cameraYaw), 0, -Math.cos(this.cameraYaw)).normalize();
      this.playerYaw = aimYaw;
      this.audio.playBatSwing(false);
    }

    // In 3P: only focused beam or active bat swing locks body facing to camera (cat faces movement otherwise).
    // In 1P: body aligns with look direction so the player's ground shadow matches their view.
    this.usandoArma =
      this.armas.mia !== null && this.armas.mia.carga > 0 && !isHiding && !lockMovementForPanel && this.postura !== 'acostado' &&
      (this.armaTocada || this.armaMouse || this.keys.has('KeyE')) && (this.isInTown() || this.isInLab());
    const isCombatAiming = this.flashlightFocused || this.batSwingTimer > 0 || this.usandoArma;
    const lockBodyToCamera = isCombatAiming || (inFirstPerson && !isHiding);
    let walkBackward = false;

    const activeWorld = this.getActiveWorld();
    const isOtherSide = this.isInOtherSide();
    const isLab = this.isInLab();
    // El laboratorio usa la misma fisica y las mismas reglas del pueblo
    const isTown = this.isInTown() || isLab;
    const postureHeight =
      this.postura === 'acostado'
        ? PLAYER_BALANCE.postureMaxHeight.acostado
        : this.postura === 'agachado'
          ? PLAYER_BALANCE.postureMaxHeight.agachado
          : PLAYER_BALANCE.postureMaxHeight.de_pie;

    const prevPlayerX = this.playerPos.x;
    const prevPlayerZ = this.playerPos.z;
    const inWater =
      !isHiding &&
      isOtherSide &&
      activeWorld.isInWater(this.playerPos.x, this.playerPos.z, this.playerPos.y);
    let targetFloorY = this.playerPos.y;

    if (this.hidingState !== 'none' && this.activeHidingSpot) {
      // Smooth 0.5 s glide into hiding spot; once hidden, stay planted until R or 0.3 s movement hold
      const spot = this.activeHidingSpot;
      if (this.hidingState === 'entering') {
        const glideStep = this.reducedMotion ? 1 : dt / 0.5;
        this.hidingGlideT = Math.min(1, this.hidingGlideT + glideStep);
        const eased = easeInOutCubic(this.hidingGlideT);
        this.playerPos.lerpVectors(this.hidingGlideStartPos, spot.worldPos, eased);
        const yawDelta = normalizeAngle(spot.outwardYaw - this.hidingGlideStartYaw);
        this.playerYaw = normalizeAngle(this.hidingGlideStartYaw + yawDelta * eased);
        targetFloorY = this.playerPos.y;
        this.playerVelY = 0;
        if (this.hidingGlideT >= 1) {
          this.hidingState = 'hidden';
        }
      } else {
        this.playerPos.copy(spot.worldPos);
        this.playerYaw = spot.outwardYaw;
        targetFloorY = spot.worldPos.y;
        this.playerVelY = 0;
      }

      // Exit hiding on R OR holding movement for 0.3 s
      if (input.interactPressed) {
        this.exitHidingSpot();
      } else if (rawMoveMag > 0.25) {
        this.hidingExitHoldTimer += dt;
        if (this.hidingExitHoldTimer >= 0.3) {
          this.exitHidingSpot();
        }
      } else {
        this.hidingExitHoldTimer = 0;
      }
    } else if (isMoving) {
      this._moveVec.normalize();
      const baseSpeed = isSprinting
        ? PLAYER_BALANCE.sprintSpeed
        : this.postura === 'acostado'
          ? PLAYER_BALANCE.proneSpeed
          : this.postura === 'agachado'
            ? PLAYER_BALANCE.crouchSpeed
            : PLAYER_BALANCE.walkSpeed;
      let moveSpeed = this.flashlightFocused
        ? baseSpeed * PLAYER_BALANCE.focusSpeedMultiplier
        : baseSpeed;
      if (inWater) {
        moveSpeed *= 0.6;
      }
      if (this.holdingMap) {
        moveSpeed *= 0.5;
      }
      const resolved = activeWorld.moveActor(
        this.playerPos.x,
        this.playerPos.z,
        this.playerPos.y,
        this._moveVec.x * moveSpeed * moveMag * dt,
        this._moveVec.z * moveSpeed * moveMag * dt,
        PLAYER_BALANCE.actorRadius,
        postureHeight,
      );
      this.playerPos.x = resolved.x;
      this.playerPos.z = resolved.z;
      targetFloorY = resolved.y;

      const moveYaw = Math.atan2(this._moveVec.x, this._moveVec.z);
      let desiredYaw = moveYaw;

      if (lockBodyToCamera) {
        desiredYaw = aimYaw;
        const forwardDot =
          this._moveVec.x * this._forward.x + this._moveVec.z * this._forward.z;
        walkBackward = forwardDot < -0.15;
      }

      const diff = normalizeAngle(desiredYaw - this.playerYaw);
      const turnRate = lockBodyToCamera ? 14 : 12;
      this.playerYaw = normalizeAngle(this.playerYaw + diff * Math.min(1, dt * turnRate));
    } else {
      if (lockBodyToCamera) {
        const idleDiff = normalizeAngle(aimYaw - this.playerYaw);
        this.playerYaw = normalizeAngle(this.playerYaw + idleDiff * Math.min(1, dt * 12));
      }
      targetFloorY = activeWorld.floorHeightAt(
        this.playerPos.x,
        this.playerPos.z,
        this.playerPos.y,
      );
    }

    // Soft player-to-player push in multiplayer (only when not hidden)
    if (this.isMultiplayer && this.hidingState === 'none') {
      this.remotePlayers.applySoftSeparation(
        this.playerPos,
        activeWorld,
        PLAYER_BALANCE.actorRadius,
        postureHeight,
        dt,
      );
    }

    const movedHorizDist = Math.hypot(
      this.playerPos.x - prevPlayerX,
      this.playerPos.z - prevPlayerZ,
    );
    if (this.hidingState === 'entering') {
      moveMag = Math.min(1, movedHorizDist / Math.max(0.001, dt * 2.2));
      isMoving = moveMag > 0.05;
    } else if (this.hidingState === 'hidden') {
      moveMag = 0;
      isMoving = false;
    }
    this.mpLastMoveMag = moveMag;
    this.mpLastSprinting = isSprinting;

    // Vertical resolution: smooth ramps/steps and gravity fall (no fall damage) in El Otro Lado & Valdeluna
    if (isOtherSide || isTown) {
      if (this.hidingState === 'none') {
        if (targetFloorY < this.playerPos.y - 0.4 || this.playerVelY < 0) {
          this.playerVelY -= 18.0 * dt;
          const nextY = this.playerPos.y + this.playerVelY * dt;
          if (nextY <= targetFloorY) {
            this.playerPos.y = targetFloorY;
            this.playerVelY = 0;
          } else {
            this.playerPos.y = nextY;
          }
        } else {
          this.playerVelY = 0;
          const dy = targetFloorY - this.playerPos.y;
          if (Math.abs(dy) < 0.002 || this.reducedMotion) {
            this.playerPos.y = targetFloorY;
          } else {
            this.playerPos.y += dy * (1 - Math.exp(-24 * dt));
          }
        }
      }

      // Automatic low-ceiling squeeze ONLY while prone under ceilings < 0.66 m (Part A.4)
      const targetSquish =
        this.postura === 'acostado' &&
        !activeWorld.fitsHeight(
          this.playerPos.x,
          this.playerPos.z,
          this.playerPos.y,
          PLAYER_BALANCE.actorRadius,
          0.66,
        )
          ? 1
          : 0;
      const squishStep = this.reducedMotion ? 1 : dt / 0.22;
      if (this.lowCeilingSquish < targetSquish) {
        this.lowCeilingSquish = Math.min(targetSquish, this.lowCeilingSquish + squishStep);
      } else if (this.lowCeilingSquish > targetSquish) {
        this.lowCeilingSquish = Math.max(targetSquish, this.lowCeilingSquish - squishStep);
      }

      if (isOtherSide) {
        // Unified contextual action picker (looking toward target, closest to view center)
        const otherSide = this.level2OtherSide!;
        this.mpNearPhonePost = this.isMultiplayer && otherSide.isNearPhonePost(this.playerPos, 3.0);

      if (this.hidingState !== 'none') {
        this.activeInteractPrompt = 'Salir';
        this.activeInteractTarget = { kind: 'exit_hiding' };
      } else {
        this.camera.getWorldDirection(this._camForwardDir);
        const camPos = this.camera.position;
        const mpState = this.mpClient?.getState();
        const myId = mpState?.playerId ?? null;
        const pState = this.isMultiplayer ? (mpState?.puzzleState ?? null) : null;

        let bestScore = Infinity;
        let nextPrompt: string | null = null;
        let nextTarget:
          | { kind: 'door'; doorIndex: number }
          | { kind: 'hiding'; spotIndex: number }
          | { kind: 'exit_hiding' }
          | { kind: 'ladder'; goUp: boolean }
          | { kind: 'puzzle'; payload: PuzzleActionPayload }
          | { kind: 'torn_map_box'; zona: Zona }
          | { kind: 'torn_map_stash_open' }
          | { kind: 'torn_map_stash_battery' }
          | null = null;

        const considerPuzzlePoint = (
          wx: number,
          wy: number,
          wz: number,
          lookYOffset: number,
          prompt: string,
          payload: PuzzleActionPayload,
          priorityBonus = 0.25,
        ) => {
          const dy = Math.abs(wy - this.playerPos.y);
          if (dy > 1.5) return;
          const dist = Math.hypot(wx - this.playerPos.x, wz - this.playerPos.z);
          if (dist > 2.15) return;
          this._toInteractTarget.set(wx - camPos.x, wy + lookYOffset - camPos.y, wz - camPos.z);
          const len = this._toInteractTarget.length();
          if (len < 0.01) return;
          const dot = this._toInteractTarget.dot(this._camForwardDir) / len;
          if (dot < 0.22) return;
          const score = (1 - dot) * 2.1 + dist * 0.36 - priorityBonus;
          if (score < bestScore) {
            bestScore = score;
            nextPrompt = prompt;
            nextTarget = { kind: 'puzzle', payload };
          }
        };

        // 0. Cooperative multiplayer puzzle objects & pickups (highest priority when aimed at)
        if (pState && !pState.matchVictory) {
          // Key
          if (!pState.keyCollected) {
            considerPuzzlePoint(
              LLAVE.x,
              LLAVE.y,
              LLAVE.z,
              0.15,
              'Recoger llave',
              { action: 'pickup_key' },
              0.42,
            );
          }

          // Walkie
          if (pState.walkieHolderId === null) {
            considerPuzzlePoint(
              pState.walkiePos.x,
              pState.walkiePos.y,
              pState.walkiePos.z,
              0.18,
              'Recoger walkie',
              { action: 'pickup_walkie' },
              0.38,
            );
          }

          // Antenna pieces on ground
          const holdingPiece = (['plato', 'varilla', 'bobina'] as const).find(
            (id) => !pState.pieces[id].placed && pState.pieces[id].holderId === myId,
          );
          if (!holdingPiece) {
            const pieceLabels: Record<PieceId, string> = {
              plato: 'Recoger plato',
              varilla: 'Recoger varilla',
              bobina: 'Recoger bobina',
            };
            for (const pid of ['plato', 'varilla', 'bobina'] as const) {
              const piece = pState.pieces[pid];
              if (!piece.placed && piece.holderId === null) {
                considerPuzzlePoint(
                  piece.x,
                  piece.y,
                  piece.z,
                  0.2,
                  pieceLabels[pid],
                  { action: 'pickup_piece', pieceId: pid },
                  0.4,
                );
              }
            }
          }

          // Radio tower: place piece OR pull lever
          if (!pState.radioPowered) {
            const radioUse = puntoDe('torre_radio', 'usar_1');
            const allPlaced = (['plato', 'varilla', 'bobina'] as const).every(
              (id) => pState.pieces[id].placed,
            );
            if (holdingPiece) {
              considerPuzzlePoint(
                radioUse.x,
                radioUse.y,
                radioUse.z,
                0.9,
                'Colocar pieza en torre',
                { action: 'place_piece' },
                0.45,
              );
            } else if (allPlaced) {
              considerPuzzlePoint(
                radioUse.x,
                radioUse.y,
                radioUse.z,
                1.0,
                'Bajar palanca de radio',
                { action: 'pull_radio_lever' },
                0.45,
              );
            }
          }

          // Lake valves
          if (!pState.lakeDrained) {
            const signNames: Record<string, string> = {
              pez: 'pez',
              luna: 'luna',
              hoja: 'hoja',
            };
            for (const vid of ['valvula_1', 'valvula_2', 'valvula_3'] as ValveId[]) {
              const pt = puntoDe(vid, 'usar_1');
              const sign = pState.valveSigns[vid];
              const alreadyTurned = pState.turnedValves.includes(sign);
              if (!alreadyTurned) {
                considerPuzzlePoint(
                  pt.x,
                  pt.y,
                  pt.z,
                  0.95,
                  `Girar válvula (${signNames[sign] ?? sign})`,
                  { action: 'turn_valve', valveId: vid },
                  0.36,
                );
              }
            }
          }

          // 3 Clocks
          if (!pState.clocksSolved) {
            const clockDefs: Array<{ id: ClockId; label: string }> = [
              { id: 'reloj_claro', label: 'Adelantar reloj (+30m)' },
              { id: 'reloj_guardabosques', label: 'Adelantar reloj (+30m)' },
              { id: 'reloj_cabana', label: 'Adelantar reloj (+30m)' },
            ];
            for (const cd of clockDefs) {
              const obj = OBJETOS.find((o) => o.id === cd.id);
              if (!obj) continue;
              const floorY = otherSide.collision.pisoEn(obj.x, obj.z, obj.y);
              const anchorY = Math.abs(obj.y - floorY) > 1.0 ? floorY : obj.y;
              const lookOffset = Math.abs(obj.y - floorY) > 1.0 ? 1.45 : 1.15;
              considerPuzzlePoint(
                obj.x,
                anchorY,
                obj.z,
                lookOffset,
                cd.label,
                { action: 'advance_clock', clockId: cd.id },
                0.36,
              );
            }
          }

          // 3 Mine crystals
          if (!pState.mineSolved) {
            (['cristal_1', 'cristal_2', 'cristal_3'] as const).forEach((cid, idx) => {
              const pt = puntoDe(cid, 'usar_1');
              considerPuzzlePoint(
                pt.x,
                pt.y,
                pt.z,
                1.0,
                'Girar cristal',
                { action: 'rotate_crystal', crystalIndex: idx as 0 | 1 | 2 },
                0.36,
              );
            });
          }
        }

        // 1. Hiding spots (acostado_N, agachado_N, escondite_N)
        for (let i = 0; i < otherSide.hidingSpots.length; i++) {
          const spot = otherSide.hidingSpots[i];
          if (spot.wardrobeDoor && spot.wardrobeDoor.closed) continue;
          if (this.isMultiplayer) {
            const occ = this.mpHidingOccupancy.get(spot.id);
            if (occ && occ !== myId) continue;
          }
          const dy = Math.abs(spot.worldPos.y - this.playerPos.y);
          if (dy > 1.35) continue;
          const dist = Math.hypot(
            spot.worldPos.x - this.playerPos.x,
            spot.worldPos.z - this.playerPos.z,
          );
          if (dist >= 1.6) continue;

          this._toInteractTarget.set(
            spot.worldPos.x - camPos.x,
            spot.worldPos.y + (spot.kind === 'escondite' ? 0.85 : 0.35) - camPos.y,
            spot.worldPos.z - camPos.z,
          );
          const len = this._toInteractTarget.length();
          if (len < 0.01) continue;
          const dot = this._toInteractTarget.dot(this._camForwardDir) / len;
          if (dot < 0.34) continue;

          const score = (1 - dot) * 2.4 + dist * 0.42 - (spot.wardrobeDoor ? 0.08 : 0);
          if (score < bestScore) {
            bestScore = score;
            nextPrompt = spot.actionLabel;
            nextTarget = { kind: 'hiding', spotIndex: i };
          }
        }

        // 2. Doors (house doors + wardrobe/cabinet furniture doors)
        for (let i = 0; i < otherSide.doors.length; i++) {
          const door = otherSide.doors[i];
          const dy = Math.abs(door.worldCenter.y - (this.playerPos.y + 0.9));
          if (dy > 1.75) continue;
          const refPos = door.isFurniture && door.closed ? door.closedCenter : door.worldCenter;
          const dist = Math.hypot(
            refPos.x - this.playerPos.x,
            refPos.z - this.playerPos.z,
          );
          if (dist >= 1.85) continue;

          this._toInteractTarget.set(
            refPos.x - camPos.x,
            refPos.y - camPos.y,
            refPos.z - camPos.z,
          );
          const len = this._toInteractTarget.length();
          if (len < 0.01) continue;
          const dot = this._toInteractTarget.dot(this._camForwardDir) / len;
          if (dot < 0.34) continue;

          const score = (1 - dot) * 2.4 + dist * 0.42;
          if (score < bestScore) {
            bestScore = score;
            const isLockedBackDoor =
              pState && door.id === 'casa' && door.art.nodo === 'puerta_atras' && pState.backDoorLocked;
            nextPrompt = isLockedBackDoor
              ? pState.keyCollected
                ? 'Destrabar puerta'
                : 'Cerrada con llave'
              : door.closed
                ? 'Abrir'
                : 'Cerrar';
            nextTarget = { kind: 'door', doorIndex: i };
          }
        }

        // 3. Watchtower ladder
        if (otherSide.ladder) {
          const ladderEnds: ReadonlyArray<readonly [THREE.Vector3, boolean, string]> = [
            [otherSide.ladder.bottomPos, true, 'Subir torre'],
            [otherSide.ladder.topPos, false, 'Bajar torre'],
          ];
          for (const [pt, goUp, label] of ladderEnds) {
            if (Math.abs(pt.y - this.playerPos.y) > 1.6) continue;
            const dist = Math.hypot(pt.x - this.playerPos.x, pt.z - this.playerPos.z);
            if (dist >= 1.6) continue;
            this._toInteractTarget.set(pt.x - camPos.x, pt.y + 0.9 - camPos.y, pt.z - camPos.z);
            const len = this._toInteractTarget.length();
            if (len < 0.01) continue;
            const dot = this._toInteractTarget.dot(this._camForwardDir) / len;
            if (dot < 0.25) continue;
            const score = (1 - dot) * 2.2 + dist * 0.42;
            if (score < bestScore) {
              bestScore = score;
              nextPrompt = label;
              nextTarget = { kind: 'ladder', goUp };
            }
          }
        }

        // 4. Torn map boxes & secret stash (multiplayer rescuers only)
        if (this.isMultiplayer && mpState?.myRole !== 'capturado') {
          const mapTarget = otherSide.getNearbyTornMapInteract(this.playerPos);
          if (mapTarget) {
            const score = mapTarget.dist * 0.32 - 0.35;
            if (score < bestScore) {
              bestScore = score;
              nextPrompt = mapTarget.prompt;
              if (mapTarget.kind === 'box') {
                nextTarget = { kind: 'torn_map_box', zona: mapTarget.zona };
              } else if (mapTarget.kind === 'stash_open') {
                nextTarget = { kind: 'torn_map_stash_open' };
              } else {
                nextTarget = { kind: 'torn_map_stash_battery' };
              }
            }
          }
        }

        const chosenTarget = nextTarget as
          | { kind: 'door'; doorIndex: number }
          | { kind: 'hiding'; spotIndex: number }
          | { kind: 'exit_hiding' }
          | { kind: 'ladder'; goUp: boolean }
          | { kind: 'puzzle'; payload: PuzzleActionPayload }
          | { kind: 'torn_map_box'; zona: Zona }
          | { kind: 'torn_map_stash_open' }
          | { kind: 'torn_map_stash_battery' }
          | null;
        this.activeInteractPrompt = nextPrompt;
        this.activeInteractTarget = chosenTarget;

        if (input.interactPressed && chosenTarget) {
          if (chosenTarget.kind === 'torn_map_box') {
            if (this.holdingMap) {
              this.setHoldingMap(false);
            }
            this.tornMapOpenZona = chosenTarget.zona;
            this.tornMapMelodiaFlashIndex = null;
            this.tornMapMelodiaPlaying = false;
            if (document.pointerLockElement) {
              document.exitPointerLock?.();
            }
            this.clearInputs();
            this.emitHud();
          } else if (chosenTarget.kind === 'torn_map_stash_open') {
            this.mpClient?.sendMapStashAction({ action: 'open_stash' });
          } else if (chosenTarget.kind === 'torn_map_stash_battery') {
            this.mpClient?.sendMapStashAction({ action: 'pickup_battery' });
          } else if (chosenTarget.kind === 'puzzle') {
            this.mpClient?.sendPuzzleAction(chosenTarget.payload);
          } else if (chosenTarget.kind === 'hiding') {
            const spot = otherSide.hidingSpots[chosenTarget.spotIndex];
            if (spot) {
              this.startEnteringHidingSpot(spot);
            }
          } else if (chosenTarget.kind === 'door') {
            const door = otherSide.doors[chosenTarget.doorIndex];
            if (this.isMultiplayer && this.mpClient) {
              this.mpClient.sendToggleDoor(door.id, door.art.nodo);
            } else {
              const res = otherSide.toggleDoor(door, [
                { pos: this.playerPos, radius: PLAYER_BALANCE.actorRadius },
                { pos: this.ally.rig.root.position, radius: 0.42 },
              ]);
              if (res.blocked) {
                this.showSubtitle(
                  { speaker: 'Puerta', text: 'No se puede cerrar: hay alguien en el paso', tone: 'system' },
                  2.0,
                );
              } else if (res.changed) {
                this.audio.playDoorSound(res.closed, door.isFurniture);
              }
            }
          } else if (chosenTarget.kind === 'ladder' && otherSide.ladder) {
            const dest = chosenTarget.goUp ? otherSide.ladder.topPos : otherSide.ladder.bottomPos;
            this.playerPos.copy(dest);
            this.playerVelY = 0;
            this.postura = 'de_pie';
            this.crouchWeight = 0;
            this.proneWeight = 0;
            this.lowCeilingSquish = 0;
            this.audio.playSelectTick();
            this.computeChaseCamera(
              this.playerPos,
              this.cameraYaw,
              this.cameraPitch,
              this.playerRig.height,
              0,
              0,
              false,
              this.cameraCurrentPos,
              this.cameraLookAtCurrent,
            );
          }
        }
      }
      } else if (isLab) {
        this.interactuarLab(input.interactPressed);
      } else {
        this.mpNearPhonePost = this.isMultiplayer && this.townStage!.isNearCabina(this.playerPos, 3.0);

        // Valdeluna mission contextual interactions (<= 2.2 m, closest to screen center)
        const estado = this.townEstado ?? this.mpClient?.getState().puebloState ?? null;
        const myId = this.mpClient?.getState().playerId ?? null;
        let nextPrompt: string | null = null;
        let nextTarget: { kind: 'pueblo'; accion: AccionPueblo; key: string } | null = null;

        if (this.isMultiplayer && estado && myId) {
          this.camera.getWorldDirection(this._camForwardDir);
          const camPos = this.camera.position;
          let bestScore = Infinity;

          const considerTarget = (
            tx: number,
            ty: number,
            tz: number,
            prompt: string,
            accion: AccionPueblo,
            key: string,
          ) => {
            if (Math.abs(ty - this.playerPos.y) >= 1.7) return;
            const dist = Math.hypot(tx - this.playerPos.x, tz - this.playerPos.z);
            if (dist > ALCANCE_PUEBLO) return;

            this._toInteractTarget.set(tx - camPos.x, ty + 0.35 - camPos.y, tz - camPos.z);
            const len = this._toInteractTarget.length();
            if (len < 0.01) return;
            const dot = this._toInteractTarget.dot(this._camForwardDir) / len;
            // Forgiving cone when standing right beside a loose fuse or control point, still ranked by screen center
            const minDot = dist < 1.35 ? -0.3 : 0.15;
            if (dot < minDot) return;

            const score = (1 - dot) * 2.4 + dist * 0.28;
            if (score < bestScore) {
              bestScore = score;
              nextPrompt = prompt;
              nextTarget = { kind: 'pueblo', accion, key };
            }
          };

          // 1. Loose fuses visible in estado.sueltos
          for (let i = 0; i < estado.sueltos.length; i++) {
            const f = estado.sueltos[i];
            considerTarget(
              f.x,
              f.y,
              f.z,
              'Tomar fusible',
              { accion: 'tomar_fusible', id: f.id },
              `tomar_fusible:${f.id}`,
            );
          }

          // 2. Power plant fuse box & lever (PUNTO_PLANTA)
          const myCarried = estado.llevan[myId] ?? 0;
          if (myCarried > 0) {
            considerTarget(
              PUNTO_PLANTA.x,
              PUNTO_PLANTA.y + 0.85,
              PUNTO_PLANTA.z,
              'Poner fusible',
              { accion: 'poner_fusible' },
              'poner_fusible',
            );
          } else if (estado.puestos === estado.total && !estado.luz) {
            considerTarget(
              PUNTO_PLANTA.x,
              PUNTO_PLANTA.y + 0.85,
              PUNTO_PLANTA.z,
              'Bajar la palanca',
              { accion: 'bajar_palanca' },
              'bajar_palanca',
            );
          }

          // 3. Church bell (PUNTO_CAMPANA) when ready (campana === 0)
          if (estado.campana === 0) {
            considerTarget(
              PUNTO_CAMPANA.x,
              PUNTO_CAMPANA.y + 0.85,
              PUNTO_CAMPANA.z,
              'Tocar la campana',
              { accion: 'tocar_campana' },
              'tocar_campana',
            );
          }
        }

        const arma = nextTarget ? null : this.objetivoArma();
        if (arma) {
          nextPrompt = arma.texto;
          if (input.interactPressed) this.mpClient?.sendArmaAccion(arma.accion);
        }
        const prevPrompt = this.activeInteractPrompt;
        this.activeInteractPrompt = nextPrompt;
        this.activeInteractTarget = nextTarget;
        if (prevPrompt !== nextPrompt) {
          this.emitHud();
        }

        if (input.interactPressed && nextTarget) {
          const t = nextTarget as { kind: 'pueblo'; accion: AccionPueblo; key: string };
          this.sendTownActionRateLimited(t.accion, t.key);
        }
      }
    } else {
      this.playerPos.y = targetFloorY;
      this.playerVelY = 0;
      this.activeInteractPrompt = null;
      this.activeInteractTarget = null;
    }

    this.actualizarSalto(dt, activeWorld, !isHiding && !lockMovementForPanel);

    // Upper-body / flashlight twist in 3P: tracks camera up to 70 deg, then smoothly returns to cat's front
    let targetTwist = 0;
    let targetAimPitch = 0.14;
    if (lightActive && !inFirstPerson) {
      const rawDiff = normalizeAngle(aimYaw - this.playerYaw);
      const absDiff = Math.abs(rawDiff);
      if (isCombatAiming) {
        targetTwist = THREE.MathUtils.clamp(rawDiff, -MAX_FLASHLIGHT_TWIST_RAD, MAX_FLASHLIGHT_TWIST_RAD);
        targetAimPitch = this.cameraPitch;
      } else if (absDiff <= MAX_FLASHLIGHT_TWIST_RAD) {
        targetTwist = rawDiff;
        targetAimPitch = this.cameraPitch;
      } else {
        // Continuous smoothstep falloff (70 deg -> 125 deg) so crossing 70 deg or 180 deg never jumps
        const falloffEnd = THREE.MathUtils.degToRad(125);
        const u = THREE.MathUtils.clamp(
          (absDiff - MAX_FLASHLIGHT_TWIST_RAD) / (falloffEnd - MAX_FLASHLIGHT_TWIST_RAD),
          0,
          1,
        );
        const smoothFade = 1 - u * u * (3 - 2 * u);
        targetTwist = Math.sign(rawDiff) * MAX_FLASHLIGHT_TWIST_RAD * smoothFade;
        targetAimPitch = THREE.MathUtils.lerp(0.14, this.cameraPitch, smoothFade);
      }
    }

    const twistSmooth = 1 - Math.exp(-10 * dt);
    this.currentAimTwistYaw += (targetTwist - this.currentAimTwistYaw) * twistSmooth;
    this.currentAimPitch += (targetAimPitch - this.currentAimPitch) * twistSmooth;

    // Part A.8: Smooth visual-only mesh pullback near walls while crouched/prone (~1.4 m long body)
    // Never modifies this.playerPos (collision cylinder stays untouched)
    const lowPostureFactor = Math.min(1, this.crouchWeight + this.proneWeight);
    let targetPullback = 0;
    if (lowPostureFactor > 0.05 && this.hidingState === 'none') {
      const fwdX = Math.sin(this.playerYaw);
      const fwdZ = Math.cos(this.playerYaw);
      const headClearance = activeWorld.raycastDistance(
        this.playerPos.x,
        this.playerPos.y + 0.3,
        this.playerPos.z,
        fwdX,
        0,
        fwdZ,
        0.86,
        0.16,
      );
      if (headClearance < 0.8) {
        targetPullback = THREE.MathUtils.clamp((0.8 - headClearance) * lowPostureFactor, 0, 0.44);
      }
    }
    const pullbackSmooth = this.reducedMotion ? 1 : 1 - Math.exp(-14 * dt);
    this.visualWallPullback += (targetPullback - this.visualWallPullback) * pullbackSmooth;

    this.playerRig.root.position.set(
      this.playerPos.x - Math.sin(this.playerYaw) * this.visualWallPullback,
      this.playerPos.y + this.jumpY,
      this.playerPos.z - Math.cos(this.playerYaw) * this.visualWallPullback,
    );
    this.playerRig.root.rotation.y = this.playerYaw;

    // Find nearest active enemy for cat head tracking (when flashlight is off)
    let nearestThreatPos: THREE.Vector3 | null = null;
    let nearestThreatDist = 18;
    const activeEnemies = isOtherSide || isTown ? [] : this.enemies;
    for (const enemy of activeEnemies) {
      if (enemy.state === 'defeated') continue;
      const d = enemy.getPosition().distanceTo(this.playerPos);
      if (d < nearestThreatDist) {
        nearestThreatDist = d;
        nearestThreatPos = enemy.getPosition();
      }
    }

    // Part A.7: Walk phase advances strictly by actual horizontal distance traveled so paws do not skate
    if (movedHorizDist > 0.0005) {
      const phasePerMeter = isSprinting
        ? 2.15
        : this.postura === 'acostado'
          ? 4.8
          : this.postura === 'agachado'
            ? 3.4
            : 2.55;
      this.playerAnimPhase += movedHorizDist * phasePerMeter;
    } else {
      this.playerAnimPhase += dt * 1.5;
    }

    // Procedural padded cat footsteps synced with stride phase
    if (isMoving && movedHorizDist > 0.001) {
      const currentStride = Math.floor(this.playerAnimPhase / Math.PI);
      if (currentStride !== this.lastFootstepStep) {
        this.lastFootstepStep = currentStride;
        const pace = isSprinting
          ? 'sprint'
          : this.postura === 'acostado'
            ? 'prone'
            : this.postura === 'agachado'
              ? 'crouch'
              : 'walk';
        this.audio.playCatFootstep(pace);
      }
    } else {
      this.lastFootstepStep = Math.floor(this.playerAnimPhase / Math.PI);
    }

    animateCatRig(this.playerRig, {
      dt,
      elapsed: this.elapsed,
      animPhase: this.playerAnimPhase,
      moveMag,
      isSprinting,
      postura: this.postura,
      crouchWeight: this.crouchWeight,
      proneWeight: this.proneWeight,
      aplastado: this.lowCeilingSquish,
      dangerLevel: this.dangerLevel,
      holdingFlashlight: !this.holdingMap,
      flashlightOn: lightActive && !this.holdingMap,
      flashlightFocused: this.flashlightFocused && !this.holdingMap,
      aimTwistYaw: this.currentAimTwistYaw,
      aimPitch: this.holdingMap ? -0.65 : this.currentAimPitch,
      walkBackward,
      lookTargetWorld: lightActive ? null : nearestThreatPos,
      skipLeftArm: this.batSwingTimer > 0,
    });

    // Bat melee swing animation (relative to rest.leftArm) & hit evaluation at midpoint
    let batSwingProgress = 0;
    if (this.batSwingTimer > 0) {
      this.batSwingTimer = Math.max(0, this.batSwingTimer - dt);
      const swingP = 1 - this.batSwingTimer / BAT_BALANCE.swingDuration;
      batSwingProgress = swingP;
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
            !activeWorld.hasLineOfSight(
              this.playerPos.x,
              this.playerPos.y + 0.75,
              this.playerPos.z,
              ePos.x,
              ePos.y + enemy.rig.height * 0.55,
              ePos.z,
            )
          ) {
            continue;
          }

          this._knockDir.set(dx, 0, dz);
          if (this._knockDir.lengthSq() > 0.0001) {
            this._knockDir.normalize();
          } else {
            this._knockDir.copy(this.batSwingForward);
          }

          const hitRes = enemy.applyBatHit(this._knockDir, activeWorld, this.playerPos);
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

    // 5. Camera update (3P chase camera + 1P eye camera blended smoothly over 0.3 s)
    const catH = this.playerRig.height;
    const postureDrop =
      catH *
      (CAMERA_BALANCE.crouchDropRatio * this.crouchWeight +
        CAMERA_BALANCE.proneDropRatio * this.proneWeight);

    // 5a. Third-person chase camera with obstacle pull-in (and low camera under beds/tables)
    const tpPitch = THREE.MathUtils.clamp(
      this.cameraPitch,
      CAMERA_BALANCE.thirdPersonPitchMin,
      CAMERA_BALANCE.thirdPersonPitchMax,
    );
    this.computeChaseCamera(
      this.playerPos,
      this.cameraYaw,
      tpPitch,
      catH,
      this.crouchWeight,
      this.proneWeight,
      this.flashlightFocused,
      this._camDesiredPos,
      this._camDesiredLook,
    );

    if (this.hidingCameraMode === 'under') {
      // Keep camera low under the bed/table so it never clips into the furniture above
      const underCamH = this.postura === 'acostado' ? 0.24 : 0.48;
      const underDist = this.postura === 'acostado' ? 0.72 : 1.05;
      this._camDesiredPos.set(
        this.playerPos.x + Math.sin(this.cameraYaw) * underDist,
        this.playerPos.y + underCamH,
        this.playerPos.z + Math.cos(this.cameraYaw) * underDist,
      );
      this._camDesiredLook.set(
        this.playerPos.x - Math.sin(this.cameraYaw) * 4.5,
        this.playerPos.y + underCamH - Math.sin(tpPitch) * 0.65,
        this.playerPos.z - Math.cos(this.cameraYaw) * 4.5,
      );
    }

    const pivotY =
      this.hidingCameraMode === 'under'
        ? this.postura === 'acostado'
          ? 0.2
          : 0.44
        : catH * 0.72 - postureDrop * 0.5;
    this._camPivot.set(this.playerPos.x, this.playerPos.y + pivotY, this.playerPos.z);
    const targetObsFactor = activeWorld.resolveCameraFactor(
      this._camPivot.x,
      this._camPivot.y,
      this._camPivot.z,
      this._camDesiredPos.x,
      this._camDesiredPos.y,
      this._camDesiredPos.z,
    );
    const obsSpeed = targetObsFactor < this.cameraObstacleFactor ? 18.0 : 5.5;
    this.cameraObstacleFactor +=
      (targetObsFactor - this.cameraObstacleFactor) * (1 - Math.exp(-obsSpeed * dt));

    if (this.cameraObstacleFactor < 0.995) {
      this._camDesiredPos.lerpVectors(this._camPivot, this._camDesiredPos, this.cameraObstacleFactor);
      const minGroundY =
        activeWorld.floorHeightAt(
          this._camDesiredPos.x,
          this._camDesiredPos.z,
          this.playerPos.y,
        ) + (this.hidingCameraMode === 'under' ? 0.16 : isOtherSide ? 0.34 : 0.45);
      if (this._camDesiredPos.y < minGroundY) {
        this._camDesiredPos.y = minGroundY;
      }
    }

    const dampFactor = 1 - Math.exp(-9.5 * dt);
    this.cameraCurrentPos.lerp(this._camDesiredPos, dampFactor);
    this.cameraLookAtCurrent.lerp(this._camDesiredLook, dampFactor);

    // 5b. First-person eye camera (inside wardrobe: peek straight out past door slats)
    this.computeFirstPersonCamera(
      this.playerPos,
      this.cameraYaw,
      this.cameraPitch,
      this.crouchWeight,
      this.proneWeight,
      this._fpPos,
      this._fpLook,
      this._fpForward,
    );
    this._fpPos.y += this.jumpY;
    this._fpLook.y += this.jumpY;
    const wardrobeDoor = forcedWardrobeFp ? this.activeHidingSpot?.wardrobeDoor ?? null : null;
    if (wardrobeDoor && this.activeHidingSpot) {
      const spot = this.activeHidingSpot;
      const outX = Math.sin(spot.outwardYaw);
      const outZ = Math.cos(spot.outwardYaw);
      const doorCenter = wardrobeDoor.closedCenter;
      this._fpPos.set(
        doorCenter.x + outX * 0.09,
        spot.worldPos.y + 1.12,
        doorCenter.z + outZ * 0.09,
      );
      this._fpLook.copy(this._fpPos).addScaledVector(this._fpForward, 10);
    }

    // 5c. Blend 3P <-> 1P position, look target, FOV (62 -> 75) & near plane (0.1 -> 0.05)
    this._camBlendedPos.lerpVectors(this.cameraCurrentPos, this._fpPos, easedViewBlend);
    this._camBlendedLook.lerpVectors(this.cameraLookAtCurrent, this._fpLook, easedViewBlend);
    this.setCameraProjection(
      THREE.MathUtils.lerp(CAMERA_BALANCE.thirdPersonFov, CAMERA_BALANCE.firstPersonFov, easedViewBlend),
      THREE.MathUtils.lerp(CAMERA_BALANCE.thirdPersonNear, CAMERA_BALANCE.firstPersonNear, easedViewBlend),
    );

    // Hide player body/head in 1P via layer 1 while keeping moonlight shadow on the ground!
    this.setPlayerFirstPersonVisibility(inFirstPerson);
    const shouldCastShadow = inFirstPerson ? true : !lightActive;
    if (shouldCastShadow !== this.playerCastsShadow) {
      this.playerCastsShadow = shouldCastShadow;
      setCharacterRigCastShadow(this.playerRig, shouldCastShadow);
    }

    // In 3P, smoothly fade cat if obstacle avoidance pushes camera very close; in 1P keep materials crisp
    if (inFirstPerson) {
      this.setPlayerNearFade(1.0);
    } else {
      const camToCatDist = this.cameraCurrentPos.distanceTo(this._camPivot);
      const fadeOpacity =
        camToCatDist < 1.35
          ? THREE.MathUtils.clamp((camToCatDist - 0.45) / (1.35 - 0.45), 0.18, 1.0)
          : 1.0;
      this.setPlayerNearFade(fadeOpacity);
    }

    // Apply brief damage shake and subtle stride bob (respects option & prefers-reduced-motion)
    let offsetX = 0;
    let offsetY = 0;
    const allowMotion = this.cameraShakeEnabled && !this.reducedMotion;
    if (this.damageShakeTimer > 0) {
      this.damageShakeTimer = Math.max(0, this.damageShakeTimer - dt);
      if (allowMotion) {
        const strength = (this.damageShakeTimer / 0.36) * (inFirstPerson ? 0.075 : 0.13);
        offsetX += Math.sin(this.elapsed * 58) * strength;
        offsetY += Math.cos(this.elapsed * 67) * strength * 0.85;
      }
    }
    if (allowMotion && isMoving) {
      if (inFirstPerson) {
        const fpBobAmp = isSprinting
          ? 0.028
          : this.postura === 'acostado'
            ? 0.008
            : this.postura === 'agachado'
              ? 0.012
              : 0.016;
        offsetY += Math.sin(this.playerAnimPhase * 2.0) * fpBobAmp * moveMag;
        offsetX += Math.cos(this.playerAnimPhase) * fpBobAmp * 0.45 * moveMag;
      } else if (isSprinting) {
        offsetY += Math.sin(this.playerAnimPhase * 2.0) * 0.032;
        offsetX += Math.cos(this.playerAnimPhase) * 0.016;
      }
    }

    this.camera.position.set(
      this._camBlendedPos.x + offsetX,
      this._camBlendedPos.y + offsetY,
      this._camBlendedPos.z,
    );
    this.camera.lookAt(
      this._camBlendedLook.x + offsetX * 0.35,
      this._camBlendedLook.y + offsetY * 0.35,
      this._camBlendedLook.z,
    );
    this.camera.updateMatrixWorld(true);

    // Hide house/cave roofs or 2nd floor ONLY when actually obstructing the 3P camera view
    if (isOtherSide) {
      this._playerHeadWorld.set(
        this.playerPos.x,
        this.playerPos.y + Math.max(0.28, postureHeight * 0.8),
        this.playerPos.z,
      );
      this.level2OtherSide!.updateCameraOcclusion(
        this.camera.position,
        this._playerHeadWorld,
        inFirstPerson,
      );
    }

    // 6. First-person cat paw + flashlight / bat viewmodel (hidden in wardrobe slats when light is off)
    const showFpHand = this.viewBlend > 0.45 && (!forcedWardrobeFp || lightActive);
    this.fpHandRig.root.visible = showFpHand;
    if (showFpHand) {
      this.fpHandRig.root.position.copy(this.camera.position);
      this.fpHandRig.root.quaternion.copy(this.camera.quaternion);

      const fpEnterT = easeOutCubic(THREE.MathUtils.clamp((this.viewBlend - 0.45) / 0.55, 0, 1));
      const enterDropY = (1 - fpEnterT) * -0.18;

      const swayScale = this.reducedMotion ? 0 : 1;
      const breathY = Math.sin(this.elapsed * 2.1) * 0.0045 * swayScale;
      const breathX = Math.cos(this.elapsed * 1.35) * 0.0025 * swayScale;
      const walkBobAmp = isMoving
        ? (isSprinting ? 0.016 : this.postura === 'acostado' ? 0.006 : 0.01) * moveMag * swayScale
        : 0;
      const swayX = breathX + Math.cos(this.playerAnimPhase) * walkBobAmp;
      const swayY = breathY + Math.abs(Math.sin(this.playerAnimPhase)) * walkBobAmp * 0.85;

      const showingBatInFp =
        canUseBat &&
        (this.batSwingTimer > 0 || !this.flashlightOn);

      this.fpHandRig.pawPivot.visible = !showingBatInFp;
      this.fpHandRig.batPivot.visible = showingBatInFp;

      // Subtle raise & center pull when focusing flashlight in 1P
      const focusPull = this.flashlightFocused ? 1 : 0;
      this.fpHandRig.pawPivot.position.set(
        0.24 - focusPull * 0.035 + swayX,
        -0.21 + focusPull * 0.02 + swayY + enterDropY,
        -0.36 - focusPull * 0.03,
      );
      this.fpHandRig.pawPivot.rotation.set(
        focusPull * 0.04 + swayY * 1.4,
        -focusPull * 0.06 - swayX * 1.1,
        swayX * 1.8,
      );

      // Bat viewmodel idle + decisive diagonal swing animation
      const swingArc = this.batSwingTimer > 0 ? Math.sin(batSwingProgress * Math.PI) : 0;
      this.fpHandRig.batPivot.position.set(
        0.26 - swingArc * 0.28 + swayX,
        -0.26 + swingArc * 0.09 + swayY + enterDropY,
        -0.42 - swingArc * 0.14,
      );
      this.fpHandRig.batPivot.rotation.set(
        -0.32 - swingArc * 1.18 + swayY * 1.2,
        0.24 + swingArc * 1.25 - swayX * 1.1,
        0.34 + swingArc * 0.78 + swayX * 1.4,
      );

      if (this.fpHandRig.flashlightLensMat) {
        this.fpHandRig.flashlightLensMat.emissiveIntensity = this.flashlightOn
          ? this.flashlightFocused
            ? 3.2
            : 1.7
          : 0.05;
      }

      this.fpHandRig.root.updateMatrixWorld(true);
    }

    // 7. Update Flashlight SpotLight & volumetric beam cone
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
    const mapLightScale = this.holdingMap ? 0.25 : 1.0;
    this.flashlight.intensity = flIntensity * lowBatFlicker * mapLightScale;
    this.flashlight.angle = flAngle;
    this.flashlight.distance = flDist;
    this.flashlight.color.setHex(this.flashlightFocused ? 0xf0f9ff : 0xdbeafe);

    if (inFirstPerson && this.fpHandRig.flashlightTip) {
      // First person: light originates at the FP cat paw's flashlight tip and aims at exact screen center
      this.fpHandRig.flashlightTip.getWorldPosition(this._lightOrigin);
      this._fpScreenTarget.copy(this.camera.position).addScaledVector(this._fpForward, 14);
      this._lightDir.subVectors(this._fpScreenTarget, this._lightOrigin).normalize();
    } else {
      // Third person: light originates at the cat rig's flashlightTip along its real limb/body orientation
      this.playerRig.root.updateMatrixWorld(true);
      if (this.playerRig.flashlightTip) {
        this.playerRig.flashlightTip.getWorldPosition(this._lightOrigin);
      } else {
        this._lightOrigin.set(
          this.playerPos.x + Math.sin(this.playerYaw) * 0.35,
          this.playerPos.y + catH * 0.65 - postureDrop * 0.6,
          this.playerPos.z + Math.cos(this.playerYaw) * 0.35,
        );
      }

      // Part A.6: In low postures (crouch/prone), compute beam direction from playerYaw + aimTwistYaw
      // instead of body.rotation.y / rightArm.rotation.y (which pitch/twist in four-legged stances).
      const isLowPosture = this.postura !== 'de_pie' || this.crouchWeight + this.proneWeight > 0.05;
      let actualFlashlightYaw: number;
      if (isLowPosture) {
        actualFlashlightYaw = this.playerYaw + this.currentAimTwistYaw;
      } else {
        const bodyDeltaY = this.playerRig.body.rotation.y - this.playerRig.rest.body.rotation.y;
        const armDeltaY = this.playerRig.rightArm.rotation.y - this.playerRig.rest.rightArm.rotation.y;
        actualFlashlightYaw = this.playerYaw + bodyDeltaY + armDeltaY;
      }
      this._lightDir
        .set(
          Math.sin(actualFlashlightYaw),
          this.holdingMap ? -0.78 : -Math.sin(this.currentAimPitch) * 0.42 - 0.04,
          Math.cos(actualFlashlightYaw),
        )
        .normalize();
    }

    if (this.holdingMap && inFirstPerson) {
      this._lightDir.y = -0.78;
      this._lightDir.normalize();
    }
    this.flashlight.position.copy(this._lightOrigin);
    this.flashlightTarget.position.copy(this._lightOrigin).addScaledVector(this._lightDir, 12);

    this.flashlightBeamCone.visible = this.flashlightOn && !this.holdingMap && flIntensity > 1;
    if (this.flashlightBeamCone.visible) {
      this.flashlightBeamCone.position.copy(this._lightOrigin);
      this.flashlightBeamCone.lookAt(this.flashlightTarget.position);
      const coneScale = inFirstPerson
        ? this.flashlightFocused
          ? 0.46
          : 0.72
        : this.flashlightFocused
          ? 0.65
          : 1.05;
      this.flashlightBeamCone.scale.set(coneScale, coneScale, this.flashlightFocused ? 1.35 : 0.95);
      const baseOpacity = inFirstPerson
        ? this.flashlightFocused
          ? 0.165
          : 0.08
        : this.flashlightFocused
          ? 0.24
          : 0.115;
      setBeamMaterialOpacity(this.flashlightBeamCone.material, baseOpacity * lowBatFlicker);
    }
    if (this.playerRig.flashlightLensMat) {
      this.playerRig.flashlightLensMat.emissiveIntensity = this.flashlightOn
        ? this.flashlightFocused
          ? 4.0
          : 2.0
        : 0.05;
    }

    // Keep directional moonlight shadow frustum centered near player
    this.moonLight.position.set(this.playerPos.x + 14, this.playerPos.y + 24, this.playerPos.z + 10);
    this.moonLight.target.position.copy(this.playerPos);

    // 8. Pickups collection (legacy Level 2 only)
    if (!isOtherSide && !isTown) {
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
            if (this.playerRig.batMesh) {
              this.playerRig.batMesh.visible = this.postura === 'de_pie';
            }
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
          this.audio.playCatMeow(this.selectedCatId, 'relief');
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
    }

    // 10. Manual Ally Distraction trigger
    if (input.distractPressed && !isOtherSide && !isTown) {
      const res = this.ally.triggerDistraction(
        this.playerPos,
        this.cameraYaw,
        activeEnemies,
        activeWorld,
      );
      if (res.success && res.cue) {
        this.audio.playWalkieCue();
        this.audio.playCatMeow(this.allyCatId, 'warn');
        this.showSubtitle(res.cue, 3.8);
      }
    }

    // 11. Update Enemies & Flashlight Cone Checks (normal beam reveals phantom; focused beam stuns)
    const perception: PlayerPerceptionInput = {
      playerPos: this.playerPos,
      flashlightOn: lightActive,
      flashlightFocused: this.flashlightFocused,
      isMoving,
      isSprinting,
      postura: this.postura,
    };

    let minEnemyDist = 999;
    let finalEnemyActive = false;
    let anyEnemyChasing = false;
    const stunConeCos = Math.cos(FLASHLIGHT_BALANCE.stunHalfAngleRad);
    const revealConeCos = Math.cos(PHANTOM_BALANCE.flashlightRevealHalfAngleRad);

    for (const enemy of activeEnemies) {
      let inFocusedBeam = false;
      let isIlluminatedByLight = false;
      const ePos = enemy.getPosition();

      if (lightActive && enemy.state !== 'defeated') {
        this._toEnemy.subVectors(ePos, this._lightOrigin);
        this._toEnemy.y += enemy.rig.height * 0.52;
        const dist = this._toEnemy.length();
        if (dist > 0.2 && dist < PHANTOM_BALANCE.flashlightRevealRange) {
          this._toEnemy.divideScalar(dist);
          const dot = this._toEnemy.dot(this._lightDir);
          if (dot > revealConeCos) {
            const clearLos = activeWorld.hasLineOfSight(
              this._lightOrigin.x,
              this._lightOrigin.y,
              this._lightOrigin.z,
              ePos.x,
              ePos.y + enemy.rig.height * 0.55,
              ePos.z,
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
        activeWorld,
      );
      if (res.distanceToPlayer < minEnemyDist) {
        minEnemyDist = res.distanceToPlayer;
      }
      if (enemy.state === 'chase' || enemy.state === 'attack') {
        anyEnemyChasing = true;
      }
      if (
        enemy.id === 'stalker_3' &&
        (enemy.state === 'alert' || enemy.state === 'chase' || enemy.state === 'attack')
      ) {
        finalEnemyActive = true;
      }

      const soundPos = { x: ePos.x, y: ePos.y + enemy.rig.height * 0.5, z: ePos.z };
      if (res.justAlerted) {
        this.audio.playEnemyAlert(enemy.archetype, soundPos);
      }
      if (res.justStunned) {
        this.enemiesStunnedCount += 1;
        this.audio.playMonsterStun(soundPos);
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

      // Periodic spatial locomotion & phantom whisper cues
      if (enemy.state !== 'defeated' && enemy.state !== 'stunned') {
        const prevTimer = this.enemyAudioTimers.get(enemy.id) ?? 0.6;
        const nextTimer = prevTimer - dt;
        if (nextTimer <= 0) {
          if (enemy.archetype === 'phantom' && res.distanceToPlayer < 19.5) {
            const prox = THREE.MathUtils.clamp(1 - res.distanceToPlayer / 19.5, 0.1, 1);
            this.audio.playPhantomWhisper(soundPos, prox);
            this.enemyAudioTimers.set(enemy.id, 1.9 + Math.random() * 1.3);
          } else if (enemy.archetype === 'fast_weak' && res.distanceToPlayer < 18.0) {
            const chasing = enemy.state === 'chase' || enemy.state === 'attack';
            this.audio.playEnemyStep('fast_weak', soundPos, chasing);
            this.enemyAudioTimers.set(enemy.id, chasing ? 0.34 : 0.72);
          } else if (enemy.archetype === 'slow_heavy' && res.distanceToPlayer < 21.0) {
            const chasing = enemy.state === 'chase' || enemy.state === 'attack';
            this.audio.playEnemyStep('slow_heavy', soundPos, chasing);
            this.enemyAudioTimers.set(enemy.id, chasing ? 0.62 : 1.05);
          } else {
            this.enemyAudioTimers.set(enemy.id, 0.8);
          }
        } else {
          this.enemyAudioTimers.set(enemy.id, nextTimer);
        }
      }

      if (res.didAttackPlayer) {
        this.health = Math.max(0, this.health - res.damage);
        this.damageFlash = 1.0;
        this.damageShakeTimer = 0.36;
        this.audio.playPlayerHit();
        this.audio.playCatMeow(this.selectedCatId, 'hurt');
        if (this.health <= 0) {
          this.screen = 'gameover';
          this.clearInputs();
          this.audio.setSilence(false);
          this.audio.playGameOver();
          this.audio.setMode('paused');
          this.exitPointerLockSafely();
          this.emitHud();
          return;
        }
      }
    }

    // 12. Scripted horror pacing moments (legacy Level 2 only)
    const activeScene = isTown ? null : isOtherSide ? this.level2OtherSide! : this.level2Scene;
    const pacing = activeScene
      ? activeScene.updatePacingEvents(
          dt,
          this.playerPos.z,
          this.audio,
          finalEnemyActive,
          this.allyName,
        )
      : { cue: null };
    if (pacing.cue) {
      this.showSubtitle(pacing.cue, 4.8);
    }

    // 13. Update Ally AI (single-player) OR Remote Players + 15 Hz sync (multiplayer)
    const portalPosition = this.getActivePortalPosition();
    const portalDistance = this.playerPos.distanceTo(portalPosition);
    if (this.isMultiplayer) {
      this.ally.rig.root.visible = false;
      this.updateMultiplayerLive(dt, this.mpLastMoveMag, this.mpLastSprinting);
    } else {
      const allyOut = this.ally.update(
        dt,
        this.playerPos,
        this.cameraYaw,
        activeEnemies,
        activeWorld,
        this.hasBat,
        this.battery,
        portalDistance,
        this.health,
        this.postura,
        this.lowCeilingSquish,
        isOtherSide ? this._allyAvoidBoxes : undefined,
        this.camera.position,
      );
      if (allyOut.triggeredDistraction) {
        this.audio.playWalkieCue();
        this.audio.playCatMeow(this.allyCatId, 'warn');
      }
      if (allyOut.hintCue && !pacing.cue) {
        this.audio.playWalkieCue();
        if (allyOut.hintCue.tone === 'warning') {
          this.audio.playCatMeow(this.allyCatId, 'warn');
        }
        this.showSubtitle(allyOut.hintCue, 4.6);
      }
    }

    // 14. Check Portal Goal Completion (legacy Level 2 completes prototype; test map notifies)
    if (!isOtherSide && !isTown && portalDistance < 3.1) {
      this.screen = 'prototype_complete';
      this.clearInputs();
      this.audio.setSilence(false);
      this.audio.playPortalVictory();
      this.audio.setMode('title');
      this.exitPointerLockSafely();
      this.emitHud();
      return;
    }
    if (isOtherSide && portalDistance < 3.4 && !this.notifiedOtherSidePortal) {
      this.notifiedOtherSidePortal = true;
      this.audio.playCheckpoint();
      this.showSubtitle(
        {
          speaker: 'El Otro Lado · Portal',
          text: 'Llegaste al portal en las ruinas. Recorrido de exploración verificado.',
          tone: 'system',
        },
        5.0,
      );
    }

    // 15. Atmosphere (Valdeluna night lighting/LOD OR Level 2 forest atmosphere), Danger Audio & Subtitle Decay
    if (isLab) {
      this.actualizarLab(dt);
    } else if (isTown) {
      this.townStage!.update(dt, this.elapsed, this.playerPos, this.reducedMotion);
      this.sceneBgColor.setHex(0x0a1426);
      this.townFog.color.setHex(0x0a1426);

      // Update local carried fuse visibility (hidden in 1P)
      if (this.localCarriedFuseNode && this.townEstado) {
        const myId = this.mpClient?.getState().playerId ?? null;
        const carrying = Boolean(myId && (this.townEstado.llevan[myId] ?? 0) > 0);
        this.localCarriedFuseNode.visible = carrying && this.settings.cameraView !== 'first_person';
      }

      // 3D spatial mission audio: nearest loose fuse hum (<= 9 m) & north gate motor while advancing
      let nearestFusePos: { x: number; y: number; z: number } | null = null;
      let nearestFuseDist = Infinity;
      const sueltos = this.townEstado?.sueltos;
      if (sueltos && sueltos.length > 0) {
        for (let i = 0; i < sueltos.length; i++) {
          const f = sueltos[i];
          const d = Math.hypot(
            f.x - this.playerPos.x,
            f.y - this.playerPos.y,
            f.z - this.playerPos.z,
          );
          if (d < nearestFuseDist) {
            nearestFuseDist = d;
            nearestFusePos = { x: f.x, y: f.y, z: f.z };
          }
        }
      }
      const gateMoving = Boolean(
        this.townStage!.isPortonMoving() ||
          (this.townEstado?.luz && this.townEstado.porton > 0 && this.townEstado.porton < 1),
      );
      this.audio.updateTownMissionAudio(
        true,
        nearestFusePos,
        nearestFuseDist,
        gateMoving,
        this.townStage!.getPortonWorldPos(),
      );

      // Refresh rescuer TownMap overlay smoothly while open without pausing gameplay
      if (this.townMapOpen) {
        this.townMapHudSyncAccum += dt;
        if (this.townMapHudSyncAccum >= 0.08) {
          this.townMapHudSyncAccum = 0;
          this.emitHud();
        }
      }
    } else if (activeScene) {
      this._enemyTrailScratch.length = 0;
      for (let i = 0; i < activeEnemies.length; i++) {
        const e = activeEnemies[i];
        const pos = e.getPosition();
        const active = e.state !== 'defeated';
        const movingFast = e.state === 'chase' || e.state === 'attack' || e.state === 'distracted';
        this._enemyTrailScratch.push({
          archetype: e.archetype,
          x: pos.x,
          y: pos.y,
          z: pos.z,
          active,
          movingFast,
        });
      }
      activeScene.updateAtmosphere(
        dt,
        this.elapsed,
        this.playerPos,
        this._enemyTrailScratch,
        this.reducedMotion,
        () =>
          this.audio.playDistantThunder({
            x: this.playerPos.x + 24,
            y: 18,
            z: this.playerPos.z - 42,
          }),
      );
      if (this.isMultiplayer && activeScene === this.level2OtherSide) {
        this.level2OtherSide.updateTornMap(
          dt,
          this.elapsed,
          this.playerPos,
          this.audio,
          this.reducedMotion,
        );
      }

      // Apply subtle distant crimson sky/fog pulse during red lightning flashes
      const lFlash = activeScene.getLightningFlash();
      const mood = LEVEL_BLUEPRINTS[this.levelId].environmentMood;
      this._forestBaseSky.setHex(mood.skyColor);
      this._forestBaseFog.setHex(mood.fogColor);
      if (lFlash > 0.004) {
        this.sceneBgColor.copy(this._forestBaseSky).lerp(this._lightningRedSky, lFlash * 0.55);
        this.sceneFog.color.copy(this._forestBaseFog).lerp(this._lightningRedFog, lFlash * 0.45);
      } else {
        this.sceneBgColor.copy(this._forestBaseSky);
        this.sceneFog.color.copy(this._forestBaseFog);
      }
    }

    this.dangerLevel = THREE.MathUtils.clamp(1 - (minEnemyDist - 3) / 16, 0, 1);
    this.audio.updateAmbience(dt, this.dangerLevel, anyEnemyChasing);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);

    if (this.subtitleTimer > 0) {
      this.subtitleTimer -= dt;
      if (this.subtitleTimer <= 0) {
        this.subtitle = null;
      }
    }
  }

  private syncMonstersFromSnapshot(monsters: MonsterSnapshot[], serverTime: number): void {
    const maxMonsters = getQualityPreset(this.activeQuality, this.isTouchDevice).maxMonsters;
    if (monsters.length > maxMonsters) {
      const px = this.playerPos.x;
      const pz = this.playerPos.z;
      const nearest = this._monsterNearestBuf;
      const dists = this._monsterDistBuf;
      nearest.length = 0;
      dists.length = 0;
      for (let i = 0; i < monsters.length; i++) {
        const m = monsters[i];
        const dx = m.x - px;
        const dz = m.z - pz;
        const d2 = dx * dx + dz * dz;
        if (nearest.length < maxMonsters) {
          let idx = nearest.length;
          nearest.push(m);
          dists.push(d2);
          while (idx > 0 && d2 < dists[idx - 1]) {
            dists[idx] = dists[idx - 1];
            nearest[idx] = nearest[idx - 1];
            idx--;
          }
          dists[idx] = d2;
          nearest[idx] = m;
        } else if (d2 < dists[maxMonsters - 1]) {
          let idx = maxMonsters - 1;
          while (idx > 0 && d2 < dists[idx - 1]) {
            dists[idx] = dists[idx - 1];
            nearest[idx] = nearest[idx - 1];
            idx--;
          }
          dists[idx] = d2;
          nearest[idx] = m;
        }
      }
      this.monsterView.syncFromSnapshot(nearest, serverTime);
      return;
    }
    this.monsterView.syncFromSnapshot(monsters, serverTime);
  }

  private updateMultiplayerLive(dt: number, moveMag: number, isSprinting: boolean): void {
    if (!this.mpClient || (!this.level2OtherSide?.isLoaded && !this.townStage?.isLoaded && !this.labStage?.isLoaded)) return;

    const estServerTime = this.mpClient.getEstimatedServerTime();
    this.remotePlayers.update(
      dt,
      this.elapsed,
      estServerTime,
      this.camera.position,
      this.getActiveWorld(),
      this.audio,
    );
    this.syncHeldWalkieVisuals(dt);
    this.monsterView.update(dt, estServerTime, this.camera.position, this.audio);

    // 1.5s fade-to-black transition after multiplayer respawn
    if (this.mpRespawnFadeTimer > 0) {
      this.mpRespawnFadeTimer = Math.max(0, this.mpRespawnFadeTimer - dt);
      if (this.mpRespawnFadeTimer > 1.05) {
        this.cinematicFade = 1;
      } else {
        this.cinematicFade = smoothstep(0, 1.05, this.mpRespawnFadeTimer);
      }
    }

    // Scheduled floorboard creaks inside the darkened house after key pickup (forest only)
    if (!this.zonaNueva() && this.level2OtherSide?.isLoaded && this.mpBlackoutCreakDelays.length > 0) {
      for (let i = this.mpBlackoutCreakDelays.length - 1; i >= 0; i--) {
        this.mpBlackoutCreakDelays[i] -= dt;
        if (this.mpBlackoutCreakDelays[i] <= 0) {
          this.mpBlackoutCreakDelays.splice(i, 1);
          const housePos = this.level2OtherSide.getObjectWorldPos('casa');
          const creakPos = housePos
            ? {
                x: housePos.x + (Math.random() - 0.5) * 6,
                y: housePos.y + 0.5,
                z: housePos.z + (Math.random() - 0.5) * 6,
              }
            : undefined;
          this.audio.playFloorCreak(creakPos);
        }
      }
    }

    // Send local state at 15 Hz (never burst while tab is hidden or before zona_lista in town)
    const canSendTownState =
      !this.zonaNueva() || (this.townReadySent && !this.townTransitioning && !this.townWaitingOthers);
    if (!document.hidden && canSendTownState) {
      this.mpSendAccum += dt;
      const sendInterval = 1 / SNAPSHOT_HZ;
      if (this.mpSendAccum >= sendInterval) {
        this.mpSendAccum = this.mpSendAccum % sendInterval;
        this.mpClient.sendPlayerState({
          x: this.playerPos.x,
          y: this.playerPos.y + this.jumpY,
          z: this.playerPos.z,
          yaw: this.playerYaw,
          pitch: this.currentAimPitch,
          postura: this.postura,
          cameraView: this.settings.cameraView,
          flashlightOn: this.flashlightOn && this.battery > 0.5,
          flashlightFocused: this.flashlightFocused,
          animPhase: this.playerAnimPhase,
          moveMag,
          isSprinting,
          aplastado: this.lowCeilingSquish,
          oculto: this.oculto,
          holdingMap: this.zonaNueva() ? false : this.holdingMap,
          ...this.hazParaServidor(),
        });
      }
    }
  }

  /** Con un arma en uso manda hacia donde mira la camara; si no, el haz de la linterna. */
  private hazParaServidor(): { usaArma: boolean; beamOrigin: [number, number, number]; beamDir: [number, number, number] } {
    if (this.usandoArma) {
      const d = this.camera.getWorldDirection(this._armaDir);
      return { usaArma: true, beamOrigin: [this.playerPos.x, this.playerPos.y + 1, this.playerPos.z], beamDir: [d.x, d.y, d.z] };
    }
    return {
      usaArma: false,
      beamOrigin: [this._lightOrigin.x, this._lightOrigin.y, this._lightOrigin.z],
      beamDir: [this._lightDir.x, this._lightDir.y, this._lightDir.z],
    };
  }

  /** Lo que se puede recoger o llenar desde aqui. */
  private objetivoArma(): { texto: string; accion: AccionArma } | null {
    const cerca = (p: { x: number; y: number; z: number }): number =>
      Math.abs(p.y - this.playerPos.y) < 1.6 ? Math.hypot(p.x - this.playerPos.x, p.z - this.playerPos.z) : Infinity;
    const mia = this.armas.mia;
    if (mia && mia.carga < 90 && (this.isInTown() ? HIDRANTES : LAVAMANOS).some((p) => cerca(p) < 1.95)) {
      return { texto: 'Llenar la pistola de agua', accion: { accion: 'recargar' } };
    }
    if (mia) return null;
    let mejor: ArmasEstado['sueltas'][number] | null = null;
    let menor = 1.95;
    for (const a of this.armas.sueltas) {
      const d = cerca(a);
      if (d < menor) { menor = d; mejor = a; }
    }
    if (!mejor) return null;
    return { texto: `Tomar la ${ARMAS[mejor.tipo].nombre}`, accion: { accion: 'tomar', id: mejor.id } };
  }

  public setVirtualArma(si: boolean): void {
    this.armaTocada = si;
  }

  /** Dibuja las armas del piso, las de cada gato y sus efectos. */
  private actualizarArmas(dt: number): void {
    const activa = !this.regreso && this.isMultiplayer && (this.isInTown() || this.isInLab()) && !this.townTransitioning;
    if (!activa) {
      this.usandoArma = false;
      if (this.armasVista) { this.armasVista.dispose(); this.armasVista = null; }
      return;
    }
    if (!this.armasVista) { this.armasVista = new ArmasVista(); this.scene.add(this.armasVista.grupo); }
    const v = this.armasVista;
    v.ponerSueltas(this.armas.sueltas);
    const capturado = this.mpClient?.getState().myRole === 'capturado';
    const poner = (id: string, tipo: ArmasEstado['sueltas'][number]['tipo'], usando: boolean, x: number, y: number, z: number, yaw: number, pitch: number, primera = false): void => {
      const s = Math.sin(yaw), c = Math.cos(yaw);
      this._armaDir.set(s * Math.cos(pitch), Math.sin(pitch), c * Math.cos(pitch));
      if (primera) this._armaMano.copy(this.camera.position).addScaledVector(this._armaDir, 1.0).add(this._toInteractTarget.set(-c * 0.42, -0.42, s * 0.42));
      else this._armaMano.set(x + s * 0.3 - c * 0.52, y + (this.postura === 'agachado' && id === this.mpClient?.getState().playerId ? 0.55 : 0.92), z + c * 0.3 + s * 0.52);
      v.portar(id, tipo, usando, this._armaMano, this._armaDir);
      if (usando && this.elapsed >= this.sigSoplo) {
        this.sigSoplo = this.elapsed + 0.16;
        this.audio.playChorro(id === this.mpClient?.getState().playerId ? undefined : { x, y: y + 1, z });
      }
    };
    const mia = this.armas.mia;
    if (mia && !capturado && this.playerRig.root.visible) {
      const d = this.camera.getWorldDirection(this._toEnemy);
      const primera = this.viewBlend > 0.52;
      const mira = primera || this.usandoArma;
      poner(this.mpClient?.getState().playerId ?? 'yo', mia.tipo, this.usandoArma && this.screen === 'playing', this.playerPos.x, this.playerPos.y + this.jumpY, this.playerPos.z, mira ? Math.atan2(d.x, d.z) : this.playerYaw, mira ? Math.asin(THREE.MathUtils.clamp(d.y, -0.9, 0.9)) : 0, primera);
    }
    this.remotePlayers.conArmas((id, tipo, usando, pos, yaw, pitch) => poner(id, tipo, usando, pos.x, pos.y, pos.z, yaw, -pitch * 0.5));
    v.update(dt, this.elapsed, this.reducedMotion);
    if (this.acecho && this.elapsed > this.acecho.hasta) { this.acecho = null; this.emitHud(); }
  }

  /** Lo que dice la nota. Cada rol lee lo suyo: el capturado tiene las respuestas y los demas, las manos. */
  private textoObjetivo(st: ReturnType<MultiplayerClient['getState']> | null): string {
    const cap = st?.myRole === 'capturado', p = st?.puzzleState ?? null;
    if (this.prologoActive) return cap ? capturadoPrologo(st?.prologoState) : (st?.prologoState?.objetivo ?? 'Se oye una voz en la casa. Busca la tele');
    if (this.labActive) return !this.labEstado ? 'Entren al laboratorio' : cap ? capturadoLab(this.labEstado) : this.labEstado.objetivo;
    if (this.townActive || st?.puebloState) { const e = this.townEstado ?? st?.puebloState; return cap ? capturadoPueblo(e) : (e?.objetivo ?? 'Explora Valdeluna'); }
    return cap ? capturadoBosque(p) : notaBosque(p, this.playerPos.x, this.playerPos.z, Math.hypot(this.playerPos.x - PORTAL.x, this.playerPos.z - PORTAL.z));
  }

  /** Grupo trabado: suena algo del lado correcto, o llega la nota del gato que paso antes. */
  private pista: { texto: string; con: string; hasta: number } | null = null;
  private recibirPista(p: { nivel: 1 | 2; texto: string; sonido?: SonidoPista; x?: number; y?: number; z?: number }): void {
    if (p.nivel === 2) {
      this.pista = { texto: p.texto, con: this.textoObjetivo(this.mpClient?.getState() ?? null), hasta: this.elapsed + 75 };
      this.audio.playPickup();
      this.emitHud();
      return;
    }
    this.showSubtitle({ speaker: 'Se oye algo', text: p.texto, tone: 'system' }, 6);
    if (p.sonido && p.x !== undefined && p.z !== undefined) {
      // Se acerca el sonido al jugador sin cambiar de donde viene: de lejos no se alcanzaria a oir
      const dx = p.x - this.playerPos.x, dz = p.z - this.playerPos.z, d = Math.hypot(dx, dz), k = d > 9 ? 9 / d : 1;
      const pos = { x: this.playerPos.x + dx * k, y: d > 9 ? this.playerPos.y + 1 : (p.y ?? this.playerPos.y), z: this.playerPos.z + dz * k };
      this.audio.playPista(p.sonido, pos);
    }
    this.emitHud();
  }

  private emitHud(): void {
    const bp = LEVEL_BLUEPRINTS[this.levelId];
    const isOtherSide = this.isInOtherSide();
    const isLab = this.labActive;
    const isTown = this.townActive;
    const totalBatteries = isOtherSide || isTown || isLab
      ? 0
      : this.level2Scene.pickups.filter((p) => p.data.kind === 'battery').length;
    const portalDistance = Math.round(
      this.playerPos.distanceTo(this.getActivePortalPosition()),
    );

    const mpState = this.isMultiplayer && this.mpClient ? this.mpClient.getState() : null;
    const objectiveText = mpState
      ? this.textoObjetivo(mpState)
      : isLab
        ? (this.labEstado?.objetivo ?? 'Entren al laboratorio')
        : isTown
          ? (this.townEstado?.objetivo ?? 'Explora Valdeluna')
          : this.levelId === 'level1_pool'
            ? 'Intro cinematográfica: La Piscina'
            : isOtherSide
              ? portalDistance < 12
                ? 'Llegaste a las ruinas del portal en El Otro Lado'
                : 'Explora la piscina, la casa y el bosque hacia el portal'
              : portalDistance < 20
                ? 'Cruza la grieta azul para escapar del bosque'
                : 'Alcanza el portal azul al final del Bosque Invertido';
    // La pista se guarda sola cuando avanzan o pasa el tiempo
    if (this.pista && (this.elapsed > this.pista.hasta || !mpState || (this.pista.con !== objectiveText && this.elapsed > this.pista.hasta - 55))) this.pista = null;

    this.onHudUpdate({
      screen: this.screen,
      levelId: this.levelId,
      levelTitle: isLab ? 'Laboratorio Meridiano' : isTown ? 'Valdeluna' : bp.title,
      objectiveText,
      pista: this.pista?.texto ?? null,
      playerCatId: this.selectedCatId,
      playerName: this.playerName,
      allyCatId: this.allyCatId,
      allyName: this.allyName,
      health: Math.ceil(this.health),
      maxHealth: this.maxHealth,
      stamina: Math.round(this.stamina),
      maxStamina: this.maxStamina,
      exhausted: this.exhausted,
      postura: this.postura,
      cameraView: this.settings.cameraView,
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
      cinematicFade: this.cinematicFade,
      isTouchDevice: this.isTouchDevice,
      muted: this.audio.isMuted(),
      postProcessActive: Boolean(this.postProcess?.isEnabled()),
      settings: { ...this.settings },
      reducedMotion: this.reducedMotion,
      mapLoadingProgress: this.mapLoadingProgress,
      mapLoadingLabel: this.mapLoadingLabel,
      mapLoadingError: this.mapLoadingError,
      townTransitionTitle: this.townTransitionTitle,
      townTransitionLabel: this.townTransitionLabel,
      townTransitionProgress: this.townTransitionProgress,
      townLoadingError: this.townLoadingError,
      interactPrompt: this.controlRoomActive
        ? this.controlRoomConsoleOpen
          ? null
          : this.controlRoomInteractPrompt
        : this.prologoActive
          ? this.prologoInteractTarget?.label ?? null
          : isOtherSide || isTown || isLab
            ? this.activeInteractPrompt
            : null,
      hidingMode: isOtherSide && !this.controlRoomActive ? this.hidingCameraMode : 'none',
      oculto: this.oculto,
      debugStats:
        this.showDebugStats &&
        (isOtherSide || isTown || isLab || (this.isMultiplayer && (this.prologoActive || this.controlRoomActive)))
          ? {
              visible: true,
              x: this.playerPos.x,
              y: this.playerPos.y,
              z: this.playerPos.z,
              fps: this.liveFps,
              triangles: this.renderer.info.render.triangles,
              calls: this.renderer.info.render.calls,
              geometries: this.renderer.info.memory.geometries,
              textures: this.renderer.info.memory.textures,
              programs: this.renderer.info.programs?.length ?? 0,
            }
          : null,
      multiplayer: (() => {
        if (!this.isMultiplayer || !this.mpClient) return null;
        const st = this.mpClient.getState();
        const room = st.room;
        if (!room) return null;
        const connectedCount = room.players.filter((p) => p.connected).length;
        const me = room.players.find((p) => p.id === st.playerId);
        const ps = st.puzzleState;
        const pieceLabels: Record<PieceId, string> = {
          plato: 'Plato de antena',
          varilla: 'Varilla de antena',
          bobina: 'Bobina de antena',
        };
        const heldPiece =
          ps && st.playerId
            ? (['plato', 'varilla', 'bobina'] as const).find(
                (id) => !ps.pieces[id].placed && ps.pieces[id].holderId === st.playerId,
              )
            : undefined;
        const hasWalkie = Boolean(ps && st.playerId && ps.walkieHolderId === st.playerId);
        const activeHeartBurnProgress = ps
          ? Math.max(
              ps.burnedHearts.includes('corazon_lago') ? 0 : ps.heartBurnProgress.corazon_lago,
              ps.burnedHearts.includes('corazon_cabana') ? 0 : ps.heartBurnProgress.corazon_cabana,
              ps.burnedHearts.includes('corazon_mina') ? 0 : ps.heartBurnProgress.corazon_mina,
            )
          : 0;
        const introState = room.intro ?? null;
        const isIntro = room.phase === 'intro';
        const introSkipVotes = introState?.skipVoterIds.length ?? 0;
        const introSkipEligible = introState?.skipEligibleCount ?? 0;
        const hasVotedSkipIntro = Boolean(
          st.playerId && introState?.skipVoterIds.includes(st.playerId),
        );
        const isPrologo = room.phase === 'prologo';
        const prologoSkip = room.prologoSkip ?? null;
        const prologoSkipVotes = prologoSkip?.skipVoterIds.length ?? 0;
        const prologoSkipEligible = prologoSkip?.skipEligibleCount ?? 0;
        const hasVotedSkipPrologo = Boolean(
          st.playerId && prologoSkip?.skipVoterIds.includes(st.playerId),
        );
        const prologoState = this.prologoEstado ?? st.prologoState ?? null;
        const prologoCapturedHint =
          isPrologo && st.myRole === 'capturado'
            ? prologoState?.corriente === false
              ? 'Se cortó la señal. Ya casi llegan'
              : (prologoState?.pistaCapturado ?? 'Ayuda a tus amigos por el teléfono.')
            : null;
        const activeRescuerCount = room.players.filter(
          (p) =>
            p.role === 'rescatador' &&
            p.connected &&
            !(prologoState?.cruzaron?.includes(p.id) ?? false),
        ).length;
        const prologoValveTurning = isPrologo && st.myRole !== 'capturado' ? this.prologoActiveValve : null;
        const prologoValveProgress =
          prologoValveTurning && prologoState
            ? prologoValveTurning === 'a'
              ? prologoState.a
              : prologoState.b
            : 0;
        const otherValveTurning =
          prologoValveTurning === 'a'
            ? Boolean(prologoState?.girandoB)
            : prologoValveTurning === 'b'
              ? Boolean(prologoState?.girandoA)
              : false;
        const otherValveDone =
          prologoValveTurning === 'a'
            ? (prologoState?.b ?? 0) >= 1
            : prologoValveTurning === 'b'
              ? (prologoState?.a ?? 0) >= 1
              : false;
        const prologoValveNeedPartner = Boolean(
          prologoValveTurning && activeRescuerCount >= 2 && !otherValveTurning && !otherValveDone,
        );
        const prologoInteractIsHold = Boolean(
          isPrologo &&
            (this.prologoInteractTarget?.kind === 'valvula_a' ||
              this.prologoInteractTarget?.kind === 'valvula_b'),
        );
        const prologoWaitingOthers = Boolean(
          isPrologo && st.myRole !== 'capturado' && this.prologoCrossed,
        );
        const prologoClosingSec = isPrologo ? (prologoState?.cierre ?? null) : null;
        // El laboratorio tampoco tiene corazones, piezas ni mapa roto: en el HUD va como pueblo, con isLab
        const isPueblo = this.townActive || room.zona !== 'bosque';
        const canUseChat = isPrologo
          ? st.myRole === 'capturado'
            ? Boolean(prologoState?.corriente ?? true)
            : this.prologoNearTv && Boolean(prologoState?.corriente)
          : st.myRole === 'capturado' || hasWalkie || this.mpNearPhonePost;

        return {
          roomCode: room.code,
          remainingSec: this.mpRemainingSec,
          playerCount: room.players.length,
          connectedCount,
          pingMs: st.pingMs,
          connectionStatus: st.status,
          isHost: Boolean(me?.isHost),
          role: st.myRole,
          burnedHearts: ps?.burnedHearts.length ?? 0,
          heartsRequired: ps?.heartsRequired ?? 3,
          carriedPieceLabel: heldPiece ? pieceLabels[heldPiece] : null,
          hasWalkie,
          hasKey: Boolean(ps?.keyCollected),
          nearPhonePost: this.mpNearPhonePost,
          canUseChat,
          radioPowered: Boolean(ps?.radioPowered),
          lakeDrained: Boolean(ps?.lakeDrained),
          clocksSolved: Boolean(ps?.clocksSolved),
          mineSolved: Boolean(ps?.mineSolved),
          mainBarrierDown: Boolean(ps?.mainBarrierDown),
          matchVictory: Boolean(ps?.matchVictory),
          // Tras caer el Guardian ya no hay capturado: camina con los demas
          capturadoSignalLost:
            Boolean(room.capturadoSignalLost) &&
            !(this.labActive && ['reunion', 'palancas', 'ultimo', 'fin'].includes(this.labEstado?.etapa ?? '')),
          activeHeartBurnProgress,
          isIntro,
          introSkipVotes,
          introSkipEligible,
          hasVotedSkipIntro,
          isPrologo,
          prologoSkipVotes,
          prologoSkipEligible,
          hasVotedSkipPrologo,
          prologoCapturedHint,
          prologoValveTurning,
          prologoValveProgress,
          prologoValveNeedPartner,
          prologoInteractIsHold:
            prologoInteractIsHold ||
            (this.labActive && (this.labObjetivo?.modo === 'mantener' || this.labObjetivo?.modo === 'bocina')),
          prologoWaitingOthers,
          prologoClosingSec,
          isPueblo,
          isLab: this.labActive || room.zona === 'laboratorio',
          townWaitingOthers: this.townWaitingOthers,
          capturedIntroBootSec:
            isIntro && this.mpIntroActive ? this.mpIntroCapturedBootSec : null,
          controlRoomActive: this.controlRoomActive,
          controlRoomConsoleOpen: this.controlRoomConsoleOpen,
          controlRoomStation: this.controlRoomStation,
          controlRoomStationLabel: (() => {
            if (!this.controlRoomActive || !this.controlRoomStation || !this.controlRoom) return null;
            if (this.controlRoomStation === 'console') {
              if (isPueblo) {
                return 'Consola de Valdeluna';
              }
              if (isPrologo) {
                return 'Consola central';
              }
              return ps?.radioPowered ? 'Consola central' : 'Tus amigos deben encender la torre de radio';
            }
            if (this.controlRoomStation === 'table') {
              if (isPueblo) {
                return 'Mapa de Valdeluna';
              }
              return hasAnyFragment(st.tornMap)
                ? 'Toca un fragmento encontrado para marcar'
                : 'Tus amigos no han encontrado el mapa';
            }
            if (this.controlRoomStation === 'phone') {
              return 'Teléfono';
            }
            return this.controlRoom.getClockTargetLabel(
              this.controlRoomStation,
              st.capturedSecrets,
              Boolean(ps?.radioPowered),
            );
          })(),
          controlRoomMapHasFragments: hasAnyFragment(st.tornMap),
          controlRoomMapCooldownSec:
            this.controlRoomLastClientMarkMs > 0
              ? Math.max(0, Math.ceil((MAP_MARK_COOLDOWN_MS - (Date.now() - this.controlRoomLastClientMarkMs)) / 1000))
              : 0,
          controlRoomFallback: this.controlRoomFallback,
          controlRoomStaticBurst: this.controlRoomStaticBurst,
          voiceMicActive: this.voiceUi.micActive,
          voiceTransmitting: this.voiceUi.transmitting,
          voiceCanTransmit: this.voiceUi.canTransmit,
          voiceSpeakingLocal: this.voiceUi.speakingLocal,
          voiceSpeakingIds: this.voiceUi.speakingIds,
          voiceMutedIds: this.voiceUi.mutedIds,
          voiceFailedNames: this.voiceUi.failedNames,
          voiceError: this.voiceUi.error,
          voiceNotice: this.voiceUi.notice,
          nivelVoz: this.voiceUi.nivelVoz ?? 0,
          vozCalibrada: Boolean(this.voiceUi.vozCalibrada),
          vozAtraeMonstruos: room.vozAtraeMonstruos,
        };
      })(),
      tornMapPanel: (() => {
        if (!this.isMultiplayer || this.prologoActive || this.zonaNueva() || !this.tornMapOpenZona || !this.mpClient) return null;
        const st = this.mpClient.getState();
        if (st.myRole === 'capturado') return null;
        const caja = st.tornMap?.cajas.find((c) => c.zona === this.tornMapOpenZona);
        if (!caja || caja.abierta) return null;
        return {
          zona: this.tornMapOpenZona,
          caja,
          melodiaFlashIndex: this.tornMapMelodiaFlashIndex,
          melodiaFlashNonce: this.tornMapMelodiaFlashNonce,
          melodiaPlaying: this.tornMapMelodiaPlaying,
          errorNonce: this.tornMapErrorNonce,
        };
      })(),
      tornMapView: (() => {
        if (!this.isMultiplayer || this.prologoActive || this.zonaNueva() || !this.mpClient) return null;
        const st = this.mpClient.getState();
        if (st.myRole === 'capturado' || !st.tornMap || !st.room) return null;
        return {
          open: this.holdingMap,
          hasAnyFragment: hasAnyFragment(st.tornMap),
          tornMap: st.tornMap,
          playerX: this.playerPos.x,
          playerZ: this.playerPos.z,
          difficulty: st.room.difficulty,
        };
      })(),
      arma: this.armas.mia && (isTown || isLab) && this.mpClient?.getState().myRole !== 'capturado' ? { ...this.armas.mia, usando: this.usandoArma } : null,
      acecho: this.acecho && this.elapsed < this.acecho.hasta ? { texto: this.acecho.texto, mio: this.acecho.mio } : null,
      labHud: (() => {
        if (!this.isMultiplayer || !isLab || !this.labEstado || !this.mpClient) return null;
        const st = this.mpClient.getState();
        const atrapado = st.victory?.laboratorio?.atrapado ?? null;
        return {
          estado: this.labEstado,
          rol: st.myRole ?? 'rescatador',
          camara: this.labCamara,
          panel: this.labPanel,
          cabina: this.labCabina ? { zona: this.labCabina.zona, texto: this.labCabina.leer() } : null,
          piso: pisoDe(this.playerPos.y + 0.5),
          aviso: this.labAviso !== null && this.elapsed < this.labAvisoHasta ? this.labAviso : null,
          cruzo: this.yaCruceLab(),
          enCasa: this.regreso?.listo ?? false,
          fin: st.victory
            ? {
                atrapado: atrapado === null ? null : (st.room?.players.find((q) => q.id === atrapado)?.name ?? 'Alguien'),
                elapsedSec: st.victory.elapsedSec,
              }
            : null,
        };
      })(),
      townHud: (() => {
        if (!this.isMultiplayer || !isTown || !this.mpClient) return null;
        const st = this.mpClient.getState();
        const estado = this.townEstado ?? st.puebloState ?? null;
        if (!estado) return null;
        const myId = st.playerId;
        return {
          total: estado.total,
          puestos: estado.puestos,
          llevo: myId ? (estado.llevan[myId] ?? 0) : 0,
          luz: estado.luz,
          porton: estado.porton,
          campana: estado.campana,
          enSalida: estado.enSalida,
          faltan: estado.faltan,
          objetivo: estado.objetivo,
          lugares: estado.lugares ?? [],
        };
      })(),
      townMapView: (() => {
        if (!this.isMultiplayer || !isTown || !this.mpClient) return null;
        const st = this.mpClient.getState();
        if (st.myRole === 'capturado') return null;
        return {
          open: this.townMapOpen,
          playerX: this.playerPos.x,
          playerZ: this.playerPos.z,
          playerYaw: this.playerYaw,
          teammates: this.townMapOpen ? this.remotePlayers.getNearbyTeammates(this.playerPos, 25) : [],
        };
      })(),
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

  private monitorSustainedFps(rawDt: number): void {
    const nowSec = performance.now() / 1000;
    const isLoading = this.mapLoadingProgress !== null || this.isWarmingShaders;
    if (isLoading) {
      this.wasMapLoading = true;
      this.resetAdaptiveFpsCounters();
      return;
    }
    if (this.wasMapLoading) {
      this.wasMapLoading = false;
      this.sceneSettledAtSec = nowSec + ADAPTIVE_RES.sceneSettleSeconds;
      this.resetAdaptiveFpsCounters();
      return;
    }

    if (
      this.isSoftwareGl ||
      !this.settings.qualityAuto ||
      (typeof document !== 'undefined' && document.hidden) ||
      nowSec < this.sceneSettledAtSec ||
      rawDt > 0.5 ||
      (this.screen !== 'title' &&
        this.screen !== 'character_select' &&
        this.screen !== 'cinematic_pool' &&
        this.screen !== 'playing')
    ) {
      return;
    }

    this.fpsSampleTime += rawDt;
    this.fpsSampleFrames += 1;
    if (this.fpsSampleTime < 1.0) return;

    const fps = this.fpsSampleFrames / this.fpsSampleTime;
    const sampleSec = this.fpsSampleTime;
    this.fpsSampleTime = 0;
    this.fpsSampleFrames = 0;

    const lastScaleIdx = RESOLUTION_SCALE_STEPS.length - 1;
    const canChangeScale = nowSec - this.lastScaleChangeAtSec >= ADAPTIVE_RES.changeCooldownSeconds;

    if (this.resScaleIndex < lastScaleIdx) {
      this.tierLowFpsSeconds = 0;
      if (fps < ADAPTIVE_RES.downFpsThreshold) {
        this.lowFpsSeconds += sampleSec;
        this.highFpsSeconds = 0;
        if (canChangeScale && this.lowFpsSeconds >= ADAPTIVE_RES.downHoldSeconds) {
          this.resScaleIndex += 1;
          if (this.lastResActionWasUp) {
            this.resUpscaleBlockedUntilSec = nowSec + ADAPTIVE_RES.upscaleBlockAfterDropSeconds;
          }
          this.lastResActionWasUp = false;
          this.lastScaleChangeAtSec = nowSec;
          this.lowFpsSeconds = 0;
          this.applyResolutionSize();
        }
      } else if (fps > ADAPTIVE_RES.upFpsThreshold) {
        this.lowFpsSeconds = 0;
        this.highFpsSeconds += sampleSec;
        if (
          canChangeScale &&
          this.resScaleIndex > 0 &&
          nowSec >= this.resUpscaleBlockedUntilSec &&
          this.highFpsSeconds >= ADAPTIVE_RES.upHoldSeconds
        ) {
          this.resScaleIndex -= 1;
          this.lastResActionWasUp = true;
          this.lastScaleChangeAtSec = nowSec;
          this.highFpsSeconds = 0;
          this.applyResolutionSize();
        }
      } else {
        this.lowFpsSeconds = 0;
        this.highFpsSeconds = 0;
      }
      return;
    }

    // Already at lowest extra scale (0.76): can upscale if FPS > 50, or drop quality tier for session if < 25 for 4 s
    if (fps > ADAPTIVE_RES.upFpsThreshold) {
      this.lowFpsSeconds = 0;
      this.tierLowFpsSeconds = 0;
      this.highFpsSeconds += sampleSec;
      if (
        canChangeScale &&
        nowSec >= this.resUpscaleBlockedUntilSec &&
        this.highFpsSeconds >= ADAPTIVE_RES.upHoldSeconds
      ) {
        this.resScaleIndex -= 1;
        this.lastResActionWasUp = true;
        this.lastScaleChangeAtSec = nowSec;
        this.highFpsSeconds = 0;
        this.applyResolutionSize();
      }
    } else if (fps < ADAPTIVE_RES.tierDownFpsThreshold && this.activeQuality !== 'low') {
      this.highFpsSeconds = 0;
      this.tierLowFpsSeconds += sampleSec;
      if (canChangeScale && this.tierLowFpsSeconds >= ADAPTIVE_RES.tierDownHoldSeconds) {
        const nextQuality: QualityLevel = this.activeQuality === 'high' ? 'medium' : 'low';
        // Session-only fallback: do NOT persist to player preferences (localStorage)
        this.resScaleIndex = 0;
        this.lastResActionWasUp = false;
        this.lastScaleChangeAtSec = nowSec;
        this.applyQualityTier(nextQuality);
      }
    } else {
      this.highFpsSeconds = 0;
      this.tierLowFpsSeconds = 0;
    }
  }

  private readonly tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastTimestamp) / 1000);
    const dt = Math.min(0.08, rawDt);
    this.lastTimestamp = now;

    this.liveFpsAccum += rawDt;
    this.liveFpsFrames += 1;
    if (this.liveFpsAccum >= 0.25) {
      this.liveFps = Math.round(this.liveFpsFrames / this.liveFpsAccum);
      this.liveFpsAccum = 0;
      this.liveFpsFrames = 0;
    }

    if (!this.isWarmingShaders) {
      this.updateFrame(dt);
      this.actualizarArmas(dt);
      this.audio.updateListener(this.camera);
      if (this.mpClient) {
        const st = this.mpClient.getState();
        const activeWorld: WorldAdapter | null = this.prologoActive
          ? this.prologoPlayerWorld
          : this.isInLab()
            ? this.labStage!.world
          : this.isInTown()
            ? this.townStage!.world
            : this.isInOtherSide() && this.level2OtherSide?.isLoaded
              ? this.level2OtherSide.world
              : null;
        this.voiceChat.update(now, {
          room: st.room,
          myId: st.playerId,
          myRole: st.myRole,
          radioIds: st.voiceRadioIds,
          voiceMode: this.settings.voiceMode,
          pttHeld: this.voicePttKeyHeld || this.voicePttTouchHeld,
          windowFocused: this.windowFocused,
          docHidden: typeof document !== 'undefined' ? document.hidden : false,
          isWakeIntro: Boolean(st.room?.phase === 'intro' && !this.mpIntroIsPoolPhase),
          isPrologoWaiting: Boolean(this.prologoActive && this.prologoCrossed),
          controlRoomFallback: this.controlRoomFallback || (this.labActive && st.myRole === 'capturado'),
          controlRoomStation: this.controlRoomStation,
          listenerPos:
            this.camera.position
              ? {
                  x: this.camera.position.x,
                  y: this.camera.position.y,
                  z: this.camera.position.z,
                }
              : null,
          getRemoteHeadPos: (peerId) => this.remotePlayers.getHeadWorldPosition(peerId),
          isWallBetween: (a, b) =>
            activeWorld ? !activeWorld.hasLineOfSight(a.x, a.y, a.z, b.x, b.y, b.z) : false,
        });
      }
      if (this.labCabina && this.labActive) {
        this.dibujarCabinaLab();
      } else if (this.postProcess?.isEnabled()) {
        this.postProcess.render(
          this.elapsed,
          this.dangerLevel,
          this.reducedMotion,
          this.introDaylightActive && (this.screen === 'cinematic_pool' || this.prologoActive || this.regreso !== null),
        );
      } else {
        this.renderer.render(this.scene, this.camera);
      }
      if (this.pendingWakeMetricLog) {
        this.pendingWakeMetricLog = false;
        this.logGpuMetrics('despertar', 'despertar');
      }
      this.monitorSustainedFps(rawDt);
    }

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
    this.cancelPoolGpuRelease();
    this.cancelMatch5sMetricLog();
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    this.reducedMotionQuery?.removeEventListener?.('change', this.onReducedMotionChange);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('focus', this.onWindowFocus);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('pointerlockerror', this.onPointerLockError);
    this.renderer.domElement.removeEventListener('pointerdown', this.onCanvasPointerDown);
    window.removeEventListener('pointermove', this.onCanvasPointerMove);
    window.removeEventListener('pointerup', this.onCanvasPointerUp);
    window.removeEventListener('pointercancel', this.onCanvasPointerUp);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);

    this.clearTornMapMelodyTimers();
    this.tornMapTexManager.dispose();
    if (this.localHoldingMapNode) {
      this.localHoldingMapNode.traverse((c) => {
        if (c instanceof THREE.Mesh) {
          if (!c.userData?.sharedGeometry) {
            c.geometry?.dispose();
          }
          const mats = Array.isArray(c.material) ? c.material : [c.material];
          for (const m of mats) m?.dispose();
        }
      });
      this.localHoldingMapNode.parent?.remove(this.localHoldingMapNode);
      this.localHoldingMapNode = null;
    }
    if (this.localHoldingWalkieNode) {
      this.localHoldingWalkieNode.parent?.remove(this.localHoldingWalkieNode);
      this.localHoldingWalkieNode = null;
    }
    this.exitPrologue();
    this.prologueStage.dispose();
    this.disposeTownStage();
    this.mpUnsubEvents?.();
    this.mpUnsubEvents = null;
    this.voiceChat.dispose();
    this.remotePlayers.dispose();
    this.monsterView.dispose();
    this.audio.dispose();
    this.textures.dispose();
    disposeFirstPersonHandRig(this.fpHandRig);
    this.disposeControlRoom();
    this.level2OtherSide?.dispose();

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

    this.postProcess?.dispose();
    this.renderer.dispose();
  }
}
