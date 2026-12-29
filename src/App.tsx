/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { CapturedConsole, CrtStaticCanvas } from './components/CapturedConsole';
import { RadioChat } from './components/RadioChat';
import { GameHud } from './components/GameHud';
import { GameModals } from './components/GameModals';
import { MultiplayerLobby } from './components/MultiplayerLobby';
import { CierrePartida } from './components/CierrePartida';
import { TornMapLockPanel } from './components/TornMapLockPanel';
import { TornMapOverlay } from './components/TornMapOverlay';
import { TownMap } from './components/TownMap';
import { TouchControls } from './components/TouchControls';
import LogoNoMaulles from './components/LogoNoMaulles';
import { MultiplayerClient, MultiplayerClientState } from './game/net/multiplayerClient';
import { VoiceUiSnapshot } from './game/net/voiceChat';
import { normalizeRoomCode, ZonaInicial } from './shared/protocol';
import {
  CharacterLibrary,
  preloadCharacterModels,
} from './game/assets/characterLibrary';
import {
  DEFAULT_PLAYER_CAT,
  getAllyCatId,
  getCatProfile,
} from './game/characters';
import { GameEngine } from './game/GameEngine';
import { getDefaultSettings } from './game/storage';
import { GameHudState } from './game/types';

const LabPantallas = lazy(() => import('./components/lab/LabPantallas'));

const DEFAULT_ALLY_CAT = getAllyCatId(DEFAULT_PLAYER_CAT);

const INITIAL_VOICE_UI: VoiceUiSnapshot = {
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

const INITIAL_HUD: GameHudState = {
  screen: 'title',
  levelId: 'level1_pool',
  levelTitle: 'Capítulo 1 · La Piscina',
  objectiveText: 'Intro cinematográfica: La Piscina',
  pista: null,
  playerCatId: DEFAULT_PLAYER_CAT,
  playerName: getCatProfile(DEFAULT_PLAYER_CAT).name,
  allyCatId: DEFAULT_ALLY_CAT,
  allyName: getCatProfile(DEFAULT_ALLY_CAT).name,
  health: 100,
  maxHealth: 100,
  stamina: 100,
  maxStamina: 100,
  exhausted: false,
  postura: 'de_pie',
  cameraView: 'third_person',
  battery: 100,
  maxBattery: 100,
  flashlightOn: true,
  flashlightFocused: false,
  hasBat: false,
  batCooldownRatio: 0,
  allyDistractCooldown: 0,
  allyDistractMaxCooldown: 14,
  allyState: 'follow',
  activeCheckpointLabel: 'Guarida del Umbral',
  batteriesCollected: 0,
  totalBatteries: 5,
  enemiesStunnedCount: 0,
  portalDistance: 102,
  dangerLevel: 0,
  damageFlash: 0,
  subtitle: null,
  cinematicProgress: 0,
  cinematicPhaseLabel: 'La Piscina · Valdeluna, 1984',
  cinematicFade: 0,
  isTouchDevice: false,
  muted: false,
  postProcessActive: false,
  settings: getDefaultSettings(),
  reducedMotion: false,
  mapLoadingProgress: null,
  mapLoadingLabel: '',
  mapLoadingError: null,
  townTransitionTitle: null,
  townTransitionLabel: '',
  townTransitionProgress: null,
  townLoadingError: null,
  interactPrompt: null,
  hidingMode: 'none',
  oculto: false,
  debugStats: null,
  multiplayer: null,
  tornMapPanel: null,
  tornMapView: null,
  labHud: null,
  arma: null,
  acecho: null,
  townHud: null,
  townMapView: null,
};

interface ModelLoadState {
  status: 'loading_models' | 'warming_shaders' | 'ready' | 'error';
  loaded: number;
  total: number;
  errorMessage: string;
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [library, setLibrary] = useState<CharacterLibrary | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadState, setLoadState] = useState<ModelLoadState>({
    status: 'loading_models',
    loaded: 0,
    total: 7,
    errorMessage: '',
  });
  const [hud, setHud] = useState<GameHudState>(INITIAL_HUD);
  
  const mpClientRef = useRef<MultiplayerClient | null>(null);
  if (!mpClientRef.current) {
    mpClientRef.current = new MultiplayerClient();
  }
  const mpClient = mpClientRef.current;

  const [mpState, setMpState] = useState<MultiplayerClientState>(() => mpClient.getState());
  const [mpLobbyOpen, setMpLobbyOpen] = useState<boolean>(false);
  const [mpInitialMode, setMpInitialMode] = useState<'menu' | 'join'>('menu');
  const [mpInitialCode, setMpInitialCode] = useState<string>('');
  const [mpInitialZona, setMpInitialZona] = useState<ZonaInicial | undefined>(undefined);
  const [voiceUi, setVoiceUi] = useState<VoiceUiSnapshot>(INITIAL_VOICE_UI);
  const [titleStep, setTitleStep] = useState<'poster' | 'menu'>(() => {
    try {
      const code = normalizeRoomCode(new URLSearchParams(window.location.search).get('sala'));
      return code ? 'menu' : 'poster';
    } catch {
      return 'poster';
    }
  });

  // Returning from a match, character select, or the multiplayer lobby always opens the menu directly
  useEffect(() => {
    if (hud.screen !== 'title' || mpLobbyOpen) {
      setTitleStep('menu');
    }
  }, [hud.screen, mpLobbyOpen]);

  // Subscribe to MultiplayerClient state & parse ?sala=CODIGO invite link on load
  useEffect(() => {
    const unsub = mpClient.subscribeState(setMpState);
    const params = new URLSearchParams(window.location.search);
    const inviteCode = normalizeRoomCode(params.get('sala'));
    if (inviteCode) {
      setMpInitialCode(inviteCode);
      setMpInitialMode('join');
      setMpLobbyOpen(true);
    }
    return () => {
      unsub();
      mpClient.disconnect();
    };
  }, [mpClient]);

  // 1. Preload all 7 GLB models BEFORE constructing GameEngine
  useEffect(() => {
    let cancelled = false;
    let loadedLibrary: CharacterLibrary | null = null;

    setLoadState({
      status: 'loading_models',
      loaded: 0,
      total: 7,
      errorMessage: '',
    });

    preloadCharacterModels((info) => {
      if (cancelled) return;
      setLoadState((prev) => ({
        ...prev,
        status: 'loading_models',
        loaded: info.loaded,
        total: info.total,
      }));
    })
      .then((lib) => {
        if (cancelled) {
          lib.dispose();
          return;
        }
        loadedLibrary = lib;
        setLibrary(lib);
        setLoadState((prev) => ({
          ...prev,
          status: 'warming_shaders',
          loaded: prev.total,
        }));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'No se pudieron cargar los modelos 3D de los personajes.';
        setLoadState((prev) => ({
          ...prev,
          status: 'error',
          errorMessage: message,
        }));
      });

    return () => {
      cancelled = true;
      if (loadedLibrary) {
        loadedLibrary.dispose();
      }
    };
  }, [loadAttempt]);

  // 2. Construct GameEngine once all 7 models are preloaded, then pre-warm all 4 scenes' shaders
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount || !library) return;

    let cancelled = false;
    const engine = new GameEngine(mount, library, (nextHud) => {
      setHud(nextHud);
    });
    engine.attachMultiplayerClient(mpClient, () => {
      setMpLobbyOpen(true);
    });
    engine.setVoiceUiListener(setVoiceUi);
    setVoiceUi(engine.getVoiceUiSnapshot());
    engineRef.current = engine;

    engine
      .warmUpShaders()
      .catch(() => {
        // Non-fatal fallback
      })
      .finally(() => {
        if (cancelled) return;
        setLoadState((prev) =>
          prev.status === 'error'
            ? prev
            : {
                ...prev,
                status: 'ready',
              },
        );
      });

    return () => {
      cancelled = true;
      engine.setVoiceUiListener(null);
      engine.dispose();
      engineRef.current = null;
    };
  }, [library]);

  // Estables: el panel del capturado los usa como efectos
  const cabinaLab = useCallback((o: Parameters<GameEngine['cabinaLab']>[0]) => engineRef.current?.cabinaLab(o), []);
  const telefonoLab = useCallback((f: (() => void) | null) => { if (engineRef.current) engineRef.current.onTelefonoLab = f; }, []);
  const escribiendoLab = useCallback((si: boolean) => engineRef.current?.notifyChatFocus(si), []);
  const hablarLab = useCallback((si: boolean) => engineRef.current?.setVoiceTouchHold(si), []);
  const cerrarPanelLab = useCallback(() => engineRef.current?.cerrarPanelLab(), []);

  const showTouchControls = hud.isTouchDevice;
  const isCapturedRole = hud.multiplayer?.role === 'capturado';
  const isMultiplayerHost = Boolean(
    mpState.room?.players.find((p) => p.id === mpState.playerId)?.isHost,
  );
  const handleLeaveMultiplayerRoom = () => {
    engineRef.current?.cancelMultiplayerLoading();
    mpClient.leaveRoom();
    setMpLobbyOpen(false);
    engineRef.current?.returnToTitle();
  };
  const loadPct =
    loadState.status === 'warming_shaders'
      ? 0.96
      : loadState.total > 0
        ? Math.min(0.88, (loadState.loaded / loadState.total) * 0.88)
        : 0;

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#050811]">
      {/* Dedicated isolated WebGL canvas container (never re-mounted on HUD updates) */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {/* Atmospheric CSS vignette fallback (hidden when WebGL post-processing provides vignette) */}
      {!hud.postProcessActive && (
        <div className="fixed inset-0 pointer-events-none z-10 horror-vignette" />
      )}

      {/* Frameless Preload Screen matching Title typography & water reflection */}
      {loadState.status !== 'ready' && (
        <div className="fixed inset-0 z-40 bg-[#040812] flex flex-col items-center justify-center p-6 text-center">
          <div className="w-full max-w-xl flex flex-col items-center">
            <div className="relative select-none flex flex-col items-center">
              <h1 className="m-0 flex justify-center">
                <span className="sr-only">No Maúlles</span>
                <span aria-hidden="true" className="block">
                  <LogoNoMaulles className="block w-[clamp(220px,min(60vw,60vh),460px)] h-auto max-w-full title-logo-shadow" />
                </span>
              </h1>
              <div
                aria-hidden="true"
                className="overflow-hidden h-[clamp(64px,min(22vw,20vh),150px)] -mt-2 pointer-events-none select-none flex justify-center"
              >
                <span className="block title-water-reflection">
                  <LogoNoMaulles className="block w-[clamp(220px,min(60vw,60vh),460px)] h-auto max-w-full" />
                </span>
              </div>
            </div>

            {loadState.status !== 'error' ? (
              <div className="mt-7 w-full max-w-xs space-y-3">
                <div className="w-full h-[2px] bg-slate-800/90 overflow-hidden">
                  <div
                    className="h-full bg-red-500 transition-transform duration-300 origin-left"
                    style={{ transform: `scaleX(${loadPct})` }}
                  />
                </div>
                <p className="text-xs tracking-wide text-slate-400">
                  {loadState.status === 'warming_shaders'
                    ? 'Preparando escenas...'
                    : `Cargando personajes (${loadState.loaded}/${loadState.total})...`}
                </p>
              </div>
            ) : (
              <div className="mt-7 w-full max-w-xs space-y-4">
                <p className="text-sm text-red-300 leading-relaxed">
                  {loadState.errorMessage}
                </p>
                <button
                  type="button"
                  onClick={() => setLoadAttempt((n) => n + 1)}
                  className="w-full py-3 px-4 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reintentar</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Dynamic map loading progress bar / error retry (solo OR late-join multiplayer while match is already playing) */}
      {loadState.status === 'ready' &&
        (hud.mapLoadingProgress !== null || hud.mapLoadingError !== null) &&
        mpState.room?.phase !== 'loading' && (
          <div className="fixed inset-0 z-50 bg-[#040812] flex flex-col items-center justify-center p-6 text-center">
            <div className="w-full max-w-xs space-y-3">
              <h2 className="font-display text-3xl font-bold tracking-tight text-slate-50">
                {hud.mapLoadingLabel.includes('piscina') ||
                hud.mapLoadingLabel.includes('casa') ||
                hud.mapLoadingLabel.includes('criatura') ||
                hud.mapLoadingLabel.includes('animaciones') ||
                hud.mapLoadingLabel.includes('Escena')
                  ? 'LA PISCINA · 1984'
                  : 'EL OTRO LADO'}
              </h2>
              {hud.mapLoadingError ? (
                <div className="space-y-3 pt-1">
                  <p className="text-xs text-red-300 leading-relaxed">{hud.mapLoadingError}</p>
                  {mpState.room && (
                    <button
                      type="button"
                      onClick={() => engineRef.current?.retryMultiplayerLoad()}
                      className="w-full py-2.5 px-4 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reintentar</span>
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="w-full h-[3px] bg-slate-800/90 overflow-hidden rounded-full">
                    <div
                      className="h-full bg-sky-400 transition-transform duration-150 origin-left"
                      style={{
                        transform: `scaleX(${Math.max(0.03, Math.min(1, hud.mapLoadingProgress ?? 0))})`,
                      }}
                    />
                  </div>
                  <p className="text-xs tracking-wide text-slate-300">
                    {hud.mapLoadingLabel || 'Cargando mapa...'} (
                    {Math.round((hud.mapLoadingProgress ?? 0) * 100)}%)
                  </p>
                </>
              )}
              {mpState.room && (
                <button
                  type="button"
                  onClick={() => {
                    engineRef.current?.cancelMultiplayerLoading();
                    mpClient.leaveRoom();
                    setMpLobbyOpen(false);
                    engineRef.current?.returnToTitle();
                  }}
                  className="mt-2 py-2 px-4 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-200 text-xs font-medium transition-colors"
                >
                  Salir de la sala
                </button>
              )}
            </div>
          </div>
        )}

      {/* Red edge flash when hit or in extreme danger */}
      {loadState.status === 'ready' &&
        (hud.damageFlash > 0.02 || (hud.screen === 'playing' && hud.dangerLevel > 0.65)) && (
          <div
            className="fixed inset-0 pointer-events-none z-10 damage-vignette"
            style={{
              opacity: Math.max(
                hud.damageFlash * 0.85,
                Math.max(0, hud.dangerLevel - 0.65) * 0.75,
              ),
            }}
          />
        )}

      {/* Cinematic, multiplayer respawn & Valdeluna zone transition black fade */}
      {loadState.status === 'ready' &&
        (hud.screen === 'cinematic_pool' ||
          hud.screen === 'playing' ||
          hud.townTransitionTitle !== null ||
          hud.townLoadingError !== null) &&
        (hud.cinematicFade > 0.005 || hud.townLoadingError !== null) && (
          <div
            className={`fixed inset-0 bg-black ${
              hud.townLoadingError !== null
                ? 'z-40 pointer-events-auto'
                : hud.townTransitionTitle !== null
                  ? 'z-30 pointer-events-none'
                  : 'z-15 pointer-events-none'
            }`}
            style={{ opacity: hud.townLoadingError !== null ? 1 : hud.cinematicFade }}
          />
        )}

      {/* Valdeluna transition title, loading bar, waiting state & error retry */}
      {loadState.status === 'ready' &&
        (hud.townTransitionTitle !== null || hud.townLoadingError !== null) && (
          <div
            className={`fixed inset-0 z-40 flex flex-col items-center justify-center p-6 text-center ${
              hud.townLoadingError !== null ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
            style={{
              opacity: hud.townLoadingError !== null ? 1 : Math.min(1, hud.cinematicFade * 1.25),
            }}
          >
            <div className="w-full max-w-xs space-y-3">
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-wider text-slate-100 drop-shadow">
                {hud.townTransitionTitle ?? 'Valdeluna'}
              </h2>
              {hud.townLoadingError ? (
                <div className="space-y-3 pt-1">
                  <p className="text-xs text-red-300 leading-relaxed">{hud.townLoadingError}</p>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.retryTownLoad()}
                    className="w-full py-2.5 px-4 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reintentar</span>
                  </button>
                  {mpState.room && (
                    <button
                      type="button"
                      onClick={handleLeaveMultiplayerRoom}
                      className="w-full py-2 px-4 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-200 text-xs font-medium transition-colors"
                    >
                      Salir de la sala
                    </button>
                  )}
                </div>
              ) : hud.multiplayer?.townWaitingOthers ? (
                <p className="text-sm font-medium tracking-wide text-slate-200">
                  Esperando a los demás
                </p>
              ) : hud.townTransitionProgress !== null ? (
                <>
                  <div className="w-full h-[3px] bg-slate-800/90 overflow-hidden rounded-full">
                    <div
                      className="h-full bg-sky-400 transition-transform duration-150 origin-left"
                      style={{
                        transform: `scaleX(${Math.max(0.03, Math.min(1, hud.townTransitionProgress))})`,
                      }}
                    />
                  </div>
                  <p className="text-xs tracking-wide text-slate-300">
                    {hud.townTransitionLabel || 'Cargando Valdeluna...'} (
                    {Math.round(hud.townTransitionProgress * 100)}%)
                  </p>
                </>
              ) : null}
            </div>
          </div>
        )}

      {/* CRT static burst on entering the 3D control room or switching roles mid-match */}
      {loadState.status === 'ready' &&
        isCapturedRole &&
        hud.multiplayer &&
        hud.multiplayer.controlRoomStaticBurst > 0.02 && (
          <div
            aria-hidden="true"
            className="fixed inset-0 z-30 bg-[#020a05] pointer-events-none"
            style={{ opacity: Math.min(1, hud.multiplayer.controlRoomStaticBurst) }}
          >
            <CrtStaticCanvas reducedMotion={hud.reducedMotion} />
          </div>
        )}

      {/* Captured Player 1984 CRT Console (ONLY as fallback if 3D control room fails to load) */}
      {loadState.status === 'ready' &&
        isCapturedRole &&
        (hud.screen === 'playing' || hud.screen === 'paused') &&
        hud.multiplayer &&
        hud.multiplayer.controlRoomFallback && (
          <CapturedConsole
            roomCode={hud.multiplayer.roomCode}
            remainingSec={hud.multiplayer.remainingSec}
            connectedCount={hud.multiplayer.connectedCount}
            playerCount={hud.multiplayer.playerCount}
            pingMs={hud.multiplayer.pingMs}
            connectionStatus={hud.multiplayer.connectionStatus}
            puzzleState={mpState.puzzleState}
            tornMap={mpState.tornMap}
            capturedSecrets={mpState.capturedSecrets}
            chatMessages={mpState.chatMessages}
            myPlayerId={mpState.playerId}
            isHost={isMultiplayerHost}
            victory={mpState.victory}
            muted={hud.muted}
            reducedMotion={hud.reducedMotion}
            onToggleMineLamp={() => mpClient.sendPuzzleAction({ action: 'toggle_mine_lamp' })}
            onSetMapMark={(u, v) => mpClient.sendMapSetMark(u, v)}
            onSendChat={(text) => mpClient.sendChat(text)}
            onToggleMute={() => engineRef.current?.toggleMute()}
            onPause={() => engineRef.current?.setPaused(true)}
            onReturnToLobby={() => mpClient.returnToLobby()}
            onLeaveMatch={handleLeaveMultiplayerRoom}
            isPrologo={hud.multiplayer.isPrologo}
            isPueblo={hud.multiplayer.isPueblo}
            puebloState={mpState.puebloState}
            prologoHint={hud.multiplayer.prologoCapturedHint}
            prologoSkipVotes={hud.multiplayer.prologoSkipVotes}
            prologoSkipEligible={hud.multiplayer.prologoSkipEligible}
            hasVotedSkipPrologo={hud.multiplayer.hasVotedSkipPrologo}
            onSkipPrologo={() => engineRef.current?.skipIntro()}
          />
        )}

      {/* Side-docked Phone Chat inside 3D Control Room (keeps the room visible) */}
      {loadState.status === 'ready' &&
        isCapturedRole &&
        hud.screen === 'playing' &&
        hud.multiplayer?.controlRoomActive &&
        hud.multiplayer.controlRoomStation === 'phone' && (
          <RadioChat
            messages={mpState.chatMessages}
            myPlayerId={mpState.playerId}
            reducedMotion={hud.reducedMotion}
            onSendChat={(text) => {
              mpClient.sendChat(text);
              engineRef.current?.triggerControlRoomChatSent();
            }}
            onClose={() => engineRef.current?.closeControlRoomConsole()}
            closeLabel="Colgar"
            title="Teléfono · Radio"
            autoFocusInput
            variant="side"
            className="fixed z-20 right-2 bottom-2 sm:right-4 sm:top-14 sm:bottom-3 w-[min(340px,92vw)] sm:w-[min(340px,46vw)] md:w-[340px] max-h-[54dvh] sm:max-h-none"
          />
        )}

      {/* Laboratorio: panel del capturado, ayudas del rescatador y pantalla final */}
      {loadState.status === 'ready' && hud.labHud && (hud.screen === 'playing' || hud.screen === 'paused') && (
        <Suspense fallback={null}>
          <LabPantallas
            lab={hud.labHud}
            remainingSec={hud.multiplayer?.remainingSec ?? 0}
            pausado={hud.screen === 'paused'}
            tactil={showTouchControls}
            esperando={hud.townTransitionTitle !== null || hud.townLoadingError !== null}
            esAnfitrion={isMultiplayerHost}
            nombres={(mpState.room?.players ?? []).map((q) => q.name)}
            pista={hud.pista}
            mensajes={mpState.chatMessages}
            miId={mpState.playerId}
            reducedMotion={hud.reducedMotion}
            microfono={voiceUi.micActive}
            modoVoz={hud.settings.voiceMode}
            hablando={voiceUi.transmitting}
            onAccion={(a) => engineRef.current?.accionLab(a)}
            onCabina={cabinaLab}
            onTelefono={telefonoLab}
            onCerrarPanel={cerrarPanelLab}
            onChat={(texto) => mpClient.sendChat(texto)}
            onEscribiendo={escribiendoLab}
            onMicrofono={() => {
              if (voiceUi.micActive) engineRef.current?.disableVoiceMic();
              else void engineRef.current?.enableVoiceMic();
            }}
            onHablar={hablarLab}
            onPausa={() => engineRef.current?.setPaused(true)}
            onVolver={() => mpClient.returnToLobby()}
            onSalir={handleLeaveMultiplayerRoom}
          />
        </Suspense>
      )}

      {/* Gameplay & Cinematic HUD */}
      {loadState.status === 'ready' && !(hud.labHud && isCapturedRole) && !hud.labHud?.fin && (
        <GameHud
          hud={hud}
          showTouchControls={showTouchControls}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onPause={() => engineRef.current?.setPaused(true)}
          onSkipIntro={() => engineRef.current?.skipIntro()}
          onAllyDistract={() => engineRef.current?.triggerAllyDistract()}
          onInteract={() => engineRef.current?.triggerInteract()}
          onInteractHoldChange={(held) => engineRef.current?.setPrologueInteractHold(held)}
          onChatFocusChange={(focused) => engineRef.current?.notifyChatFocus(focused)}
          chatMessages={mpState.chatMessages}
          myPlayerId={mpState.playerId}
          multiplayerPlayers={mpState.room?.players ?? []}
          isMultiplayerHost={isMultiplayerHost}
          victory={mpState.victory}
          onSendChat={(text) => mpClient.sendChat(text)}
          onReturnToLobby={() => mpClient.returnToLobby()}
          onLeaveMultiplayerRoom={handleLeaveMultiplayerRoom}
          onCloseControlRoomStation={() => engineRef.current?.closeControlRoomConsole()}
        />
      )}

      {/* Mobile-first Touch Controls (minimal mode inside 3D control room; hidden when console overlay, lock panel, or waiting screen is open) */}
      {loadState.status === 'ready' &&
        hud.screen === 'playing' &&
        showTouchControls &&
        !hud.tornMapPanel &&
        !hud.labHud?.panel &&
        !hud.labHud?.fin &&
        !hud.multiplayer?.prologoWaitingOthers &&
        !hud.multiplayer?.townWaitingOthers &&
        hud.townTransitionTitle === null &&
        (!isCapturedRole ||
          (Boolean(hud.multiplayer?.controlRoomActive) &&
            !hud.multiplayer?.controlRoomConsoleOpen)) && (
          <TouchControls
            hud={hud}
            onMove={(x, y) => engineRef.current?.setVirtualMove(x, y)}
            onSprintChange={(sprinting) => engineRef.current?.setVirtualSprint(sprinting)}
            onLook={(dx, dy) => engineRef.current?.addLookDelta(dx, dy)}
            onFocusChange={(held) => engineRef.current?.setVirtualFocus(held)}
            onArma={(si) => engineRef.current?.setVirtualArma(si)}
            onJump={() => engineRef.current?.triggerJump()}
            onToggleFlashlight={() => engineRef.current?.triggerToggleFlashlight()}
            onToggleCrouch={() => engineRef.current?.triggerToggleCrouch()}
            onToggleProne={() => engineRef.current?.triggerToggleProne()}
            onBatAttack={() => engineRef.current?.triggerBatAttack()}
            onAllyDistract={() => engineRef.current?.triggerAllyDistract()}
            onInteract={() => engineRef.current?.triggerInteract()}
            onInteractHoldChange={(held) => engineRef.current?.setPrologueInteractHold(held)}
            onMeow={() => engineRef.current?.triggerMeow()}
            onToggleMap={() => engineRef.current?.triggerToggleMap()}
            onVoiceHoldChange={(held) => engineRef.current?.setVoiceTouchHold(held)}
          />
        )}

      {/* Torn Map Sheet Overlay (non-pausing; thumbstick stays active on touch devices) */}
      {loadState.status === 'ready' &&
        hud.screen === 'playing' &&
        !isCapturedRole &&
        !hud.tornMapPanel &&
        hud.tornMapView?.open && (
          <TornMapOverlay
            view={hud.tornMapView}
            showTouchControls={showTouchControls}
            onClose={() => engineRef.current?.closeTornMapView()}
          />
        )}

      {/* Valdeluna Town Map Overlay (non-pausing; thumbstick stays active on touch devices) */}
      {loadState.status === 'ready' &&
        hud.screen === 'playing' &&
        !isCapturedRole &&
        hud.townMapView?.open && (
          <div
            aria-label="Plano de Valdeluna"
            className={
              showTouchControls
                ? 'pointer-events-none fixed inset-0 z-30 flex items-start justify-center px-3 pt-12 pb-36 landscape:items-center landscape:pt-10 landscape:pb-4 landscape:px-36'
                : 'pointer-events-none fixed inset-0 z-30 flex items-center justify-center p-4 sm:p-6'
            }
          >
            <div
              data-ui-control="true"
              className="pointer-events-auto relative flex flex-col max-h-full max-w-full rounded-md border border-amber-900/60 bg-[#120e09]/92 p-2 shadow-[0_18px_50px_rgba(0,0,0,0.85)]"
              style={{
                width: showTouchControls
                  ? 'min(88vw, calc((100dvh - 12rem) * 0.955))'
                  : 'min(90vw, 760px, calc((100dvh - 6.5rem) * 0.955))',
              }}
            >
              <div className="flex items-center justify-between gap-2 pb-1.5 px-1 text-amber-100">
                <span className="text-xs font-bold tracking-wider uppercase truncate">
                  Plano de Valdeluna
                </span>
                <button
                  type="button"
                  onClick={() => engineRef.current?.closeTownMapView()}
                  aria-label="Guardar mapa"
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-amber-200/40 bg-[#1e1810] text-amber-100 transition hover:border-amber-200 hover:bg-[#2a2117]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <TownMap
                mode="rescuer"
                playerX={hud.townMapView.playerX}
                playerZ={hud.townMapView.playerZ}
                playerYaw={hud.townMapView.playerYaw}
                teammates={hud.townMapView.teammates}
                reducedMotion={hud.reducedMotion}
                className="w-full"
              />
            </div>
          </div>
        )}

      {/* Torn Map Lock Panel (bottom overlay; game does not pause) */}
      {loadState.status === 'ready' &&
        hud.screen === 'playing' &&
        !isCapturedRole &&
        hud.tornMapPanel && (
          <TornMapLockPanel
            panel={hud.tornMapPanel}
            onAction={(payload) => engineRef.current?.sendTornMapBoxAction(payload)}
            onPlayChime={(idx) => engineRef.current?.playTornMapChime(idx)}
            onClose={() => engineRef.current?.closeTornMapPanel()}
          />
        )}

      {/* Title, Character Select, Pause, Game Over, and Prototype Complete Modals */}
      {loadState.status === 'ready' && (
        <GameModals
          hud={hud}
          onStartStory={() => engineRef.current?.openCharacterSelect()}
          onSelectCat={(catId) => engineRef.current?.selectCat(catId)}
          onCycleCat={(delta) => engineRef.current?.cycleCat(delta)}
          onConfirmCharacterSelect={() => engineRef.current?.confirmCharacterAndStartStory()}
          onStartForestDirect={(fromCp) => engineRef.current?.startLevel2Direct(fromCp)}
          onStartOtherSideTest={() => void engineRef.current?.startOtherSideExploration()}
          onOpenMultiplayer={(zona) => {
            mpClient.clearError();
            setMpInitialMode('menu');
            setMpInitialCode('');
            setMpInitialZona(zona);
            setMpLobbyOpen(true);
          }}
          onResume={() => engineRef.current?.setPaused(false)}
          onRetryCheckpoint={() => engineRef.current?.retryFromCheckpoint()}
          onReturnToTitle={() => engineRef.current?.returnToTitle()}
          onLeaveMultiplayerRoom={() => {
            engineRef.current?.cancelMultiplayerLoading();
            mpClient.leaveRoom();
            setMpInitialZona(undefined);
            setMpLobbyOpen(false);
            engineRef.current?.returnToTitle();
          }}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onUpdateSettings={(patch) => engineRef.current?.updateSettings(patch)}
          isMultiplayer={Boolean(
            mpState.room &&
              (mpState.room.phase === 'playing' ||
                mpState.room.phase === 'intro' ||
                mpState.room.phase === 'prologo'),
          )}
          multiplayerRoomCode={mpState.room?.code ?? null}
          savedMultiplayerCode={mpState.savedSessionCode}
          onResumeMultiplayerSession={() => {
            setMpInitialZona(undefined);
            setMpLobbyOpen(true);
            mpClient.resumeSavedSession();
          }}
          voiceMicActive={voiceUi.micActive}
          voiceTransmitting={voiceUi.transmitting}
          voiceSpeakingLocal={voiceUi.speakingLocal}
          voiceSpeakingIds={voiceUi.speakingIds}
          voiceMutedIds={voiceUi.mutedIds}
          voiceFailedNames={voiceUi.failedNames}
          voiceError={voiceUi.error}
          multiplayerPlayers={mpState.room?.players ?? []}
          myPlayerId={mpState.playerId}
          onEnableVoice={() => void engineRef.current?.enableVoiceMic()}
          onDisableVoice={() => engineRef.current?.disableVoiceMic()}
          onToggleMutePeer={(peerId) => engineRef.current?.toggleVoiceMutePeer(peerId)}
          voiceCalibrada={Boolean(voiceUi.vozCalibrada)}
          onCalibrarVoz={(alMedir) =>
            engineRef.current ? engineRef.current.calibrarVoz(alMedir) : Promise.resolve('sin_microfono')
          }
          onProbarVoz={(alMedir) =>
            engineRef.current ? engineRef.current.probarVoz(alMedir) : Promise.resolve('sin_microfono')
          }
          onCancelarPruebaVoz={() => engineRef.current?.cancelarPruebaVoz()}
          titleStep={titleStep}
          onTitleStepChange={setTitleStep}
          onUnlockAudio={() => engineRef.current?.unlockAudio()}
        />
      )}

      {/* Se acabo el tiempo: hasta donde llegaron y volver a intentarlo */}
      {mpState.cierre && mpState.room && (
        <CierrePartida
          cierre={mpState.cierre}
          esAnfitrion={isMultiplayerHost}
          conectados={mpState.room.players.filter((p) => p.connected).length}
          listos={mpState.room.players.filter((p) => p.connected && p.ready && !p.isHost).length}
          yoListo={Boolean(mpState.room.players.find((p) => p.id === mpState.playerId)?.ready)}
          onOtraVez={() => {
            if (isMultiplayerHost) mpClient.startMatch();
            else mpClient.setReady(true);
          }}
          onSala={() => mpClient.cerrarCierre()}
        />
      )}

      {/* Multiplayer Room, Loading Wait Screen & Invite Lobby */}
      {loadState.status === 'ready' &&
        (mpLobbyOpen || mpState.room?.phase === 'loading') &&
        mpState.room?.phase !== 'playing' &&
        mpState.room?.phase !== 'intro' &&
        mpState.room?.phase !== 'prologo' && (
          <MultiplayerLobby
            client={mpClient}
            mpState={mpState}
            defaultCatId={hud.playerCatId}
            initialMode={mpInitialMode}
            initialJoinCode={mpInitialCode}
            zonaInicial={mpInitialZona}
            mapLoadingProgress={hud.mapLoadingProgress}
            mapLoadingLabel={hud.mapLoadingLabel}
            mapLoadingError={hud.mapLoadingError}
            onRetryMapLoad={() => engineRef.current?.retryMultiplayerLoad()}
            onLeaveRoom={() => {
              engineRef.current?.cancelMultiplayerLoading();
              mpClient.leaveRoom();
              setMpInitialZona(undefined);
              engineRef.current?.returnToTitle();
            }}
            onClose={() => {
              setMpInitialZona(undefined);
              setMpLobbyOpen(false);
            }}
            voiceMicActive={voiceUi.micActive}
            voiceTransmitting={voiceUi.transmitting}
            voiceSpeakingLocal={voiceUi.speakingLocal}
            voiceSpeakingIds={voiceUi.speakingIds}
            voiceMutedIds={voiceUi.mutedIds}
            voiceFailedNames={voiceUi.failedNames}
            voiceError={voiceUi.error}
            voiceNotice={voiceUi.notice}
            voiceMode={hud.settings.voiceMode}
            onEnableVoice={() => void engineRef.current?.enableVoiceMic()}
            onDisableVoice={() => engineRef.current?.disableVoiceMic()}
            onToggleMutePeer={(peerId) => engineRef.current?.toggleVoiceMutePeer(peerId)}
            onClearVoiceError={() => engineRef.current?.clearVoiceError()}
            voiceCalibrada={Boolean(voiceUi.vozCalibrada)}
            onCalibrarVoz={(alMedir) =>
              engineRef.current ? engineRef.current.calibrarVoz(alMedir) : Promise.resolve('sin_microfono')
            }
            onProbarVoz={(alMedir) =>
              engineRef.current ? engineRef.current.probarVoz(alMedir) : Promise.resolve('sin_microfono')
            }
            onCancelarPruebaVoz={() => engineRef.current?.cancelarPruebaVoz()}
          />
        )}
    </main>
  );
}
