import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import {
  LUGARES_FUSIBLE,
  PLANO_PUEBLO,
} from '../game/assets/town3d/townLayout';
import type { TownMapTeammate } from '../game/types';

/** Tamano del mapa ilustrado (mapaValdeluna.ts). */
const BASE_W = 1400;
const BASE_H = 1465;
/** El dibujo es una vista inclinada 50 grados del pueblo real: estos numeros son los de esa camara. */
const PPM = 700 / 90;
const SEN = Math.sin((50 * Math.PI) / 180);
const COS = Math.cos((50 * Math.PI) / 180);

const MAX_TEAMMATE_DIST_M = 25;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3.2;

const LUGAR_TO_BUILDING_ID = new Map<string, string>(
  LUGARES_FUSIBLE.map((entry) => [entry.lugar, entry.id]),
);

/** Donde quedo impreso cada nombre en el dibujo: x, y, medio ancho. */
const ROTULOS: Record<string, [number, number, number]> = {
  iglesia: [360, 658, 52],
  colegio: [466, 824, 55],
  clinica: [818, 580, 53],
  bomberos: [796, 650, 71],
  supermercado: [824, 792, 100],
  refugio: [1012, 700, 55],
  gasolinera: [1040, 802, 78],
  biblioteca: [776, 946, 67],
  ferreteria: [879, 872, 68],
  panaderia: [957, 956, 66],
  taller: [1039, 874, 45],
  alcaldia: [806, 1036, 58],
  cine: [800, 1122, 62],
  restaurante: [1086, 986, 79],
  videoclub: [1088, 1112, 64],
  tienda: [892, 1186, 44],
  barberia: [966, 1101, 59],
  farmacia: [1044, 1186, 62],
  motel: [488, 1340, 46],
  casa_rodante: [862, 1324, 93],
  granero: [1018, 1350, 60],
  invernadero: [1168, 1358, 86],
  quiosco: [358, 978, 57],
  fuente: [467, 1088, 64],
};

const TITULO_TO_ID = new Map<string, string>(PLANO_PUEBLO.filter((q) => q.clase !== 'calle').map((q) => [q.titulo, q.id]));

const CARRIED_BY_ALLY_TEXT = 'Lo lleva un compañero';

/**
 * Sorts fuse location strings so "Lo lleva un compañero" always appears at the end.
 */
export function sortTownFuseLocations(lugares: ReadonlyArray<string>): string[] {
  const inBuildings: string[] = [];
  const carried: string[] = [];
  for (const item of lugares) {
    if (item === CARRIED_BY_ALLY_TEXT) {
      carried.push(item);
    } else {
      inBuildings.push(item);
    }
  }
  return [...inBuildings, ...carried];
}

function toCanvasX(wx: number): number {
  return 700 + wx * PPM;
}

function toCanvasY(wz: number, altura = 0): number {
  return 807.5 + (wz * SEN - altura * COS + 52.5) * PPM;
}

/** Circulo hecho a mano con marcador rojo, dos vueltas que no cierran igual. */
function trazoMarcador(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, semilla: number): void {
  ctx.beginPath();
  for (let i = 0; i <= 76; i++) {
    const a = -2.2 + semilla + (i / 76) * Math.PI * 2 * 1.72;
    const k = 1 + 0.045 * Math.sin(a * 2 + semilla * 3) + 0.05 * (i / 76);
    const x = cx + Math.cos(a) * rx * k;
    const y = cy + Math.sin(a) * ry * k;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

export interface TownMapProps {
  mode: 'rescuer' | 'captured';
  // Rescuer mode props (NEVER fuses or monsters)
  playerX?: number;
  playerZ?: number;
  playerYaw?: number;
  teammates?: ReadonlyArray<TownMapTeammate>;
  // Captured mode props (NEVER monsters or teammates)
  lugares?: ReadonlyArray<string>;
  reducedMotion?: boolean;
  className?: string;
}

export const TownMap: React.FC<TownMapProps> = ({
  mode,
  playerX = 0,
  playerZ = 0,
  playerYaw = Math.PI,
  teammates = [],
  lugares = [],
  reducedMotion = false,
  className = '',
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Pinch-to-zoom & drag-to-pan state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const zoomRef = useRef(1);
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{
    dist: number;
    zoom: number;
    midX: number;
    midY: number;
    panX: number;
    panY: number;
  } | null>(null);
  const dragStartRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    panX: number;
    panY: number;
  } | null>(null);

  const clampPan = useCallback((nx: number, ny: number, z: number): { x: number; y: number } => {
    const el = viewportRef.current;
    if (!el || z <= 1.001) return { x: 0, y: 0 };
    const maxX = ((z - 1) * el.clientWidth) / 2;
    const maxY = ((z - 1) * el.clientHeight) / 2;
    return {
      x: Math.max(-maxX, Math.min(maxX, nx)),
      y: Math.max(-maxY, Math.min(maxY, ny)),
    };
  }, []);

  const applyZoomPan = useCallback(
    (nextZoom: number, nextPanX: number, nextPanY: number) => {
      const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoom));
      const p = clampPan(nextPanX, nextPanY, z);
      zoomRef.current = z;
      panRef.current = p;
      setZoom(z);
      setPan(p);
    },
    [clampPan],
  );

  // Capa 1: el mapa ilustrado. Se carga solo cuando se abre por primera vez.
  const [mapa, setMapa] = useState('');
  useEffect(() => {
    let vivo = true;
    void import('../game/assets/town3d/mapaValdeluna').then((m) => {
      if (vivo) setMapa(m.MAPA_VALDELUNA);
    });
    return () => {
      vivo = false;
    };
  }, []);

  // Resolve highlighted building IDs for captured mode (via LUGARES_FUSIBLE)
  const highlightedIds = useMemo(() => {
    if (mode !== 'captured') return new Set<string>();
    const set = new Set<string>();
    for (const lugar of lugares) {
      // un fusible que se le cayo a alguien llega como "En el suelo, cerca de: Farmacia"
      const id = LUGAR_TO_BUILDING_ID.get(lugar) ?? TITULO_TO_ID.get(lugar.split('cerca de: ')[1] ?? '');
      if (id) set.add(id);
    }
    return set;
  }, [mode, lugares]);

  // Subtle pulse tick for captured highlighted buildings (disabled if reducedMotion)
  const [pulsePhase, setPulsePhase] = useState(0);
  useEffect(() => {
    if (mode !== 'captured' || reducedMotion || highlightedIds.size === 0) return;
    const timer = window.setInterval(() => {
      setPulsePhase((p) => (p + 1) % 24);
    }, 120);
    return () => window.clearInterval(timer);
  }, [mode, reducedMotion, highlightedIds.size]);

  // Layer 2: Lightweight dynamic overlay (ONLY player + teammates <25m for rescuer; ONLY fuse buildings for captured)
  useEffect(() => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, BASE_W, BASE_H);

    if (mode === 'rescuer') {
      // Companeros a menos de 25 m (NUNCA fusibles ni monstruos)
      for (const mate of teammates) {
        if (Math.hypot(mate.x - playerX, mate.z - playerZ) >= MAX_TEAMMATE_DIST_M) continue;
        const mx = toCanvasX(mate.x);
        const my = toCanvasY(mate.z);
        ctx.save();
        ctx.beginPath();
        ctx.arc(mx, my, 14, 0, Math.PI * 2);
        ctx.fillStyle = mate.accentHex || '#38bdf8';
        ctx.fill();
        ctx.lineWidth = 9;
        ctx.strokeStyle = '#2a1a1e';
        ctx.stroke();
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#fff3d6';
        ctx.stroke();
        const nombre = mate.name.slice(0, 12);
        ctx.font = '400 25px "Anton", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 8;
        ctx.strokeStyle = '#2a1a1e';
        ctx.strokeText(nombre, mx, my + 36);
        ctx.fillStyle = '#fff3d6';
        ctx.fillText(nombre, mx, my + 36);
        ctx.restore();
      }

      // Yo: haz de linterna y flecha roja
      ctx.save();
      ctx.translate(toCanvasX(playerX), toCanvasY(playerZ));
      // El frente es (sin(yaw), cos(yaw)); el norte (-z) queda arriba y el dibujo esta inclinado
      ctx.rotate(Math.atan2(Math.cos(playerYaw) * SEN, Math.sin(playerYaw)));
      const haz = ctx.createRadialGradient(0, 0, 8, 0, 0, 120);
      haz.addColorStop(0, 'rgba(255, 243, 190, 0.85)');
      haz.addColorStop(1, 'rgba(255, 243, 190, 0)');
      ctx.fillStyle = haz;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 120, -0.46, 0.46);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(27, 0);
      ctx.lineTo(-18, -18);
      ctx.lineTo(-9, 0);
      ctx.lineTo(-18, 18);
      ctx.closePath();
      ctx.lineJoin = 'round';
      ctx.lineWidth = 13;
      ctx.strokeStyle = '#2a1a1e';
      ctx.stroke();
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#fff3d6';
      ctx.stroke();
      ctx.fillStyle = '#d42a22';
      ctx.fill();
      ctx.restore();
    } else if (mode === 'captured') {
      // Lugares con fusible, encerrados con marcador (NUNCA monstruos ni companeros)
      const pulse = reducedMotion ? 1 : 0.8 + 0.2 * Math.sin((pulsePhase / 24) * Math.PI * 2);
      let n = 0;
      for (const item of PLANO_PUEBLO) {
        if (!highlightedIds.has(item.id)) continue;
        // Se encierra el nombre, que es lo que hay que dictar; las casas no tienen, y se encierra el edificio
        const rotulo = ROTULOS[item.id];
        const cx = rotulo ? rotulo[0] : toCanvasX(item.x);
        const cy = rotulo ? rotulo[1] : toCanvasY(item.z, 3);
        const rx = rotulo ? rotulo[2] + 20 : 58;
        const ry = rotulo ? 36 : 54;
        ctx.save();
        ctx.globalAlpha = pulse;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 15;
        ctx.strokeStyle = 'rgba(255, 243, 214, 0.75)';
        trazoMarcador(ctx, cx, cy, rx, ry, n * 0.9);
        ctx.lineWidth = 8;
        ctx.strokeStyle = '#d3201c';
        trazoMarcador(ctx, cx, cy, rx, ry, n * 0.9);
        ctx.restore();

        // Rayo
        ctx.save();
        ctx.translate(cx - rx - 8, cy - 14);
        ctx.beginPath();
        ctx.arc(0, 0, 27, 0, Math.PI * 2);
        ctx.fillStyle = '#ffc933';
        ctx.fill();
        ctx.lineWidth = 5;
        ctx.strokeStyle = '#2a1a1e';
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(5, -18);
        ctx.lineTo(-11, 3);
        ctx.lineTo(-1, 3);
        ctx.lineTo(-5, 18);
        ctx.lineTo(11, -4);
        ctx.lineTo(1, -4);
        ctx.closePath();
        ctx.fillStyle = '#2a1a1e';
        ctx.fill();
        ctx.restore();
        n++;
      }
    }
  }, [mode, playerX, playerZ, playerYaw, teammates, highlightedIds, pulsePhase, reducedMotion]);

  // Pointer handlers for mobile pinch-to-zoom & drag-to-pan
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      pinchStartRef.current = {
        dist,
        zoom: zoomRef.current,
        midX: (pts[0].x + pts[1].x) / 2,
        midY: (pts[0].y + pts[1].y) / 2,
        panX: panRef.current.x,
        panY: panRef.current.y,
      };
      dragStartRef.current = null;
    } else if (pointersRef.current.size === 1) {
      dragStartRef.current = {
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        panX: panRef.current.x,
        panY: panRef.current.y,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    e.stopPropagation();
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const start = pinchStartRef.current;
      const nextZoom = start.zoom * (dist / start.dist);
      const nextPanX = start.panX + (midX - start.midX);
      const nextPanY = start.panY + (midY - start.midY);
      applyZoomPan(nextZoom, nextPanX, nextPanY);
    } else if (
      pointersRef.current.size === 1 &&
      dragStartRef.current &&
      dragStartRef.current.pointerId === e.pointerId &&
      zoomRef.current > 1.01
    ) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      applyZoomPan(zoomRef.current, dragStartRef.current.panX + dx, dragStartRef.current.panY + dy);
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (pointersRef.current.size === 1) {
      const [remainingId, pos] = Array.from(pointersRef.current.entries())[0];
      dragStartRef.current = {
        pointerId: remainingId,
        x: pos.x,
        y: pos.y,
        panX: panRef.current.x,
        panY: panRef.current.y,
      };
    } else {
      dragStartRef.current = null;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    applyZoomPan(zoomRef.current * factor, panRef.current.x, panRef.current.y);
  };

  return (
    <div
      ref={viewportRef}
      data-ui-control="true"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={handlePointerEnd}
      onWheel={handleWheel}
      className={`relative overflow-hidden select-none touch-none rounded-md border border-amber-900/60 bg-[#d9cba6] shadow-2xl ${
        zoom > 1.01 ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
      } ${className}`}
      style={{ aspectRatio: `${BASE_W} / ${BASE_H}` }}
      aria-label="Plano de Valdeluna"
    >
      {/* Two-layer stacked canvas transform wrapper */}
      <div
        className="relative w-full h-full origin-center"
        style={{
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
        }}
      >
        {mapa && <img src={mapa} alt="" draggable={false} className="block w-full h-full" />}
        <canvas
          ref={overlayCanvasRef}
          width={BASE_W}
          height={BASE_H}
          className="pointer-events-none absolute inset-0 block w-full h-full"
        />
      </div>

      {/* Compact Zoom Controls (accessible on both mobile & desktop) */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute bottom-2 right-2 z-10 flex items-center gap-1 rounded-md bg-[#1c1610]/85 border border-amber-200/30 p-1 shadow-lg"
      >
        <button
          type="button"
          onClick={() => applyZoomPan(zoomRef.current / 1.3, panRef.current.x, panRef.current.y)}
          disabled={zoom <= MIN_ZOOM + 0.01}
          className="w-7 h-7 rounded flex items-center justify-center text-amber-100 hover:bg-amber-200/15 disabled:opacity-35 transition-colors"
          aria-label="Alejar plano"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => applyZoomPan(1, 0, 0)}
          disabled={zoom <= MIN_ZOOM + 0.01 && Math.abs(pan.x) < 1 && Math.abs(pan.y) < 1}
          className="h-7 px-1.5 rounded flex items-center justify-center gap-0.5 text-[11px] font-mono-tabular font-semibold text-amber-100 hover:bg-amber-200/15 disabled:opacity-45 transition-colors"
          aria-label="Restablecer zoom del plano"
        >
          {zoom > 1.05 ? `${zoom.toFixed(1)}×` : <RotateCcw className="w-3 h-3" />}
        </button>
        <button
          type="button"
          onClick={() => applyZoomPan(zoomRef.current * 1.3, panRef.current.x, panRef.current.y)}
          disabled={zoom >= MAX_ZOOM - 0.01}
          className="w-7 h-7 rounded flex items-center justify-center text-amber-100 hover:bg-amber-200/15 disabled:opacity-35 transition-colors"
          aria-label="Acercar plano"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
