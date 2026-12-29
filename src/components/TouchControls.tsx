import React, { useEffect, useRef, useState } from 'react';
import { DoorOpen, Eye, Flashlight, Footprints, Map as MapIcon, Mic, Radio, ShieldAlert, Sun } from 'lucide-react';
import { GameHudState, Postura } from '../game/types';

const TouchPostureIcon: React.FC<{ postura: Postura }> = ({ postura }) => {
  if (postura === 'agachado') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0" aria-hidden="true">
        <circle cx="14.5" cy="7.5" r="2.2" />
        <path d="M13 10.5 L9.5 13.5 L12.5 16.5 L11.5 20.5" />
        <path d="M9.5 13.5 L7.5 18.5" />
      </svg>
    );
  }
  if (postura === 'acostado') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0" aria-hidden="true">
        <circle cx="18.5" cy="14.5" r="2.1" />
        <path d="M16 16 L8.5 16.5 L3.5 18" />
        <line x1="2.5" y1="20.5" x2="21.5" y2="20.5" strokeOpacity="0.45" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0" aria-hidden="true">
      <circle cx="12" cy="5.2" r="2.2" />
      <path d="M12 8.2 V14.2" />
      <path d="M12 14.2 L9.5 20.5" />
      <path d="M12 14.2 L14.5 20.5" />
    </svg>
  );
};

interface TouchControlsProps {
  hud: GameHudState;
  onMove: (x: number, y: number) => void;
  onSprintChange: (sprinting: boolean) => void;
  onLook: (dx: number, dy: number) => void;
  onFocusChange: (held: boolean) => void;
  onToggleFlashlight: () => void;
  onToggleCrouch: () => void;
  onToggleProne: () => void;
  onToggleView: () => void;
  onBatAttack: () => void;
  onAllyDistract: () => void;
  onInteract: () => void;
  onInteractHoldChange?: (held: boolean) => void;
  onMeow?: () => void;
  onToggleMap?: () => void;
  onVoiceHoldChange?: (held: boolean) => void;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  hud,
  onMove,
  onSprintChange,
  onLook,
  onFocusChange,
  onToggleFlashlight,
  onToggleCrouch,
  onToggleProne,
  onToggleView,
  onBatAttack,
  onAllyDistract,
  onInteract,
  onInteractHoldChange,
  onMeow,
  onToggleMap,
  onVoiceHoldChange,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const stickPointerId = useRef<number | null>(null);
  const lookPointerId = useRef<number | null>(null);
  const focusPointerId = useRef<number | null>(null);
  const sprintPointerId = useRef<number | null>(null);
  const interactHoldPointerId = useRef<number | null>(null);
  const voiceHoldPointerId = useRef<number | null>(null);
  const stickSprintRef = useRef(false);
  const buttonSprintRef = useRef(false);
  const lastLookPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [stickEdgeSprint, setStickEdgeSprint] = useState(false);
  const [buttonSprintActive, setButtonSprintActive] = useState(false);

  const isPrologoHoldInteract = Boolean(hud.multiplayer?.prologoInteractIsHold);
  const isTurningValve = Boolean(hud.multiplayer?.prologoValveTurning);

  useEffect(() => {
    if (!isPrologoHoldInteract && interactHoldPointerId.current !== null) {
      interactHoldPointerId.current = null;
      onInteractHoldChange?.(false);
    }
  }, [isPrologoHoldInteract, onInteractHoldChange]);

  useEffect(() => {
    return () => {
      if (interactHoldPointerId.current !== null) {
        interactHoldPointerId.current = null;
        onInteractHoldChange?.(false);
      }
      if (voiceHoldPointerId.current !== null) {
        voiceHoldPointerId.current = null;
        onVoiceHoldChange?.(false);
      }
    };
  }, [onInteractHoldChange, onVoiceHoldChange]);

  const maxRadius = 38;
  const edgeSprintThreshold = maxRadius * 0.88;

  const syncSprint = () => {
    onSprintChange(stickSprintRef.current || buttonSprintRef.current);
  };

  const updateStickFromPoint = (clientX: number, clientY: number) => {
    const rect = padRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    // Do not auto-stand from crouch/prone when pushing thumbstick to edge; use explicit Correr button to stand & sprint
    const isAtEdge = hud.postura === 'de_pie' && dist >= edgeSprintThreshold;
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    setKnobOffset({ x: dx, y: dy });
    onMove(dx / maxRadius, -dy / maxRadius);

    if (stickSprintRef.current !== isAtEdge) {
      stickSprintRef.current = isAtEdge;
      setStickEdgeSprint(isAtEdge);
      syncSprint();
    }
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (stickPointerId.current !== null) return;
    stickPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    updateStickFromPoint(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.pointerId !== stickPointerId.current) return;
    updateStickFromPoint(e.clientX, e.clientY);
  };

  const handleStickEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.pointerId !== stickPointerId.current) return;
    stickPointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onMove(0, 0);
    if (stickSprintRef.current) {
      stickSprintRef.current = false;
      setStickEdgeSprint(false);
      syncSprint();
    }
  };

  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== null) return;
    lookPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    lastLookPos.current = { x: e.clientX, y: e.clientY };
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerId.current) return;
    const dx = e.clientX - lastLookPos.current.x;
    const dy = e.clientY - lastLookPos.current.y;
    lastLookPos.current = { x: e.clientX, y: e.clientY };
    onLook(dx * 0.0062, dy * 0.0046);
  };

  const handleLookEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerId.current) return;
    lookPointerId.current = null;
  };

  const handleFocusDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (focusPointerId.current !== null) return;
    focusPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    onFocusChange(true);
  };

  const handleFocusEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (e.pointerId !== focusPointerId.current) return;
    focusPointerId.current = null;
    onFocusChange(false);
  };

  const handleSprintDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (sprintPointerId.current !== null) return;
    sprintPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    buttonSprintRef.current = true;
    setButtonSprintActive(true);
    syncSprint();
  };

  const handleSprintEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (e.pointerId !== sprintPointerId.current) return;
    sprintPointerId.current = null;
    buttonSprintRef.current = false;
    setButtonSprintActive(false);
    syncSprint();
  };

  const distractReady = hud.allyDistractCooldown <= 0.1;
  const sprintingVisual = (stickEdgeSprint || buttonSprintActive) && !hud.exhausted;
  const isControlRoom = Boolean(hud.multiplayer?.controlRoomActive);
  const isPrologo = Boolean(hud.multiplayer?.isPrologo);
  const hideForestTools = isControlRoom || isPrologo;

  return (
    <>
      {/* Right-half invisible swipe surface for smooth camera look */}
      <div
        className="fixed inset-y-16 right-0 w-1/2 z-10 touch-none"
        onPointerDown={handleLookDown}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookEnd}
        onPointerCancel={handleLookEnd}
        onLostPointerCapture={handleLookEnd}
        aria-label="Girar cámara"
      />

      {/* Left Virtual Thumbstick (push to edge to sprint) */}
      <div
        ref={padRef}
        data-ui-control="true"
        onPointerDown={handleStickDown}
        onPointerMove={handleStickMove}
        onPointerUp={handleStickEnd}
        onPointerCancel={handleStickEnd}
        onLostPointerCapture={handleStickEnd}
        className={`fixed bottom-5 left-5 z-20 w-28 h-28 rounded-full bg-[#060b16]/75 border flex items-center justify-center touch-none transition-colors ${
          stickEdgeSprint && !hud.exhausted ? 'border-amber-400/80' : 'border-slate-500/45'
        }`}
        aria-label={`Mover a ${hud.playerName}`}
      >
        <div className="w-14 h-14 rounded-full border border-slate-600/35 pointer-events-none" />
        <div
          className={`absolute w-12 h-12 rounded-full border-2 shadow-md pointer-events-none transition-colors ${
            stickEdgeSprint && !hud.exhausted
              ? 'bg-amber-200/95 border-amber-400'
              : 'bg-slate-200/85 border-sky-400/80'
          }`}
          style={{
            transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
          }}
        />
      </div>

      {/* Right Ergonomic Action Buttons (>= 48px touch targets, Pointer Events only) */}
      <div
        data-ui-control="true"
        className="fixed bottom-5 right-5 z-20 flex flex-col items-end gap-2.5 touch-none"
      >
        {hud.interactPrompt && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (isPrologoHoldInteract) {
                if (interactHoldPointerId.current !== null) return;
                interactHoldPointerId.current = e.pointerId;
                e.currentTarget.setPointerCapture?.(e.pointerId);
                onInteractHoldChange?.(true);
              } else {
                onInteract();
              }
            }}
            onPointerUp={(e) => {
              if (!isPrologoHoldInteract) return;
              e.stopPropagation();
              if (e.pointerId !== interactHoldPointerId.current) return;
              interactHoldPointerId.current = null;
              onInteractHoldChange?.(false);
            }}
            onPointerCancel={(e) => {
              if (!isPrologoHoldInteract) return;
              e.stopPropagation();
              if (e.pointerId !== interactHoldPointerId.current) return;
              interactHoldPointerId.current = null;
              onInteractHoldChange?.(false);
            }}
            onLostPointerCapture={(e) => {
              if (!isPrologoHoldInteract) return;
              e.stopPropagation();
              if (e.pointerId !== interactHoldPointerId.current) return;
              interactHoldPointerId.current = null;
              onInteractHoldChange?.(false);
            }}
            className={`min-h-14 px-5 rounded-xl border-2 text-sm font-bold flex items-center gap-2.5 whitespace-nowrap shrink-0 shadow-xl select-none transition-colors ${
              isTurningValve
                ? 'bg-sky-500 border-sky-200 text-slate-950'
                : 'bg-sky-950/95 border-sky-400/85 text-sky-50 active:bg-sky-700/90'
            }`}
            aria-label={hud.interactPrompt}
          >
            <DoorOpen
              className={`w-5 h-5 shrink-0 ${isTurningValve ? 'text-slate-950' : 'text-sky-300'}`}
            />
            <span>{hud.interactPrompt}</span>
          </button>
        )}

        {hud.multiplayer?.voiceMicActive && hud.settings.voiceMode === 'ptt' && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (voiceHoldPointerId.current !== null) return;
              voiceHoldPointerId.current = e.pointerId;
              e.currentTarget.setPointerCapture?.(e.pointerId);
              onVoiceHoldChange?.(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              if (e.pointerId !== voiceHoldPointerId.current) return;
              voiceHoldPointerId.current = null;
              onVoiceHoldChange?.(false);
            }}
            onPointerCancel={(e) => {
              e.stopPropagation();
              if (e.pointerId !== voiceHoldPointerId.current) return;
              voiceHoldPointerId.current = null;
              onVoiceHoldChange?.(false);
            }}
            onLostPointerCapture={(e) => {
              e.stopPropagation();
              if (e.pointerId !== voiceHoldPointerId.current) return;
              voiceHoldPointerId.current = null;
              onVoiceHoldChange?.(false);
            }}
            className={`min-h-12 px-4 rounded-xl border text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 select-none transition-colors ${
              hud.multiplayer.voiceTransmitting
                ? 'bg-emerald-500 border-emerald-200 text-slate-950'
                : 'bg-[#0b192c]/90 border-emerald-500/60 text-emerald-100'
            }`}
            aria-label="Mantener para hablar"
          >
            <Mic className="w-4 h-4 shrink-0" />
            <span>{hud.multiplayer.voiceTransmitting ? 'Hablando' : 'Hablar'}</span>
          </button>
        )}

        <div className="flex items-center gap-2">
          {/* Hold to Sprint */}
          <button
            type="button"
            onPointerDown={handleSprintDown}
            onPointerUp={handleSprintEnd}
            onPointerCancel={handleSprintEnd}
            onLostPointerCapture={handleSprintEnd}
            className={`min-w-12 h-12 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              sprintingVisual
                ? 'bg-amber-500/90 border-amber-300 text-slate-950'
                : hud.exhausted
                  ? 'bg-[#060b16]/70 border-red-900/60 text-red-400/80'
                  : 'bg-[#060b16]/85 border-slate-700/60 text-slate-300'
            }`}
            aria-label="Correr"
          >
            <Footprints className="w-4 h-4" />
            <span className="[@media(max-height:480px)]:hidden">Correr</span>
          </button>

          {/* Direct Tap: Agacharse */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onToggleCrouch();
            }}
            className={`min-w-12 h-12 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              hud.postura === 'agachado'
                ? 'bg-emerald-950/90 border-emerald-400/75 text-emerald-200'
                : 'bg-[#060b16]/85 border-slate-700/60 text-slate-300'
            }`}
            aria-label="Agacharse"
          >
            <TouchPostureIcon postura="agachado" />
            <span className="[@media(max-height:480px)]:hidden">Agachar</span>
          </button>

          {/* Direct Tap: Acostarse */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onToggleProne();
            }}
            className={`min-w-12 h-12 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              hud.postura === 'acostado'
                ? 'bg-teal-950/90 border-teal-400/75 text-teal-200'
                : 'bg-[#060b16]/85 border-slate-700/60 text-slate-300'
            }`}
            aria-label="Acostarse"
          >
            <TouchPostureIcon postura="acostado" />
            <span className="[@media(max-height:480px)]:hidden">Acostarse</span>
          </button>

          {!hideForestTools && (
            <>
              {/* Camera View Toggle (1P / 3P) */}
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onToggleView();
                }}
                className={`min-w-12 h-12 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  hud.cameraView === 'first_person'
                    ? 'bg-sky-950/90 border-sky-400/70 text-sky-200'
                    : 'bg-[#060b16]/85 border-slate-700/60 text-slate-300'
                }`}
                aria-label="Cambiar entre tercera persona y primera persona"
              >
                <Eye className="w-4 h-4" />
                <span>{hud.cameraView === 'first_person' ? '1P' : '3P'}</span>
              </button>

              {/* Multiplayer Meow OR Solo Ally Distract */}
              {hud.multiplayer ? (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onMeow?.();
                  }}
                  className="min-w-12 h-12 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 bg-[#0b1526]/90 border-amber-400/60 text-amber-200 active:bg-amber-500/30"
                  aria-label="Maullar"
                >
                  <Radio className="w-4 h-4" />
                  <span className="[@media(max-height:480px)]:hidden">Maullar</span>
                </button>
              ) : (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (distractReady) onAllyDistract();
                  }}
                  disabled={!distractReady}
                  className={`min-w-12 h-12 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    distractReady
                      ? 'bg-[#0b1526]/90 border-amber-400/60 text-amber-200 active:bg-amber-500/30'
                      : 'bg-[#060b16]/70 border-slate-700/50 text-slate-500'
                  }`}
                >
                  <Radio className="w-4 h-4" />
                  <span>{distractReady ? 'Distraer' : `${Math.ceil(hud.allyDistractCooldown)}s`}</span>
                </button>
              )}

              {/* Map Toggle (Forest torn map once 1st fragment found, or Valdeluna town map) */}
              {hud.multiplayer &&
                (hud.tornMapView?.hasAnyFragment || Boolean(hud.townMapView)) &&
                onToggleMap && (
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onToggleMap();
                    }}
                    className={`min-w-12 h-12 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      hud.tornMapView?.open || hud.townMapView?.open
                        ? 'bg-amber-500/90 border-amber-200 text-slate-950'
                        : 'bg-[#0b1526]/90 border-amber-500/60 text-amber-200'
                    }`}
                    aria-label={
                      hud.tornMapView?.open || hud.townMapView?.open ? 'Guardar mapa' : 'Ver mapa'
                    }
                  >
                    <MapIcon className="w-4 h-4" />
                    <span className="[@media(max-height:480px)]:hidden">Mapa</span>
                  </button>
                )}

              {/* Toggle Flashlight On/Off */}
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onToggleFlashlight();
                }}
                className={`w-12 h-12 rounded-lg border flex items-center justify-center transition-colors ${
                  hud.flashlightOn
                    ? 'bg-[#0b1526]/90 border-sky-400/60 text-sky-300'
                    : 'bg-[#060b16]/85 border-slate-700/60 text-slate-400'
                }`}
                aria-label="Encender o apagar linterna"
              >
                <Flashlight className="w-5 h-5" />
              </button>
            </>
          )}
        </div>

        {!hideForestTools && (
          <div className="flex items-center gap-2.5">
            {/* Improvised Bat Attack (visible once picked up, only while standing) */}
            {hud.hasBat && hud.postura === 'de_pie' && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onBatAttack();
                }}
                className="h-14 px-4 rounded-xl bg-red-950/90 border border-red-500/70 text-red-100 text-xs font-semibold flex items-center gap-1.5 active:bg-red-800/90 whitespace-nowrap shrink-0"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>Bate</span>
              </button>
            )}

            {/* Hold to Focus / Stun Flashlight Beam */}
            <button
              type="button"
              onPointerDown={handleFocusDown}
              onPointerUp={handleFocusEnd}
              onPointerCancel={handleFocusEnd}
              onLostPointerCapture={handleFocusEnd}
              className={`h-16 px-5 rounded-xl border text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                hud.flashlightFocused
                  ? 'bg-sky-500 border-sky-200 text-slate-950'
                  : 'bg-[#0b192c]/90 border-sky-400/70 text-sky-100'
              }`}
            >
              <Sun className="w-5 h-5" />
              <span>Aturdir</span>
            </button>
          </div>
        )}
      </div>
    </>
  );
};
