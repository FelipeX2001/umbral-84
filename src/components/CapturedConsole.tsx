import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Flame,
  Lightbulb,
  LogOut,
  Map as MapIcon,
  Pause,
  Radio,
  RotateCcw,
  SkipForward,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { RadioChat } from './RadioChat';
import { TownMap, sortTownFuseLocations } from './TownMap';
import { MAPA_PROPORCION } from '../game/assets/forest3d/forestMap';
import { Signo } from '../game/assets/forest3d/forestPuzzles';
import {
  getOpenZones,
  getOpenZonesKey,
  hasAnyFragment,
  isHojaPointVisible,
  loadTornMapImages,
  paintTornMapComposite,
  TORN_MAP_CANVAS_H,
  TORN_MAP_CANVAS_W,
} from '../game/assets/tornMapCanvas';
import { MultiplayerVictoryInfo } from '../game/net/multiplayerClient';
import {
  CapturedSecrets,
  ChatMessage,
  ClockId,
  EstadoPueblo,
  formatClockMMSS,
  formatHora,
  MAP_MARK_COOLDOWN_MS,
  PublicPuzzleState,
  PublicTornMapState,
} from '../shared/protocol';

const SIGNO_META: Record<Signo, { label: string }> = {
  pez: { label: 'Pez' },
  luna: { label: 'Luna' },
  hoja: { label: 'Hoja' },
};

const CLOCK_META: Array<{ id: ClockId; label: string }> = [
  { id: 'reloj_claro', label: 'Reloj del claro' },
  { id: 'reloj_guardabosques', label: 'Reloj del puesto de guardabosques' },
  { id: 'reloj_cabana', label: 'Reloj de la cabaña' },
];

const SignoGlyph: React.FC<{ signo: Signo; className?: string }> = ({
  signo,
  className = 'w-6 h-6',
}) => {
  if (signo === 'pez') {
    return (
      <svg
        viewBox="0 0 28 28"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <path d="M5 14c3.5-5 9.5-6 15-3.5l4-3.5v14l-4-3.5C14.5 20 8.5 19 5 14Z" />
        <circle cx="10.5" cy="13.2" r="1.2" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (signo === 'luna') {
    return (
      <svg
        viewBox="0 0 28 28"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <path d="M19.5 17.8A8.5 8.5 0 0 1 10.2 8.5a8.5 8.5 0 1 0 9.3 9.3Z" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M6 21C6.5 11.5 12 6.5 22 6c-.5 10-5.5 15.5-15 16l-1-1Z" />
      <path d="M6 21l9-9" />
    </svg>
  );
};

export const CrtStaticCanvas: React.FC<{ reducedMotion: boolean }> = ({ reducedMotion }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 128;
    const h = 76;
    canvas.width = w;
    canvas.height = h;
    const img = ctx.createImageData(w, h);

    const drawFrame = () => {
      const data = img.data;
      for (let i = 0; i < data.length; i += 4) {
        const n = Math.random();
        const v = n > 0.86 ? 95 + Math.floor(Math.random() * 90) : Math.floor(n * 38);
        data[i] = Math.floor(v * 0.25);
        data[i + 1] = v;
        data[i + 2] = Math.floor(v * 0.42);
        data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    };

    drawFrame();
    if (reducedMotion) return;

    const timer = window.setInterval(drawFrame, 90);
    return () => window.clearInterval(timer);
  }, [reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="absolute inset-0 w-full h-full object-cover opacity-35 pointer-events-none"
    />
  );
};

interface CapturedConsoleProps {
  roomCode: string;
  remainingSec: number;
  connectedCount: number;
  playerCount: number;
  pingMs: number | null;
  connectionStatus: 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'unavailable';
  puzzleState: PublicPuzzleState | null;
  tornMap: PublicTornMapState | null;
  capturedSecrets: CapturedSecrets | null;
  chatMessages: ChatMessage[];
  myPlayerId: string | null;
  isHost: boolean;
  victory: MultiplayerVictoryInfo | null;
  muted: boolean;
  reducedMotion: boolean;
  onToggleMineLamp: () => void;
  onSetMapMark: (u: number, v: number) => void;
  onSendChat: (text: string) => void;
  onToggleMute: () => void;
  onPause: () => void;
  onReturnToLobby: () => void;
  onLeaveMatch: () => void;
  inControlRoom?: boolean;
  onClose?: () => void;
  isPrologo?: boolean;
  isPueblo?: boolean;
  puebloState?: EstadoPueblo | null;
  prologoHint?: string | null;
  prologoSkipVotes?: number;
  prologoSkipEligible?: number;
  hasVotedSkipPrologo?: boolean;
  onSkipPrologo?: () => void;
}

export const CapturedConsole: React.FC<CapturedConsoleProps> = ({
  roomCode,
  remainingSec,
  connectedCount,
  playerCount,
  pingMs,
  connectionStatus,
  puzzleState,
  tornMap,
  capturedSecrets,
  chatMessages,
  myPlayerId,
  isHost,
  victory,
  muted,
  reducedMotion,
  onToggleMineLamp,
  onSetMapMark,
  onSendChat,
  onToggleMute,
  onPause,
  onReturnToLobby,
  onLeaveMatch,
  inControlRoom = false,
  onClose,
  isPrologo = false,
  isPueblo = false,
  puebloState = null,
  prologoHint = null,
  prologoSkipVotes = 0,
  prologoSkipEligible = 0,
  hasVotedSkipPrologo = false,
  onSkipPrologo,
}) => {
  const [leftTab, setLeftTab] = useState<'signal' | 'map'>('signal');
  const [mapReady, setMapReady] = useState(false);
  const [lastClientMarkMs, setLastClientMarkMs] = useState(0);
  const [cooldownNow, setCooldownNow] = useState(() => Date.now());
  const [mapHint, setMapHint] = useState<string | null>(null);
  const lastSeenServerMarkAtRef = useRef<number | null>(null);
  const mapCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const openZones = React.useMemo(() => getOpenZones(tornMap), [tornMap]);
  const openKey = React.useMemo(() => getOpenZonesKey(openZones), [openZones]);
  const hasMapFragments = hasAnyFragment(tornMap);
  const serverMarkAt = tornMap?.marcaCapturado?.at ?? null;

  // Record client clock only when a new mark arrives from the server (never compare server `at` to Date.now()).
  useEffect(() => {
    if (lastSeenServerMarkAtRef.current === null) {
      // Initial mount/reconnect: remember token without comparing server clock to client clock.
      lastSeenServerMarkAtRef.current = serverMarkAt;
      return;
    }
    if (serverMarkAt !== null && serverMarkAt !== lastSeenServerMarkAtRef.current) {
      lastSeenServerMarkAtRef.current = serverMarkAt;
      const now = Date.now();
      setLastClientMarkMs(now);
      setCooldownNow(now);
    } else if (serverMarkAt === null) {
      lastSeenServerMarkAtRef.current = null;
    }
  }, [serverMarkAt]);

  const cooldownRemainingMs =
    lastClientMarkMs > 0
      ? Math.max(0, MAP_MARK_COOLDOWN_MS - (cooldownNow - lastClientMarkMs))
      : 0;
  const cooldownActive = lastClientMarkMs > 0 && cooldownRemainingMs > 0;

  // Tick local cooldown display cleanly only while cooldown is active
  useEffect(() => {
    if (!cooldownActive) return;
    const t = window.setInterval(() => {
      setCooldownNow(Date.now());
    }, 250);
    return () => window.clearInterval(t);
  }, [cooldownActive]);

  // Allow closing with R or Escape when used as overlay inside the 3D control room (not while typing in chat for R)
  useEffect(() => {
    if (!inControlRoom || !onClose) return;
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping = Boolean(
        target &&
          (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable),
      );
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (!isTyping && e.code === 'KeyR' && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [inControlRoom, onClose]);

  // Repaint CRT map canvas ONLY when switching to the map tab or when fragments change
  useEffect(() => {
    if (leftTab !== 'map' || !hasMapFragments) return;
    let cancelled = false;
    loadTornMapImages()
      .then((imgs) => {
        if (cancelled) return;
        const canvas = mapCanvasRef.current;
        if (canvas) {
          paintTornMapComposite(canvas, imgs, openZones);
        }
        setMapReady(true);
      })
      .catch((err) => {
        console.warn('[CapturedConsole] Error cargando imágenes del mapa.', err);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leftTab, openKey, hasMapFragments]);

  const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!hasMapFragments) return;
    const now = Date.now();
    setCooldownNow(now);
    if (lastClientMarkMs > 0 && now - lastClientMarkMs < MAP_MARK_COOLDOWN_MS) {
      const waitSec = Math.ceil((MAP_MARK_COOLDOWN_MS - (now - lastClientMarkMs)) / 1000);
      setMapHint(`Espera ${waitSec} s para mover la marca`);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const u = (e.clientX - rect.left) / rect.width;
    const v = (e.clientY - rect.top) / rect.height;
    if (!isHojaPointVisible(openZones, u, v)) {
      setMapHint('Solo puedes marcar sobre fragmentos encontrados');
      return;
    }
    setMapHint(null);
    setLastClientMarkMs(now);
    onSetMapMark(u, v);
  };

  const visibleMark =
    tornMap?.marcaCapturado &&
    isHojaPointVisible(openZones, tornMap.marcaCapturado.u, tornMap.marcaCapturado.v)
      ? tornMap.marcaCapturado
      : null;

  const burnedCount = puzzleState?.burnedHearts.length ?? 0;
  const heartsRequired = puzzleState?.heartsRequired ?? 3;
  const placedPieces = puzzleState
    ? (['plato', 'varilla', 'bobina'] as const).filter((id) => puzzleState.pieces[id].placed).length
    : 0;
  const radioPowered = Boolean(puzzleState?.radioPowered);
  const mineLampOn = Boolean(puzzleState?.mineLampOn);
  const mineSolved = Boolean(puzzleState?.mineSolved);
  const lakeDrained = Boolean(puzzleState?.lakeDrained);
  const clocksSolved = Boolean(puzzleState?.clocksSolved);
  const matchVictory = Boolean(victory || puzzleState?.matchVictory);

  return (
    <div
      data-ui-control="true"
      className="fixed inset-0 z-20 bg-[#020a05] text-[#86efac] font-mono flex flex-col overflow-hidden select-text"
    >
      {/* Subtle 1984 CRT scanline overlay */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-10 opacity-25"
        style={{
          backgroundImage:
            'repeating-linear-gradient(180deg, rgba(0,0,0,0) 0px, rgba(0,0,0,0) 2px, rgba(0,0,0,0.48) 2px, rgba(0,0,0,0.48) 4px)',
        }}
      />

      {/* Top CRT Status Strip */}
      <header className="relative z-20 px-4 sm:px-6 py-3 bg-[#031208] border-b border-emerald-500/35 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#4ade80] shrink-0" />
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold tracking-[0.18em] text-emerald-300 uppercase truncate">
              TERMINAL 84 · CAPTURADO
            </div>
            <div className="text-[11px] text-emerald-500/85">
              SALA {roomCode} · GRUPO {connectedCount}/{playerCount}
            </div>
          </div>
        </div>

        {/* Center: Clock & Burned Hearts (hidden during prologue) OR Prologue objective & skip */}
        <div className="flex items-center gap-3 sm:gap-4">
          {isPrologo ? (
            <>
              <span className="px-3 py-1.5 rounded border bg-[#041b0c] border-emerald-500/45 text-emerald-200 text-xs sm:text-sm font-semibold">
                Ayuda a tus amigos por el teléfono
              </span>
              {onSkipPrologo && (
                <button
                  type="button"
                  onClick={onSkipPrologo}
                  disabled={hasVotedSkipPrologo}
                  className={`px-3 py-1.5 rounded border text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    hasVotedSkipPrologo
                      ? 'bg-emerald-950/85 border-emerald-400/70 text-emerald-200 cursor-default'
                      : 'bg-[#041b0c] hover:bg-emerald-950/80 border-emerald-400/55 text-emerald-100'
                  }`}
                >
                  <SkipForward className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Saltar ({prologoSkipVotes} de {Math.max(1, prologoSkipEligible)})
                  </span>
                </button>
              )}
            </>
          ) : (
            <>
              <div
                className={`px-3 py-1.5 rounded border font-mono-tabular text-xs sm:text-sm font-bold flex items-center gap-2 ${
                  remainingSec <= 120
                    ? 'bg-red-950/60 border-red-400/70 text-red-200'
                    : 'bg-[#041b0c] border-emerald-500/45 text-emerald-200'
                }`}
              >
                <Clock className="w-4 h-4 shrink-0" />
                <span>{formatClockMMSS(remainingSec)}</span>
              </div>

              {isPueblo ? (
                <div className="px-3 py-1.5 rounded border bg-[#041b0c] border-emerald-500/45 text-emerald-200 text-xs sm:text-sm font-bold tracking-wider uppercase flex items-center gap-2 font-mono-tabular">
                  <Zap className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    VALDELUNA · {puebloState?.puestos ?? 0}/{puebloState?.total ?? 3}
                  </span>
                  {puebloState && puebloState.porton > 0 && puebloState.porton < 1 && (
                    <span className="text-emerald-300">
                      · {Math.round(puebloState.porton * 100)}%
                    </span>
                  )}
                </div>
              ) : (
                <div
                  className={`px-3 py-1.5 rounded border font-mono-tabular text-xs sm:text-sm font-bold flex items-center gap-2 ${
                    burnedCount >= heartsRequired
                      ? 'bg-emerald-950/80 border-emerald-400/75 text-emerald-200'
                      : 'bg-[#041b0c] border-emerald-500/45 text-emerald-200'
                  }`}
                >
                  <Flame className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    CORAZONES {burnedCount}/{heartsRequired}
                  </span>
                </div>
              )}
            </>
          )}

          {connectionStatus === 'reconnecting' || connectionStatus === 'unavailable' ? (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-950/70 border border-amber-400/60 text-amber-200 text-[11px]">
              <WifiOff className="w-3.5 h-3.5" />
              <span>Reconectando...</span>
            </span>
          ) : (
            pingMs !== null && (
              <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-emerald-500/85 font-mono-tabular">
                <Wifi className="w-3.5 h-3.5" />
                <span>{pingMs} ms</span>
              </span>
            )
          )}
        </div>

        {/* Utility controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleMute}
            className="w-9 h-9 rounded border border-emerald-500/40 bg-[#041a0b] hover:bg-emerald-950/80 text-emerald-300 flex items-center justify-center transition-colors"
            aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onPause}
            className="w-9 h-9 rounded border border-emerald-500/40 bg-[#041a0b] hover:bg-emerald-950/80 text-emerald-300 flex items-center justify-center transition-colors"
            aria-label="Pausar menú"
          >
            <Pause className="w-4 h-4" />
          </button>
          {inControlRoom && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-2.5 rounded border border-emerald-400/60 bg-emerald-950/75 hover:bg-emerald-900/80 text-emerald-100 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors"
              aria-label="Cerrar consola"
            >
              <X className="w-4 h-4" />
              <span className="hidden sm:inline">Volver</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="relative z-20 flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1.28fr_1fr] gap-4 p-4 sm:p-6 overflow-y-auto lg:overflow-hidden">
        {/* LEFT: Signal / Puzzle Codes & Map Tab */}
        <section className="relative rounded-lg border border-emerald-500/40 bg-[#031108] flex flex-col min-h-[340px] lg:min-h-0 overflow-hidden shadow-[inset_0_0_40px_rgba(16,185,129,0.08)]">
          {/* Tab Strip */}
          <div className="relative z-20 flex items-center gap-1 border-b border-emerald-500/35 bg-[#04180b] px-3 py-2 shrink-0">
            <button
              type="button"
              onClick={() => setLeftTab('signal')}
              className={`flex min-h-[38px] items-center gap-1.5 rounded border px-3.5 text-xs font-bold uppercase tracking-wider transition-colors ${
                leftTab === 'signal'
                  ? 'border-emerald-300 bg-emerald-500/25 text-emerald-100'
                  : 'border-emerald-500/25 bg-[#020d06] text-emerald-400/80 hover:border-emerald-400/50 hover:text-emerald-200'
              }`}
            >
              <Radio className="h-3.5 w-3.5" />
              <span>Señal</span>
            </button>
            {!isPueblo && (
              <button
                type="button"
                onClick={() => setLeftTab('map')}
                className={`flex min-h-[38px] items-center gap-1.5 rounded border px-3.5 text-xs font-bold uppercase tracking-wider transition-colors ${
                  leftTab === 'map'
                    ? 'border-emerald-300 bg-emerald-500/25 text-emerald-100'
                    : 'border-emerald-500/25 bg-[#020d06] text-emerald-400/80 hover:border-emerald-400/50 hover:text-emerald-200'
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" />
                <span>Mapa</span>
              </button>
            )}
          </div>

          {!isPueblo && leftTab === 'map' ? (
            !hasMapFragments ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
                <div className="max-w-sm rounded border border-emerald-500/40 bg-[#020d06]/90 px-6 py-7 space-y-2">
                  <MapIcon className="mx-auto h-7 w-7 text-emerald-500/80" />
                  <p className="text-sm sm:text-base font-bold text-emerald-200">
                    Tus amigos no han encontrado el mapa
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-2.5 p-3 sm:p-4 overflow-y-auto">
                <div className="text-[11px] uppercase tracking-wider text-emerald-400/90 text-center">
                  {cooldownActive
                    ? `Marca enviada · Puedes moverla en ${Math.ceil(cooldownRemainingMs / 1000)} s`
                    : 'Toca un fragmento encontrado para marcarlo en el mapa'}
                </div>

                <div
                  role="button"
                  tabIndex={0}
                  onClick={handleMapClick}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                    }
                  }}
                  aria-label="Mapa del bosque para marcar"
                  className={`relative overflow-hidden rounded-sm border border-emerald-400/60 bg-[#020d06] shadow-[0_0_24px_rgba(16,185,129,0.18)] select-none ${
                    cooldownActive ? 'cursor-wait' : 'cursor-crosshair'
                  }`}
                  style={{
                    aspectRatio: String(MAPA_PROPORCION),
                    width: 'min(100%, 380px, calc((100dvh - 19rem) * 0.8))',
                  }}
                >
                  <canvas
                    ref={mapCanvasRef}
                    width={TORN_MAP_CANVAS_W}
                    height={TORN_MAP_CANVAS_H}
                    className={`block h-full w-full transition-opacity duration-200 ${
                      mapReady ? 'opacity-100' : 'opacity-0'
                    }`}
                    style={{
                      filter:
                        'grayscale(1) sepia(1) hue-rotate(82deg) saturate(2.6) brightness(0.9) contrast(1.15)',
                    }}
                  />

                  {visibleMark && (
                    <div
                      aria-label="Marca activa"
                      className="pointer-events-none absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-red-500 shadow-[0_0_12px_rgba(239,68,68,0.9)]"
                      style={{
                        left: `${visibleMark.u * 100}%`,
                        top: `${visibleMark.v * 100}%`,
                      }}
                    />
                  )}
                </div>

                {mapHint && (
                  <p className="text-[11px] font-medium text-amber-300/95">{mapHint}</p>
                )}
              </div>
            )
          ) : isPueblo ? (
            (() => {
              const puestos = puebloState?.puestos ?? 0;
              const total = Math.max(1, puebloState?.total ?? 3);
              const porton = Math.max(0, Math.min(1, puebloState?.porton ?? 0));
              const lugaresOrdenados = sortTownFuseLocations(puebloState?.lugares ?? []);
              return (
                <div className="flex-1 min-h-0 flex flex-col xl:flex-row gap-3 p-3 sm:p-4 overflow-y-auto xl:overflow-hidden">
                  {/* Town Map (Captured mode: ONLY fuse buildings, NEVER monsters or teammates) */}
                  <div className="flex-1 min-h-[260px] xl:min-h-0 flex items-center justify-center">
                    <TownMap
                      mode="captured"
                      lugares={puebloState?.lugares ?? []}
                      reducedMotion={reducedMotion}
                      className="h-full max-h-[520px] xl:max-h-full w-auto max-w-full"
                    />
                  </div>

                  {/* Mission Status & Fuse Locations */}
                  <div className="xl:w-64 shrink-0 flex flex-col gap-3 rounded border border-emerald-500/35 bg-[#020d06]/95 p-3.5 text-left">
                    <div>
                      <div className="flex items-center gap-1.5 text-[10px] tracking-[0.2em] uppercase text-emerald-400 font-bold">
                        <Radio className="w-3.5 h-3.5 shrink-0" />
                        <span>VALDELUNA · SEÑAL</span>
                      </div>
                      <p className="mt-1.5 text-xs sm:text-sm font-bold text-emerald-100 leading-snug">
                        {puebloState?.objetivo || 'Busquen los fusibles en el pueblo'}
                      </p>
                    </div>

                    {/* Installed fuses */}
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

                    {/* Gate progress */}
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

                    {/* Remaining fuses list ("Lo lleva un compañero" always sorted last) */}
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
              );
            })()
          ) : isPrologo ? (
            <div className="relative flex-1 flex flex-col items-center justify-center p-6 text-center overflow-hidden">
              <CrtStaticCanvas reducedMotion={reducedMotion} />
              <div className="relative z-10 max-w-md rounded border border-emerald-400/60 bg-[#020d06]/92 px-6 py-7 space-y-4 shadow-[0_0_28px_rgba(16,185,129,0.18)]">
                <div className="flex items-center justify-center gap-2 text-emerald-400 text-xs tracking-[0.22em] uppercase">
                  <Radio className="w-4 h-4" />
                  <span>SEÑAL DE LA CASA</span>
                </div>
                <p className="text-base sm:text-lg font-bold text-emerald-200 leading-relaxed">
                  {prologoHint ?? 'Ayuda a tus amigos por el teléfono.'}
                </p>
                <p className="text-xs text-emerald-400/85 pt-2 border-t border-emerald-500/25">
                  Usa el chat de la derecha para avisarles dónde buscar.
                </p>
              </div>
            </div>
          ) : !radioPowered || !capturedSecrets ? (
            <div className="relative flex-1 flex flex-col items-center justify-center p-6 text-center overflow-hidden">
              <CrtStaticCanvas reducedMotion={reducedMotion} />
              <div className="relative z-10 max-w-md rounded border border-emerald-400/55 bg-[#020d06]/92 px-6 py-7 space-y-4 shadow-[0_0_28px_rgba(16,185,129,0.16)]">
                <div className="flex items-center justify-center gap-2 text-emerald-400 text-xs tracking-[0.22em] uppercase">
                  <Radio className="w-4 h-4" />
                  <span>CANAL DE DATOS OFFLINE</span>
                </div>
                <p className="text-base sm:text-lg font-bold text-emerald-200 leading-relaxed">
                  Sin señal. Tus amigos deben encender la torre de radio
                </p>
                <div className="pt-2 border-t border-emerald-500/25 text-xs text-emerald-400/85 space-y-1">
                  <p className="font-mono-tabular">
                    ANTENA: {placedPieces}/3 PIEZAS INSTALADAS
                  </p>
                  <p className="text-[11px] text-emerald-500/75">
                    El chat sigue activo para coordinarte cuando usen un teléfono o el walkie.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
              {/* Signal Online Banner */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-emerald-500/30">
                <div className="flex items-center gap-2 text-xs tracking-[0.18em] text-emerald-300 font-bold uppercase">
                  <Radio className="w-4 h-4 text-emerald-400" />
                  <span>SEÑAL ACTIVA · DATOS DEL BOSQUE</span>
                </div>
                <span className="text-[11px] text-emerald-400/80">
                  {puzzleState?.mainBarrierDown
                    ? 'BARRERA PRINCIPAL ABIERTA · PORTAL ACTIVO'
                    : 'GUÍA A TUS AMIGOS POR CHAT'}
                </span>
              </div>

              {/* 1. Lake Valves Order */}
              <div className="rounded border border-emerald-500/35 bg-[#04180b]/85 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs sm:text-sm font-bold tracking-wider uppercase text-emerald-300">
                    1. Orden de válvulas del lago
                  </h2>
                  <span
                    className={`text-[11px] font-bold uppercase ${
                      lakeDrained ? 'text-emerald-300' : 'text-emerald-500/85'
                    }`}
                  >
                    {lakeDrained
                      ? 'LAGO DRENADO'
                      : `${puzzleState?.turnedValves.length ?? 0}/3 GIRADAS`}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  {capturedSecrets.ordenValvulas.map((signo, idx) => {
                    const done =
                      lakeDrained || (puzzleState?.turnedValves.length ?? 0) > idx;
                    return (
                      <div
                        key={`${signo}-${idx}`}
                        className={`rounded border p-3 flex flex-col items-center justify-center gap-1.5 text-center transition-colors ${
                          done
                            ? 'bg-emerald-900/45 border-emerald-400/80 text-emerald-100'
                            : 'bg-[#021007] border-emerald-500/35 text-emerald-300'
                        }`}
                      >
                        <span className="text-[10px] tracking-widest text-emerald-400/80">
                          PASO {idx + 1}
                        </span>
                        <SignoGlyph signo={signo} className="w-7 h-7" />
                        <span className="text-xs sm:text-sm font-bold uppercase">
                          {SIGNO_META[signo].label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 2. Forest Clocks Target Hours */}
              <div className="rounded border border-emerald-500/35 bg-[#04180b]/85 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs sm:text-sm font-bold tracking-wider uppercase text-emerald-300">
                    2. Horas exactas de los relojes
                  </h2>
                  <span
                    className={`text-[11px] font-bold uppercase ${
                      clocksSolved ? 'text-emerald-300' : 'text-emerald-500/85'
                    }`}
                  >
                    {clocksSolved ? 'BARRERA ABIERTA' : 'PENDIENTE'}
                  </span>
                </div>

                <div className="divide-y divide-emerald-500/20 rounded border border-emerald-500/25 bg-[#021007]">
                  {CLOCK_META.map(({ id, label }) => {
                    const target = capturedSecrets.horaCorrecta[id];
                    const current = puzzleState?.clocks[id];
                    const matched =
                      clocksSolved ||
                      (current &&
                        current.hora === target.hora &&
                        current.minuto === target.minuto);
                    return (
                      <div
                        key={id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-semibold text-emerald-200 truncate">
                            {label}
                          </div>
                          {current && (
                            <div className="text-[11px] text-emerald-500/80 font-mono-tabular">
                              Actual: {formatHora(current)}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`font-mono-tabular text-base sm:text-lg font-bold tracking-wider px-2.5 py-0.5 rounded border ${
                              matched
                                ? 'bg-emerald-900/55 border-emerald-400 text-emerald-100'
                                : 'bg-[#03190b] border-emerald-500/45 text-emerald-300'
                            }`}
                          >
                            {formatHora(target)}
                          </span>
                          {matched && (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 3. Mine Lamp Remote Control */}
              <div className="rounded border border-emerald-500/35 bg-[#04180b]/85 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs sm:text-sm font-bold tracking-wider uppercase text-emerald-300">
                    3. Circuito eléctrico de la mina
                  </h2>
                  <span className="text-[11px] font-bold uppercase text-emerald-400">
                    {mineSolved
                      ? 'RECEPTOR ACTIVADO'
                      : mineLampOn
                        ? 'LÁMPARA ENCENDIDA'
                        : 'APAGADA'}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={mineLampOn}
                  onClick={onToggleMineLamp}
                  className={`w-full py-3.5 px-4 rounded border font-bold text-xs sm:text-sm tracking-wider uppercase flex items-center justify-center gap-2.5 transition-colors ${
                    mineLampOn
                      ? 'bg-emerald-950/60 border-emerald-400/60 text-emerald-300 cursor-default'
                      : 'bg-emerald-500 hover:bg-emerald-400 border-emerald-300 text-[#021207] shadow-[0_0_20px_rgba(52,211,153,0.28)] cursor-pointer'
                  }`}
                >
                  <Lightbulb className="w-4 h-4 shrink-0" />
                  <span>
                    {mineLampOn
                      ? 'Lámpara de la mina encendida'
                      : 'Encender lámpara de la mina'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* RIGHT: Shared 80-char Short Text Chat */}
        <RadioChat
          messages={chatMessages}
          myPlayerId={myPlayerId}
          reducedMotion={reducedMotion}
          onSendChat={onSendChat}
          onClose={inControlRoom ? onClose : undefined}
          closeLabel="Volver"
          variant="console"
          className="min-h-[280px] lg:min-h-0"
        />
      </div>

      {/* Victory Overlay */}
      {matchVictory && (
        <div className="fixed inset-0 z-40 bg-[#010703]/90 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-lg border-2 border-emerald-400/80 bg-[#031409] p-6 text-center space-y-5 shadow-[0_0_45px_rgba(52,211,153,0.22)]">
            <div className="text-xs tracking-[0.25em] uppercase text-emerald-400 font-bold">
              {isPueblo
                ? 'PORTÓN NORTE ABIERTO · VALDELUNA'
                : 'SEÑAL RESTAURADA · PORTAL ABIERTO'}
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-emerald-100">
              {isPueblo ? 'Escaparon de Valdeluna' : '¡ESCAPARON DEL OTRO LADO!'}
            </h2>
            <p className="text-xs sm:text-sm text-emerald-300/90 leading-relaxed">
              {isPueblo
                ? 'Todos los rescatadores devolvieron la luz a la planta y cruzaron el portón norte a tiempo.'
                : 'Todos los rescatadores quemaron los corazones y cruzaron el portal a tiempo.'}
            </p>
            {isPueblo ? (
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
                    {victory?.burnedHearts.length ?? burnedCount}/{heartsRequired}
                  </div>
                </div>
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              {isHost && (
                <button
                  type="button"
                  onClick={onReturnToLobby}
                  className="flex-1 py-3 px-4 rounded bg-emerald-500 hover:bg-emerald-400 text-[#021207] text-xs sm:text-sm font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Volver a la sala</span>
                </button>
              )}
              <button
                type="button"
                onClick={onLeaveMatch}
                className="flex-1 py-3 px-4 rounded bg-[#020d06] border border-emerald-500/45 hover:bg-emerald-950/60 text-emerald-200 text-xs sm:text-sm font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Salir al menú</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
