import type { ArmaId } from '../shared/armas';
import type { ZonaCabina } from './levels/labCabina';
import type { EstadoLab } from './assets/lab3d/labMision';
import { CatModelId } from './characters';
import { DifficultyId, PublicCajaMapa, PublicTornMapState, Zona } from '../shared/protocol';

export type GameScreen =
  | 'title'
  | 'character_select'
  | 'cinematic_pool'
  | 'playing'
  | 'paused'
  | 'gameover'
  | 'prototype_complete';

export type LevelId =
  | 'level1_pool'
  | 'level2_forest'
  | 'level2_other_side'
  | 'level3_town'
  | 'level4_lab';

export type Postura = 'de_pie' | 'agachado' | 'acostado';

export type CameraViewMode = 'third_person' | 'first_person';

export type EnemyArchetype = 'slow_heavy' | 'fast_weak' | 'phantom' | 'boss_portal';

export type EnemyAIState =
  | 'patrol'
  | 'alert'
  | 'chase'
  | 'stunned'
  | 'distracted'
  | 'attack'
  | 'defeated';

export type AllyAIState = 'follow' | 'distract' | 'warn' | 'rescue_cinematic';

export interface Vec2 {
  x: number;
  z: number;
}

export interface CheckpointData {
  id: string;
  label: string;
  x: number;
  z: number;
  activated: boolean;
}

export interface PickupData {
  id: string;
  kind: 'battery' | 'bat';
  x: number;
  z: number;
  collected: boolean;
}

export interface EnemySpawnConfig {
  id: string;
  archetype: EnemyArchetype;
  x: number;
  z: number;
  patrolPoints: Vec2[];
}

export interface LevelBlueprint {
  id: LevelId;
  order: number;
  title: string;
  subtitle: string;
  implemented: boolean;
  description: string;
  plannedEnemies: EnemyArchetype[];
  environmentMood: {
    fogColor: number;
    fogDensity: number;
    skyColor: number;
    keyLightColor: number;
    hemiSkyColor: number;
    hemiGroundColor: number;
  };
}

export interface SubtitleCue {
  speaker: string;
  text: string;
  tone?: 'normal' | 'ally' | 'warning' | 'system';
}

export type QualityLevel = 'low' | 'medium' | 'high';
export type VoiceMode = 'ptt' | 'open';

export interface GameSettings {
  quality: QualityLevel;
  qualityAuto: boolean;
  musicVolume: number; // 0 to 1
  sfxVolume: number; // 0 to 1
  voiceVolume: number; // 0 to 1
  voiceMode: VoiceMode;
  cameraSensitivity: number; // 0.5 to 2.0
  cameraShake: boolean;
  cameraView: CameraViewMode;
  /** Controles tactiles: tamano 0.75 a 1.3, opacidad 0.35 a 1 */
  controlSize: number;
  controlOpacity: number;
  controlsLeftHanded: boolean;
}

export interface DebugStats {
  visible: boolean;
  x: number;
  y: number;
  z: number;
  fps: number;
  triangles: number;
  calls: number;
  geometries: number;
  textures: number;
  programs: number;
}

export interface MultiplayerHudInfo {
  roomCode: string;
  remainingSec: number;
  playerCount: number;
  connectedCount: number;
  pingMs: number | null;
  connectionStatus: 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'unavailable';
  isHost: boolean;
  role: 'capturado' | 'rescatador' | null;
  burnedHearts: number;
  heartsRequired: number;
  carriedPieceLabel: string | null;
  hasWalkie: boolean;
  hasKey: boolean;
  nearPhonePost: boolean;
  canUseChat: boolean;
  radioPowered: boolean;
  lakeDrained: boolean;
  clocksSolved: boolean;
  mineSolved: boolean;
  mainBarrierDown: boolean;
  matchVictory: boolean;
  capturadoSignalLost: boolean;
  activeHeartBurnProgress: number; // 0..1 when any heart is actively burning
  isIntro: boolean;
  introSkipVotes: number;
  introSkipEligible: number;
  hasVotedSkipIntro: boolean;
  isPrologo: boolean;
  prologoSkipVotes: number;
  prologoSkipEligible: number;
  hasVotedSkipPrologo: boolean;
  prologoCapturedHint: string | null;
  prologoValveTurning: 'a' | 'b' | null;
  prologoValveProgress: number;
  prologoValveNeedPartner: boolean;
  prologoInteractIsHold: boolean;
  prologoWaitingOthers: boolean;
  prologoClosingSec: number | null;
  isPueblo: boolean;
  isLab: boolean;
  townWaitingOthers: boolean;
  capturedIntroBootSec: number | null;
  controlRoomActive: boolean;
  controlRoomConsoleOpen: boolean;
  controlRoomStation: 'console' | 'clock_1' | 'clock_2' | 'clock_3' | 'phone' | 'table' | null;
  controlRoomStationLabel: string | null;
  controlRoomMapHasFragments: boolean;
  controlRoomMapCooldownSec: number;
  controlRoomFallback: boolean;
  controlRoomStaticBurst: number;
  voiceMicActive: boolean;
  voiceTransmitting: boolean;
  voiceCanTransmit: boolean;
  voiceSpeakingLocal: boolean;
  voiceSpeakingIds: string[];
  voiceMutedIds: string[];
  voiceFailedNames: string[];
  voiceError: string | null;
  voiceNotice: string | null;
  nivelVoz: 0 | 1 | 2 | 3;
  vozCalibrada: boolean;
  vozAtraeMonstruos: boolean;
}

export interface LabHudState {
  estado: EstadoLab;
  rol: 'capturado' | 'rescatador';
  camara: string | null;
  panel: 'montacargas' | null;
  /** cuarto del capturado: a que esta pegado, y su contenido para lectores de pantalla */
  cabina: { zona: ZonaCabina | null; texto: string } | null;
  /** donde esta el jugador: 0 sotano, 1 a 3 */
  piso: number;
  aviso: string | null;
  cruzo: boolean;
  /** la escena final ya mostro a todos en la casa */
  enCasa: boolean;
  fin: { atrapado: string | null; elapsedSec: number } | null;
}

export interface GameHudState {
  /** El arma de juguete que lleva, en el pueblo y el laboratorio */
  arma: { tipo: ArmaId; carga: number; usando: boolean } | null;
  /** Un monstruo ronda a alguien ocupado. mio: es a este jugador */
  acecho: { texto: string; mio: boolean } | null;
  screen: GameScreen;
  levelId: LevelId;
  levelTitle: string;
  objectiveText: string;
  /** nota de ayuda cuando el grupo se traba */
  pista: string | null;
  playerCatId: CatModelId;
  playerName: string;
  allyCatId: CatModelId;
  allyName: string;
  health: number;
  maxHealth: number;
  stamina: number;
  maxStamina: number;
  exhausted: boolean;
  postura: Postura;
  cameraView: CameraViewMode;
  battery: number;
  maxBattery: number;
  flashlightOn: boolean;
  flashlightFocused: boolean;
  hasBat: boolean;
  batCooldownRatio: number;
  allyDistractCooldown: number;
  allyDistractMaxCooldown: number;
  allyState: AllyAIState;
  activeCheckpointLabel: string;
  batteriesCollected: number;
  totalBatteries: number;
  enemiesStunnedCount: number;
  portalDistance: number;
  dangerLevel: number; // 0 to 1
  damageFlash: number; // 0 to 1
  subtitle: SubtitleCue | null;
  cinematicProgress: number; // 0 to 1
  cinematicPhaseLabel: string;
  cinematicFade: number; // 0 to 1 black fade overlay
  isTouchDevice: boolean;
  muted: boolean;
  postProcessActive: boolean;
  settings: GameSettings;
  reducedMotion: boolean;
  mapLoadingProgress: number | null;
  mapLoadingLabel: string;
  mapLoadingError: string | null;
  townTransitionTitle: string | null;
  townTransitionLabel: string;
  townTransitionProgress: number | null;
  townLoadingError: string | null;
  interactPrompt: string | null;
  hidingMode: 'none' | 'wardrobe' | 'under';
  oculto: boolean;
  debugStats: DebugStats | null;
  multiplayer: MultiplayerHudInfo | null;
  tornMapPanel: TornMapPanelState | null;
  tornMapView: TornMapViewState | null;
  labHud: LabHudState | null;
  townHud: TownHudState | null;
  townMapView: TownMapViewState | null;
}

export interface TownHudState {
  total: number;
  puestos: number;
  llevo: number;
  luz: boolean;
  porton: number;
  campana: number;
  enSalida: number;
  faltan: number;
  objetivo: string;
  lugares: string[];
}

export interface TownMapTeammate {
  id: string;
  name: string;
  x: number;
  z: number;
  yaw: number;
  accentHex: string;
}

export interface TownMapViewState {
  open: boolean;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  teammates: TownMapTeammate[];
}

export interface TornMapViewState {
  open: boolean;
  hasAnyFragment: boolean;
  tornMap: PublicTornMapState;
  playerX: number;
  playerZ: number;
  difficulty: DifficultyId;
}

export interface TornMapPanelState {
  zona: Zona;
  caja: PublicCajaMapa;
  melodiaFlashIndex: number | null;
  melodiaFlashNonce: number;
  melodiaPlaying: boolean;
  errorNonce: number;
}

export interface SavedProgress {
  levelId: LevelId;
  checkpointId: string | null;
  hasBat: boolean;
  completedIntro: boolean;
  muted: boolean;
  selectedCat: CatModelId;
}

export interface InputState {
  moveX: number; // -1 left .. +1 right
  moveY: number; // -1 backward .. +1 forward
  sprint: boolean;
  crouchTogglePressed: boolean;
  proneTogglePressed: boolean;
  viewTogglePressed: boolean;
  lookDeltaX: number;
  lookDeltaY: number;
  flashlightTogglePressed: boolean;
  flashlightFocusHeld: boolean;
  attackPressed: boolean;
  distractPressed: boolean;
  interactPressed: boolean;
}
