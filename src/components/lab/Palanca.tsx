import React, { useEffect, useRef } from 'react';

const RADIO = 42;

/** Palanca tactil para caminar. Entrega x a la derecha, y hacia adelante, de -1 a 1. */
export const Palanca: React.FC<{ onMover: (x: number, y: number) => void }> = ({ onMover }) => {
  const dedo = useRef<number | null>(null), perilla = useRef<HTMLSpanElement | null>(null);
  useEffect(() => () => onMover(0, 0), [onMover]);
  const mover = (ev: React.PointerEvent<HTMLDivElement>): void => {
    if (dedo.current !== ev.pointerId) return;
    const r = ev.currentTarget.getBoundingClientRect();
    let x = ev.clientX - r.left - r.width / 2, y = ev.clientY - r.top - r.height / 2;
    const d = Math.hypot(x, y);
    if (d > RADIO) { x *= RADIO / d; y *= RADIO / d; }
    if (perilla.current) perilla.current.style.transform = `translate(${x}px, ${y}px)`;
    onMover(x / RADIO, -y / RADIO);
  };
  const soltar = (ev: React.PointerEvent<HTMLDivElement>): void => {
    if (dedo.current !== ev.pointerId) return;
    dedo.current = null;
    if (perilla.current) perilla.current.style.transform = '';
    onMover(0, 0);
  };
  return (
    <div
      className="cabina-palanca"
      role="group"
      aria-label="Caminar"
      onPointerDown={(ev) => {
        if (dedo.current !== null) return;
        dedo.current = ev.pointerId;
        ev.currentTarget.setPointerCapture?.(ev.pointerId);
        mover(ev);
      }}
      onPointerMove={mover}
      onPointerUp={soltar}
      onPointerCancel={soltar}
      onLostPointerCapture={soltar}
    >
      <span ref={perilla} />
    </div>
  );
};
