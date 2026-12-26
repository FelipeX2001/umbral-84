import React, { useState } from 'react';
import {
  BatteryCharging,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  FastForward,
  Flashlight,
  Gamepad2,
  Heart,
  Pause,
  Radio,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Wind,
} from 'lucide-react';
import { GameHudState, Postura } from '../game/types';
import { formatClockMMSS } from '../shared/protocol';

const POSTURE_LABELS: Record<Postura, string> = {
  de_pie: 'De pie',
  agachado: 'Agachado',
  acostado: 'Acostado',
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
}) => {
  const [controlsCollapsed, setControlsCollapsed] = useState(false);

  // Level 1 Cinematic Intro Overlay
  if (hud.screen === 'cinematic_pool') {
    return (
      <div className="fixed inset-0 pointer-events-none z-20 flex flex-col justify-between">
        {/* Top letterbox bar */}
        <div
          data-ui-control="true"
          className="pointer-events-auto bg-[#03060d]/92 border-b border-slate-800/70 px-4 sm:px-6 py-3 flex items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3 text-xs sm:text-sm text-slate-300 truncate">
            <span className="font-display text-base sm:text-lg tracking-wider text-slate-100 whitespace-nowrap">
              UMBRAL 84
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="text-slate-400 truncate">{hud.cinematicPhaseLabel}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleMute}
              className="w-10 h-10 rounded-lg bg-slate-900/90 border border-slate-700/70 text-slate-200 hover:bg-slate-800 flex items-center justify-center transition-colors"
              aria-label={hud.muted ? 'Activar sonido' : 'Silenciar sonido'}
            >
              {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onSkipIntro}
              className="h-10 px-3.5 rounded-lg bg-slate-900/90 border border-slate-600/80 text-slate-100 hover:bg-slate-800 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Saltar intro</span>
              <FastForward className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Bottom letterbox bar + Subtitles */}
        <div className="bg-[#03060d]/92 border-t border-slate-800/70 px-4 sm:px-8 py-4 flex flex-col items-center gap-3">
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

  const healthPct = Math.max(0, Math.min(100, (hud.health / hud.maxHealth) * 100));
  const staminaPct = Math.max(0, Math.min(100, (hud.stamina / hud.maxStamina) * 100));
  const batteryPct = Math.max(0, Math.min(100, (hud.battery / hud.maxBattery) * 100));
  const distractReady = hud.allyDistractCooldown <= 0.1;

  return (
    <div className="fixed inset-0 pointer-events-none z-20">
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

      {/* Subtle crosshair center aim dot */}
      <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
        <div
          className={`w-1.5 h-1.5 rounded-full transition-opacity duration-150 ${
            hud.flashlightFocused
              ? 'bg-sky-300 ring-4 ring-sky-400/30 opacity-95'
              : 'bg-slate-200/55 opacity-65'
          }`}
        />
      </div>

      {/* Slim Top Status Bar (<= 12% mobile height, zero clutter) */}
      <header
        data-ui-control="true"
        className="pointer-events-auto fixed top-0 inset-x-0 px-3 sm:px-5 py-2.5 bg-[#050912]/88 border-b border-slate-800/80 flex items-center justify-between gap-2 sm:gap-3"
      >
        {/* Left: Health, Stamina & Flashlight Battery */}
        <div className="flex items-center gap-2.5 sm:gap-4 min-w-0">
          {/* Health */}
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
        </div>

        {/* Center metadata (Desktop/Tablet): Multiplayer clock/ping OR Single-player compass */}
        {hud.multiplayer ? (
          <div className="flex items-center gap-2 sm:gap-3 text-xs text-slate-300">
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
          {!hud.multiplayer && (
            <span className="md:hidden text-xs font-mono-tabular text-sky-300 mr-1 whitespace-nowrap">
              {hud.portalDistance}m
            </span>
          )}
          <button
            type="button"
            onClick={onToggleTouchControls}
            className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors ${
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
            className="w-9 h-9 rounded-lg bg-slate-900/90 border border-slate-700/70 text-slate-200 hover:bg-slate-800 flex items-center justify-center transition-colors"
            aria-label={hud.muted ? 'Activar sonido' : 'Silenciar sonido'}
          >
            {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onPause}
            className="w-9 h-9 rounded-lg bg-slate-900/90 border border-slate-700/70 text-slate-200 hover:bg-slate-800 flex items-center justify-center transition-colors"
            aria-label="Pausar juego"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Exploration Debug Stats Overlay (toggled with P in El Otro Lado only) */}
      {hud.debugStats?.visible && (
        <div className="fixed top-14 left-3 z-20 px-3 py-2 rounded-md bg-[#050a14]/88 border border-slate-700/70 text-[11px] font-mono-tabular text-slate-200 leading-relaxed pointer-events-none">
          <div className="text-sky-300 font-semibold">
            FPS {hud.debugStats.fps} · Tri {hud.debugStats.triangles.toLocaleString('es-ES')} · Calls {hud.debugStats.calls}
          </div>
          <div className="text-slate-300">
            Pos X {hud.debugStats.x.toFixed(2)} · Y {hud.debugStats.y.toFixed(2)} · Z {hud.debugStats.z.toFixed(2)}
          </div>
          <div className="text-[10px] text-slate-400">
            1-8 Teletransporte · R Puerta/Escalera · P Ocultar
          </div>
        </div>
      )}

      {/* Single Large Contextual Action Button (Desktop: R key or click) */}
      {!showTouchControls && hud.interactPrompt && (
        <button
          type="button"
          data-ui-control="true"
          onClick={onInteract}
          className="pointer-events-auto fixed left-1/2 -translate-x-1/2 bottom-36 z-20 min-h-12 px-5 py-2.5 rounded-xl bg-[#071122]/94 hover:bg-[#0c1c36] border-2 border-sky-400/80 text-slate-50 text-sm font-semibold flex items-center gap-3 shadow-xl transition-colors"
        >
          <kbd className="min-w-7 h-7 px-2 rounded-md bg-sky-500/20 border border-sky-300/80 text-sky-200 font-bold text-xs flex items-center justify-center">
            R
          </kbd>
          <span className="whitespace-nowrap tracking-wide">{hud.interactPrompt}</span>
        </button>
      )}

      {/* Subtitle / Ally Radio Hint Banner */}
      {hud.subtitle && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-20 w-[min(560px,92vw)] px-4 py-2.5 rounded-lg bg-[#060b16]/90 border border-slate-700/70 text-center transition-opacity duration-200 ${
            showTouchControls ? 'top-16' : 'bottom-20'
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
      {!showTouchControls && (
        <div
          data-ui-control="true"
          className="pointer-events-auto fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center max-w-[min(860px,94vw)]"
        >
          <button
            type="button"
            onClick={() => setControlsCollapsed((v) => !v)}
            className="px-3 py-1 rounded-t-md bg-[#060b16]/92 border border-b-0 border-slate-700/70 text-[11px] text-slate-300 hover:text-white flex items-center gap-1 whitespace-nowrap"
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
            <div className="px-4 py-2 rounded-lg bg-[#060b16]/92 border border-slate-700/75 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-slate-300">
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
              {hud.levelId === 'level2_other_side' ? (
                <>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="whitespace-nowrap text-sky-200">
                    <strong>R</strong> Acción / Esconderse
                  </span>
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
                        <strong className="text-slate-200">1-8</strong> Zonas · <strong className="text-slate-200">P</strong> Datos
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
            </div>
          )}
        </div>
      )}
    </div>
  );
};
