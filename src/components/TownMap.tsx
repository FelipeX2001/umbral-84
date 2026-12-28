import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import {
  LIMITES,
  LUGARES_FUSIBLE,
  PLANO_PUEBLO,
} from '../game/assets/town3d/townLayout';
import type { TownMapTeammate } from '../game/types';

type ItemPlano = (typeof PLANO_PUEBLO)[number];

const BASE_W = 880;
const BASE_H = 1080;
const PAD_TOP = 96;
const PAD_BOTTOM = 36;
const PAD_X = 34;

const WORLD_W = LIMITES.x1 - LIMITES.x0;
const WORLD_H = LIMITES.z1 - LIMITES.z0;
const PPM = Math.min((BASE_W - PAD_X * 2) / WORLD_W, (BASE_H - PAD_TOP - PAD_BOTTOM) / WORLD_H);
const DRAW_W = WORLD_W * PPM;
const DRAW_H = WORLD_H * PPM;
const ORIGIN_X = (BASE_W - DRAW_W) / 2;
const ORIGIN_Y = PAD_TOP + (BASE_H - PAD_TOP - PAD_BOTTOM - DRAW_H) / 2;

const MAX_TEAMMATE_DIST_M = 25;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3.2;

const LUGAR_TO_BUILDING_ID = new Map<string, string>(
  LUGARES_FUSIBLE.map((entry) => [entry.lugar, entry.id]),
);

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
  return ORIGIN_X + (wx - LIMITES.x0) * PPM;
}

function toCanvasY(wz: number): number {
  return ORIGIN_Y + (wz - LIMITES.z0) * PPM;
}

function splitLabelLines(title: string, maxCharsPerLine: number): string[] {
  if (title.length <= maxCharsPerLine || !title.includes(' ')) {
    return [title];
  }
  const words = title.split(' ');
  if (words.length === 2) {
    return words;
  }
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > maxCharsPerLine && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawAntonLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  fontSize: number,
  maxLineChars: number,
  fillStyle = '#1b1510',
  strokeStyle = 'rgba(239, 230, 210, 0.92)',
): void {
  const lines = splitLabelLines(text, maxLineChars);
  const lineH = fontSize * 1.08;
  ctx.save();
  ctx.font = `400 ${fontSize}px "Anton", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  ctx.lineWidth = Math.max(3.5, fontSize * 0.24);
  ctx.strokeStyle = strokeStyle;
  ctx.fillStyle = fillStyle;
  const startY = cy - ((lines.length - 1) * lineH) / 2;
  for (let i = 0; i < lines.length; i++) {
    const ly = startY + i * lineH;
    ctx.strokeText(lines[i], cx, ly);
    ctx.fillText(lines[i], cx, ly);
  }
  ctx.restore();
}

function paintVintagePaperBase(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, BASE_W, BASE_H);

  // 1. Warm aged parchment paper backdrop with soft radial darkening toward edges
  const paperGrad = ctx.createRadialGradient(
    BASE_W * 0.5,
    BASE_H * 0.48,
    120,
    BASE_W * 0.5,
    BASE_H * 0.5,
    BASE_H * 0.68,
  );
  paperGrad.addColorStop(0, '#eee4cc');
  paperGrad.addColorStop(0.65, '#e2d4b5');
  paperGrad.addColorStop(1, '#cbb993');
  ctx.fillStyle = paperGrad;
  ctx.fillRect(0, 0, BASE_W, BASE_H);

  // Subtle deterministic paper grain speckles (no flicker)
  ctx.save();
  let seed = 198407;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  for (let i = 0; i < 650; i++) {
    const x = rand() * BASE_W;
    const y = rand() * BASE_H;
    const r = 0.6 + rand() * 1.5;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(92, 72, 46, 0.065)' : 'rgba(255, 250, 236, 0.08)';
    ctx.fillRect(x, y, r, r);
  }
  ctx.restore();

  // Faint fold creases (vertical half, horizontal thirds)
  ctx.save();
  ctx.strokeStyle = 'rgba(84, 66, 44, 0.13)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(BASE_W * 0.5, 16);
  ctx.lineTo(BASE_W * 0.5, BASE_H - 16);
  ctx.moveTo(16, BASE_H * 0.36);
  ctx.lineTo(BASE_W - 16, BASE_H * 0.36);
  ctx.moveTo(16, BASE_H * 0.68);
  ctx.lineTo(BASE_W - 16, BASE_H * 0.68);
  ctx.stroke();
  ctx.restore();

  // Outer cartographic double frame
  ctx.save();
  ctx.strokeStyle = '#3a2f22';
  ctx.lineWidth = 3;
  ctx.strokeRect(14, 14, BASE_W - 28, BASE_H - 28);
  ctx.strokeStyle = 'rgba(58, 47, 34, 0.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(20, 20, BASE_W - 40, BASE_H - 40);
  ctx.restore();

  // Header band: VALDELUNA title (Anton) + 1984 subtitle + North compass
  ctx.save();
  ctx.font = '400 46px "Anton", system-ui, sans-serif';
  ctx.fillStyle = '#1f1812';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('VALDELUNA', 38, 52);

  ctx.font = '600 13px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#5c4b37';
  ctx.fillText('PLANO MUNICIPAL · 1984', 39, 80);

  // North Compass Rose (top right)
  const compX = BASE_W - 62;
  const compY = 56;
  ctx.strokeStyle = '#3a2f22';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(compX, compY, 22, 0, Math.PI * 2);
  ctx.stroke();

  // North arrow triangle pointing UP (-z)
  ctx.fillStyle = '#8f2920';
  ctx.beginPath();
  ctx.moveTo(compX, compY - 19);
  ctx.lineTo(compX - 6, compY - 2);
  ctx.lineTo(compX + 6, compY - 2);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#3a2f22';
  ctx.beginPath();
  ctx.moveTo(compX, compY + 17);
  ctx.lineTo(compX - 5, compY + 2);
  ctx.lineTo(compX + 5, compY + 2);
  ctx.closePath();
  ctx.fill();

  ctx.font = '400 15px "Anton", system-ui, sans-serif';
  ctx.fillStyle = '#8f2920';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', compX - 34, compY - 2);
  ctx.restore();

  // Inner map boundary line
  ctx.save();
  ctx.strokeStyle = 'rgba(58, 47, 34, 0.32)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(ORIGIN_X, ORIGIN_Y, DRAW_W, DRAW_H);
  ctx.restore();

  // Subtle perimeter forest tree ring dots outside the town streets
  ctx.save();
  ctx.fillStyle = 'rgba(72, 86, 58, 0.22)';
  for (let i = 0; i < 42; i++) {
    const t = i / 41;
    const tx = ORIGIN_X + 10 + t * (DRAW_W - 20);
    ctx.beginPath();
    ctx.arc(tx, ORIGIN_Y + 8 + ((i * 7) % 10), 4.5, 0, Math.PI * 2);
    ctx.arc(tx, ORIGIN_Y + DRAW_H - 8 - ((i * 5) % 9), 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 48; i++) {
    const t = i / 47;
    const ty = ORIGIN_Y + 14 + t * (DRAW_H - 28);
    ctx.beginPath();
    ctx.arc(ORIGIN_X + 8 + ((i * 3) % 8), ty, 4.5, 0, Math.PI * 2);
    ctx.arc(ORIGIN_X + DRAW_W - 8 - ((i * 7) % 8), ty, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const streets: ItemPlano[] = [];
  const places: ItemPlano[] = [];
  const buildings: ItemPlano[] = [];
  for (const item of PLANO_PUEBLO) {
    if (item.clase === 'calle') streets.push(item);
    else if (item.clase === 'lugar') places.push(item);
    else buildings.push(item);
  }

  // 2. Streets first (underneath everything)
  ctx.save();
  for (const st of streets) {
    const cx = toCanvasX(st.x);
    const cy = toCanvasY(st.z);
    const rw = st.ancho * PPM;
    const rh = st.fondo * PPM;
    const rx = cx - rw / 2;
    const ry = cy - rh / 2;

    ctx.fillStyle = '#bfb195';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = 'rgba(90, 76, 56, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(rx, ry, rw, rh);
  }

  // Faint road centerlines
  ctx.strokeStyle = 'rgba(244, 236, 214, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([8, 8]);
  for (const st of streets) {
    const cx = toCanvasX(st.x);
    const cy = toCanvasY(st.z);
    const rw = st.ancho * PPM;
    const rh = st.fondo * PPM;
    ctx.beginPath();
    if (rh >= rw) {
      ctx.moveTo(cx, cy - rh / 2 + 6);
      ctx.lineTo(cx, cy + rh / 2 - 6);
    } else {
      ctx.moveTo(cx - rw / 2 + 6, cy);
      ctx.lineTo(cx + rw / 2 - 6, cy);
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();

  // 3. Places (Parque & Portón norte)
  for (const pl of places) {
    const cx = toCanvasX(pl.x);
    const cy = toCanvasY(pl.z);
    const rw = Math.max(20, pl.ancho * PPM);
    const rh = Math.max(12, pl.fondo * PPM);
    const rx = cx - rw / 2;
    const ry = cy - rh / 2;

    if (pl.id === 'parque') {
      ctx.save();
      ctx.fillStyle = '#9aa982';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = '#536243';
      ctx.lineWidth = 2;
      ctx.strokeRect(rx, ry, rw, rh);

      // Park cross walkways + central fountain circle
      ctx.strokeStyle = 'rgba(226, 214, 186, 0.72)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(rx + 6, cy);
      ctx.lineTo(rx + rw - 6, cy);
      ctx.moveTo(cx, ry + 6);
      ctx.lineTo(cx, ry + rh - 6);
      ctx.stroke();

      ctx.fillStyle = '#75919b';
      ctx.beginPath();
      ctx.arc(cx, cy, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#3f535b';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Corner trees
      ctx.fillStyle = 'rgba(65, 84, 48, 0.55)';
      const treePts = [
        [rx + 18, ry + 18],
        [rx + rw - 18, ry + 18],
        [rx + 18, ry + rh - 18],
        [rx + rw - 18, ry + rh - 18],
      ];
      for (const [tx, ty] of treePts) {
        ctx.beginPath();
        ctx.arc(tx, ty, 8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      drawAntonLabel(ctx, pl.titulo, cx, cy - 26, 20, 14, '#24301a');
    } else if (pl.id === 'porton') {
      ctx.save();
      ctx.fillStyle = '#2b231d';
      ctx.fillRect(rx - 6, ry - 4, rw + 12, rh + 8);
      ctx.strokeStyle = '#a63429';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(rx - 6, ry - 4, rw + 12, rh + 8);
      ctx.restore();
      drawAntonLabel(ctx, pl.titulo, cx, ry + rh + 22, 19, 16, '#7a1f18');
    } else {
      ctx.save();
      ctx.fillStyle = 'rgba(154, 144, 122, 0.55)';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = '#4a3d2e';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.restore();
      drawAntonLabel(ctx, pl.titulo, cx, cy, 17, 14);
    }
  }

  // 4. Buildings
  for (const b of buildings) {
    const cx = toCanvasX(b.x);
    const cy = toCanvasY(b.z);
    const rw = Math.max(26, b.ancho * PPM);
    const rh = Math.max(22, b.fondo * PPM);
    const rx = cx - rw / 2;
    const ry = cy - rh / 2;
    const isPlanta = b.id === 'planta';

    ctx.save();
    // Soft ink drop shadow
    ctx.fillStyle = 'rgba(42, 32, 20, 0.24)';
    ctx.fillRect(rx + 3.5, ry + 3.5, rw, rh);

    // Footprint fill
    ctx.fillStyle = isPlanta ? '#cfa866' : '#c9b899';
    ctx.fillRect(rx, ry, rw, rh);

    if (isPlanta) {
      // Subtle diagonal industrial stripes inside power plant
      ctx.save();
      ctx.beginPath();
      ctx.rect(rx, ry, rw, rh);
      ctx.clip();
      ctx.strokeStyle = 'rgba(104, 64, 16, 0.25)';
      ctx.lineWidth = 2;
      for (let d = -rh; d < rw + rh; d += 10) {
        ctx.beginPath();
        ctx.moveTo(rx + d, ry);
        ctx.lineTo(rx + d - rh, ry + rh);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.strokeStyle = isPlanta ? '#5c3410' : '#3a2e22';
    ctx.lineWidth = isPlanta ? 2.6 : 1.8;
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.restore();
  }

  // 5. Building labels painted last so text is never obscured by adjacent roof outlines
  for (const b of buildings) {
    const cx = toCanvasX(b.x);
    const cy = toCanvasY(b.z);
    const rw = Math.max(26, b.ancho * PPM);
    const isPlanta = b.id === 'planta';
    const fontSize = isPlanta ? 18 : rw >= 72 ? 18 : 16;
    const maxChars = rw >= 80 ? 14 : 11;
    drawAntonLabel(
      ctx,
      b.titulo,
      cx,
      cy,
      fontSize,
      maxChars,
      isPlanta ? '#4d2305' : '#1b1510',
    );
  }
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
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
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

  // Layer 1: Paint vintage base map ONCE on mount (+ once more when Anton font finishes loading)
  useEffect(() => {
    const canvas = baseCanvasRef.current;
    if (!canvas) return;
    paintVintagePaperBase(canvas);

    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled && baseCanvasRef.current) {
          paintVintagePaperBase(baseCanvasRef.current);
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, []);

  // Resolve highlighted building IDs for captured mode (via LUGARES_FUSIBLE)
  const highlightedIds = useMemo(() => {
    if (mode !== 'captured') return new Set<string>();
    const set = new Set<string>();
    for (const lugar of lugares) {
      const id = LUGAR_TO_BUILDING_ID.get(lugar);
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
      // Nearby teammates strictly within < 25 m (NEVER fuses or monsters)
      for (const mate of teammates) {
        const dist = Math.hypot(mate.x - playerX, mate.z - playerZ);
        if (dist >= MAX_TEAMMATE_DIST_M) continue;
        const mx = toCanvasX(mate.x);
        const my = toCanvasY(mate.z);

        ctx.save();
        ctx.fillStyle = 'rgba(10, 14, 24, 0.85)';
        ctx.beginPath();
        ctx.arc(mx, my, 10, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = mate.accentHex || '#38bdf8';
        ctx.beginPath();
        ctx.arc(mx, my, 6.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Compact teammate name label
        const shortName = mate.name.slice(0, 12);
        ctx.font = '700 13px "DM Sans", system-ui, sans-serif';
        const tw = ctx.measureText(shortName).width;
        const pillW = tw + 12;
        const pillH = 20;
        const px = mx - pillW / 2;
        const py = my + 12;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
        ctx.beginPath();
        ctx.roundRect(px, py, pillW, pillH, 5);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(shortName, mx, py + pillH / 2 + 0.5);
        ctx.restore();
      }

      // Local player position + viewing direction cone & arrow
      const px = toCanvasX(playerX);
      const py = toCanvasY(playerZ);
      // World forward is (sin(yaw), cos(yaw)); map +x = right, +z = down (-z north = up)
      const angle = Math.atan2(Math.cos(playerYaw), Math.sin(playerYaw));

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);

      // Viewing direction cone
      const coneLen = 64;
      const coneGrad = ctx.createRadialGradient(0, 0, 6, 0, 0, coneLen);
      coneGrad.addColorStop(0, 'rgba(220, 38, 38, 0.42)');
      coneGrad.addColorStop(1, 'rgba(220, 38, 38, 0.02)');
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, coneLen, -0.46, 0.46);
      ctx.closePath();
      ctx.fill();

      // Directional arrow body
      ctx.fillStyle = '#dc2626';
      ctx.strokeStyle = '#fffbeb';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(-10, -10);
      ctx.lineTo(-5, 0);
      ctx.lineTo(-10, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (mode === 'captured') {
      // Highlight buildings matching estado.lugares (NEVER monsters or teammates)
      const pulse = reducedMotion ? 0.85 : 0.65 + 0.35 * Math.sin((pulsePhase / 24) * Math.PI * 2);
      for (const item of PLANO_PUEBLO) {
        if (!highlightedIds.has(item.id)) continue;
        const cx = toCanvasX(item.x);
        const cy = toCanvasY(item.z);
        const rw = Math.max(28, item.ancho * PPM);
        const rh = Math.max(24, item.fondo * PPM);
        const rx = cx - rw / 2;
        const ry = cy - rh / 2;

        ctx.save();
        // Translucent crimson/amber highlight fill
        ctx.fillStyle = `rgba(220, 38, 38, ${(0.22 + 0.14 * pulse).toFixed(3)})`;
        ctx.fillRect(rx - 4, ry - 4, rw + 8, rh + 8);

        // Crisp double border
        ctx.strokeStyle = `rgba(220, 38, 38, ${(0.75 + 0.25 * pulse).toFixed(3)})`;
        ctx.lineWidth = 4.5;
        ctx.strokeRect(rx - 4, ry - 4, rw + 8, rh + 8);

        ctx.strokeStyle = 'rgba(254, 240, 138, 0.92)';
        ctx.lineWidth = 2;
        ctx.strokeRect(rx - 8, ry - 8, rw + 16, rh + 16);

        // Pin marker at top edge of highlighted building
        const pinY = ry - 12;
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(cx, pinY, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fef9c3';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // Lightning dot inside pin
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(cx, pinY, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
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
      className={`relative overflow-hidden select-none touch-none rounded-md border border-amber-900/60 bg-[#d5c6a5] shadow-2xl ${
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
        <canvas
          ref={baseCanvasRef}
          width={BASE_W}
          height={BASE_H}
          className="block w-full h-full"
        />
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
