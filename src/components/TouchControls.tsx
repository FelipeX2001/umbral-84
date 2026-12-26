import React, { useRef, useState } from 'react';
import { Flashlight, Radio, ShieldAlert, Sun } from 'lucide-react';
import { GameHudState } from '../game/types';

interface TouchControlsProps {
  hud: GameHudState;
  onMove: (x: number, y: number) => void;
  onLook: (dx: number, dy: number) => void;
  onFocusChange: (held: boolean) => void;
  onToggleFlashlight: () => void;
  onBatAttack: () => void;
  onAllyDistract: () => void;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  hud,
  onMove,
  onLook,
  onFocusChange,
  onToggleFlashlight,
  onBatAttack,
  onAllyDistract,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const stickTouchId = useRef<number | null>(null);
  const lookTouchId = useRef<number | null>(null);
  const lastLookPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const maxRadius = 38;

  const updateStickFromPoint = (clientX: number, clientY: number) => {
    const rect = padRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    setKnobOffset({ x: dx, y: dy });
    onMove(dx / maxRadius, -dy / maxRadius);
  };

  const handleStickStart = (e: React.TouchEvent) => {
    e.stopPropagation();
    if (stickTouchId.current !== null) return;
    const t = e.changedTouches[0];
    stickTouchId.current = t.identifier;
    updateStickFromPoint(t.clientX, t.clientY);
  };

  const handleStickMove = (e: React.TouchEvent) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === stickTouchId.current) {
        updateStickFromPoint(t.clientX, t.clientY);
      }
    }
  };

  const handleStickEnd = (e: React.TouchEvent) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === stickTouchId.current) {
        stickTouchId.current = null;
        setKnobOffset({ x: 0, y: 0 });
        onMove(0, 0);
      }
    }
  };

  const handleLookStart = (e: React.TouchEvent) => {
    if (lookTouchId.current !== null) return;
    const t = e.changedTouches[0];
    lookTouchId.current = t.identifier;
    lastLookPos.current = { x: t.clientX, y: t.clientY };
  };

  const handleLookMove = (e: React.TouchEvent) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === lookTouchId.current) {
        const dx = t.clientX - lastLookPos.current.x;
        const dy = t.clientY - lastLookPos.current.y;
        lastLookPos.current = { x: t.clientX, y: t.clientY };
        onLook(dx * 0.0062, dy * 0.0046);
      }
    }
  };

  const handleLookEnd = (e: React.TouchEvent) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === lookTouchId.current) {
        lookTouchId.current = null;
      }
    }
  };

  const distractReady = hud.allyDistractCooldown <= 0.1;

  return (
    <>
      {/* Right-half invisible swipe surface for smooth camera look */}
      <div
        className="fixed inset-y-16 right-0 w-1/2 z-10 touch-none"
        onTouchStart={handleLookStart}
        onTouchMove={handleLookMove}
        onTouchEnd={handleLookEnd}
        onTouchCancel={handleLookEnd}
        aria-label="Girar cámara"
      />

      {/* Left Virtual Thumbstick */}
      <div
        ref={padRef}
        data-ui-control="true"
        onTouchStart={handleStickStart}
        onTouchMove={handleStickMove}
        onTouchEnd={handleStickEnd}
        onTouchCancel={handleStickEnd}
        className="fixed bottom-5 left-5 z-20 w-28 h-28 rounded-full bg-[#060b16]/75 border border-slate-500/45 flex items-center justify-center touch-none"
        aria-label="Mover a Clara"
      >
        <div className="w-14 h-14 rounded-full border border-slate-600/35 pointer-events-none" />
        <div
          className="absolute w-12 h-12 rounded-full bg-slate-200/85 border-2 border-sky-400/80 shadow-md pointer-events-none"
          style={{
            transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
          }}
        />
      </div>

      {/* Right Ergonomic Action Buttons (>= 48px touch targets) */}
      <div
        data-ui-control="true"
        className="fixed bottom-5 right-5 z-20 flex flex-col items-end gap-2.5 touch-none"
      >
        <div className="flex items-center gap-2.5">
          {/* Ally Distract */}
          <button
            type="button"
            onTouchStart={(e) => {
              e.stopPropagation();
              if (distractReady) onAllyDistract();
            }}
            onClick={() => {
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
            onTouchStart={(e) => {
              e.stopPropagation();
              onToggleFlashlight();
            }}
            onClick={onToggleFlashlight}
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
              onTouchStart={(e) => {
                e.stopPropagation();
                onBatAttack();
              }}
              onClick={onBatAttack}
              className="h-14 px-4 rounded-xl bg-red-950/90 border border-red-500/70 text-red-100 text-xs font-semibold flex items-center gap-1.5 active:bg-red-800/90 whitespace-nowrap shrink-0"
            >
              <ShieldAlert className="w-4 h-4" />
              <span>Bate</span>
            </button>
          )}

          {/* Hold to Focus / Stun Flashlight Beam */}
          <button
            type="button"
            onTouchStart={(e) => {
              e.stopPropagation();
              onFocusChange(true);
            }}
            onTouchEnd={(e) => {
              e.stopPropagation();
              onFocusChange(false);
            }}
            onTouchCancel={(e) => {
              e.stopPropagation();
              onFocusChange(false);
            }}
            onMouseDown={() => onFocusChange(true)}
            onMouseUp={() => onFocusChange(false)}
            onMouseLeave={() => onFocusChange(false)}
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
