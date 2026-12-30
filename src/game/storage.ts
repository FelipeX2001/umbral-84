import { calidadAprendida, celularModesto } from './rendimiento';
import { DEFAULT_PLAYER_CAT, isCatModelId } from './characters';
import { CameraViewMode, GameSettings, QualityLevel, SavedProgress, VoiceMode } from './types';

const STORAGE_KEY = 'umbral84_progress_v1';
const SETTINGS_STORAGE_KEY = 'umbral84_settings_v1';

const DEFAULT_PROGRESS: SavedProgress = {
  levelId: 'level1_pool',
  checkpointId: null,
  hasBat: false,
  completedIntro: false,
  muted: false,
  selectedCat: DEFAULT_PLAYER_CAT,
};

function isQualityLevel(value: unknown): value is QualityLevel {
  return value === 'low' || value === 'medium' || value === 'high';
}

function isCameraViewMode(value: unknown): value is CameraViewMode {
  return value === 'third_person' || value === 'first_person';
}

function isVoiceMode(value: unknown): value is VoiceMode {
  return value === 'ptt' || value === 'open';
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function detectDefaultQuality(
  isSoftwareGl: boolean,
  isTouchDevice: boolean,
): QualityLevel {
  if (isSoftwareGl) return 'low';
  const aprendida = calidadAprendida();
  if (aprendida) return aprendida;
  if (isTouchDevice && celularModesto()) return 'low';
  const lowCores =
    typeof navigator !== 'undefined' &&
    typeof navigator.hardwareConcurrency === 'number' &&
    navigator.hardwareConcurrency > 0 &&
    navigator.hardwareConcurrency <= 4;
  if (isTouchDevice || lowCores) return 'medium';
  return 'high';
}

export function getDefaultSettings(
  isSoftwareGl = false,
  isTouchDevice = false,
): GameSettings {
  return {
    quality: detectDefaultQuality(isSoftwareGl, isTouchDevice),
    qualityAuto: true,
    musicVolume: 0.8,
    sfxVolume: 0.9,
    voiceVolume: 0.9,
    voiceMode: 'ptt',
    cameraSensitivity: 1.0,
    cameraShake: true,
    cameraView: 'first_person',
    controlSize: 1,
    controlOpacity: 0.85,
    controlsLeftHanded: false,
  };
}

export function loadSettings(
  isSoftwareGl: boolean,
  isTouchDevice: boolean,
): GameSettings {
  const defaults = getDefaultSettings(isSoftwareGl, isTouchDevice);
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    // En automatica manda lo que se detecta y lo aprendido, no lo que quedo guardado de otra version
    const savedQuality = parsed.qualityAuto === false && isQualityLevel(parsed.quality) ? parsed.quality : defaults.quality;
    return {
      quality: isSoftwareGl ? 'low' : savedQuality,
      qualityAuto:
        typeof parsed.qualityAuto === 'boolean' ? parsed.qualityAuto : defaults.qualityAuto,
      musicVolume:
        typeof parsed.musicVolume === 'number'
          ? clamp(parsed.musicVolume, 0, 1)
          : defaults.musicVolume,
      sfxVolume:
        typeof parsed.sfxVolume === 'number'
          ? clamp(parsed.sfxVolume, 0, 1)
          : defaults.sfxVolume,
      voiceVolume:
        typeof parsed.voiceVolume === 'number'
          ? clamp(parsed.voiceVolume, 0, 1)
          : defaults.voiceVolume,
      voiceMode: isVoiceMode(parsed.voiceMode) ? parsed.voiceMode : defaults.voiceMode,
      cameraSensitivity:
        typeof parsed.cameraSensitivity === 'number'
          ? clamp(parsed.cameraSensitivity, 0.5, 2.0)
          : defaults.cameraSensitivity,
      cameraShake:
        typeof parsed.cameraShake === 'boolean' ? parsed.cameraShake : defaults.cameraShake,
      cameraView: parsed.vistaElegida === true && isCameraViewMode(parsed.cameraView) ? parsed.cameraView : defaults.cameraView,
      vistaElegida: parsed.vistaElegida === true,
      controlSize:
        typeof parsed.controlSize === 'number' ? clamp(parsed.controlSize, 0.75, 1.3) : defaults.controlSize,
      controlOpacity:
        typeof parsed.controlOpacity === 'number'
          ? clamp(parsed.controlOpacity, 0.35, 1)
          : defaults.controlOpacity,
      controlsLeftHanded: parsed.controlsLeftHanded === true,
      medidor: parsed.medidor === true,
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(
  patch: Partial<GameSettings>,
  current: GameSettings,
): GameSettings {
  const next: GameSettings = {
    quality: isQualityLevel(patch.quality) ? patch.quality : current.quality,
    qualityAuto:
      typeof patch.qualityAuto === 'boolean' ? patch.qualityAuto : current.qualityAuto,
    musicVolume:
      typeof patch.musicVolume === 'number'
        ? clamp(patch.musicVolume, 0, 1)
        : current.musicVolume,
    sfxVolume:
      typeof patch.sfxVolume === 'number'
        ? clamp(patch.sfxVolume, 0, 1)
        : current.sfxVolume,
    voiceVolume:
      typeof patch.voiceVolume === 'number'
        ? clamp(patch.voiceVolume, 0, 1)
        : current.voiceVolume,
    voiceMode: isVoiceMode(patch.voiceMode) ? patch.voiceMode : current.voiceMode,
    cameraSensitivity:
      typeof patch.cameraSensitivity === 'number'
        ? clamp(patch.cameraSensitivity, 0.5, 2.0)
        : current.cameraSensitivity,
    cameraShake:
      typeof patch.cameraShake === 'boolean' ? patch.cameraShake : current.cameraShake,
    cameraView: isCameraViewMode(patch.cameraView) ? patch.cameraView : current.cameraView,
    vistaElegida: current.vistaElegida === true || (isCameraViewMode(patch.cameraView) && patch.cameraView !== current.cameraView),
    controlSize:
      typeof patch.controlSize === 'number' ? clamp(patch.controlSize, 0.75, 1.3) : current.controlSize,
    controlOpacity:
      typeof patch.controlOpacity === 'number'
        ? clamp(patch.controlOpacity, 0.35, 1)
        : current.controlOpacity,
    controlsLeftHanded:
      typeof patch.controlsLeftHanded === 'boolean' ? patch.controlsLeftHanded : current.controlsLeftHanded,
    medidor: typeof patch.medidor === 'boolean' ? patch.medidor : current.medidor,
  };
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors in private contexts
  }
  return next;
}

export function loadProgress(): SavedProgress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROGRESS };
    const parsed = JSON.parse(raw) as Partial<SavedProgress>;
    return {
      levelId: parsed.levelId ?? DEFAULT_PROGRESS.levelId,
      checkpointId: parsed.checkpointId ?? null,
      hasBat: Boolean(parsed.hasBat),
      completedIntro: Boolean(parsed.completedIntro),
      muted: Boolean(parsed.muted),
      selectedCat: isCatModelId(parsed.selectedCat)
        ? parsed.selectedCat
        : DEFAULT_PROGRESS.selectedCat,
    };
  } catch {
    return { ...DEFAULT_PROGRESS };
  }
}

export function saveProgress(patch: Partial<SavedProgress>): SavedProgress {
  const current = loadProgress();
  const next: SavedProgress = {
    ...current,
    ...patch,
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors in private contexts
  }
  return next;
}
