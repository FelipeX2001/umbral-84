import React, { useRef, useState } from 'react';
import { ArrowDownToLine, Flashlight, Footprints, Radio, ShieldAlert, Sun } from 'lucide-react';
import { GameHudState } from '../game/types';

interface TouchControlsProps {
  hud: GameHudState;
  onMove: (x: number, y: number) => void;
  onSprintChange: (sprinting: boolean) => void;
  onLook: (dx: number, dy: number) => void;
  onFocusChange: (held: boolean) => void;
  onToggleFlashlight: () => void;
  onToggleCrouch: () => void;
  onBatAttack: () => void;
  onAllyDistract: () => void;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  hud,
  onMove,
  onSprintChange,
  onLook,
  onFocusChange,
  onToggleFlashlight,
  onToggleCrouch,
  onBatAttack,
  onAllyDistract,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const stickPointerId = useRef<number | null>(null);
  const lookPointerId = useRef<number | null>(null);
  const focusPointerId = useRef<number | null>(null);
  const sprintPointerId = useRef<number | null>(null);
  const stickSprintRef = useRef(false);
  const buttonSprintRef = useRef(false);
  const lastLookPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [stickEdgeSprint, setStickEdgeSprint] = useState(false);
  const [buttonSprintActive, setButtonSprintActive] = useState(false);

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
    const isAtEdge = dist >= edgeSprintThreshold;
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
            <span>Correr</span>
          </button>

          {/* Crouch Toggle */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onToggleCrouch();
            }}
            className={`min-w-12 h-12 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              hud.isCrouching
                ? 'bg-emerald-950/90 border-emerald-400/70 text-emerald-200'
                : 'bg-[#060b16]/85 border-slate-700/60 text-slate-300'
            }`}
            aria-label="Agacharse o levantarse"
          >
            <ArrowDownToLine className="w-4 h-4" />
            <span>{hud.isCrouching ? 'Sigilo' : 'Agachar'}</span>
          </button>

          {/* Ally Distract */}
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
        </div>

        <div className="flex items-center gap-2.5">
          {/* Improvised Bat Attack (visible once picked up) */}
          {hud.hasBat && (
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
      </div>
    </>
  );
};
