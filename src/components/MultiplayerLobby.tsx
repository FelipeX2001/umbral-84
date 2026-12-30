import './panelMenu.css';
import { BotonVoces, type OirGato } from './VocesGatos';
import { VerTiempos } from './TiemposPartida';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Link2,
  LogOut,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { CAT_ROSTER, CatModelId, getCatProfile } from '../game/characters';
import { MultiplayerClient, MultiplayerClientState } from '../game/net/multiplayerClient';
import type { MedidaVoz, ResultadoCalibracion } from '../game/net/voiceChat';
import {
  DIFFICULTY_PRESETS,
  DifficultyId,
  LAB_TRAS_PUEBLO,
  MIN_MATCH_PLAYERS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ZonaInicial,
} from '../shared/protocol';
import { CalibrarVoz } from './CalibrarVoz';

const NAME_STORAGE_KEY = 'umbral84_mp_player_name';

function loadSavedPlayerName(): string {
  try {
    const raw = window.localStorage.getItem(NAME_STORAGE_KEY);
    if (raw && raw.trim().length > 0) return raw.trim().slice(0, 16);
  } catch {
    // Ignore storage failures
  }
  return 'Jugador';
}

function savePlayerName(name: string): void {
  try {
    window.localStorage.setItem(NAME_STORAGE_KEY, name.trim().slice(0, 16));
  } catch {
    // Ignore storage failures
  }
}

interface MultiplayerLobbyProps {
  client: MultiplayerClient;
  mpState: MultiplayerClientState;
  defaultCatId: CatModelId;
  initialMode: 'menu' | 'join';
  initialJoinCode: string;
  mapLoadingProgress: number | null;
  mapLoadingLabel: string;
  mapLoadingError: string | null;
  onRetryMapLoad: () => void;
  onLeaveRoom: () => void;
  onClose: () => void;
  voiceMicActive: boolean;
  voiceTransmitting: boolean;
  voiceSpeakingLocal: boolean;
  voiceSpeakingIds: string[];
  voiceMutedIds: string[];
  voiceFailedNames: string[];
  voiceError: string | null;
  voiceNotice: string | null;
  voiceMode: 'ptt' | 'open';
  onEnableVoice: () => void;
  onDisableVoice: () => void;
  onToggleMutePeer: (peerId: string) => void;
  onClearVoiceError: () => void;
  voiceCalibrada: boolean;
  onCalibrarVoz: (alMedir: (m: MedidaVoz) => void) => Promise<ResultadoCalibracion>;
  onProbarVoz: (alMedir: (m: MedidaVoz) => void) => Promise<ResultadoCalibracion>;
  onCancelarPruebaVoz: () => void;
  zonaInicial?: ZonaInicial;
  onOir: OirGato;
}

const DIFFICULTY_LIST: DifficultyId[] = ['normal', 'hard', 'nightmare'];
const ZONA_OPTIONS: { id: ZonaInicial; title: string; subtitle: string }[] = [
  { id: 'historia', title: 'La historia completa', subtitle: 'Desde la piscina hasta el final' },
  { id: 'bosque', title: 'Bosque Invertido', subtitle: 'Directo al capítulo 2' },
  { id: 'pueblo', title: 'Valdeluna', subtitle: 'Directo al capítulo 3' },
  ...(LAB_TRAS_PUEBLO
    ? [{ id: 'laboratorio' as const, title: 'Laboratorio', subtitle: 'Directo al capítulo 4' }]
    : []),
];

export const MultiplayerLobby: React.FC<MultiplayerLobbyProps> = ({
  client,
  mpState,
  defaultCatId,
  initialMode,
  initialJoinCode,
  mapLoadingProgress,
  mapLoadingLabel,
  mapLoadingError,
  onRetryMapLoad,
  onLeaveRoom,
  onClose,
  voiceMicActive,
  voiceTransmitting,
  voiceSpeakingLocal,
  voiceSpeakingIds,
  voiceMutedIds,
  voiceFailedNames,
  voiceError,
  voiceNotice,
  voiceMode,
  onEnableVoice,
  onDisableVoice,
  onToggleMutePeer,
  onClearVoiceError,
  voiceCalibrada,
  onCalibrarVoz,
  onProbarVoz,
  onCancelarPruebaVoz,
  zonaInicial,
  onOir,
}) => {
  const [view, setView] = useState<'menu' | 'join'>(initialMode);
  const [playerName, setPlayerName] = useState<string>(() => loadSavedPlayerName());
  const [joinCode, setJoinCode] = useState<string>(initialJoinCode);
  const [copiedKind, setCopiedKind] = useState<'code' | 'link' | null>(null);

  useEffect(() => {
    if (initialJoinCode) {
      setJoinCode(initialJoinCode);
      setView('join');
    }
  }, [initialJoinCode]);

  const room = mpState.room;
  const myPlayer = useMemo(
    () => room?.players.find((p) => p.id === mpState.playerId) ?? null,
    [room, mpState.playerId],
  );
  const isHost = Boolean(myPlayer?.isHost);

  const takenCatsByOther = useMemo(() => {
    const map = new Map<CatModelId, string>();
    if (!room) return map;
    for (const p of room.players) {
      if (p.id !== mpState.playerId) {
        map.set(p.catId, p.name);
      }
    }
    return map;
  }, [room, mpState.playerId]);

  const connectedPlayers = useMemo(
    () => (room ? room.players.filter((p) => p.connected) : []),
    [room],
  );

  const allGuestsReady = useMemo(() => {
    if (!room) return false;
    return connectedPlayers.every((p) => p.isHost || p.ready);
  }, [room, connectedPlayers]);

  const canStart = isHost && connectedPlayers.length >= MIN_MATCH_PLAYERS && allGuestsReady;

  const handleCopy = async (kind: 'code' | 'link') => {
    if (!room) return;
    const text =
      kind === 'code'
        ? room.code
        : `${window.location.origin}${window.location.pathname}?sala=${room.code}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKind(kind);
      window.setTimeout(() => setCopiedKind(null), 2000);
    } catch {
      // Fallback ignored cleanly if clipboard permission is blocked
    }
  };

  const handleCreateRoom = () => {
    const trimmed = playerName.trim() || 'Jugador';
    savePlayerName(trimmed);
    client.createRoom(trimmed, defaultCatId, 'normal', zonaInicial);
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = playerName.trim() || 'Jugador';
    savePlayerName(trimmed);
    client.joinRoom(joinCode, trimmed, defaultCatId);
  };

  const handleCodeChange = (raw: string) => {
    const upper = raw.toUpperCase();
    let filtered = '';
    for (let i = 0; i < upper.length && filtered.length < ROOM_CODE_LENGTH; i++) {
      if (ROOM_CODE_ALPHABET.includes(upper[i])) {
        filtered += upper[i];
      }
    }
    setJoinCode(filtered);
  };

  const handleLeaveAndClose = () => {
    onLeaveRoom();
    onClose();
  };

  const busy = mpState.status === 'connecting';

  return (
    <div
      className="pm-fondo"
      style={room?.phase === 'loading' ? { background: '#03060d' } : undefined}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="mp-lobby-title"
        className="pm-caja pm-ancha"
      >
        {/* Header */}
        <div className="pm-cabeza">
          <div>
            <h2
              id="mp-lobby-title"
            >
              {room
                ? room.phase === 'loading'
                  ? `Cargando partida · ${room.code}`
                  : `Sala ${room.code}`
                : view === 'join'
                  ? 'Unirme con código'
                  : 'Jugar en grupo'}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {mpState.pingMs !== null && (
              <span className="text-[11px] font-mono-tabular text-slate-300 bg-slate-900/90 border border-slate-800 rounded-md px-2 py-1 flex items-center gap-1">
                <Wifi className="w-3 h-3 text-emerald-400" />
                {mpState.pingMs} ms
              </span>
            )}
            <button
              type="button"
              onClick={room ? handleLeaveAndClose : onClose}
              aria-label="Cerrar sala multijugador"
              className="pm-cerrar"
            >
              <X className="w-6 h-6" />
            </button>
          </div>
        </div>
        <div className="pm-cuerpo space-y-5 pt-4">

        {/* Status / error banners */}
        {mpState.errorMessage && (
          <div
            role="alert"
            className="rounded-lg bg-red-950/60 border border-red-700/70 px-3.5 py-2.5 text-xs text-red-200 flex items-center justify-between gap-3"
          >
            <span>{mpState.errorMessage}</span>
            <button
              type="button"
              onClick={() => client.clearError()}
              className="text-red-300 hover:text-white text-[11px] underline shrink-0"
            >
              Cerrar
            </button>
          </div>
        )}

        {mpState.noticeMessage && !mpState.errorMessage && (
          <div className="rounded-lg bg-sky-950/50 border border-sky-700/60 px-3.5 py-2.5 text-xs text-sky-200">
            {mpState.noticeMessage}
          </div>
        )}

        {mpState.status === 'reconnecting' && (
          <div className="rounded-lg bg-amber-950/50 border border-amber-700/60 px-3.5 py-2 text-xs text-amber-200 flex items-center gap-2">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>Reconectando con el servidor...</span>
          </div>
        )}

        {room?.phase === 'loading' && room.capturadoSignalLost && (
          <div className="rounded-lg bg-amber-950/50 border border-amber-700/60 px-3.5 py-2 text-xs text-amber-200 flex items-center gap-2">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>El capturado perdió la señal</span>
          </div>
        )}

        {/* VIEW 1: Menu (Crear sala / Unirme con código) */}
        {!room && view === 'menu' && (
          <div className="space-y-4">
            {mpState.savedSessionCode && (
              <div className="rounded-lg bg-sky-950/60 border border-sky-500/50 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-sky-200">
                    Tienes una sesión activa en la sala {mpState.savedSessionCode}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Tu cupo se conserva hasta 60 segundos tras recargar.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => client.resumeSavedSession()}
                    className="px-3.5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 text-xs font-semibold transition-colors"
                  >
                    Volver a la partida
                  </button>
                  <button
                    type="button"
                    onClick={() => client.discardSavedSession()}
                    className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-400 text-xs transition-colors"
                  >
                    Descartar
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="mp-name-input" className="text-xs font-medium text-slate-300">
                Tu nombre (máx. 16 caracteres)
              </label>
              <input
                id="mp-name-input"
                type="text"
                maxLength={16}
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Ej. Luna"
                className="w-full rounded-lg bg-slate-950/90 border border-slate-700/80 px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-sky-400"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={handleCreateRoom}
                className="py-3.5 px-4 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors flex flex-col items-center justify-center gap-1"
              >
                <span>{busy ? 'Conectando...' : 'Crear sala'}</span>
                <span className="text-[11px] font-normal text-red-100/80">
                  Recibe un código de 4 letras
                </span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  client.clearError();
                  setView('join');
                }}
                className="py-3.5 px-4 rounded-lg bg-slate-900 border border-slate-700 hover:border-sky-400/70 hover:bg-slate-800/90 text-slate-100 text-sm font-semibold transition-colors flex flex-col items-center justify-center gap-1"
              >
                <span>Unirme con código</span>
                <span className="text-[11px] font-normal text-slate-400">
                  Entra a la sala de un amigo
                </span>
              </button>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              De 2 a 5 jugadores. A uno se lo llevan y los demás van a rescatarlo. Si alguien se desconecta, su
              cupo se conserva durante 60 segundos para volver.
            </p>
          </div>
        )}

        {/* VIEW 2: Join by 4-letter code */}
        {!room && view === 'join' && (
          <form onSubmit={handleJoinSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="mp-join-name" className="text-xs font-medium text-slate-300">
                  Tu nombre
                </label>
                <input
                  id="mp-join-name"
                  type="text"
                  maxLength={16}
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="Ej. Nico"
                  className="w-full rounded-lg bg-slate-950/90 border border-slate-700/80 px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-sky-400"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="mp-join-code" className="text-xs font-medium text-slate-300">
                  Código de sala (4 letras)
                </label>
                <input
                  id="mp-join-code"
                  type="text"
                  maxLength={ROOM_CODE_LENGTH}
                  value={joinCode}
                  onChange={(e) => handleCodeChange(e.target.value)}
                  placeholder="ABCD"
                  autoFocus
                  className="w-full rounded-lg bg-slate-950/90 border border-slate-700/80 px-3.5 py-2.5 text-center font-mono-tabular tracking-[0.35em] text-lg font-bold uppercase text-sky-200 placeholder-slate-600 focus:outline-none focus:border-sky-400"
                />
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="submit"
                disabled={busy || joinCode.length !== ROOM_CODE_LENGTH}
                className="flex-1 py-3 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-45 text-slate-950 text-sm font-semibold transition-colors"
              >
                {busy ? 'Entrando...' : 'Entrar a la sala'}
              </button>
              <button
                type="button"
                onClick={() => {
                  client.clearError();
                  setView('menu');
                }}
                className="py-3 px-4 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-200 text-sm font-medium transition-colors"
              >
                Atrás
              </button>
            </div>
          </form>
        )}

        {/* VIEW 3A: Loading Phase (downloading map & waiting for all connected players) */}
        {room && room.phase === 'loading' && (
          <div className="space-y-5">
            {mapLoadingError ? (
              <div
                role="alert"
                className="rounded-lg bg-red-950/60 border border-red-700/70 p-4 space-y-3"
              >
                <p className="text-xs font-semibold text-red-200">Error al cargar la partida</p>
                <p className="text-xs text-red-100/90 leading-relaxed">{mapLoadingError}</p>
                <button
                  type="button"
                  onClick={onRetryMapLoad}
                  className="py-2 px-3.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reintentar carga</span>
                </button>
              </div>
            ) : (
              <div className="rounded-lg bg-slate-950/85 border border-slate-800 p-4 space-y-3">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="font-semibold text-sky-200">
                    {mapLoadingProgress !== null
                      ? mapLoadingLabel || 'Cargando el bosque...'
                      : 'Mapa cargado · Esperando al resto del grupo'}
                  </span>
                  <span className="font-mono-tabular text-slate-300">
                    {mapLoadingProgress !== null
                      ? `${Math.round(mapLoadingProgress * 100)}%`
                      : '100%'}
                  </span>
                </div>

                <div className="w-full h-1.5 bg-slate-800/90 overflow-hidden rounded-full">
                  <div
                    className="h-full bg-sky-400 transition-transform duration-150 origin-left"
                    style={{
                      transform: `scaleX(${
                        mapLoadingProgress !== null
                          ? Math.max(0.04, Math.min(1, mapLoadingProgress))
                          : 1
                      })`,
                    }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span>El reloj de la partida empezará cuando todos estén listos.</span>
                  <span className="font-mono-tabular text-amber-300">
                    Inicio máx. en {room.loadingRemainingSec} s
                  </span>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">Estado de carga</span>
                <span className="text-[11px] text-slate-400">
                  {room.players.filter((p) => p.connected && p.loaded).length}/
                  {room.players.filter((p) => p.connected).length} listos
                </span>
              </div>

              <div className="divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-slate-950/70">
                {room.players.map((p) => {
                  const cat = getCatProfile(p.catId);
                  const isMe = p.id === mpState.playerId;
                  const isSpeaking = isMe ? voiceSpeakingLocal : voiceSpeakingIds.includes(p.id);
                  const isMuted = voiceMutedIds.includes(p.id);
                  return (
                    <div
                      key={p.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-3 h-3 rounded-full shrink-0 border border-white/25"
                          style={{ backgroundColor: cat.accentHex }}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                            <span className="truncate">{p.name}</span>
                            {isMe && <span className="text-[10px] text-sky-400">(tú)</span>}
                            {(p.vozActiva || (isMe && voiceMicActive)) && (
                              <Mic
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  isSpeaking ? 'text-emerald-400' : 'text-sky-300/80'
                                }`}
                                aria-label={isSpeaking ? 'Hablando' : 'Voz activa'}
                              />
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400 truncate">{cat.name}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 text-xs shrink-0">
                        {!isMe && p.connected && (
                          <button
                            type="button"
                            onClick={() => onToggleMutePeer(p.id)}
                            className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors ${
                              isMuted
                                ? 'bg-red-950/70 border-red-700/70 text-red-300'
                                : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                            }`}
                            aria-label={isMuted ? `Activar voz de ${p.name}` : `Silenciar a ${p.name}`}
                            title={isMuted ? `Activar voz de ${p.name}` : `Silenciar a ${p.name}`}
                          >
                            {isMuted ? (
                              <VolumeX className="w-3.5 h-3.5" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                        {!p.connected ? (
                          <span className="text-amber-400">Desconectado</span>
                        ) : p.loaded ? (
                          <span className="text-emerald-400 font-semibold">Listo</span>
                        ) : (
                          <span className="text-sky-300">Cargando mapa...</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleLeaveAndClose}
                className="py-2.5 px-4 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-300 text-xs font-medium flex items-center gap-1.5 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Salir de la sala</span>
              </button>
            </div>
          </div>
        )}

        {/* VIEW 3B: Active Room Waiting Lobby */}
        {room && room.phase === 'lobby' && (
          <div className="space-y-5">
            {/* Code & invite copy bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-950/85 border border-slate-800 px-4 py-3">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-slate-400">
                  Código de invitación
                </p>
                <p className="font-mono-tabular text-2xl font-bold tracking-[0.28em] text-sky-300">
                  {room.code}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy('code')}
                  className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 hover:border-slate-500 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors"
                >
                  {copiedKind === 'code' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedKind === 'code' ? '¡Copiado!' : 'Copiar código'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopy('link')}
                  className="px-3 py-2 rounded-lg bg-sky-500/15 border border-sky-500/40 hover:bg-sky-500/25 text-sky-200 text-xs font-medium flex items-center gap-1.5 transition-colors"
                >
                  {copiedKind === 'link' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedKind === 'link' ? 'Enlace copiado' : 'Copiar enlace'}</span>
                </button>
              </div>
            </div>

            {/* Starting zone selector (host editable, guest read-only) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-300">Dónde empiezan</span>
                <span className="text-slate-400 text-right">
                  {isHost ? 'Solo el anfitrión elige' : 'Elegido por el anfitrión'}
                </span>
              </div>
              <div
                className="grid grid-cols-2 gap-2"
              >
                {ZONA_OPTIONS.map((opt) => {
                  const active = room.zonaInicial === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!isHost}
                      onClick={() => client.setZonaInicial(opt.id)}
                      className={`py-2 px-3 rounded-lg border text-left sm:text-center transition-colors ${
                        active
                          ? 'bg-sky-500/20 border-sky-400/80 text-sky-100'
                          : 'bg-slate-900/75 border-slate-800 text-slate-400'
                      } ${isHost && !active ? 'hover:border-slate-600 hover:text-slate-200' : ''} ${
                        !isHost ? 'cursor-default' : ''
                      }`}
                    >
                      <div className="text-xs font-semibold leading-snug">{opt.title}</div>
                      <div className="text-[11px] opacity-80 leading-snug">{opt.subtitle}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Difficulty selector (host editable, guest read-only) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">Dificultad y reloj</span>
                <span className="text-slate-400">
                  {isHost ? 'Solo el anfitrión elige' : 'Elegido por el anfitrión'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {DIFFICULTY_LIST.map((diffId) => {
                  const preset = DIFFICULTY_PRESETS[diffId];
                  const active = room.difficulty === diffId;
                  return (
                    <button
                      key={diffId}
                      type="button"
                      disabled={!isHost}
                      onClick={() => client.setDifficulty(diffId)}
                      className={`py-2 px-2.5 rounded-lg border text-center transition-colors ${
                        active
                          ? 'bg-sky-500/20 border-sky-400/80 text-sky-100'
                          : 'bg-slate-900/75 border-slate-800 text-slate-400'
                      } ${isHost && !active ? 'hover:border-slate-600 hover:text-slate-200' : ''} ${
                        !isHost ? 'cursor-default' : ''
                      }`}
                    >
                      <div className="text-xs font-semibold">{preset.label}</div>
                      <div className="text-[11px] opacity-80 font-mono-tabular">
                        {preset.minutes} min
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Monster voice hearing toggle (host editable, guest read-only) */}
            <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-900/75 border border-slate-800 px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-200">
                  Los monstruos oyen tu voz
                </p>
                <p className="text-[11px] text-slate-400">
                  Si hablas duro cerca de uno, va a buscarte.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={room.vozAtraeMonstruos}
                aria-label="Los monstruos oyen tu voz"
                disabled={!isHost}
                onClick={() => client.setVozMonstruos(!room.vozAtraeMonstruos)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                  room.vozAtraeMonstruos
                    ? 'bg-sky-500/35 border-sky-400/80'
                    : 'bg-slate-950 border-slate-700'
                } ${isHost ? 'cursor-pointer hover:border-slate-500' : 'cursor-default opacity-75'}`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full transition-transform ${
                    room.vozAtraeMonstruos
                      ? 'translate-x-5.5 bg-sky-200'
                      : 'translate-x-1 bg-slate-500'
                  }`}
                />
              </button>
            </div>

            {/* Dynamic Cat Roster Selector */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">Elige tu gato</span>
                <span className="text-slate-400">Cada jugador usa uno distinto</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {CAT_ROSTER.map((cat) => {
                  const isMine = myPlayer?.catId === cat.id;
                  const takenBy = takenCatsByOther.get(cat.id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      disabled={Boolean(takenBy)}
                      onClick={() => {
                        client.selectCat(cat.id);
                        onOir(cat.id, 'ven');
                      }}
                      className={`rounded-lg border p-2.5 text-left transition-colors ${
                        isMine
                          ? 'bg-slate-800/95 border-white/80 text-white'
                          : takenBy
                            ? 'bg-slate-950/60 border-slate-800/80 text-slate-500 cursor-not-allowed'
                            : 'bg-slate-900/75 border-slate-800 text-slate-200 hover:border-slate-500'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full shrink-0 border border-white/30"
                          style={{ backgroundColor: cat.accentHex }}
                        />
                        <span className="text-xs font-semibold truncate">{cat.name}</span>
                      </div>
                      <p className="text-[11px] mt-1 truncate text-slate-400">
                        {isMine ? 'Tu elección' : takenBy ? `En uso: ${takenBy}` : 'Disponible'}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <BotonVoces
              onOir={onOir}
              className="w-full min-h-[44px] rounded-lg border border-slate-700 bg-slate-900 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition-colors"
            />

            {isHost && (
              <VerTiempos
                tiempos={mpState.tiempos}
                texto="Ver tiempos de la última partida"
                className="w-full min-h-[44px] rounded-lg border border-slate-700 bg-slate-900 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition-colors"
              />
            )}

            {/* Player list */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">
                  Jugadores ({room.players.length}/{room.maxPlayers})
                </span>
              </div>

              <div className="divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-slate-950/70">
                {room.players.map((p) => {
                  const cat = getCatProfile(p.catId);
                  const isMe = p.id === mpState.playerId;
                  const isSpeaking = isMe ? voiceSpeakingLocal : voiceSpeakingIds.includes(p.id);
                  const isMuted = voiceMutedIds.includes(p.id);
                  return (
                    <div
                      key={p.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-3 h-3 rounded-full shrink-0 border border-white/25"
                          style={{ backgroundColor: cat.accentHex }}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                            <span className="truncate">{p.name}</span>
                            {isMe && <span className="text-[10px] text-sky-400">(tú)</span>}
                            {p.isHost && (
                              <Crown
                                className="w-3.5 h-3.5 text-amber-400 shrink-0"
                                aria-label="Anfitrión"
                              />
                            )}
                            {(p.vozActiva || (isMe && voiceMicActive)) && (
                              <Mic
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  isSpeaking ? 'text-emerald-400' : 'text-sky-300/80'
                                }`}
                                aria-label={isSpeaking ? 'Hablando' : 'Voz activa'}
                              />
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400 truncate">{cat.name}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 text-xs shrink-0">
                        {!isMe && p.connected && (
                          <button
                            type="button"
                            onClick={() => onToggleMutePeer(p.id)}
                            className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors ${
                              isMuted
                                ? 'bg-red-950/70 border-red-700/70 text-red-300'
                                : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                            }`}
                            aria-label={isMuted ? `Activar voz de ${p.name}` : `Silenciar a ${p.name}`}
                            title={isMuted ? `Activar voz de ${p.name}` : `Silenciar a ${p.name}`}
                          >
                            {isMuted ? (
                              <VolumeX className="w-3.5 h-3.5" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                        {!p.connected ? (
                          <span className="text-amber-400">Reconectando...</span>
                        ) : p.isHost ? (
                          <span className="text-amber-300/90 font-medium">Anfitrión</span>
                        ) : p.ready ? (
                          <span className="text-emerald-400 font-semibold">Listo</span>
                        ) : (
                          <span className="text-slate-500">Esperando</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Voice chat controls & privacy notice */}
            <div className="rounded-lg bg-slate-950/80 border border-slate-800 px-3.5 py-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-200">
                    Chat de voz{' '}
                    <span className="text-[11px] text-slate-400 font-normal">
                      {voiceMicActive
                        ? voiceMode === 'open'
                          ? '· Micrófono abierto'
                          : voiceTransmitting
                            ? '· Transmitiendo'
                            : '· Mantén G para hablar'
                        : '· Micrófono apagado'}
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-400">
                    La voz va directo entre jugadores y no se graba
                  </p>
                </div>
                <button
                  type="button"
                  onClick={voiceMicActive ? onDisableVoice : onEnableVoice}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0 ${
                    voiceMicActive
                      ? 'bg-emerald-950/70 border-emerald-500/70 text-emerald-200 hover:bg-emerald-900/70'
                      : 'bg-slate-900 border-slate-700 text-slate-200 hover:border-sky-400/70 hover:bg-slate-800'
                  }`}
                >
                  {voiceMicActive ? (
                    <Mic className="w-3.5 h-3.5 text-emerald-300" />
                  ) : (
                    <MicOff className="w-3.5 h-3.5 text-slate-400" />
                  )}
                  <span>{voiceMicActive ? 'Desactivar voz' : 'Activar voz'}</span>
                </button>
              </div>

              {voiceError && (
                <div
                  role="alert"
                  className="rounded-md bg-amber-950/60 border border-amber-700/60 px-2.5 py-1.5 text-[11px] text-amber-200 flex items-center justify-between gap-2"
                >
                  <span>{voiceError}</span>
                  <button
                    type="button"
                    onClick={onClearVoiceError}
                    className="underline text-amber-300 shrink-0"
                  >
                    OK
                  </button>
                </div>
              )}

              {voiceNotice && !voiceError && (
                <p className="text-[11px] text-slate-300">{voiceNotice}</p>
              )}

              {voiceFailedNames.length > 0 && (
                <p className="text-[11px] text-amber-300">
                  Sin voz con {voiceFailedNames.join(', ')}
                </p>
              )}

              <CalibrarVoz
                calibrada={voiceCalibrada}
                onCalibrar={onCalibrarVoz}
                onProbar={onProbarVoz}
                onCancelar={onCancelarPruebaVoz}
              />
            </div>

            {/* Footer actions */}
            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center gap-2.5">
                {!isHost && myPlayer && (
                  <button
                    type="button"
                    onClick={() => client.setReady(!myPlayer.ready)}
                    className={`flex-1 py-3 px-4 rounded-lg text-sm font-semibold transition-colors ${
                      myPlayer.ready
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        : 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                    }`}
                  >
                    {myPlayer.ready ? 'Listo ✓ (cancelar)' : 'Estoy listo'}
                  </button>
                )}

                {isHost && (
                  <button
                    type="button"
                    disabled={!canStart}
                    onClick={() => client.startMatch()}
                    className="flex-1 py-3 px-4 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-45 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Iniciar partida</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleLeaveAndClose}
                  className="py-3 px-4 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-300 text-sm font-medium flex items-center gap-1.5 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Salir</span>
                </button>
              </div>

              {isHost && !canStart && (
                <p className="text-[11px] text-slate-400 text-center">
                  {connectedPlayers.length < MIN_MATCH_PLAYERS
                    ? 'Comparte el código o enlace para que entre al menos otro jugador.'
                    : 'Esperando a que todos los jugadores marquen "Estoy listo".'}
                </p>
              )}
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  );
};
