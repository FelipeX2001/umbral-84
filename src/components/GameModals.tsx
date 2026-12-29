import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { CAT_ROSTER, CatModelId, getCatProfile } from '../game/characters';
import { ORDERED_LEVELS } from '../game/levels/registry';
import { loadProgress } from '../game/storage';
import { CameraViewMode, GameHudState, GameSettings, QualityLevel, VoiceMode } from '../game/types';
import { RoomPlayerInfo, ZonaInicial } from '../shared/protocol';
import type { MedidaVoz, ResultadoCalibracion } from '../game/net/voiceChat';
import { CalibrarVoz } from './CalibrarVoz';
import LogoNoMaulles from './LogoNoMaulles';
import { FraseOyen, TextoJugar } from './TextosNoMaulles';

interface GameModalsProps {
  hud: GameHudState;
  onStartStory: () => void;
  onSelectCat: (catId: CatModelId) => void;
  onCycleCat: (delta: number) => void;
  onConfirmCharacterSelect: () => void;
  onStartForestDirect: (fromCheckpoint: boolean) => void;
  onStartOtherSideTest: () => void;
  onOpenMultiplayer: (zona?: ZonaInicial) => void;
  onResume: () => void;
  onRetryCheckpoint: () => void;
  onReturnToTitle: () => void;
  onLeaveMultiplayerRoom?: () => void;
  onToggleMute: () => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  isMultiplayer?: boolean;
  multiplayerRoomCode?: string | null;
  savedMultiplayerCode?: string | null;
  onResumeMultiplayerSession?: () => void;
  voiceMicActive?: boolean;
  voiceTransmitting?: boolean;
  voiceSpeakingLocal?: boolean;
  voiceSpeakingIds?: string[];
  voiceMutedIds?: string[];
  voiceFailedNames?: string[];
  voiceError?: string | null;
  multiplayerPlayers?: RoomPlayerInfo[];
  myPlayerId?: string | null;
  onEnableVoice?: () => void;
  onDisableVoice?: () => void;
  onToggleMutePeer?: (peerId: string) => void;
  voiceCalibrada?: boolean;
  onCalibrarVoz?: (alMedir: (m: MedidaVoz) => void) => Promise<ResultadoCalibracion>;
  onProbarVoz?: (alMedir: (m: MedidaVoz) => void) => Promise<ResultadoCalibracion>;
  onCancelarPruebaVoz?: () => void;
  titleStep?: 'poster' | 'menu';
  onTitleStepChange?: (step: 'poster' | 'menu') => void;
  onUnlockAudio?: () => void;
}

type TitlePanel = 'chapters' | 'controls' | 'options' | null;
type TitleMenuId =
  | 'resume_multiplayer'
  | 'multiplayer'
  | 'chapters'
  | 'controls'
  | 'options';

interface TitleMenuItem {
  id: TitleMenuId;
  label: string;
  sublabel?: string;
}

const QUALITY_OPTIONS: { id: QualityLevel; label: string }[] = [
  { id: 'low', label: 'Baja' },
  { id: 'medium', label: 'Media' },
  { id: 'high', label: 'Alta' },
];

const VIEW_OPTIONS: { id: CameraViewMode; label: string }[] = [
  { id: 'third_person', label: 'Tercera persona' },
  { id: 'first_person', label: 'Primera persona' },
];

const VOICE_MODE_OPTIONS: { id: VoiceMode; label: string }[] = [
  { id: 'ptt', label: 'Mantener para hablar' },
  { id: 'open', label: 'Micrófono abierto' },
];

const CHECKPOINT_LABELS: Record<string, string> = {
  cp_arroyo: 'Puesto del Arroyo',
  cp_torres: 'Cruce de las Torres',
};

function getSavedCheckpointLabel(checkpointId: string | null): string {
  if (!checkpointId) return 'Guarida del Umbral';
  return CHECKPOINT_LABELS[checkpointId] ?? checkpointId;
}

interface OptionsDialogProps {
  settings: GameSettings;
  reducedMotion: boolean;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onClose: () => void;
}

const isTouchDevice =
  typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);

const OptionsDialog: React.FC<OptionsDialogProps> = ({
  settings,
  reducedMotion,
  onUpdateSettings,
  onClose,
}) => {
  const musicPct = Math.round(settings.musicVolume * 100);
  const sfxPct = Math.round(settings.sfxVolume * 100);
  const voicePct = Math.round(settings.voiceVolume * 100);
  const sensLabel = `${settings.cameraSensitivity.toFixed(2).replace(/\.?0+$/, '')}x`;
  const shakeEffective = settings.cameraShake && !reducedMotion;

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 bg-[#03060d]/82 flex items-center justify-center p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="options-panel-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#070d1b] border border-slate-700/75 rounded-xl p-6 space-y-5"
      >
        <div className="flex items-center justify-between gap-4">
          <h2
            id="options-panel-title"
            className="font-anton text-3xl font-normal uppercase tracking-[0.04em] text-slate-50 leading-tight"
          >
            Opciones
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar opciones"
            className="w-9 h-9 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4">
          {/* Calidad gráfica */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-300">Calidad gráfica</span>
              {settings.qualityAuto && (
                <span className="text-[11px] text-slate-400">Ajuste automático</span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Calidad gráfica">
              {QUALITY_OPTIONS.map((opt) => {
                const active = settings.quality === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onUpdateSettings({ quality: opt.id, qualityAuto: false })}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-sky-500/20 border-sky-400/80 text-sky-200'
                        : 'bg-slate-900/80 border-slate-700/70 text-slate-300 hover:border-slate-500 hover:text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Vista (Tercera persona / Primera persona) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-300">Vista</span>
              <span className="text-[11px] text-slate-400">Tecla V</span>
            </div>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Vista">
              {VIEW_OPTIONS.map((opt) => {
                const active = settings.cameraView === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onUpdateSettings({ cameraView: opt.id })}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-sky-500/20 border-sky-400/80 text-sky-200'
                        : 'bg-slate-900/80 border-slate-700/70 text-slate-300 hover:border-slate-500 hover:text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Volumen de música */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="opt-music-vol" className="font-medium text-slate-300">
                Volumen de música
              </label>
              <span className="font-mono-tabular text-slate-200">{musicPct}%</span>
            </div>
            <input
              id="opt-music-vol"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.musicVolume}
              onChange={(e) => onUpdateSettings({ musicVolume: Number(e.target.value) })}
              className="w-full accent-sky-400 cursor-pointer"
            />
          </div>

          {/* Volumen de efectos */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="opt-sfx-vol" className="font-medium text-slate-300">
                Volumen de efectos
              </label>
              <span className="font-mono-tabular text-slate-200">{sfxPct}%</span>
            </div>
            <input
              id="opt-sfx-vol"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.sfxVolume}
              onChange={(e) => onUpdateSettings({ sfxVolume: Number(e.target.value) })}
              className="w-full accent-sky-400 cursor-pointer"
            />
          </div>

          {/* Volumen de voces */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="opt-voice-vol" className="font-medium text-slate-300">
                Volumen de voces
              </label>
              <span className="font-mono-tabular text-slate-200">{voicePct}%</span>
            </div>
            <input
              id="opt-voice-vol"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.voiceVolume}
              onChange={(e) => onUpdateSettings({ voiceVolume: Number(e.target.value) })}
              className="w-full accent-sky-400 cursor-pointer"
            />
          </div>

          {/* Modo de voz */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-300">Modo de voz</span>
              <span className="text-[11px] text-slate-400">Tecla G</span>
            </div>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Modo de voz">
              {VOICE_MODE_OPTIONS.map((opt) => {
                const active = settings.voiceMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onUpdateSettings({ voiceMode: opt.id })}
                    className={`py-2 px-2.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                      active
                        ? 'bg-sky-500/20 border-sky-400/80 text-sky-200'
                        : 'bg-slate-900/80 border-slate-700/70 text-slate-300 hover:border-slate-500 hover:text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sensibilidad de cámara */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="opt-cam-sens" className="font-medium text-slate-300">
                Sensibilidad de cámara
              </label>
              <span className="font-mono-tabular text-slate-200">{sensLabel}</span>
            </div>
            <input
              id="opt-cam-sens"
              type="range"
              min={0.5}
              max={2.0}
              step={0.05}
              value={settings.cameraSensitivity}
              onChange={(e) => onUpdateSettings({ cameraSensitivity: Number(e.target.value) })}
              className="w-full accent-sky-400 cursor-pointer"
            />
          </div>

          {/* Controles de celular */}
          {isTouchDevice && (
            <div className="space-y-3 pt-1">
              <p className="text-xs font-semibold text-slate-200">Controles en pantalla</p>
              {(
                [
                  ['controlSize', 'Tamaño', 0.75, 1.3],
                  ['controlOpacity', 'Opacidad', 0.35, 1],
                ] as const
              ).map(([clave, nombre, min, max]) => (
                <div key={clave} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor={`opt-${clave}`} className="font-medium text-slate-300">
                      {nombre}
                    </label>
                    <span className="font-mono-tabular text-slate-200">{Math.round(settings[clave] * 100)}%</span>
                  </div>
                  <input
                    id={`opt-${clave}`}
                    type="range"
                    min={min}
                    max={max}
                    step={0.05}
                    value={settings[clave]}
                    onChange={(e) => onUpdateSettings({ [clave]: Number(e.target.value) })}
                    className="w-full accent-sky-400 cursor-pointer"
                  />
                </div>
              ))}
              <div className="flex items-center justify-between gap-4">
                <span className="text-xs font-medium text-slate-300">Soy zurdo: palanca a la derecha</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.controlsLeftHanded}
                  onClick={() => onUpdateSettings({ controlsLeftHanded: !settings.controlsLeftHanded })}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    settings.controlsLeftHanded
                      ? 'bg-sky-500/20 border-sky-400/80 text-sky-200'
                      : 'bg-slate-900/80 border-slate-700/70 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {settings.controlsLeftHanded ? 'Sí' : 'No'}
                </button>
              </div>
            </div>
          )}

          {/* Sacudida de cámara */}
          <div className="pt-1 border-t border-slate-800/80 space-y-1.5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-300">Sacudida de cámara</span>
              <button
                type="button"
                role="switch"
                aria-checked={shakeEffective}
                disabled={reducedMotion}
                onClick={() => onUpdateSettings({ cameraShake: !settings.cameraShake })}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  reducedMotion
                    ? 'bg-slate-900/50 border-slate-800 text-slate-500 cursor-not-allowed'
                    : shakeEffective
                      ? 'bg-sky-500/20 border-sky-400/80 text-sky-200'
                      : 'bg-slate-900/80 border-slate-700/70 text-slate-300 hover:border-slate-500'
                }`}
              >
                {shakeEffective ? 'Activada' : 'Desactivada'}
              </button>
            </div>
            {reducedMotion && (
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Movimiento reducido del sistema activo: se desactivan la sacudida, los relámpagos y
                la aberración cromática.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const GameModals: React.FC<GameModalsProps> = ({
  hud,
  onStartStory,
  onSelectCat,
  onCycleCat,
  onConfirmCharacterSelect,
  onStartForestDirect,
  onStartOtherSideTest,
  onOpenMultiplayer,
  onResume,
  onRetryCheckpoint,
  onReturnToTitle,
  onLeaveMultiplayerRoom,
  onToggleMute,
  onUpdateSettings,
  isMultiplayer = false,
  multiplayerRoomCode = null,
  savedMultiplayerCode = null,
  onResumeMultiplayerSession,
  voiceMicActive = false,
  voiceTransmitting = false,
  voiceSpeakingLocal = false,
  voiceSpeakingIds = [],
  voiceMutedIds = [],
  voiceFailedNames = [],
  voiceError = null,
  multiplayerPlayers = [],
  myPlayerId = null,
  onEnableVoice,
  onDisableVoice,
  onToggleMutePeer,
  voiceCalibrada = false,
  onCalibrarVoz,
  onProbarVoz,
  onCancelarPruebaVoz,
  titleStep = 'poster',
  onTitleStepChange,
  onUnlockAudio,
}) => {
  const saved = useMemo(() => loadProgress(), [hud.screen]);
  const hasSavedCheckpoint = Boolean(saved.checkpointId);
  const savedCheckpointLabel = getSavedCheckpointLabel(saved.checkpointId);

  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [activePanel, setActivePanel] = useState<TitlePanel>(null);
  const [pauseOptionsOpen, setPauseOptionsOpen] = useState(false);
  const [activeMenuIndex, setActiveMenuIndex] = useState(0);
  const swipeStartXRef = useRef<number | null>(null);
  const jugarBtnRef = useRef<HTMLButtonElement | null>(null);
  const menuItemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const prevTitleStepRef = useRef<'poster' | 'menu'>(titleStep);
  const prevScreenRef = useRef<GameHudState['screen']>(hud.screen);

  const titleMenuItems = useMemo<TitleMenuItem[]>(() => {
    const items: TitleMenuItem[] = [];
    if (savedMultiplayerCode && onResumeMultiplayerSession) {
      items.push({
        id: 'resume_multiplayer',
        label: 'Volver a la partida',
        sublabel: `Sala ${savedMultiplayerCode}`,
      });
    }
    items.push(
      { id: 'multiplayer', label: 'Jugar en grupo' },
      { id: 'chapters', label: 'Capítulos' },
      { id: 'controls', label: 'Controles' },
      { id: 'options', label: 'Opciones' },
    );
    return items;
  }, [savedMultiplayerCode, onResumeMultiplayerSession]);

  useEffect(() => {
    setConfirmResetOpen(false);
    setActivePanel(null);
    setPauseOptionsOpen(false);
    setActiveMenuIndex(0);
  }, [hud.screen]);

  // Intercept Escape while pause Options modal is open so it closes Options before unpausing
  useEffect(() => {
    if (hud.screen !== 'paused' || !pauseOptionsOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setPauseOptionsOpen(false);
      }
    };
    window.addEventListener('keydown', handleEsc, true);
    return () => window.removeEventListener('keydown', handleEsc, true);
  }, [hud.screen, pauseOptionsOpen]);

  // Manage focus cleanly when opening title screen or switching between poster and menu
  useEffect(() => {
    const prevStep = prevTitleStepRef.current;
    const prevScreen = prevScreenRef.current;
    prevTitleStepRef.current = titleStep;
    prevScreenRef.current = hud.screen;

    if (hud.screen !== 'title' || activePanel || confirmResetOpen) return;

    if (titleStep === 'poster') {
      const id = window.requestAnimationFrame(() => {
        jugarBtnRef.current?.focus({ preventScroll: true });
      });
      return () => window.cancelAnimationFrame(id);
    }

    if (titleStep === 'menu' && (prevStep === 'poster' || prevScreen !== 'title')) {
      setActiveMenuIndex(0);
      const id = window.requestAnimationFrame(() => {
        menuItemRefs.current[0]?.focus({ preventScroll: true });
      });
      return () => window.cancelAnimationFrame(id);
    }
  }, [hud.screen, titleStep, activePanel, confirmResetOpen]);

  const handlePosterPlay = useCallback(() => {
    onUnlockAudio?.();
    setActiveMenuIndex(0);
    onTitleStepChange?.('menu');
  }, [onUnlockAudio, onTitleStepChange]);

  const handleBackToPoster = useCallback(() => {
    onTitleStepChange?.('poster');
  }, [onTitleStepChange]);

  const handleStartStoryClick = useCallback(() => {
    if (hasSavedCheckpoint) {
      setConfirmResetOpen(true);
    } else {
      onStartStory();
    }
  }, [hasSavedCheckpoint, onStartStory]);

  const activateTitleMenuItem = useCallback(
    (id: TitleMenuId) => {
      if (id === 'resume_multiplayer') {
        onResumeMultiplayerSession?.();
      } else if (id === 'multiplayer') {
        onOpenMultiplayer();
      } else if (id === 'chapters') {
        setActivePanel('chapters');
      } else if (id === 'controls') {
        setActivePanel('controls');
      } else if (id === 'options') {
        setActivePanel('options');
      }
    },
    [onOpenMultiplayer, onResumeMultiplayerSession],
  );

  // Keyboard navigation on title screen (Arrows + Enter in menu, Escape closes panels or returns to poster)
  useEffect(() => {
    if (hud.screen !== 'title') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (confirmResetOpen) {
          e.preventDefault();
          setConfirmResetOpen(false);
        } else if (activePanel) {
          e.preventDefault();
          setActivePanel(null);
        } else if (titleStep === 'menu') {
          e.preventDefault();
          handleBackToPoster();
        }
        return;
      }

      if (confirmResetOpen || activePanel || titleStep !== 'menu') return;

      if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        const next = (activeMenuIndex + 1) % titleMenuItems.length;
        setActiveMenuIndex(next);
        menuItemRefs.current[next]?.focus({ preventScroll: true });
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        const next = (activeMenuIndex - 1 + titleMenuItems.length) % titleMenuItems.length;
        setActiveMenuIndex(next);
        menuItemRefs.current[next]?.focus({ preventScroll: true });
      } else if (e.code === 'Enter') {
        if (document.activeElement instanceof HTMLButtonElement) {
          return;
        }
        e.preventDefault();
        const item = titleMenuItems[activeMenuIndex];
        if (item) activateTitleMenuItem(item.id);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    hud.screen,
    titleStep,
    confirmResetOpen,
    activePanel,
    activeMenuIndex,
    titleMenuItems,
    activateTitleMenuItem,
    handleBackToPoster,
  ]);

  if (hud.screen === 'title') {
    const isPoster = titleStep === 'poster';

    return (
      <div
        data-step={titleStep}
        className="title-cover-stage fixed inset-0 z-30 pointer-events-none flex flex-col justify-end md:justify-start landscape:justify-start"
      >
        {/* Soft borderless dark gradient behind the poster/menu column */}
        <div
          aria-hidden="true"
          className="title-menu-scrim fixed inset-x-0 bottom-0 h-[56vh] md:inset-y-0 md:left-0 md:right-auto md:h-auto md:w-[56vw] lg:w-[52vw] landscape:inset-y-0 landscape:left-0 landscape:right-auto landscape:h-auto landscape:w-[56vw] pointer-events-none"
        />

        {/* Top-right single sound icon button */}
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={hud.muted ? 'Activar sonido' : 'Silenciar sonido'}
          title={hud.muted ? 'Activar sonido' : 'Silenciar sonido'}
          className="pointer-events-auto fixed top-4 right-4 sm:top-7 sm:right-8 z-30 w-11 h-11 rounded-full flex items-center justify-center text-slate-200/90 hover:text-white hover:bg-white/10 transition-colors motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500/80"
        >
          {hud.muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
        </button>

        {/* Two-step cover stage: poster (logo + FraseOyen + JUGAR) -> menu (55% logo top-left + Anton options) */}
        <div className="title-cover-inner relative z-10 w-full px-6 pb-5 sm:px-10 md:px-0 md:pl-14 lg:pl-20 landscape:px-0 landscape:pl-8 md:pt-[var(--poster-logo-pad-y)] landscape:pt-[var(--poster-logo-pad-y)]">
          <div className="title-cover-shift relative w-[var(--poster-logo-w)] max-w-full">
            {/* Official vector logo lockup (static, subtle legibility shadow, no flicker/glow) */}
            <div className="title-cover-logo-frame relative">
              <div className="title-cover-logo-scaler">
                <h1 className="m-0 select-none">
                  <span className="sr-only">No Maúlles</span>
                  <span aria-hidden="true" className="block">
                    <LogoNoMaulles className="block w-full h-auto title-logo-shadow" />
                  </span>
                </h1>
              </div>
            </div>

            {/* PASO AFICHE */}
            <div
              aria-hidden={!isPoster}
              className="title-cover-poster-layer absolute left-0 right-0 flex flex-col items-start"
            >
              <FraseOyen className="block w-[65%] h-auto text-[#FFC933] title-logo-shadow" />

              <button
                ref={jugarBtnRef}
                type="button"
                tabIndex={isPoster ? 0 : -1}
                onClick={handlePosterPlay}
                className="title-cover-jugar-btn btn-jugar-cutout pointer-events-auto mt-4 sm:mt-5 inline-flex items-center justify-center min-h-[56px] min-w-[184px] sm:min-w-[216px] px-8 py-3 bg-[#FF4D4F] hover:bg-[#ff6264] active:bg-[#e23b3d] text-[#0B1020] cursor-pointer transition-colors motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC933] focus-visible:ring-offset-2 focus-visible:ring-offset-[#050811]"
              >
                <TextoJugar className="block w-[clamp(96px,11vw,128px)] h-auto" />
              </button>

              {savedMultiplayerCode && onResumeMultiplayerSession && (
                <button
                  type="button"
                  tabIndex={isPoster ? 0 : -1}
                  onClick={() => {
                    onUnlockAudio?.();
                    onResumeMultiplayerSession();
                  }}
                  className="title-cover-resume-link pointer-events-auto mt-2.5 py-1.5 text-left text-xs sm:text-sm font-medium text-[#F4ECD8]/85 hover:text-[#FFC933] underline underline-offset-4 decoration-[#F4ECD8]/40 hover:decoration-[#FFC933] title-text-shadow cursor-pointer transition-colors motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC933]"
                >
                  Volver a la partida · Sala {savedMultiplayerCode}
                </button>
              )}
            </div>

            {/* PASO MENÚ */}
            <div
              aria-hidden={isPoster}
              className="title-cover-menu-layer absolute left-0 whitespace-nowrap flex flex-col items-start"
            >
              <nav
                aria-label="Menú principal"
                className="title-cover-menu-nav flex flex-col items-start gap-0 sm:gap-1"
              >
                {titleMenuItems.map((item, idx) => {
                  const isActive = idx === activeMenuIndex;
                  return (
                    <button
                      key={item.id}
                      ref={(el) => {
                        menuItemRefs.current[idx] = el;
                      }}
                      type="button"
                      tabIndex={isPoster ? -1 : 0}
                      onMouseEnter={() => setActiveMenuIndex(idx)}
                      onFocus={() => setActiveMenuIndex(idx)}
                      onClick={() => {
                        setActiveMenuIndex(idx);
                        activateTitleMenuItem(item.id);
                      }}
                      className="flex flex-col items-start justify-center text-left min-h-[48px] py-0.5 pr-4 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D4F]"
                    >
                      <span
                        className={`title-cover-item-label font-anton text-[1.85rem] sm:text-[2.25rem] lg:text-[2.6rem] font-normal uppercase tracking-[0.04em] leading-none title-text-shadow transition-colors duration-150 motion-reduce:transition-none ${
                          isActive
                            ? 'text-[#FF4D4F]'
                            : 'text-[#F4ECD8] hover:text-[#FF4D4F]'
                        }`}
                      >
                        {item.label}
                      </span>
                      {item.sublabel && (
                        <span className="mt-0.5 text-[11px] font-sans font-medium text-[#F4ECD8]/78 tracking-wide leading-tight title-text-shadow">
                          {item.sublabel}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              <button
                type="button"
                tabIndex={isPoster ? -1 : 0}
                onClick={handleBackToPoster}
                className="title-cover-back-btn mt-2 sm:mt-3 inline-flex items-center gap-1.5 min-h-[44px] py-1 pr-3 text-xs sm:text-sm font-medium text-[#F4ECD8]/75 hover:text-[#F4ECD8] title-text-shadow cursor-pointer transition-colors motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC933]"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Volver</span>
              </button>
            </div>
          </div>
        </div>

        {/* Chapters panel */}
        {activePanel === 'chapters' && (
          <div
            className="pointer-events-auto fixed inset-0 z-40 bg-[#03060d]/82 flex items-center justify-center p-5"
            onClick={() => setActivePanel(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="chapters-panel-title"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-[#070d1b] border border-slate-700/75 rounded-xl p-6 space-y-5"
            >
              <div className="flex items-center justify-between gap-4">
                <h2
                  id="chapters-panel-title"
                  className="font-anton text-3xl font-normal uppercase tracking-[0.04em] text-slate-50 leading-tight"
                >
                  Capítulos
                </h2>
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  aria-label="Cerrar capítulos"
                  className="w-9 h-9 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 flex items-center justify-center transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Story actions moved inside Chapters: Continue (if saved) + New Story (with confirmation) */}
              <div className="flex flex-col sm:flex-row gap-2.5 pb-4 border-b border-slate-800/80">
                {hasSavedCheckpoint && (
                  <button
                    type="button"
                    onClick={() => {
                      setActivePanel(null);
                      onStartForestDirect(true);
                    }}
                    className="flex-1 min-h-[44px] px-4 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <Play className="w-4 h-4 fill-current shrink-0" />
                    <span className="truncate">Continuar · {savedCheckpointLabel}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActivePanel(null);
                    handleStartStoryClick();
                  }}
                  className={`${
                    hasSavedCheckpoint
                      ? 'bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-100'
                      : 'flex-1 bg-red-600 hover:bg-red-500 text-white'
                  } min-h-[44px] px-4 py-2.5 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap`}
                >
                  <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                  <span>Nueva historia</span>
                </button>
              </div>

              <div className="divide-y divide-slate-800/80">
                {ORDERED_LEVELS.map((lvl) => {
                  const isPool = lvl.id === 'level1_pool';
                  const isForest = lvl.id === 'level2_forest';
                  const playable = lvl.implemented;

                  return (
                    <div
                      key={lvl.id}
                      className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-semibold truncate ${
                            playable ? 'text-slate-100' : 'text-slate-500'
                          }`}
                        >
                          {lvl.title}
                        </p>
                        <p className="text-xs text-slate-400 truncate mt-0.5">
                          {playable ? lvl.subtitle : 'Próximamente'}
                        </p>
                      </div>

                      {playable ? (
                        <button
                          type="button"
                          onClick={() => {
                            setActivePanel(null);
                            if (isPool) {
                              handleStartStoryClick();
                            } else if (isForest) {
                              onStartForestDirect(false);
                            } else if (lvl.id === 'level3_town') {
                              onOpenMultiplayer('pueblo');
                            } else if (lvl.id === 'level4_lab') {
                              onOpenMultiplayer('laboratorio');
                            }
                          }}
                          className="px-3.5 py-2 rounded-lg bg-slate-800/90 hover:bg-red-600 text-slate-100 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Jugar</span>
                        </button>
                      ) : (
                        <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
                          Próximamente
                        </span>
                      )}
                    </div>
                  );
                })}

                <div className="py-3.5 last:pb-0 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate text-sky-200">
                      Explorar mapa nuevo (prueba)
                    </p>
                    <p className="text-xs text-slate-400 truncate mt-0.5">
                      Casa, piscina y bosque abierto · Sin guardado
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActivePanel(null);
                      onStartOtherSideTest();
                    }}
                    className="px-3.5 py-2 rounded-lg bg-sky-500/20 border border-sky-400/50 hover:bg-sky-500 hover:text-slate-950 text-sky-100 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Explorar</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Controls panel (Computador & Celular separated) */}
        {activePanel === 'controls' && (
          <div
            className="pointer-events-auto fixed inset-0 z-40 bg-[#03060d]/82 flex items-center justify-center p-5 overflow-y-auto"
            onClick={() => setActivePanel(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="controls-panel-title"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg bg-[#070d1b] border border-slate-700/75 rounded-xl p-6 space-y-5"
            >
              <div className="flex items-center justify-between gap-4">
                <h2
                  id="controls-panel-title"
                  className="font-anton text-3xl font-normal uppercase tracking-[0.04em] text-slate-50 leading-tight"
                >
                  Controles
                </h2>
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  aria-label="Cerrar controles"
                  className="w-9 h-9 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 flex items-center justify-center transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {/* Computador */}
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold tracking-widest uppercase text-sky-400">
                    Computador
                  </h3>
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between gap-2 border-b border-slate-800/70 pb-1.5">
                      <dt className="text-slate-400">Moverse</dt>
                      <dd className="text-slate-100 font-medium text-right">WASD</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-b border-slate-800/70 pb-1.5">
                      <dt className="text-slate-400">Correr / Levantarse</dt>
                      <dd className="text-slate-100 font-medium text-right">Shift</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-b border-slate-800/70 pb-1.5">
                      <dt className="text-slate-400">Agacharse / Acostarse</dt>
                      <dd className="text-slate-100 font-medium text-right">C / X</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-b border-slate-800/70 pb-1.5">
                      <dt className="text-slate-400">Vista (3P / 1P)</dt>
                      <dd className="text-slate-100 font-medium text-right">V</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-b border-slate-800/70 pb-1.5">
                      <dt className="text-slate-400">Mirar</dt>
                      <dd className="text-slate-100 font-medium text-right">Mouse</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-b border-slate-800/70 pb-1.5">
                      <dt className="text-slate-400">Haz intenso (aturdir)</dt>
                      <dd className="text-slate-100 font-medium text-right">Clic izq. / F</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-b border-slate-800/70 pb-1.5">
                      <dt className="text-slate-400">Linterna on/off</dt>
                      <dd className="text-slate-100 font-medium text-right">L / T</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-b border-slate-800/70 pb-1.5">
                      <dt className="text-slate-400">Golpear con bate</dt>
                      <dd className="text-slate-100 font-medium text-right">Clic der. / Espacio</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-b border-slate-800/70 pb-1.5">
                      <dt className="text-slate-400">Puerta / Escalera</dt>
                      <dd className="text-slate-100 font-medium text-right">R</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-b border-slate-800/70 pb-1.5">
                      <dt className="text-slate-400">Maullar (en grupo)</dt>
                      <dd className="text-slate-100 font-medium text-right">M</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-b border-slate-800/70 pb-1.5">
                      <dt className="text-slate-400">Pedir distracción</dt>
                      <dd className="text-slate-100 font-medium text-right">E</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-400">Pausa</dt>
                      <dd className="text-slate-100 font-medium text-right">Esc</dd>
                    </div>
                  </dl>
                </div>

                {/* Celular */}
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold tracking-widest uppercase text-red-400">
                    Celular
                  </h3>
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between gap-2 border-b border-slate-800/70 pb-1.5">
                      <dt className="text-slate-400">Moverse</dt>
                      <dd className="text-slate-100 font-medium text-right">Joystick izquierdo</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-b border-slate-800/70 pb-1.5">
                      <dt className="text-slate-400">Correr</dt>
                      <dd className="text-slate-100 font-medium text-right">Borde o botón Correr</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-b border-slate-800/70 pb-1.5">
                      <dt className="text-slate-400">Girar cámara</dt>
                      <dd className="text-slate-100 font-medium text-right">Arrastrar derecha</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-b border-slate-800/70 pb-1.5">
                      <dt className="text-slate-400">Postura</dt>
                      <dd className="text-slate-100 font-medium text-right">Toque agacha · Mantener acuesta</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-b border-slate-800/70 pb-1.5">
                      <dt className="text-slate-400">Vista (3P / 1P)</dt>
                      <dd className="text-slate-100 font-medium text-right">Botón 3P / 1P</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-b border-slate-800/70 pb-1.5">
                      <dt className="text-slate-400">Haz intenso</dt>
                      <dd className="text-slate-100 font-medium text-right">Mantener botón Aturdir</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-400">Linterna / Bate / Distraer</dt>
                      <dd className="text-slate-100 font-medium text-right">Botones táctiles</dd>
                    </div>
                  </dl>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Options panel (Title screen) */}
        {activePanel === 'options' && (
          <OptionsDialog
            settings={hud.settings}
            reducedMotion={hud.reducedMotion}
            onUpdateSettings={onUpdateSettings}
            onClose={() => setActivePanel(null)}
          />
        )}

        {/* Confirmation dialog before overwriting a saved checkpoint */}
        {confirmResetOpen && (
          <div
            className="pointer-events-auto fixed inset-0 z-40 bg-[#04070f]/86 flex items-center justify-center p-5"
            onClick={() => setConfirmResetOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-[#080f1e] border border-slate-700/80 rounded-xl p-6 space-y-5"
            >
              <div className="space-y-1.5">
                <p className="text-xs font-semibold tracking-wider text-red-400">
                  PARTIDA GUARDADA
                </p>
                <h2 className="font-display text-3xl font-bold text-slate-50">
                  ¿Reiniciar historia?
                </h2>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Tienes un punto de control guardado en {savedCheckpointLabel}. Si empiezas una
                  nueva historia se borrará tu progreso actual.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmResetOpen(false);
                    onStartStory();
                  }}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  Borrar y empezar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(false)}
                  className="py-2.5 px-4 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-200 text-sm font-medium transition-colors whitespace-nowrap"
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (hud.screen === 'character_select') {
    const selectedProfile = getCatProfile(hud.playerCatId);

    const handleBandPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement).closest('button')) return;
      swipeStartXRef.current = e.clientX;
    };

    const handleBandPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
      if (swipeStartXRef.current === null) return;
      const dx = e.clientX - swipeStartXRef.current;
      swipeStartXRef.current = null;
      if (Math.abs(dx) > 42) {
        onCycleCat(dx < 0 ? 1 : -1);
      }
    };

    return (
      <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between">
        {/* Top bar — transparent, keeps full pool & pine horizon open */}
        <div
          data-ui-control="true"
          className="pointer-events-auto w-full px-4 sm:px-6 pt-4 sm:pt-5 flex items-center justify-between gap-3"
        >
          <button
            type="button"
            onClick={onReturnToTitle}
            className="h-10 px-3.5 rounded-lg bg-[#050a14]/70 border border-slate-700/60 hover:bg-slate-900/90 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors motion-reduce:transition-none whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Volver</span>
          </button>

          <div className="text-center min-w-0">
            <p className="text-[11px] font-semibold tracking-widest text-slate-300/80">
              ELIGE TU PERSONAJE
            </p>
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            className="w-10 h-10 rounded-lg bg-[#050a14]/70 border border-slate-700/60 hover:bg-slate-900/90 text-slate-200 flex items-center justify-center transition-colors motion-reduce:transition-none shrink-0"
            aria-label={hud.muted ? 'Activar sonido' : 'Silenciar sonido'}
          >
            {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>

        {/* Left & Right side arrows floating gently at mid-height */}
        <div className="w-full px-3 sm:px-6 flex items-center justify-between">
          <button
            type="button"
            data-ui-control="true"
            onClick={() => onCycleCat(-1)}
            aria-label="Personaje anterior"
            className="pointer-events-auto w-11 h-11 rounded-full bg-[#040812]/55 border border-slate-600/50 hover:border-slate-300/80 hover:bg-[#071022]/80 text-slate-100 flex items-center justify-center transition-colors motion-reduce:transition-none"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            type="button"
            data-ui-control="true"
            onClick={() => onCycleCat(1)}
            aria-label="Siguiente personaje"
            className="pointer-events-auto w-11 h-11 rounded-full bg-[#040812]/55 border border-slate-600/50 hover:border-slate-300/80 hover:bg-[#071022]/80 text-slate-100 flex items-center justify-center transition-colors motion-reduce:transition-none"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </div>

        {/* Bottom transparent gradient band (NO box/card) — never covers the cats' feet */}
        <div
          data-ui-control="true"
          onPointerDown={handleBandPointerDown}
          onPointerUp={handleBandPointerUp}
          onPointerCancel={() => {
            swipeStartXRef.current = null;
          }}
          className="pointer-events-auto w-full bg-gradient-to-t from-[#03060e]/95 via-[#040812]/72 to-transparent pt-10 pb-5 sm:pb-7 px-4 sm:px-8"
        >
          <div className="max-w-3xl mx-auto flex flex-col items-center text-center gap-3">
            {/* Big selected name + tagline */}
            <div className="space-y-0.5">
              <h2 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-50 leading-none">
                {selectedProfile.name}
              </h2>
              <p className="text-sm sm:text-base text-slate-200/90 font-normal">
                {selectedProfile.tagline}
              </p>
            </div>

            {/* 4 small color tokens + discreet companion note */}
            <div className="flex flex-wrap items-center justify-center gap-4">
              <div className="flex items-center gap-2.5" role="radiogroup" aria-label="Personajes">
                {CAT_ROSTER.map((cat) => {
                  const selected = hud.playerCatId === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={cat.name}
                      title={cat.name}
                      onClick={() => onSelectCat(cat.id)}
                      className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform motion-reduce:transition-none ${
                        selected
                          ? 'scale-115 ring-2 ring-white/90 ring-offset-2 ring-offset-[#040812]'
                          : 'opacity-65 hover:opacity-100'
                      }`}
                    >
                      <span
                        className="w-4 h-4 rounded-full block border border-white/25"
                        style={{ backgroundColor: cat.accentHex }}
                      />
                    </button>
                  );
                })}
              </div>

              <span className="text-xs text-slate-400">
                Te acompaña: <span className="text-slate-200 font-medium">{hud.allyName}</span>
              </span>
            </div>

            {/* Sole prominent CTA */}
            <button
              type="button"
              onClick={onConfirmCharacterSelect}
              className="mt-1 px-8 py-3.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm sm:text-base font-semibold flex items-center justify-center gap-2 transition-colors motion-reduce:transition-none shadow-lg shadow-red-950/50 whitespace-nowrap"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Comenzar historia</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (hud.screen === 'paused') {
    return (
      <div className="fixed inset-0 z-30 bg-[#04070f]/86 flex items-center justify-center p-5">
        <div className="w-full max-w-sm bg-[#080f1e] border border-slate-700/80 rounded-xl p-6 space-y-5">
          <div>
            <p className="text-xs text-slate-400 mb-1">
              {isMultiplayer && multiplayerRoomCode
                ? `Sala ${multiplayerRoomCode} · ${hud.levelTitle}`
                : hud.levelTitle}
            </p>
            <h2 className="font-display text-3xl font-bold text-slate-50">
              {isMultiplayer ? 'Menú (partida en curso)' : 'Juego en pausa'}
            </h2>
          </div>

          <div className="text-xs text-slate-300 space-y-1.5 border-y border-slate-800 py-3">
            {isMultiplayer ? (
              <>
                <p>
                  Personaje: <strong className="text-slate-100">{hud.playerName}</strong>
                </p>
                <p className="text-amber-300/90">
                  La partida en grupo continúa en tiempo real mientras este menú está abierto.
                </p>
              </>
            ) : (
              <>
                <p>
                  Personaje: <strong className="text-slate-100">{hud.playerName}</strong> y{' '}
                  <strong className="text-sky-300">{hud.allyName}</strong>
                </p>
                <p>
                  Último control: <strong className="text-slate-100">{hud.activeCheckpointLabel}</strong>
                </p>
                <p>Objetivo: {hud.objectiveText}</p>
              </>
            )}
          </div>

          {isMultiplayer && (onEnableVoice || onDisableVoice) && (
            <div className="space-y-2.5 pb-1 border-b border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                  {voiceMicActive ? (
                    <Mic
                      className={`w-3.5 h-3.5 ${
                        voiceSpeakingLocal || voiceTransmitting
                          ? 'text-emerald-400'
                          : 'text-sky-300'
                      }`}
                    />
                  ) : (
                    <MicOff className="w-3.5 h-3.5 text-slate-500" />
                  )}
                  <span>
                    {voiceMicActive
                      ? hud.settings.voiceMode === 'ptt'
                        ? 'Voz activa (G)'
                        : 'Micrófono abierto'
                      : 'Voz apagada'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={voiceMicActive ? onDisableVoice : onEnableVoice}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                    voiceMicActive
                      ? 'bg-emerald-950/75 border-emerald-500/70 text-emerald-200 hover:bg-emerald-900/75'
                      : 'bg-slate-900 border-slate-700 text-slate-100 hover:bg-slate-800'
                  }`}
                >
                  {voiceMicActive ? 'Desactivar voz' : 'Activar voz'}
                </button>
              </div>

              {voiceError && (
                <p className="text-[11px] text-amber-300 leading-snug">{voiceError}</p>
              )}

              {voiceFailedNames.length > 0 && (
                <p className="text-[11px] text-amber-300/90 leading-snug">
                  Sin voz con {voiceFailedNames.join(', ')}
                </p>
              )}

              {onCalibrarVoz && onProbarVoz && onCancelarPruebaVoz && (
                <CalibrarVoz
                  calibrada={voiceCalibrada}
                  onCalibrar={onCalibrarVoz}
                  onProbar={onProbarVoz}
                  onCancelar={onCancelarPruebaVoz}
                  compact
                />
              )}

              {multiplayerPlayers.filter((p) => p.id !== myPlayerId && p.connected).length > 0 && (
                <div className="space-y-1.5 pb-2">
                  {multiplayerPlayers
                    .filter((p) => p.id !== myPlayerId && p.connected)
                    .map((p) => {
                      const isSpeaking = voiceSpeakingIds.includes(p.id);
                      const isMuted = voiceMutedIds.includes(p.id);
                      return (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-slate-900/75 border border-slate-800"
                        >
                          <div className="flex items-center gap-2 min-w-0 text-xs">
                            {p.vozActiva || isSpeaking ? (
                              <Mic
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  isSpeaking ? 'text-emerald-400' : 'text-slate-400'
                                }`}
                              />
                            ) : (
                              <MicOff className="w-3.5 h-3.5 shrink-0 text-slate-600" />
                            )}
                            <span className="truncate text-slate-200">{p.name}</span>
                          </div>
                          {onToggleMutePeer && (
                            <button
                              type="button"
                              onClick={() => onToggleMutePeer(p.id)}
                              aria-label={isMuted ? `Activar voz de ${p.name}` : `Silenciar a ${p.name}`}
                              title={isMuted ? 'Activar voz' : 'Silenciar jugador'}
                              className={`p-1 rounded border transition-colors shrink-0 ${
                                isMuted
                                  ? 'bg-red-950/70 border-red-500/60 text-red-300 hover:bg-red-900/70'
                                  : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:text-slate-100'
                              }`}
                            >
                              {isMuted ? (
                                <VolumeX className="w-3.5 h-3.5" />
                              ) : (
                                <Volume2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="w-full py-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-sm font-semibold transition-colors"
            >
              Continuar
            </button>
            <button
              type="button"
              onClick={() => setPauseOptionsOpen(true)}
              className="w-full py-2.5 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-200 text-sm font-medium transition-colors"
            >
              Opciones
            </button>
            {!isMultiplayer && (
              <button
                type="button"
                onClick={onRetryCheckpoint}
                className="w-full py-2.5 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-200 text-sm font-medium transition-colors"
              >
                Reiniciar desde punto de control
              </button>
            )}
            <button
              type="button"
              onClick={isMultiplayer && onLeaveMultiplayerRoom ? onLeaveMultiplayerRoom : onReturnToTitle}
              className="w-full py-2.5 rounded-lg text-slate-400 hover:text-slate-100 text-sm transition-colors"
            >
              {isMultiplayer ? 'Salir de la sala' : 'Volver al menú principal'}
            </button>
          </div>
        </div>

        {pauseOptionsOpen && (
          <OptionsDialog
            settings={hud.settings}
            reducedMotion={hud.reducedMotion}
            onUpdateSettings={onUpdateSettings}
            onClose={() => setPauseOptionsOpen(false)}
          />
        )}
      </div>
    );
  }

  if (hud.screen === 'gameover') {
    return (
      <div className="fixed inset-0 z-30 bg-[#120408]/90 flex items-center justify-center p-5">
        <div className="w-full max-w-md bg-[#0a060b] border border-red-900/80 rounded-xl p-6 space-y-5">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold tracking-wider text-red-400">DERROTA</p>
            <h2 className="font-display text-4xl font-bold text-slate-50">
              El Umbral te alcanzó
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              La oscuridad cerró el paso antes de alcanzar la grieta. Mantén el haz intenso sobre
              la criatura para paralizarla y pide a {hud.allyName} que la distraiga.
            </p>
          </div>

          <div className="text-xs text-slate-400 flex items-center gap-2 border-y border-red-950/80 py-3">
            <span>
              Punto de control: <strong className="text-slate-200">{hud.activeCheckpointLabel}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Portal a <strong className="font-mono-tabular text-slate-200">{hud.portalDistance}m</strong>
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={onRetryCheckpoint}
              className="flex-1 py-3 px-4 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reintentar control</span>
            </button>
            <button
              type="button"
              onClick={() => onStartForestDirect(false)}
              className="py-3 px-4 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-200 text-sm font-medium transition-colors whitespace-nowrap"
            >
              Reiniciar nivel
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (hud.screen === 'prototype_complete') {
    return (
      <div className="fixed inset-0 z-30 bg-[#040914]/92 flex items-center justify-center p-5 overflow-y-auto">
        <div className="w-full max-w-lg bg-[#070e1c] border border-sky-800/70 rounded-xl p-6 space-y-5">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold tracking-wider text-sky-400">
              PROTOTIPO COMPLETADO · NIVELES 1 Y 2
            </p>
            <h2 className="font-display text-4xl font-bold text-slate-50">
              Saliste del Bosque Invertido
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              {hud.playerName} y {hud.allyName} cruzaron la primera grieta hacia el perímetro de
              Valdeluna. La base técnica ya está preparada para incorporar los siguientes capítulos.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 border-y border-slate-800 py-3 text-center">
            <div>
              <p className="text-xs text-slate-400">Pilas</p>
              <p className="font-mono-tabular text-lg font-semibold text-slate-100">
                {hud.batteriesCollected}/{hud.totalBatteries}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Aturdidos</p>
              <p className="font-mono-tabular text-lg font-semibold text-sky-300">
                {hud.enemiesStunnedCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Bate</p>
              <p className="text-lg font-semibold text-slate-100">
                {hud.hasBat ? 'Sí' : 'No'}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => onStartForestDirect(false)}
              className="flex-1 py-3 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-sm font-semibold transition-colors whitespace-nowrap"
            >
              Volver a jugar Nivel 2
            </button>
            <button
              type="button"
              onClick={onReturnToTitle}
              className="py-3 px-4 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-200 text-sm font-medium transition-colors whitespace-nowrap"
            >
              Menú principal
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
