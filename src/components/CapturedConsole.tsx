import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Flame,
  Lightbulb,
  LogOut,
  Pause,
  Radio,
  RotateCcw,
  Send,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Signo } from '../game/assets/forest3d/forestPuzzles';
import { MultiplayerVictoryInfo } from '../game/net/multiplayerClient';
import {
  CapturedSecrets,
  ChatMessage,
  ClockId,
  formatClockMMSS,
  formatHora,
  MAX_CHAT_LENGTH,
  PublicPuzzleState,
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
  capturedSecrets: CapturedSecrets | null;
  chatMessages: ChatMessage[];
  myPlayerId: string | null;
  isHost: boolean;
  victory: MultiplayerVictoryInfo | null;
  muted: boolean;
  reducedMotion: boolean;
  onToggleMineLamp: () => void;
  onSendChat: (text: string) => void;
  onToggleMute: () => void;
  onPause: () => void;
  onReturnToLobby: () => void;
  onLeaveMatch: () => void;
}

export const CapturedConsole: React.FC<CapturedConsoleProps> = ({
  roomCode,
  remainingSec,
  connectedCount,
  playerCount,
  pingMs,
  connectionStatus,
  puzzleState,
  capturedSecrets,
  chatMessages,
  myPlayerId,
  isHost,
  victory,
  muted,
  reducedMotion,
  onToggleMineLamp,
  onSendChat,
  onToggleMute,
  onPause,
  onReturnToLobby,
  onLeaveMatch,
}) => {
  const [draft, setDraft] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [chatMessages.length, reducedMotion]);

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

  const handleSubmitChat = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim().slice(0, MAX_CHAT_LENGTH);
    if (!cleaned) return;
    onSendChat(cleaned);
    setDraft('');
  };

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

        {/* Center: Clock & Burned Hearts */}
        <div className="flex items-center gap-3 sm:gap-4">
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
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="relative z-20 flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1.28fr_1fr] gap-4 p-4 sm:p-6 overflow-y-auto lg:overflow-hidden">
        {/* LEFT: Signal / Puzzle Codes & Controls */}
        <section className="relative rounded-lg border border-emerald-500/40 bg-[#031108] flex flex-col min-h-[340px] lg:min-h-0 overflow-hidden shadow-[inset_0_0_40px_rgba(16,185,129,0.08)]">
          {!radioPowered || !capturedSecrets ? (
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

        {/* RIGHT: 80-char Short Text Chat */}
        <section className="rounded-lg border border-emerald-500/40 bg-[#031108] flex flex-col min-h-[280px] lg:min-h-0 overflow-hidden">
          <div className="px-4 py-3 border-b border-emerald-500/30 bg-[#04180b] flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xs sm:text-sm font-bold tracking-wider uppercase text-emerald-300">
                Canal de radio · Chat
              </h2>
              <p className="text-[11px] text-emerald-500/80">
                Máximo {MAX_CHAT_LENGTH} caracteres · Siempre disponible para ti
              </p>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-2.5 text-xs sm:text-sm">
            {chatMessages.length === 0 ? (
              <div className="h-full flex items-center justify-center text-center text-emerald-600 text-xs px-4">
                Sin mensajes aún. Escribe para coordinarte con el equipo cuando lleguen a un
                teléfono o recojan el walkie.
              </div>
            ) : (
              chatMessages.map((msg) => {
                const isMine = msg.senderId === myPlayerId;
                return (
                  <div
                    key={msg.id}
                    className={`rounded border px-3 py-2 ${
                      isMine
                        ? 'bg-emerald-950/55 border-emerald-400/45 text-emerald-100'
                        : 'bg-[#020d06] border-emerald-500/25 text-emerald-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] text-emerald-400/80 mb-0.5">
                      <span className="font-bold uppercase tracking-wider truncate">
                        {msg.senderRole === 'capturado' ? '[CAP] ' : '[RES] '}
                        {msg.senderName}
                      </span>
                    </div>
                    <p className="break-words leading-snug">{msg.text}</p>
                  </div>
                );
              })
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Chat Input */}
          <form
            onSubmit={handleSubmitChat}
            className="p-3 border-t border-emerald-500/30 bg-[#04180b] space-y-1.5"
          >
            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={MAX_CHAT_LENGTH}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder="Escribe un mensaje corto..."
                className="flex-1 min-w-0 rounded bg-[#020b05] border border-emerald-500/45 px-3 py-2 text-xs sm:text-sm text-emerald-100 placeholder-emerald-700 focus:outline-none focus:border-emerald-300"
              />
              <button
                type="submit"
                disabled={draft.trim().length === 0}
                className="h-9 px-3.5 rounded bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-[#021207] text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Enviar</span>
              </button>
            </div>
            <div className="flex items-center justify-between text-[10px] text-emerald-500/75 font-mono-tabular">
              <span>Enter para enviar</span>
              <span>
                {draft.length}/{MAX_CHAT_LENGTH}
              </span>
            </div>
          </form>
        </section>
      </div>

      {/* Victory Overlay */}
      {matchVictory && (
        <div className="fixed inset-0 z-40 bg-[#010703]/90 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-lg border-2 border-emerald-400/80 bg-[#031409] p-6 text-center space-y-5 shadow-[0_0_45px_rgba(52,211,153,0.22)]">
            <div className="text-xs tracking-[0.25em] uppercase text-emerald-400 font-bold">
              SEÑAL RESTAURADA · PORTAL ABIERTO
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-emerald-100">
              ¡ESCAPARON DEL OTRO LADO!
            </h2>
            <p className="text-xs sm:text-sm text-emerald-300/90 leading-relaxed">
              Todos los rescatadores quemaron los corazones y cruzaron el portal a tiempo.
            </p>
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
