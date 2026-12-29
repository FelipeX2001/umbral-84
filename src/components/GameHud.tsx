import React, { useEffect, useRef, useState } from 'react';
import {
  BatteryCharging,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  FastForward,
  Flame,
  Flashlight,
  Gamepad2,
  Heart,
  KeyRound,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  Package,
  Pause,
  Phone,
  Radio,
  RotateCcw,
  Send,
  Tv,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { CrtStaticCanvas } from './CapturedConsole';
import { TownMap, sortTownFuseLocations } from './TownMap';
import { MultiplayerVictoryInfo } from '../game/net/multiplayerClient';
import { GameHudState, Postura } from '../game/types';
import { MAX_CHAT_LENGTH, ChatMessage, RoomPlayerInfo, formatClockMMSS } from '../shared/protocol';

const POSTURE_LABELS: Record<Postura, string> = {
  de_pie: 'De pie',
  agachado: 'Agachado',
  acostado: 'Acostado',
};

const VoiceLevelBars: React.FC<{ nivel: 0 | 1 | 2 | 3 }> = ({ nivel }) => {
  const activeClass =
    nivel === 3
      ? 'bg-red-400'
      : nivel === 2
        ? 'bg-amber-300'
        : nivel === 1
          ? 'bg-emerald-300'
          : 'bg-current/25';
  return (
    <span
      className="inline-flex items-end gap-[2px] h-3.5 shrink-0"
      aria-label={
        nivel === 3
          ? 'Nivel de voz: grito'
          : nivel === 2
            ? 'Nivel de voz: normal'
            : nivel === 1
              ? 'Nivel de voz: susurro'
              : 'Nivel de voz: silencio'
      }
    >
      <span className={`w-[3px] h-[5px] rounded-[1px] ${nivel >= 1 ? activeClass : 'bg-current/25'}`} />
      <span className={`w-[3px] h-[9px] rounded-[1px] ${nivel >= 2 ? activeClass : 'bg-current/25'}`} />
      <span className={`w-[3px] h-[13px] rounded-[1px] ${nivel >= 3 ? activeClass : 'bg-current/25'}`} />
    </span>
  );
};

const PostureSilhouetteIcon: React.FC<{ postura: Postura; className?: string }> = ({
  postura,
  className = 'w-4 h-4',
}) => {
  if (postura === 'agachado') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
        <circle cx="14.5" cy="7.5" r="2.2" />
        <path d="M13 10.5 L9.5 13.5 L12.5 16.5 L11.5 20.5" />
        <path d="M9.5 13.5 L7.5 18.5" />
        <path d="M13 11.5 L17 13" />
      </svg>
    );
  }
  if (postura === 'acostado') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
        <circle cx="18.5" cy="14.5" r="2.1" />
        <path d="M16 16 L8.5 16.5 L3.5 18" />
        <path d="M15.5 16.2 L17.5 19" />
        <path d="M8.5 16.5 L5.5 19" />
        <line x1="2.5" y1="20.5" x2="21.5" y2="20.5" strokeOpacity="0.45" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle cx="12" cy="5.2" r="2.2" />
      <path d="M12 8.2 V14.2" />
      <path d="M8.8 11.2 L12 9.8 L15.2 11.2" />
      <path d="M12 14.2 L9.5 20.5" />
      <path d="M12 14.2 L14.5 20.5" />
    </svg>
  );
};

interface GameHudProps {
  hud: GameHudState;
  showTouchControls: boolean;
  onToggleTouchControls: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onSkipIntro: () => void;
  onAllyDistract: () => void;
  onInteract: () => void;
  onInteractHoldChange?: (held: boolean) => void;
  onChatFocusChange?: (focused: boolean) => void;
  chatMessages?: ChatMessage[];
  myPlayerId?: string | null;
  multiplayerPlayers?: RoomPlayerInfo[];
  isMultiplayerHost?: boolean;
  victory?: MultiplayerVictoryInfo | null;
  onSendChat?: (text: string) => void;
  onReturnToLobby?: () => void;
  onLeaveMultiplayerRoom?: () => void;
  onCloseControlRoomStation?: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  showTouchControls,
  onToggleTouchControls,
  onToggleMute,
  onPause,
  onSkipIntro,
  onAllyDistract,
  onInteract,
  onInteractHoldChange,
  onChatFocusChange,
  chatMessages = [],
  myPlayerId = null,
  multiplayerPlayers = [],
  isMultiplayerHost = false,
  victory = null,
  onSendChat,
  onReturnToLobby,
  onLeaveMultiplayerRoom,
  onCloseControlRoomStation,
}) => {
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const [chatExpanded, setChatExpanded] = useState(!showTouchControls);
  const [chatDraft, setChatDraft] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const holdInteractPointerIdRef = useRef<number | null>(null);

  const canUseChat = Boolean(hud.multiplayer?.canUseChat);
  const matchVictory = Boolean(hud.multiplayer?.matchVictory || victory);
  const isPrologoHoldInteract = Boolean(hud.multiplayer?.prologoInteractIsHold);
  const speakingNames = (hud.multiplayer?.voiceSpeakingIds ?? [])
    .map((id) => multiplayerPlayers.find((p) => p.id === id)?.name)
    .filter((name): name is string => Boolean(name));
  const voiceFailedNames = hud.multiplayer?.voiceFailedNames ?? [];

  useEffect(() => {
    if (!canUseChat || !chatExpanded) {
      onChatFocusChange?.(false);
    }
  }, [canUseChat, chatExpanded, onChatFocusChange]);

  useEffect(() => {
    if (!isPrologoHoldInteract && holdInteractPointerIdRef.current !== null) {
      holdInteractPointerIdRef.current = null;
      onInteractHoldChange?.(false);
    }
  }, [isPrologoHoldInteract, onInteractHoldChange]);

  useEffect(() => {
    if (chatExpanded && canUseChat) {
      chatEndRef.current?.scrollIntoView({ behavior: hud.reducedMotion ? 'auto' : 'smooth' });
    }
  }, [chatMessages.length, chatExpanded, canUseChat, hud.reducedMotion]);

  const [shoutBorder, setShoutBorder] = useState(false);
  const [voiceWarningText, setVoiceWarningText] = useState<string | null>(null);
  const shoutTimerRef = useRef<number | null>(null);
  const voiceWarningTimerRef = useRef<number | null>(null);
  const voiceWarningShownMatchRef = useRef<string | null>(null);

  const mpHud = hud.multiplayer;
  const showVoiceBars = Boolean(
    hud.screen === 'playing' && mpHud && mpHud.vozAtraeMonstruos && mpHud.voiceMicActive,
  );
  const voiceNivel: 0 | 1 | 2 | 3 = mpHud?.nivelVoz ?? 0;

  useEffect(() => {
    return () => {
      if (shoutTimerRef.current !== null) {
        window.clearTimeout(shoutTimerRef.current);
        shoutTimerRef.current = null;
      }
      if (voiceWarningTimerRef.current !== null) {
        window.clearTimeout(voiceWarningTimerRef.current);
        voiceWarningTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!showVoiceBars) {
      if (shoutTimerRef.current !== null) {
        window.clearTimeout(shoutTimerRef.current);
        shoutTimerRef.current = null;
      }
      setShoutBorder(false);
      return;
    }
    if (voiceNivel === 3) {
      setShoutBorder(true);
      if (shoutTimerRef.current !== null) {
        window.clearTimeout(shoutTimerRef.current);
      }
      shoutTimerRef.current = window.setTimeout(() => {
        shoutTimerRef.current = null;
        setShoutBorder(false);
      }, 600);
    }
  }, [showVoiceBars, voiceNivel]);

  useEffect(() => {
    if (!mpHud || mpHud.isIntro) {
      voiceWarningShownMatchRef.current = null;
      if (voiceWarningTimerRef.current !== null) {
        window.clearTimeout(voiceWarningTimerRef.current);
        voiceWarningTimerRef.current = null;
      }
      setVoiceWarningText(null);
      return;
    }
    if (hud.screen !== 'playing') {
      return;
    }
    if (
      !mpHud.vozAtraeMonstruos ||
      !mpHud.voiceMicActive ||
      !mpHud.voiceTransmitting ||
      mpHud.isPrologo
    ) {
      return;
    }
    if (voiceWarningShownMatchRef.current === mpHud.roomCode) {
      return;
    }
    voiceWarningShownMatchRef.current = mpHud.roomCode;
    setVoiceWarningText(
      mpHud.role === 'capturado'
        ? 'Tu voz sale por su radio. Si gritas, lo delatas.'
        : 'Aquí te oyen. Habla bajito.',
    );
    if (voiceWarningTimerRef.current !== null) {
      window.clearTimeout(voiceWarningTimerRef.current);
    }
    voiceWarningTimerRef.current = window.setTimeout(() => {
      voiceWarningTimerRef.current = null;
      setVoiceWarningText(null);
    }, 4000);
  }, [hud.screen, mpHud]);

  useEffect(() => {
    if (matchVictory && typeof document !== 'undefined' && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
  }, [matchVictory]);

  // Level 1 & Multiplayer Cinematic Intro Overlay
  if (hud.screen === 'cinematic_pool') {
    const mpIntro = hud.multiplayer?.isIntro ? hud.multiplayer : null;
    const bootSec = mpIntro?.capturedIntroBootSec ?? null;
    const isCapturedBoot = bootSec !== null;
    const crtPowered = bootSec !== null && bootSec >= 2.2;
    const CRT_BOOT_MESSAGE = 'SUJETO 05 EN CELDA. INSTALACIÓN MERIDIANO.';
    const typedChars =
      bootSec !== null && bootSec >= 2.75
        ? Math.min(CRT_BOOT_MESSAGE.length, Math.floor((bootSec - 2.75) * 11.5))
        : 0;
    const crtStaticOpacity =
      bootSec !== null && bootSec >= 2.2
        ? Math.max(0.16, 0.68 - Math.max(0, bootSec - 2.2) * 0.34)
        : 0;
    const crtFlashOpacity =
      bootSec !== null && bootSec >= 2.2 && bootSec < 2.65
        ? Math.max(0, 1 - (bootSec - 2.2) / 0.45)
        : 0;
    const cursorOn = bootSec !== null && Math.floor(bootSec * 2.4) % 2 === 0;

    return (
      <div className="fixed inset-0 pointer-events-none z-20 flex flex-col justify-between">
        {/* Captured player's 8 s dark cell -> CRT power-on boot screen (behind letterbox bars) */}
        {isCapturedBoot && (
          <div className="fixed inset-0 z-0 bg-black flex items-center justify-center p-5 sm:p-8 pointer-events-none">
            {crtPowered && (
              <div className="relative w-full max-w-2xl aspect-[16/10] sm:aspect-[16/9] rounded-xl border-2 border-emerald-800/70 bg-[#030b06] shadow-[0_0_55px_rgba(16,185,129,0.18)] overflow-hidden flex flex-col items-center justify-center px-6 sm:px-10">
                {/* Green phosphor snow settling after power-on */}
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{ opacity: crtStaticOpacity }}
                >
                  <CrtStaticCanvas reducedMotion={hud.reducedMotion} />
                </div>

                {/* CRT power-on horizontal beam flash */}
                {crtFlashOpacity > 0.01 && (
                  <div
                    className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-2 bg-emerald-200 blur-[2px] pointer-events-none"
                    style={{ opacity: crtFlashOpacity }}
                  />
                )}

                {/* Scanlines */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none opacity-45"
                  style={{
                    backgroundImage:
                      'repeating-linear-gradient(180deg, rgba(0,0,0,0.4) 0px, rgba(0,0,0,0.4) 2px, transparent 2px, transparent 4px)',
                  }}
                />

                {/* Terminal boot output */}
                <div className="relative z-10 w-full max-w-xl text-left font-mono">
                  {bootSec !== null && bootSec >= 2.5 && (
                    <p className="text-[11px] sm:text-xs tracking-[0.22em] text-emerald-500/80 mb-4 uppercase">
                      MERIDIANO-OS v1.4 // TERMINAL CELDA 05
                    </p>
                  )}
                  <p className="text-base sm:text-xl md:text-2xl font-semibold tracking-[0.12em] text-emerald-300 leading-relaxed drop-shadow-[0_0_10px_rgba(52,211,153,0.55)] min-h-[3.5rem]">
                    <span>{CRT_BOOT_MESSAGE.slice(0, typedChars)}</span>
                    {bootSec !== null && bootSec >= 2.55 && (
                      <span
                        className={`inline-block w-2.5 h-5 sm:h-6 align-middle ml-1 bg-emerald-300 ${
                          cursorOn ? 'opacity-95' : 'opacity-0'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Top letterbox bar */}
        <div
          data-ui-control="true"
          className="relative z-10 pointer-events-auto bg-[#03060d]/92 border-b border-slate-800/70 px-3 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2.5 sm:gap-4"
        >
          <div className="flex items-center gap-2 sm:gap-3 text-xs sm:text-sm text-slate-300 min-w-0">
            <span className="font-display text-base sm:text-lg tracking-wider leading-[1.2] pt-[0.06em] text-slate-100 whitespace-nowrap">
              NO MAÚLLES
            </span>
            <span aria-hidden="true" className="text-slate-600 hidden sm:inline">·</span>
            <span className="text-slate-400 truncate hidden sm:inline">{hud.cinematicPhaseLabel}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleMute}
              className="w-11 h-11 rounded-lg bg-slate-900/90 border border-slate-700/70 text-slate-200 hover:bg-slate-800 active:bg-slate-700 flex items-center justify-center transition-colors"
              aria-label={hud.muted ? 'Activar sonido' : 'Silenciar sonido'}
            >
              {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onSkipIntro}
              aria-pressed={mpIntro ? mpIntro.hasVotedSkipIntro : undefined}
              className={`min-h-[44px] px-4 py-2 rounded-lg border text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 touch-manipulation ${
                mpIntro?.hasVotedSkipIntro
                  ? 'bg-emerald-950/90 border-emerald-500/80 text-emerald-200'
                  : 'bg-slate-900/95 border-slate-600/85 text-slate-100 hover:bg-slate-800 active:bg-slate-700'
              }`}
            >
              {mpIntro ? (
                <>
                  <span>
                    Omitir ({mpIntro.introSkipVotes} de {Math.max(1, mpIntro.introSkipEligible)})
                  </span>
                  {mpIntro.hasVotedSkipIntro ? (
                    <Check className="w-4 h-4 text-emerald-300" />
                  ) : (
                    <FastForward className="w-3.5 h-3.5" />
                  )}
                </>
              ) : (
                <>
                  <span>Saltar intro</span>
                  <FastForward className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>

        {/* Bottom letterbox bar + Subtitles (strictly separated from top Skip control) */}
        <div className="relative z-10 bg-[#03060d]/92 border-t border-slate-800/70 px-4 sm:px-8 py-4 flex flex-col items-center gap-3">
          {hud.subtitle ? (
            <div className="max-w-2xl text-center">
              <p
                className={`text-xs font-semibold tracking-wide mb-1 ${
                  hud.subtitle.tone === 'warning'
                    ? 'text-red-400'
                    : hud.subtitle.tone === 'ally'
                      ? 'text-sky-300'
                      : 'text-slate-400'
                }`}
              >
                {hud.subtitle.speaker}
              </p>
              <p className="text-sm sm:text-base text-slate-100 leading-relaxed">
                {hud.subtitle.text}
              </p>
            </div>
          ) : (
            <div className="h-10" />
          )}

          {/* Subtle progress track */}
          <div className="w-full max-w-md h-1 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-red-600 transition-transform duration-150 origin-left"
              style={{ transform: `scaleX(${hud.cinematicProgress})` }}
            />
          </div>
        </div>
      </div>
    );
  }

  if (hud.screen !== 'playing') return null;
  if (hud.multiplayer?.role === 'capturado') {
    if (!hud.multiplayer.controlRoomActive) {
      return null;
    }
    const activeStation = hud.multiplayer.controlRoomStation;
    const isPhoneOpen = activeStation === 'phone';
    const isZoomedOther = Boolean(activeStation && !isPhoneOpen);
    const isCapturadoPrologo = hud.multiplayer.isPrologo;
    const isCapturadoIntro = hud.multiplayer.isIntro;
    const skipVotes = isCapturadoPrologo
      ? hud.multiplayer.prologoSkipVotes
      : hud.multiplayer.introSkipVotes;
    const skipEligible = isCapturadoPrologo
      ? hud.multiplayer.prologoSkipEligible
      : hud.multiplayer.introSkipEligible;
    const hasVotedSkip = isCapturadoPrologo
      ? hud.multiplayer.hasVotedSkipPrologo
      : hud.multiplayer.hasVotedSkipIntro;
    return (
      <div className="fixed inset-0 pointer-events-none z-20">
        {shoutBorder && (
          <div
            aria-hidden="true"
            className={`pointer-events-none fixed inset-0 z-10 border-[4px] border-red-500/85 ${
              hud.reducedMotion ? 'transition-none' : 'shadow-[inset_0_0_24px_rgba(239,68,68,0.4)]'
            }`}
          />
        )}
        {voiceWarningText && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none fixed top-14 left-1/2 -translate-x-1/2 z-30 max-w-[92vw] px-3.5 py-2 rounded-lg bg-[#190909]/92 border border-red-500/65 text-xs font-semibold text-red-100 text-center shadow-lg"
          >
            {voiceWarningText}
          </div>
        )}
        {/* Minimal Control Room Top Bar: clock & hearts (hidden in prologue/intro), objective/skip in prologue, connection warning, mute & pause */}
        <header
          data-ui-control="true"
          className="pointer-events-auto fixed top-0 inset-x-0 px-3 sm:px-5 py-2.5 bg-[#030a06]/88 border-b border-emerald-500/30 flex items-center justify-between gap-2 sm:gap-3"
        >
          <div className="flex items-center gap-2 sm:gap-3 text-xs text-emerald-200 min-w-0">
            {isCapturadoPrologo || isCapturadoIntro ? (
              <span className="px-2.5 py-1 rounded-md border bg-[#04180c]/95 border-emerald-500/45 text-emerald-100 font-medium truncate">
                {isCapturadoPrologo ? hud.objectiveText : 'Tus amigos están despertando...'}
              </span>
            ) : (
              <>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-mono-tabular font-semibold ${
                    hud.multiplayer.remainingSec <= 120
                      ? 'bg-red-950/75 border-red-500/60 text-red-200'
                      : 'bg-[#04180c]/95 border-emerald-500/45 text-emerald-200'
                  }`}
                  title="Tiempo restante de la partida"
                >
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>{formatClockMMSS(hud.multiplayer.remainingSec)}</span>
                </span>

                {hud.multiplayer.isPueblo ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border bg-[#04180c]/95 border-emerald-500/45 text-emerald-200 font-semibold font-mono-tabular">
                    <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>
                      Valdeluna · {hud.townHud?.puestos ?? 0}/{hud.townHud?.total ?? 3}
                    </span>
                  </span>
                ) : (
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-mono-tabular font-semibold ${
                      hud.multiplayer.burnedHearts >= hud.multiplayer.heartsRequired
                        ? 'bg-emerald-950/80 border-emerald-400/75 text-emerald-200'
                        : 'bg-[#04180c]/95 border-emerald-500/45 text-emerald-200'
                    }`}
                    title="Corazones quemados"
                  >
                    <Flame
                      className={`w-3.5 h-3.5 shrink-0 ${
                        hud.multiplayer.burnedHearts >= hud.multiplayer.heartsRequired
                          ? 'text-emerald-400'
                          : 'text-amber-400'
                      }`}
                    />
                    <span>
                      {hud.multiplayer.burnedHearts}/{hud.multiplayer.heartsRequired}
                    </span>
                  </span>
                )}
              </>
            )}

            {(hud.multiplayer.connectionStatus === 'reconnecting' ||
              hud.multiplayer.connectionStatus === 'unavailable') && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-950/85 border border-amber-500/65 text-amber-200 text-[11px] whitespace-nowrap">
                <WifiOff className="w-3 h-3 shrink-0" />
                <span>Reconectando...</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {(isCapturadoPrologo || isCapturadoIntro) && (
              <button
                type="button"
                onClick={onSkipIntro}
                aria-pressed={hasVotedSkip}
                className={`h-9 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 touch-manipulation ${
                  hasVotedSkip
                    ? 'bg-emerald-950/90 border-emerald-400/80 text-emerald-200'
                    : 'bg-[#04160b]/95 border-emerald-500/50 text-emerald-100 hover:bg-emerald-950/80'
                }`}
              >
                <span>
                  Omitir ({skipVotes} de {Math.max(1, skipEligible)})
                </span>
                {hasVotedSkip ? (
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                ) : (
                  <FastForward className="w-3.5 h-3.5" />
                )}
              </button>
            )}
            {hud.multiplayer.voiceMicActive && (
              <span
                className={`inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg border text-[11px] font-semibold whitespace-nowrap ${
                  hud.multiplayer.voiceSpeakingLocal || hud.multiplayer.voiceTransmitting
                    ? 'bg-emerald-950/95 border-emerald-400/80 text-emerald-200'
                    : 'bg-[#04160b]/90 border-emerald-500/35 text-emerald-300/80'
                }`}
                title={
                  hud.settings.voiceMode === 'ptt'
                    ? 'Mantén G para hablar'
                    : 'Micrófono abierto'
                }
              >
                {hud.multiplayer.voiceCanTransmit ? (
                  <Mic className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <MicOff className="w-3.5 h-3.5 shrink-0" />
                )}
                {showVoiceBars && <VoiceLevelBars nivel={voiceNivel} />}
                {hud.settings.voiceMode === 'ptt' && <span className="hidden sm:inline">G</span>}
              </span>
            )}
            <button
              type="button"
              onClick={onToggleTouchControls}
              className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors ${
                showTouchControls
                  ? 'bg-emerald-950/90 border-emerald-400/60 text-emerald-200'
                  : 'bg-[#04160b]/90 border-emerald-500/35 text-emerald-300 hover:bg-emerald-950/70'
              }`}
              title="Alternar controles táctiles"
              aria-label="Alternar controles táctiles"
            >
              <Gamepad2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              className="w-9 h-9 rounded-lg bg-[#04160b]/90 border border-emerald-500/35 text-emerald-200 hover:bg-emerald-950/70 flex items-center justify-center transition-colors"
              aria-label={hud.muted ? 'Activar sonido' : 'Silenciar sonido'}
            >
              {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onPause}
              className="w-9 h-9 rounded-lg bg-[#04160b]/90 border border-emerald-500/35 text-emerald-200 hover:bg-emerald-950/70 flex items-center justify-center transition-colors"
              aria-label="Pausar juego"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Portal Closing Countdown Banner inside Control Room during Prologue */}
        {isCapturadoPrologo &&
          hud.multiplayer.prologoClosingSec !== null &&
          hud.multiplayer.prologoClosingSec !== undefined && (
            <div className="fixed top-16 left-1/2 -translate-x-1/2 z-20 px-4 py-1.5 rounded-lg bg-sky-950/92 border border-sky-400/75 text-sky-100 text-xs sm:text-sm font-semibold font-mono-tabular shadow-xl whitespace-nowrap">
              El portal se cierra en {hud.multiplayer.prologoClosingSec} s
            </div>
          )}

        {/* Active speakers / voice error strip inside Control Room */}
        {(speakingNames.length > 0 || voiceFailedNames.length > 0) && (
          <div className="fixed top-14 left-3 z-20 flex flex-col items-start gap-1 pointer-events-none">
            {speakingNames.map((name) => (
              <span
                key={name}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#04180c]/90 border border-emerald-400/60 text-emerald-200 text-[11px] font-semibold"
              >
                <Mic className="w-3 h-3 text-emerald-400 shrink-0" />
                <span>{name}</span>
              </span>
            ))}
            {voiceFailedNames.length > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-950/90 border border-amber-500/65 text-amber-200 text-[11px] font-semibold">
                <MicOff className="w-3 h-3 text-amber-400 shrink-0" />
                <span>Sin voz con {voiceFailedNames.join(', ')}</span>
              </span>
            )}
          </div>
        )}

        {/* Multiplayer Debug Stats Overlay (toggled with P inside 3D Control Room) */}
        {hud.debugStats?.visible && (
          <div className="fixed left-3 top-14 z-20 px-3 py-2 rounded-md bg-[#030b06]/92 border border-emerald-500/45 text-[11px] font-mono-tabular text-emerald-100 leading-relaxed pointer-events-none">
            <div className="text-emerald-300 font-semibold">
              FPS {hud.debugStats.fps} · Tri {hud.debugStats.triangles.toLocaleString('es-ES')} · Calls{' '}
              {hud.debugStats.calls}
            </div>
            <div className="text-emerald-200/90">
              Geo {hud.debugStats.geometries} · Tex {hud.debugStats.textures} · Prog {hud.debugStats.programs}
            </div>
            <div className="text-emerald-200/80">
              Pos X {hud.debugStats.x.toFixed(2)} · Y {hud.debugStats.y.toFixed(2)} · Z{' '}
              {hud.debugStats.z.toFixed(2)}
            </div>
            <div className="text-[10px] text-emerald-400/75">R Estación · P Ocultar</div>
          </div>
        )}

        {/* Contextual Interact Button (Desktop, walking only) */}
        {!showTouchControls && !activeStation && hud.interactPrompt && (
          <button
            type="button"
            data-ui-control="true"
            onClick={onInteract}
            className="pointer-events-auto fixed left-1/2 -translate-x-1/2 bottom-20 z-20 min-h-12 px-5 py-2.5 rounded-xl bg-[#04140a]/94 hover:bg-[#072111] border-2 border-emerald-400/80 text-emerald-50 text-sm font-semibold flex items-center gap-3 shadow-xl transition-colors"
          >
            <kbd className="min-w-7 h-7 px-2 rounded-md bg-emerald-500/20 border border-emerald-300/80 text-emerald-200 font-bold text-xs flex items-center justify-center">
              R
            </kbd>
            <span className="whitespace-nowrap tracking-wide">{hud.interactPrompt}</span>
          </button>
        )}

        {/* Valdeluna Captured Map & Fuse Info Overlay inside 3D Control Room (table or console station) */}
        {hud.multiplayer.isPueblo &&
          (activeStation === 'table' || activeStation === 'console') &&
          !matchVictory &&
          (() => {
            const puestos = hud.townHud?.puestos ?? 0;
            const total = Math.max(1, hud.townHud?.total ?? 3);
            const porton = Math.max(0, Math.min(1, hud.townHud?.porton ?? 0));
            const lugaresOrdenados = sortTownFuseLocations(hud.townHud?.lugares ?? []);
            return (
              <div
                data-ui-control="true"
                className="pointer-events-auto fixed inset-x-2 top-14 bottom-2 sm:inset-x-4 sm:top-16 sm:bottom-4 z-20 flex items-center justify-center"
              >
                <div className="w-full max-w-4xl h-full max-h-[680px] rounded-xl border border-emerald-400/65 bg-[#031108]/95 shadow-2xl flex flex-col overflow-hidden font-mono">
                  <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-emerald-500/35 bg-[#04190c] shrink-0">
                    <div className="min-w-0 flex items-center gap-2">
                      <Radio className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="text-xs sm:text-sm font-bold uppercase tracking-wider text-emerald-100 truncate">
                        Plano de Valdeluna · Capturado
                      </span>
                    </div>
                    {onCloseControlRoomStation && (
                      <button
                        type="button"
                        onClick={onCloseControlRoomStation}
                        className="h-9 px-3 rounded-lg border border-emerald-400/70 bg-emerald-950/90 hover:bg-emerald-900/90 text-emerald-100 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 shrink-0 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Volver</span>
                      </button>
                    )}
                  </div>

                  <div className="flex-1 min-h-0 flex flex-col md:flex-row gap-3 p-3 sm:p-4 overflow-y-auto md:overflow-hidden">
                    <div className="flex-1 min-h-[260px] md:min-h-0 flex items-center justify-center">
                      <TownMap
                        mode="captured"
                        lugares={hud.townHud?.lugares ?? []}
                        reducedMotion={hud.reducedMotion}
                        className="h-full max-h-[540px] md:max-h-full w-auto max-w-full"
                      />
                    </div>

                    <div className="md:w-64 shrink-0 flex flex-col gap-3 rounded-lg border border-emerald-500/35 bg-[#020d06]/95 p-3.5 text-left">
                      <div>
                        <div className="text-[10px] tracking-[0.2em] uppercase text-emerald-400 font-bold">
                          Objetivo actual
                        </div>
                        <p className="mt-1 text-xs sm:text-sm font-bold text-emerald-100 leading-snug">
                          {hud.townHud?.objetivo || hud.objectiveText}
                        </p>
                      </div>

                      <div className="pt-2.5 border-t border-emerald-500/25 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-emerald-400/90">
                          <span>Fusiblera</span>
                          <span className="font-mono-tabular font-bold text-emerald-200">
                            {puestos}/{total}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {Array.from({ length: total }).map((_, idx) => {
                            const placed = idx < puestos;
                            return (
                              <div
                                key={idx}
                                className={`h-7 rounded border flex items-center justify-center text-[11px] font-bold font-mono-tabular ${
                                  placed
                                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100'
                                    : 'bg-[#031208] border-emerald-500/30 text-emerald-600'
                                }`}
                              >
                                {placed ? 'OK' : `F${idx + 1}`}
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {porton > 0 && (
                        <div className="pt-2 border-t border-emerald-500/25 space-y-1">
                          <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-emerald-300">
                            <span>{porton >= 1 ? 'Portón abierto' : 'Abriendo portón'}</span>
                            <span className="font-mono-tabular font-bold">
                              {Math.round(porton * 100)}%
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-emerald-950/90 overflow-hidden border border-emerald-500/35">
                            <div
                              className="h-full bg-emerald-400 transition-[width] duration-150"
                              style={{ width: `${Math.round(porton * 100)}%` }}
                            />
                          </div>
                        </div>
                      )}

                      <div className="pt-2.5 border-t border-emerald-500/25 flex-1 min-h-0 flex flex-col">
                        <div className="text-[11px] uppercase tracking-wider text-amber-300 font-bold mb-1.5">
                          Fusibles por encontrar
                        </div>
                        {lugaresOrdenados.length > 0 ? (
                          <ul className="space-y-1.5 text-xs">
                            {lugaresOrdenados.map((lugar, i) => {
                              const carried = lugar === 'Lo lleva un compañero';
                              return (
                                <li
                                  key={`${lugar}-${i}`}
                                  className={`px-2.5 py-1.5 rounded border flex items-center gap-2 ${
                                    carried
                                      ? 'bg-sky-950/50 border-sky-400/45 text-sky-200'
                                      : 'bg-amber-950/35 border-amber-400/45 text-amber-100'
                                  }`}
                                >
                                  <Zap
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      carried ? 'text-sky-300' : 'text-amber-300'
                                    }`}
                                  />
                                  <span className="leading-snug">{lugar}</span>
                                </li>
                              );
                            })}
                          </ul>
                        ) : (
                          <p className="text-xs text-emerald-300/85">
                            {puestos >= total
                              ? 'Todos los fusibles están colocados en la planta eléctrica.'
                              : 'Sin lecturas de fusibles en este momento.'}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

        {/* Active Station Banner (Console / Clocks / Table Map) */}
        {isZoomedOther &&
          !(
            hud.multiplayer.isPueblo &&
            (activeStation === 'table' || activeStation === 'console')
          ) && (
            <div
              data-ui-control="true"
              className="pointer-events-auto fixed left-1/2 -translate-x-1/2 bottom-4 sm:bottom-6 z-20 w-[min(560px,92vw)] px-3.5 py-2.5 rounded-xl bg-[#031108]/92 border border-emerald-400/65 flex items-center justify-between gap-3 shadow-2xl font-mono"
            >
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold text-emerald-100 truncate">
                  {hud.multiplayer.controlRoomStationLabel ?? 'Estación'}
                </p>
                {activeStation === 'table' &&
                  hud.multiplayer.controlRoomMapHasFragments &&
                  hud.multiplayer.controlRoomMapCooldownSec > 0 && (
                    <p className="text-[11px] text-amber-300">
                      Puedes mover la marca en {hud.multiplayer.controlRoomMapCooldownSec} s
                    </p>
                  )}
              </div>
              {onCloseControlRoomStation && (
                <button
                  type="button"
                  onClick={onCloseControlRoomStation}
                  className="h-9 px-3 rounded-lg border border-emerald-400/70 bg-emerald-950/90 hover:bg-emerald-900/90 text-emerald-100 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 shrink-0 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Volver</span>
                </button>
              )}
            </div>
          )}

        {/* Subtitle / Chat alert / Door locked message */}
        {hud.subtitle && (
          <div
            className={`fixed left-1/2 -translate-x-1/2 z-20 w-[min(520px,92vw)] px-4 py-2.5 rounded-lg bg-[#030b06]/92 border border-emerald-500/45 text-center ${
              showTouchControls || isPhoneOpen ? 'top-16' : isZoomedOther ? 'bottom-20 sm:bottom-24' : 'bottom-6'
            }`}
          >
            <p className="text-[11px] font-semibold tracking-wide mb-0.5 text-emerald-400">
              {hud.subtitle.speaker}
            </p>
            <p className="text-xs sm:text-sm text-emerald-100 leading-snug">{hud.subtitle.text}</p>
          </div>
        )}

        {/* Victory Overlay (must work even when console is closed) */}
        {matchVictory && (
          <div
            data-ui-control="true"
            className="pointer-events-auto fixed inset-0 z-40 bg-[#010703]/90 flex items-center justify-center p-4"
          >
            <div className="w-full max-w-md rounded-lg border-2 border-emerald-400/80 bg-[#031409] p-6 text-center space-y-5 shadow-[0_0_45px_rgba(52,211,153,0.22)] font-mono">
              <div className="text-xs tracking-[0.25em] uppercase text-emerald-400 font-bold">
                {hud.multiplayer.isPueblo
                  ? 'PORTÓN NORTE ABIERTO · VALDELUNA'
                  : 'SEÑAL RESTAURADA · PORTAL ABIERTO'}
              </div>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-emerald-100">
                {hud.multiplayer.isPueblo ? 'Escaparon de Valdeluna' : '¡ESCAPARON DEL OTRO LADO!'}
              </h2>
              <p className="text-xs sm:text-sm text-emerald-300/90 leading-relaxed">
                {hud.multiplayer.isPueblo
                  ? 'Todos los rescatadores devolvieron la luz a la planta y cruzaron el portón norte a tiempo.'
                  : 'Todos los rescatadores quemaron los corazones y cruzaron el portal a tiempo.'}
              </p>
              {hud.multiplayer.isPueblo ? (
                <div className="rounded border border-emerald-500/35 bg-[#020d06] p-3.5 text-center">
                  <div className="text-[10px] text-emerald-500 uppercase">Tiempo total</div>
                  <div className="font-mono-tabular text-xl font-bold text-emerald-200 mt-0.5">
                    {formatClockMMSS(victory?.elapsedSec ?? 0)}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 text-left">
                  <div className="rounded border border-emerald-500/35 bg-[#020d06] p-3">
                    <div className="text-[10px] text-emerald-500 uppercase">Tiempo total</div>
                    <div className="font-mono-tabular text-lg font-bold text-emerald-200 mt-0.5">
                      {formatClockMMSS(victory?.elapsedSec ?? 0)}
                    </div>
                  </div>
                  <div className="rounded border border-emerald-500/35 bg-[#020d06] p-3">
                    <div className="text-[10px] text-emerald-500 uppercase">Corazones quemados</div>
                    <div className="font-mono-tabular text-lg font-bold text-emerald-200 mt-0.5">
                      {victory?.burnedHearts.length ?? hud.multiplayer.burnedHearts}/
                      {hud.multiplayer.heartsRequired}
                    </div>
                  </div>
                </div>
              )}
              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                {isMultiplayerHost && onReturnToLobby && (
                  <button
                    type="button"
                    onClick={onReturnToLobby}
                    className="flex-1 py-3 px-4 rounded bg-emerald-500 hover:bg-emerald-400 text-[#021207] text-xs sm:text-sm font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Volver a la sala</span>
                  </button>
                )}
                {onLeaveMultiplayerRoom && (
                  <button
                    type="button"
                    onClick={onLeaveMultiplayerRoom}
                    className="flex-1 py-3 px-4 rounded bg-[#020d06] border border-emerald-500/45 hover:bg-emerald-950/60 text-emerald-200 text-xs sm:text-sm font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Salir al menú</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  const healthPct = Math.max(0, Math.min(100, (hud.health / hud.maxHealth) * 100));
  const staminaPct = Math.max(0, Math.min(100, (hud.stamina / hud.maxStamina) * 100));
  const batteryPct = Math.max(0, Math.min(100, (hud.battery / hud.maxBattery) * 100));
  const distractReady = hud.allyDistractCooldown <= 0.1;
  const isPrologo = Boolean(hud.multiplayer?.isPrologo);
  const isPueblo = Boolean(hud.multiplayer?.isPueblo);
  const prologoWaitingOthers = Boolean(hud.multiplayer?.prologoWaitingOthers);
  const townWaitingOthers = Boolean(hud.multiplayer?.townWaitingOthers);
  const prologoClosingSec = hud.multiplayer?.prologoClosingSec ?? null;
  const prologoValveTurning = hud.multiplayer?.prologoValveTurning ?? null;
  const prologoValveProgress = hud.multiplayer?.prologoValveProgress ?? 0;
  const prologoValveNeedPartner = Boolean(hud.multiplayer?.prologoValveNeedPartner);

  return (
    <div className="fixed inset-0 pointer-events-none z-20">
      {shoutBorder && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 z-10 border-[4px] border-red-500/85 ${
            hud.reducedMotion ? 'transition-none' : 'shadow-[inset_0_0_24px_rgba(239,68,68,0.4)]'
          }`}
        />
      )}
      {voiceWarningText && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed top-14 left-1/2 -translate-x-1/2 z-30 max-w-[92vw] px-3.5 py-2 rounded-lg bg-[#190909]/92 border border-red-500/65 text-xs font-semibold text-red-100 text-center shadow-lg"
        >
          {voiceWarningText}
        </div>
      )}
      {/* Prologue Portal Closing Countdown Banner */}
      {isPrologo && prologoClosingSec !== null && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-lg bg-sky-950/92 border border-sky-400/80 text-sky-100 text-xs sm:text-sm font-semibold font-mono-tabular shadow-xl whitespace-nowrap">
          El portal se cierra en {prologoClosingSec} s
        </div>
      )}

      {/* Prologue Waiting For Others Overlay (shown over black fade after crossing) */}
      {isPrologo && prologoWaitingOthers && (
        <div className="fixed inset-0 pointer-events-none z-20 flex flex-col items-center justify-center px-6 text-center">
          <p className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-slate-100 drop-shadow">
            Esperando a los demás
          </p>
        </div>
      )}

      {/* Prologue Valve Turning Circular Progress Ring */}
      {isPrologo && !prologoWaitingOthers && prologoValveTurning && (
        <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 pointer-events-none flex flex-col items-center gap-2.5">
          <div className="relative w-24 h-24 flex items-center justify-center rounded-full bg-[#050b16]/85 border border-sky-400/40 shadow-2xl">
            <svg viewBox="0 0 88 88" className="w-20 h-20 -rotate-90" aria-hidden="true">
              <circle
                cx="44"
                cy="44"
                r="36"
                fill="none"
                stroke="rgba(148,163,184,0.22)"
                strokeWidth="7"
              />
              <circle
                cx="44"
                cy="44"
                r="36"
                fill="none"
                stroke={prologoValveNeedPartner ? '#fbbf24' : '#38bdf8'}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 36}
                strokeDashoffset={
                  2 * Math.PI * 36 * (1 - Math.max(0, Math.min(1, prologoValveProgress)))
                }
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono-tabular text-base font-bold text-slate-50 leading-none">
                {Math.round(Math.max(0, Math.min(1, prologoValveProgress)) * 100)}%
              </span>
              <span className="text-[10px] uppercase tracking-wider text-sky-300 mt-0.5">
                Válvula {prologoValveTurning.toUpperCase()}
              </span>
            </div>
          </div>
          {prologoValveNeedPartner && (
            <div className="px-3.5 py-1.5 rounded-lg bg-amber-950/92 border border-amber-400/75 text-amber-100 text-xs font-semibold shadow-lg whitespace-nowrap">
              Falta alguien en la otra válvula
            </div>
          )}
        </div>
      )}
      {/* Wardrobe Slats ("rendijas") Framing Overlay when peeking out from inside a wardrobe */}
      {hud.hidingMode === 'wardrobe' && (
        <div className="fixed inset-0 pointer-events-none z-10 overflow-hidden" aria-hidden="true">
          {/* Dark interior wooden door frame edges */}
          <div className="absolute inset-x-0 top-0 h-[19vh] bg-gradient-to-b from-[#040302] via-[#090604]/96 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-[21vh] bg-gradient-to-t from-[#040302] via-[#090604]/96 to-transparent" />
          <div className="absolute inset-y-0 left-0 w-[14vw] bg-gradient-to-r from-[#040302] via-[#0a0705]/95 to-transparent" />
          <div className="absolute inset-y-0 right-0 w-[14vw] bg-gradient-to-l from-[#040302] via-[#0a0705]/95 to-transparent" />
          {/* Horizontal louvered wooden slats across top & bottom leaving a clear central peek band */}
          <div
            className="absolute inset-x-0 top-[14vh] h-[22vh] opacity-90"
            style={{
              backgroundImage:
                'repeating-linear-gradient(180deg, rgba(6,4,3,0.94) 0px, rgba(6,4,3,0.94) 15px, rgba(16,11,8,0.22) 15px, rgba(16,11,8,0.0) 27px)',
            }}
          />
          <div
            className="absolute inset-x-0 bottom-[14vh] h-[22vh] opacity-90"
            style={{
              backgroundImage:
                'repeating-linear-gradient(180deg, rgba(6,4,3,0.94) 0px, rgba(6,4,3,0.94) 15px, rgba(16,11,8,0.22) 15px, rgba(16,11,8,0.0) 27px)',
            }}
          />
          {/* Subtle vertical center stile shadow */}
          <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[3px] bg-[#050302]/45" />
        </div>
      )}

      {/* Subtle crosshair center aim dot + active heart burn progress (hidden during prologue) */}
      {!isPrologo && (
        <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center">
          <div
            className={`w-1.5 h-1.5 rounded-full transition-opacity duration-150 ${
              hud.flashlightFocused
                ? 'bg-sky-300 ring-4 ring-sky-400/30 opacity-95'
                : 'bg-slate-200/55 opacity-65'
            }`}
          />
        {hud.multiplayer && !isPueblo && hud.multiplayer.activeHeartBurnProgress > 0.02 && (
          <div className="mt-5 w-44 px-3 py-1.5 rounded-md bg-[#09040a]/90 border border-amber-500/70 shadow-lg">
            <div className="flex items-center justify-between text-[11px] font-semibold text-amber-200 mb-1">
              <span className="flex items-center gap-1">
                <Flame className="w-3.5 h-3.5 text-amber-400" />
                <span>Quemando corazón</span>
              </span>
              <span className="font-mono-tabular">
                {Math.round(hud.multiplayer.activeHeartBurnProgress * 100)}%
              </span>
            </div>
            <div className="h-1.5 w-full bg-slate-800 rounded-sm overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-red-500 to-amber-400 origin-left transition-transform duration-75"
                style={{
                  transform: `scaleX(${Math.max(0.03, Math.min(1, hud.multiplayer.activeHeartBurnProgress))})`,
                }}
              />
            </div>
          </div>
        )}
        </div>
      )}

      {/* Slim Top Status Bar (<= 12% mobile height, zero clutter) */}
      <header
        data-ui-control="true"
        className={`fixed top-0 inset-x-0 px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-3 ${
          showTouchControls
            ? 'hud-tactil py-1.5 pointer-events-none bg-gradient-to-b from-[#050912]/85 to-transparent'
            : 'pointer-events-auto py-2.5 bg-[#050912]/88 border-b border-slate-800/80'
        }`}
      >
        {/* Left: Health, Stamina & Flashlight Battery (health & battery hidden during prologue) */}
        <div className="flex items-center gap-2.5 sm:gap-4 min-w-0">
          {/* Health */}
          {!isPrologo && (
            <div className="flex items-center gap-1.5 sm:gap-2">
              <Heart
                className={`w-4 h-4 shrink-0 ${healthPct <= 35 ? 'text-red-500' : 'text-slate-300'}`}
              />
              <div className="w-16 sm:w-24">
                <div className="flex items-center justify-between text-[11px] text-slate-300 mb-0.5">
                  <span>Salud</span>
                  <span className="font-mono-tabular">{hud.health}%</span>
                </div>
                <div className="h-1.5 w-full bg-slate-800 rounded-sm overflow-hidden">
                  <div
                    className={`h-full transition-transform duration-150 origin-left ${
                      healthPct <= 35 ? 'bg-red-600' : 'bg-emerald-500'
                    }`}
                    style={{ transform: `scaleX(${healthPct / 100})` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Stamina / Posture */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <Wind
              className={`w-4 h-4 shrink-0 ${
                hud.exhausted
                  ? 'text-red-400'
                  : hud.postura === 'acostado'
                    ? 'text-teal-300'
                    : hud.postura === 'agachado'
                      ? 'text-emerald-300'
                      : 'text-slate-300'
              }`}
            />
            <div className="w-16 sm:w-24">
              <div className="flex items-center justify-between text-[11px] text-slate-300 mb-0.5">
                <span
                  className={
                    hud.exhausted
                      ? 'text-red-300'
                      : hud.postura === 'acostado'
                        ? 'text-teal-300'
                        : hud.postura === 'agachado'
                          ? 'text-emerald-300'
                          : ''
                  }
                >
                  {hud.exhausted
                    ? 'Sin aliento'
                    : hud.postura === 'acostado'
                      ? 'Acostado'
                      : hud.postura === 'agachado'
                        ? 'Sigilo'
                        : 'Energía'}
                </span>
                <span className="font-mono-tabular">{hud.stamina}%</span>
              </div>
              <div className="h-1.5 w-full bg-slate-800 rounded-sm overflow-hidden">
                <div
                  className={`h-full transition-transform duration-150 origin-left ${
                    hud.exhausted
                      ? 'bg-red-500'
                      : staminaPct <= 25
                        ? 'bg-amber-400'
                        : 'bg-slate-200'
                  }`}
                  style={{ transform: `scaleX(${staminaPct / 100})` }}
                />
              </div>
            </div>
          </div>

          {/* Current Posture Icon + Oculto badge */}
          <div
            className={`h-8 px-2 rounded-md border flex items-center gap-1.5 shrink-0 transition-colors ${
              showTouchControls && !hud.oculto ? 'hidden' : ''
            } ${
              hud.oculto
                ? 'bg-indigo-950/85 border-indigo-400/70 text-indigo-200'
                : hud.postura === 'acostado'
                  ? 'bg-teal-950/75 border-teal-400/60 text-teal-200'
                  : hud.postura === 'agachado'
                    ? 'bg-emerald-950/75 border-emerald-400/60 text-emerald-200'
                    : 'bg-slate-900/75 border-slate-700/70 text-slate-300'
            }`}
            title={hud.oculto ? 'Oculto (sin linterna)' : `Postura: ${POSTURE_LABELS[hud.postura]}`}
            aria-label={hud.oculto ? 'Oculto' : `Postura actual: ${POSTURE_LABELS[hud.postura]}`}
          >
            <PostureSilhouetteIcon postura={hud.postura} className="w-4 h-4 shrink-0" />
            <span className="hidden lg:inline text-[11px] font-medium whitespace-nowrap">
              {hud.oculto ? 'Oculto' : POSTURE_LABELS[hud.postura]}
            </span>
          </div>

          {/* Battery */}
          {!isPrologo && (
            <div className="flex items-center gap-1.5 sm:gap-2">
              <BatteryCharging
                className={`w-4 h-4 shrink-0 ${
                  batteryPct <= 22 ? 'text-amber-400' : hud.flashlightFocused ? 'text-sky-300' : 'text-sky-400'
                }`}
              />
              <div className="w-16 sm:w-24">
                <div className="flex items-center justify-between text-[11px] text-slate-300 mb-0.5">
                  <span>{hud.flashlightFocused ? 'Intenso' : 'Batería'}</span>
                  <span className="font-mono-tabular">{hud.battery}%</span>
                </div>
                <div className="h-1.5 w-full bg-slate-800 rounded-sm overflow-hidden">
                  <div
                    className={`h-full transition-transform duration-150 origin-left ${
                      batteryPct <= 22 ? 'bg-amber-500' : 'bg-sky-400'
                    }`}
                    style={{ transform: `scaleX(${batteryPct / 100})` }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Center metadata (Desktop/Tablet): Multiplayer clock/ping OR Single-player compass */}
        {hud.multiplayer ? (
          <div className="flex items-center gap-2 sm:gap-3 text-xs text-slate-300">
            {!isPrologo && (
              <>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-mono-tabular font-semibold ${
                    hud.multiplayer.remainingSec <= 120
                      ? 'bg-red-950/75 border-red-500/60 text-red-200'
                      : 'bg-slate-900/90 border-slate-700/80 text-slate-100'
                  }`}
                  title="Tiempo restante de la partida"
                >
                  <Clock className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>{formatClockMMSS(hud.multiplayer.remainingSec)}</span>
                </span>

                {!isPueblo && (
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-mono-tabular font-semibold ${
                      hud.multiplayer.burnedHearts >= hud.multiplayer.heartsRequired
                        ? 'bg-emerald-950/75 border-emerald-400/70 text-emerald-200'
                        : 'bg-slate-900/90 border-slate-700/80 text-slate-100'
                    }`}
                    title="Corazones quemados"
                  >
                    <Flame
                      className={`w-3.5 h-3.5 shrink-0 ${
                        hud.multiplayer.burnedHearts >= hud.multiplayer.heartsRequired
                          ? 'text-emerald-400'
                          : 'text-amber-400'
                      }`}
                    />
                    <span>
                      {hud.multiplayer.burnedHearts}/{hud.multiplayer.heartsRequired}
                    </span>
                  </span>
                )}
              </>
            )}

            <span className="hidden sm:inline-flex items-center gap-1 text-slate-300 whitespace-nowrap">
              <Users className="w-3.5 h-3.5 text-slate-400" />
              <span className="font-mono-tabular">
                {hud.multiplayer.connectedCount}/{hud.multiplayer.playerCount}
              </span>
            </span>

            {hud.multiplayer.connectionStatus === 'reconnecting' ||
            hud.multiplayer.connectionStatus === 'unavailable' ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-950/80 border border-amber-500/60 text-amber-200 text-[11px] whitespace-nowrap">
                <WifiOff className="w-3 h-3 shrink-0" />
                <span>Reconectando...</span>
              </span>
            ) : (
              hud.multiplayer.pingMs !== null && (
                <span className="hidden md:inline-flex items-center gap-1 font-mono-tabular text-[11px] text-slate-400 whitespace-nowrap">
                  <Wifi className="w-3 h-3 text-emerald-400 shrink-0" />
                  <span>{hud.multiplayer.pingMs} ms</span>
                </span>
              )
            )}
          </div>
        ) : (
          <div className="hidden md:flex items-center gap-2 text-xs text-slate-400 truncate">
            <Compass className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="text-slate-200 font-medium whitespace-nowrap">
              Portal a <span className="font-mono-tabular">{hud.portalDistance}m</span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate">Control: {hud.activeCheckpointLabel}</span>
            {hud.totalBatteries > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap">
                  Pilas <span className="font-mono-tabular">{hud.batteriesCollected}/{hud.totalBatteries}</span>
                </span>
              </>
            )}
          </div>
        )}

        {/* Right Utility Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          {isPrologo && hud.multiplayer && (
            <button
              type="button"
              onClick={onSkipIntro}
              aria-pressed={hud.multiplayer.hasVotedSkipPrologo}
              className={`h-9 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 touch-manipulation ${
                hud.multiplayer.hasVotedSkipPrologo
                  ? 'bg-emerald-950/90 border-emerald-500/80 text-emerald-200'
                  : 'bg-slate-900/95 border-slate-600/85 text-slate-100 hover:bg-slate-800 active:bg-slate-700'
              }`}
            >
              <span>
                Omitir ({hud.multiplayer.prologoSkipVotes} de{' '}
                {Math.max(1, hud.multiplayer.prologoSkipEligible)})
              </span>
              {hud.multiplayer.hasVotedSkipPrologo ? (
                <Check className="w-3.5 h-3.5 text-emerald-300" />
              ) : (
                <FastForward className="w-3.5 h-3.5" />
              )}
            </button>
          )}
          {hud.multiplayer?.voiceMicActive && !(showTouchControls && hud.settings.voiceMode === 'ptt') && (
            <span
              className={`inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg border text-[11px] font-semibold whitespace-nowrap ${
                hud.multiplayer.voiceSpeakingLocal || hud.multiplayer.voiceTransmitting
                  ? 'bg-emerald-950/95 border-emerald-400/80 text-emerald-200'
                  : 'bg-slate-900/90 border-slate-700/70 text-slate-300'
              }`}
              title={
                hud.settings.voiceMode === 'ptt'
                  ? 'Mantén G para hablar'
                  : 'Micrófono abierto'
              }
            >
              <Mic className="w-3.5 h-3.5 shrink-0" />
              {showVoiceBars && <VoiceLevelBars nivel={voiceNivel} />}
              {hud.settings.voiceMode === 'ptt' && <span className="hidden sm:inline">G</span>}
            </span>
          )}
          {!hud.multiplayer && (
            <span className="md:hidden text-xs font-mono-tabular text-sky-300 mr-1 whitespace-nowrap">
              {hud.portalDistance}m
            </span>
          )}
          {/* En celular solo queda Pausa: el sonido esta en Opciones */}
          <button
            type="button"
            onClick={onToggleTouchControls}
            className={`${hud.isTouchDevice ? 'hidden' : ''} w-9 h-9 rounded-lg border flex items-center justify-center transition-colors ${
              showTouchControls
                ? 'bg-sky-950/90 border-sky-500/60 text-sky-300'
                : 'bg-slate-900/90 border-slate-700/70 text-slate-300 hover:bg-slate-800'
            }`}
            title="Alternar controles táctiles"
            aria-label="Alternar controles táctiles"
          >
            <Gamepad2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            className={`${showTouchControls ? 'hidden' : ''} w-9 h-9 rounded-lg bg-slate-900/90 border border-slate-700/70 text-slate-200 hover:bg-slate-800 flex items-center justify-center transition-colors`}
            aria-label={hud.muted ? 'Activar sonido' : 'Silenciar sonido'}
          >
            {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onPause}
            className="pointer-events-auto w-10 h-10 rounded-lg bg-slate-900/90 border border-slate-700/70 text-slate-200 hover:bg-slate-800 flex items-center justify-center transition-colors"
            aria-label="Pausar juego"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Rescuer Objective & Carried Item Strip (Multiplayer only, no minimap, no secrets) */}
      {hud.multiplayer && !matchVictory && (
        <div
          className={`fixed left-3 sm:left-5 z-20 flex flex-col items-start gap-1.5 pointer-events-none ${
            showTouchControls ? 'top-[54px] max-w-[min(300px,calc(100vw-222px))]' : 'top-14 max-w-[min(420px,88vw)]'
          }`}
        >
          <div className="px-3 py-1.5 rounded-md bg-[#050a14]/86 border border-slate-700/70 text-xs text-slate-200 leading-snug">
            <span className="text-[10px] uppercase tracking-wider text-sky-400 font-semibold mr-2">
              Objetivo
            </span>
            <span>{hud.objectiveText}</span>
          </div>

          {hud.multiplayer.capturadoSignalLost && (
            <div
              role="status"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-950/90 border border-amber-500/70 text-xs font-semibold text-amber-200"
            >
              <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>El capturado perdió la señal</span>
            </div>
          )}

          {(speakingNames.length > 0 || voiceFailedNames.length > 0) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {speakingNames.map((name) => (
                <span
                  key={name}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-950/90 border border-emerald-400/65 text-emerald-100 text-[11px] font-semibold"
                >
                  <Mic className="w-3 h-3 text-emerald-400 shrink-0" />
                  <span>{name}</span>
                </span>
              ))}
              {voiceFailedNames.length > 0 && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-amber-950/90 border border-amber-500/65 text-amber-200 text-[11px] font-semibold">
                  <MicOff className="w-3 h-3 text-amber-400 shrink-0" />
                  <span>Sin voz con {voiceFailedNames.join(', ')}</span>
                </span>
              )}
            </div>
          )}

          {/* Valdeluna Town Mission Strip: fuse slots, carried fuse count, gate bar, exit waiting */}
          {isPueblo && hud.townHud && (
            <div className="flex flex-col items-start gap-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#050a14]/88 border border-slate-700/75 text-[11px] font-semibold text-slate-200">
                  <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="uppercase tracking-wider text-[10px] text-slate-400">
                    Fusibles
                  </span>
                  <div className="flex items-center gap-1" aria-label={`${hud.townHud.puestos} de ${hud.townHud.total} fusibles puestos`}>
                    {Array.from({ length: Math.max(1, hud.townHud.total) }).map((_, idx) => {
                      const placed = idx < hud.townHud!.puestos;
                      return (
                        <span
                          key={idx}
                          className={`w-4 h-2.5 rounded-sm border ${
                            placed
                              ? 'bg-emerald-400 border-emerald-200 shadow-[0_0_6px_rgba(52,211,153,0.65)]'
                              : 'bg-slate-900 border-slate-600'
                          }`}
                        />
                      );
                    })}
                  </div>
                  <span className="font-mono-tabular text-slate-100">
                    {hud.townHud.puestos}/{hud.townHud.total}
                  </span>
                </div>

                {hud.townHud.llevo > 0 && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-950/90 border border-amber-400/75 text-amber-100 text-[11px] font-semibold">
                    <Zap className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span>
                      {hud.townHud.llevo === 1
                        ? 'Llevas 1 fusible'
                        : `Llevas ${hud.townHud.llevo} fusibles`}
                    </span>
                  </span>
                )}
              </div>

              {hud.townHud.porton > 0 && hud.townHud.porton < 1 && (
                <div className="w-56 px-2.5 py-1.5 rounded-md bg-[#050a14]/90 border border-sky-500/60 space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-sky-200">
                    <span>Abriendo portón</span>
                    <span className="font-mono-tabular">
                      {Math.round(hud.townHud.porton * 100)}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                    <div
                      className="h-full bg-sky-400 transition-[width] duration-150"
                      style={{ width: `${Math.round(hud.townHud.porton * 100)}%` }}
                    />
                  </div>
                </div>
              )}

              {hud.townHud.enSalida > 0 && hud.townHud.faltan > 0 && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-950/90 border border-emerald-400/75 text-emerald-100 text-xs font-semibold">
                  <Users className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <span>
                    En la salida · {hud.townHud.faltan === 1 ? 'Falta 1' : `Faltan ${hud.townHud.faltan}`}
                  </span>
                </div>
              )}
            </div>
          )}

          {!isPrologo &&
            (isPueblo
              ? hud.multiplayer.hasWalkie && !(showTouchControls && canUseChat)
              : hud.multiplayer.carriedPieceLabel ||
                hud.multiplayer.hasWalkie ||
                hud.multiplayer.hasKey) && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
              {!isPueblo && hud.multiplayer.carriedPieceLabel && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-sky-950/90 border border-sky-400/70 text-sky-100">
                  <Package className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                  <span>Pieza: {hud.multiplayer.carriedPieceLabel}</span>
                </span>
              )}
              {hud.multiplayer.hasWalkie && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-950/90 border border-emerald-400/70 text-emerald-100">
                  <Radio className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <span>Walkie</span>
                </span>
              )}
              {!isPueblo && hud.multiplayer.hasKey && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-amber-950/90 border border-amber-400/70 text-amber-100">
                  <KeyRound className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>Llave de la casa</span>
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Rescuer Short Text Chat (walkie, forest phone, town booth, or living-room TV in prologue) */}
      {hud.multiplayer && canUseChat && !matchVictory && !prologoWaitingOthers && !townWaitingOthers && (
        <div
          data-ui-control="true"
          className={`pointer-events-auto fixed ${
            !showTouchControls
              ? 'left-3 sm:left-5 z-20 bottom-24 w-[min(330px,88vw)]'
              : chatExpanded
                ? 'left-3 z-[26] top-[108px] w-[min(300px,84vw)]'
                : 'z-[22] top-[61px] right-[calc(57px+env(safe-area-inset-right))]'
          }`}
        >
          {!chatExpanded ? (
            <button
              type="button"
              onClick={() => {
                if (typeof document !== 'undefined' && document.pointerLockElement) {
                  document.exitPointerLock?.();
                }
                setChatExpanded(true);
              }}
              aria-label="Abrir chat"
              className={`rounded-lg bg-[#05120d]/92 border border-emerald-500/60 hover:bg-[#081d14] text-emerald-200 text-xs font-semibold flex items-center shadow-lg transition-colors ${
                showTouchControls ? 'hud-chat-icono relative w-[42px] h-[42px] justify-center' : 'px-3 py-2 gap-2'
              }`}
            >
              {isPrologo ? (
                <Tv className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : hud.multiplayer.hasWalkie ? (
                <Radio className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <Phone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              )}
              <span className={showTouchControls ? 'hidden' : ''}>
                {isPrologo
                  ? 'Chat (Tele)'
                  : hud.multiplayer.hasWalkie
                    ? 'Chat (Walkie)'
                    : isPueblo
                      ? hud.multiplayer.isLab
                        ? 'Chat (Teléfono)'
                        : 'Chat (Cabina)'
                      : 'Chat (Teléfono)'}
              </span>
              {chatMessages.length > 0 && (
                <span
                  className={`font-mono-tabular text-[10px] px-1.5 py-0.5 rounded bg-emerald-900/80 text-emerald-100 ${
                    showTouchControls ? 'absolute -top-1.5 -right-1.5' : ''
                  }`}
                >
                  {chatMessages.length}
                </span>
              )}
            </button>
          ) : (
            <div className="rounded-lg bg-[#040d0a]/92 border border-emerald-500/50 shadow-xl overflow-hidden flex flex-col">
              <div className="px-3 py-2 bg-[#061811] border-b border-emerald-500/30 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-200 truncate">
                  {isPrologo ? (
                    <Tv className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : hud.multiplayer.hasWalkie ? (
                    <Radio className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <Phone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  )}
                  <span className="truncate">
                    {isPrologo
                      ? 'Chat (Tele)'
                      : hud.multiplayer.hasWalkie
                        ? 'Canal Walkie'
                        : isPueblo
                          ? hud.multiplayer.isLab
                            ? 'Teléfono de pared'
                            : 'Cabina telefónica'
                          : 'Teléfono del bosque'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onChatFocusChange?.(false);
                    setChatExpanded(false);
                  }}
                  className="text-[11px] text-emerald-400/80 hover:text-emerald-200 flex items-center gap-0.5 shrink-0"
                  aria-label="Minimizar chat"
                >
                  <MessageSquare className="w-3 h-3" />
                  <span>Ocultar</span>
                </button>
              </div>

              <div className="max-h-36 overflow-y-auto px-3 py-2 space-y-1.5 text-xs">
                {chatMessages.length === 0 ? (
                  <p className="text-[11px] text-emerald-500/80">
                    Habla con el capturado o tu equipo (máx. {MAX_CHAT_LENGTH} car.).
                  </p>
                ) : (
                  chatMessages.slice(-20).map((msg) => (
                    <div
                      key={msg.id}
                      className={`leading-snug break-words ${
                        msg.senderRole === 'capturado'
                          ? 'text-emerald-200'
                          : msg.senderId === myPlayerId
                            ? 'text-sky-200'
                            : 'text-slate-200'
                      }`}
                    >
                      <span className="font-semibold text-[11px] mr-1.5">
                        {msg.senderRole === 'capturado' ? '[CAP]' : msg.senderName}:
                      </span>
                      <span>{msg.text}</span>
                    </div>
                  ))
                )}
                <div ref={chatEndRef} />
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const cleaned = chatDraft.trim().slice(0, MAX_CHAT_LENGTH);
                  if (!cleaned || !onSendChat) return;
                  onSendChat(cleaned);
                  setChatDraft('');
                }}
                className="p-2 border-t border-emerald-500/25 bg-[#05140e] flex items-center gap-1.5"
              >
                <input
                  ref={chatInputRef}
                  type="text"
                  maxLength={MAX_CHAT_LENGTH}
                  value={chatDraft}
                  onFocus={() => {
                    if (typeof document !== 'undefined' && document.pointerLockElement) {
                      document.exitPointerLock?.();
                    }
                    onChatFocusChange?.(true);
                  }}
                  onBlur={() => {
                    onChatFocusChange?.(false);
                  }}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Escape') {
                      chatInputRef.current?.blur();
                    }
                  }}
                  onChange={(e) => setChatDraft(e.target.value)}
                  placeholder="Mensaje corto..."
                  className="flex-1 min-w-0 rounded bg-[#030b08] border border-emerald-500/40 px-2.5 py-1.5 text-xs text-slate-100 placeholder-emerald-700 focus:outline-none focus:border-emerald-400"
                />
                <button
                  type="submit"
                  disabled={chatDraft.trim().length === 0}
                  className="h-8 px-2.5 rounded bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 text-xs font-bold flex items-center justify-center shrink-0 transition-colors"
                  aria-label="Enviar mensaje"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* Exploration & Multiplayer Debug Stats Overlay (toggled with P) */}
      {hud.debugStats?.visible && (
        <div
          className={`fixed left-3 z-20 px-3 py-2 rounded-md bg-[#050a14]/88 border border-slate-700/70 text-[11px] font-mono-tabular text-slate-200 leading-relaxed pointer-events-none ${
            hud.multiplayer ? 'top-36' : 'top-14'
          }`}
        >
          <div className="text-sky-300 font-semibold">
            FPS {hud.debugStats.fps} · Tri {hud.debugStats.triangles.toLocaleString('es-ES')} · Calls {hud.debugStats.calls}
          </div>
          <div className="text-emerald-300">
            Geo {hud.debugStats.geometries} · Tex {hud.debugStats.textures} · Prog {hud.debugStats.programs}
          </div>
          <div className="text-slate-300">
            Pos X {hud.debugStats.x.toFixed(2)} · Y {hud.debugStats.y.toFixed(2)} · Z {hud.debugStats.z.toFixed(2)}
          </div>
          <div className="text-[10px] text-slate-400">
            {hud.multiplayer
              ? 'R Acción/Puerta · P Ocultar'
              : '1-9 Teletransporte · R Puerta/Escalera · P Ocultar'}
          </div>
        </div>
      )}

      {/* Single Large Contextual Action Button (Desktop: R key or click / hold for valves) */}
      {!showTouchControls && !prologoWaitingOthers && hud.interactPrompt && (
        <button
          type="button"
          data-ui-control="true"
          onClick={isPrologoHoldInteract ? undefined : onInteract}
          onPointerDown={
            isPrologoHoldInteract
              ? (e) => {
                  e.stopPropagation();
                  if (holdInteractPointerIdRef.current !== null) return;
                  holdInteractPointerIdRef.current = e.pointerId;
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  onInteractHoldChange?.(true);
                }
              : undefined
          }
          onPointerUp={
            isPrologoHoldInteract
              ? (e) => {
                  e.stopPropagation();
                  if (e.pointerId !== holdInteractPointerIdRef.current) return;
                  holdInteractPointerIdRef.current = null;
                  onInteractHoldChange?.(false);
                }
              : undefined
          }
          onPointerCancel={
            isPrologoHoldInteract
              ? (e) => {
                  e.stopPropagation();
                  if (e.pointerId !== holdInteractPointerIdRef.current) return;
                  holdInteractPointerIdRef.current = null;
                  onInteractHoldChange?.(false);
                }
              : undefined
          }
          onLostPointerCapture={
            isPrologoHoldInteract
              ? (e) => {
                  e.stopPropagation();
                  if (e.pointerId !== holdInteractPointerIdRef.current) return;
                  holdInteractPointerIdRef.current = null;
                  onInteractHoldChange?.(false);
                }
              : undefined
          }
          className={`pointer-events-auto fixed left-1/2 -translate-x-1/2 bottom-36 z-20 min-h-12 px-5 py-2.5 rounded-xl border-2 text-sm font-semibold flex items-center gap-3 shadow-xl transition-colors select-none ${
            prologoValveTurning
              ? 'bg-sky-600/95 border-sky-200 text-slate-950'
              : 'bg-[#071122]/94 hover:bg-[#0c1c36] border-sky-400/80 text-slate-50'
          }`}
        >
          <kbd
            className={`min-w-7 h-7 px-2 rounded-md border font-bold text-xs flex items-center justify-center ${
              prologoValveTurning
                ? 'bg-slate-950/20 border-slate-900/50 text-slate-950'
                : 'bg-sky-500/20 border-sky-300/80 text-sky-200'
            }`}
          >
            R
          </kbd>
          <span className="whitespace-nowrap tracking-wide">{hud.interactPrompt}</span>
        </button>
      )}

      {/* Subtitle / Ally Radio Hint Banner (Touch controls or while waiting in prologue) */}
      {hud.subtitle && (showTouchControls || prologoWaitingOthers) && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-20 w-[min(560px,92vw)] px-4 py-2.5 rounded-lg bg-[#060b16]/90 border border-slate-700/70 text-center transition-opacity duration-200 ${
            showTouchControls ? 'hud-subtitulo-tactil' : 'bottom-6'
          }`}
        >
          <p
            className={`text-[11px] font-semibold tracking-wide mb-0.5 ${
              hud.subtitle.tone === 'ally'
                ? 'text-sky-300'
                : hud.subtitle.tone === 'warning'
                  ? 'text-red-400'
                  : 'text-slate-400'
            }`}
          >
            {hud.subtitle.speaker}
          </p>
          <p className="text-xs sm:text-sm text-slate-100 leading-snug">{hud.subtitle.text}</p>
        </div>
      )}

      {/* Collapsible Bottom Control Dock (Desktop / non-touch mode) */}
      {!showTouchControls && !prologoWaitingOthers && (
        <div
          data-ui-control="true"
          className="pointer-events-none fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center max-w-[min(860px,94vw)]"
        >
          {hud.subtitle && (
            <div className="mb-2 w-[min(560px,92vw)] px-4 py-2.5 rounded-lg bg-[#060b16]/90 border border-slate-700/70 text-center transition-opacity duration-200">
              <p
                className={`text-[11px] font-semibold tracking-wide mb-0.5 ${
                  hud.subtitle.tone === 'ally'
                    ? 'text-sky-300'
                    : hud.subtitle.tone === 'warning'
                      ? 'text-red-400'
                      : 'text-slate-400'
                }`}
              >
                {hud.subtitle.speaker}
              </p>
              <p className="text-xs sm:text-sm text-slate-100 leading-snug">{hud.subtitle.text}</p>
            </div>
          )}
          <button
            type="button"
            onClick={() => setControlsCollapsed((v) => !v)}
            className="pointer-events-auto px-3 py-1 rounded-t-md bg-[#060b16]/92 border border-b-0 border-slate-700/70 text-[11px] text-slate-300 hover:text-white flex items-center gap-1 whitespace-nowrap"
          >
            {controlsCollapsed ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Mostrar controles</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Ocultar controles</span>
              </>
            )}
          </button>

          {!controlsCollapsed && (
            <div className="pointer-events-auto px-4 py-2 rounded-lg bg-[#060b16]/92 border border-slate-700/75 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-slate-300">
              <span className="whitespace-nowrap">
                <strong className="text-slate-100">WASD</strong> Mover
              </span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className="whitespace-nowrap">
                <strong className="text-slate-100">Shift</strong> Correr
              </span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className={`whitespace-nowrap ${hud.postura === 'agachado' ? 'text-emerald-300' : ''}`}>
                <strong className={hud.postura === 'agachado' ? 'text-emerald-200' : 'text-slate-100'}>C</strong>{' '}
                Agacharse
              </span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className={`whitespace-nowrap ${hud.postura === 'acostado' ? 'text-teal-300' : ''}`}>
                <strong className={hud.postura === 'acostado' ? 'text-teal-200' : 'text-slate-100'}>X</strong>{' '}
                Acostarse
              </span>
              {!isPrologo && (
                <>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="whitespace-nowrap">
                    <strong className="text-slate-100">V</strong>{' '}
                    {hud.cameraView === 'first_person' ? '1P' : '3P'}
                  </span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="whitespace-nowrap">
                    <strong className="text-slate-100">Clic / F</strong> Haz intenso
                  </span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="whitespace-nowrap">
                    <strong className="text-slate-100">L</strong>{' '}
                    <Flashlight className="w-3.5 h-3.5 inline -mt-0.5 text-sky-400" />{' '}
                    {hud.flashlightOn ? 'Encendida' : 'Apagada'}
                  </span>
                  {hud.hasBat && hud.postura === 'de_pie' && (
                    <>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="whitespace-nowrap text-amber-200">
                        <strong>Espacio / Clic der.</strong> Golpear bate
                      </span>
                    </>
                  )}
                  {hud.levelId === 'level2_other_side' || hud.levelId === 'level3_town' || hud.levelId === 'level4_lab' ? (
                    <>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="whitespace-nowrap text-sky-200">
                        <strong>R</strong> {hud.levelId === 'level2_other_side' ? 'Acción / Esconderse' : 'Acción'}
                      </span>
                      {hud.levelId === 'level3_town' && (
                        <>
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span className="whitespace-nowrap text-amber-200">
                            <strong>N</strong> Mapa
                          </span>
                        </>
                      )}
                      {hud.multiplayer ? (
                        <>
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span className="whitespace-nowrap text-amber-200">
                            <strong>M</strong> Maullar
                          </span>
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span className="whitespace-nowrap text-slate-400">
                            <strong className="text-slate-200">P</strong> Datos
                          </span>
                        </>
                      ) : (
                        <>
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span className="whitespace-nowrap text-slate-400">
                            <strong className="text-slate-200">1-9</strong> Zonas · <strong className="text-slate-200">P</strong> Datos
                          </span>
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <button
                        type="button"
                        onClick={onAllyDistract}
                        disabled={!distractReady}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          distractReady
                            ? 'bg-slate-800 border-sky-500/60 text-sky-200 hover:bg-slate-700'
                            : 'bg-slate-900 border-slate-800 text-slate-500'
                        }`}
                      >
                        <Radio className="w-3.5 h-3.5" />
                        <span>
                          {distractReady
                            ? `${hud.allyName}: Distraer (E)`
                            : `${hud.allyName} recargando (${Math.ceil(hud.allyDistractCooldown)}s)`}
                        </span>
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}
      {/* Multiplayer Match Victory Overlay */}
      {hud.multiplayer && matchVictory && !hud.multiplayer.isLab && (
        <div
          data-ui-control="true"
          className="pointer-events-auto fixed inset-0 z-40 bg-[#030711]/88 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-emerald-400/60 bg-[#07111f] p-6 text-center space-y-5 shadow-2xl">
            <div className="text-xs font-semibold tracking-[0.22em] uppercase text-emerald-400">
              {isPueblo
                ? 'Portón norte abierto · Valdeluna'
                : 'Rescate completado'}
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-50">
              {isPueblo ? 'Escaparon de Valdeluna' : '¡CRUZARON EL PORTAL!'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {isPueblo
                ? 'Restablecieron la planta eléctrica, abrieron el portón norte y salieron juntos del pueblo.'
                : 'Quemaron los corazones de raíz y abrieron la salida antes de que se agotara el tiempo.'}
            </p>
            {isPueblo ? (
              <div className="rounded-lg border border-slate-700/80 bg-slate-950/80 p-3.5 text-center">
                <div className="text-[11px] text-slate-400">Tiempo empleado</div>
                <div className="font-mono-tabular text-xl font-bold text-slate-100 mt-0.5">
                  {formatClockMMSS(victory?.elapsedSec ?? 0)}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 text-left">
                <div className="rounded-lg border border-slate-700/80 bg-slate-950/80 p-3">
                  <div className="text-[11px] text-slate-400">Tiempo empleado</div>
                  <div className="font-mono-tabular text-lg font-bold text-slate-100 mt-0.5">
                    {formatClockMMSS(victory?.elapsedSec ?? 0)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-700/80 bg-slate-950/80 p-3">
                  <div className="text-[11px] text-slate-400">Corazones quemados</div>
                  <div className="font-mono-tabular text-lg font-bold text-emerald-300 mt-0.5">
                    {victory?.burnedHearts.length ?? hud.multiplayer.burnedHearts}/
                    {hud.multiplayer.heartsRequired}
                  </div>
                </div>
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              {isMultiplayerHost && onReturnToLobby && (
                <button
                  type="button"
                  onClick={onReturnToLobby}
                  className="flex-1 py-3 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Volver a la sala</span>
                </button>
              )}
              {onLeaveMultiplayerRoom && (
                <button
                  type="button"
                  onClick={onLeaveMultiplayerRoom}
                  className="flex-1 py-3 px-4 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-200 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Salir al menú</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
