import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Mic,
  MicOff,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { GameHudState, GameSettings } from '../game/types';
import { RoomPlayerInfo, ZonaInicial } from '../shared/protocol';
import type { MedidaVoz, ResultadoCalibracion } from '../game/net/voiceChat';
import { CalibrarVoz } from './CalibrarVoz';
import LogoNoMaulles from './LogoNoMaulles';
import { PanelControles } from './PanelControles';
import { PanelMenu } from './PanelMenu';
import type { OirGato } from './VocesGatos';
import { PanelOpciones } from './PanelOpciones';
import { FraseOyen, TextoJugar } from './TextosNoMaulles';

interface GameModalsProps {
  hud: GameHudState;
  onOpenMultiplayer: (zona?: ZonaInicial) => void;
  onResume: () => void;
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
  onOir: OirGato;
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

const CAPITULOS: { id: ZonaInicial; titulo: string; texto: string }[] = [
  { id: 'historia', titulo: '1. La piscina', texto: 'La historia empieza aquí y sigue hasta el final.' },
  { id: 'bosque', titulo: '2. Bosque Invertido', texto: 'La casa del otro lado, la torre de radio y los corazones de raíz.' },
  { id: 'pueblo', titulo: '3. Valdeluna', texto: 'El pueblo vacío, el cine y la planta.' },
  { id: 'laboratorio', titulo: '4. El laboratorio', texto: 'El generador, el Pozo y el Guardián del Umbral.' },
];

export const GameModals: React.FC<GameModalsProps> = ({
  hud,
  onOpenMultiplayer,
  onResume,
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
  onOir,
}) => {
  const [activePanel, setActivePanel] = useState<TitlePanel>(null);
  const [pausePanel, setPausePanel] = useState<'controls' | 'options' | null>(null);
  const [activeMenuIndex, setActiveMenuIndex] = useState(0);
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
    setActivePanel(null);
    setPausePanel(null);
    setActiveMenuIndex(0);
  }, [hud.screen]);

  // Escape cierra primero el panel abierto y después la pausa
  useEffect(() => {
    if (hud.screen !== 'paused' || !pausePanel) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setPausePanel(null);
      }
    };
    window.addEventListener('keydown', handleEsc, true);
    return () => window.removeEventListener('keydown', handleEsc, true);
  }, [hud.screen, pausePanel]);

  // Manage focus cleanly when opening title screen or switching between poster and menu
  useEffect(() => {
    const prevStep = prevTitleStepRef.current;
    const prevScreen = prevScreenRef.current;
    prevTitleStepRef.current = titleStep;
    prevScreenRef.current = hud.screen;

    if (hud.screen !== 'title' || activePanel) return;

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
  }, [hud.screen, titleStep, activePanel]);

  const handlePosterPlay = useCallback(() => {
    onUnlockAudio?.();
    // El primer maullido del juego. Las voces tardan un instante en llegar la primera vez
    window.setTimeout(() => onOir('gato_naranja', 'ven'), 350);
    setActiveMenuIndex(0);
    onTitleStepChange?.('menu');
  }, [onUnlockAudio, onOir, onTitleStepChange]);

  const handleBackToPoster = useCallback(() => {
    onTitleStepChange?.('poster');
  }, [onTitleStepChange]);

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
        if (activePanel) {
          e.preventDefault();
          setActivePanel(null);
        } else if (titleStep === 'menu') {
          e.preventDefault();
          handleBackToPoster();
        }
        return;
      }

      if (activePanel || titleStep !== 'menu') return;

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

        {activePanel === 'chapters' && (
          <PanelMenu titulo="Capítulos" cerrar="Cerrar capítulos" onClose={() => setActivePanel(null)}>
            <button
              type="button"
              className="pm-principal"
              onClick={() => {
                setActivePanel(null);
                onOpenMultiplayer('historia');
              }}
            >
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              Jugar la historia completa
            </button>
            {CAPITULOS.map((c) => (
              <button
                key={c.id}
                type="button"
                className="pm-capitulo"
                onClick={() => {
                  setActivePanel(null);
                  onOpenMultiplayer(c.id);
                }}
              >
                <span><b>{c.titulo}</b><small>{c.texto}</small></span>
                <i aria-hidden="true"><Play className="w-4 h-4 fill-current" /></i>
              </button>
            ))}
            <p className="pm-nota">Se juega en grupo, de 2 a 5 personas. Los capítulos 2, 3 y 4 entran directo.</p>
          </PanelMenu>
        )}

        {activePanel === 'controls' && (
          <PanelControles tactil={hud.isTouchDevice} onOir={onOir} onClose={() => setActivePanel(null)} />
        )}

        {activePanel === 'options' && (
          <PanelOpciones
            settings={hud.settings}
            tactil={hud.isTouchDevice}
            reducedMotion={hud.reducedMotion}
            onUpdateSettings={onUpdateSettings}
            onClose={() => setActivePanel(null)}
          />
        )}
      </div>
    );
  }

  if (hud.screen === 'paused') {
    return (
      <>
        <PanelMenu
          titulo={isMultiplayer ? 'Menú' : 'Pausa'}
          sobre={multiplayerRoomCode ? `Sala ${multiplayerRoomCode}, ${hud.levelTitle}` : hud.levelTitle}
          cerrar="Volver al juego"
          onClose={onResume}
        >
          {isMultiplayer && (
            <p className="py-3 text-xs text-amber-300/90">
              Juegas con {hud.playerName}. La partida sigue mientras este menú está abierto.
            </p>
          )}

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

          <div className="flex flex-col gap-2.5 pt-3">
            <button
              type="button"
              onClick={onResume}
              className="w-full min-h-[48px] rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-sm font-semibold transition-colors"
            >
              Continuar
            </button>
            <div className="grid grid-cols-2 gap-2.5">
              {(['controls', 'options'] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPausePanel(id)}
                  className="min-h-[46px] rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-200 text-sm font-medium transition-colors"
                >
                  {id === 'controls' ? 'Controles' : 'Opciones'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onLeaveMultiplayerRoom}
              className="w-full min-h-[44px] rounded-lg text-slate-400 hover:text-slate-100 text-sm transition-colors"
            >
              Salir de la sala
            </button>
          </div>
        </PanelMenu>

        {pausePanel === 'controls' && (
          <PanelControles tactil={hud.isTouchDevice} onOir={onOir} onClose={() => setPausePanel(null)} />
        )}
        {pausePanel === 'options' && (
          <PanelOpciones
            settings={hud.settings}
            tactil={hud.isTouchDevice}
            reducedMotion={hud.reducedMotion}
            onUpdateSettings={onUpdateSettings}
            onClose={() => setPausePanel(null)}
          />
        )}
      </>
    );
  }

  return null;
};
