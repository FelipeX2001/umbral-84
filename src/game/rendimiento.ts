import type { QualityLevel } from './types';

// Que tan fuerte es el aparato, y lo que el juego aprendio de el en partidas anteriores.
const CLAVE = 'no_maulles_calidad_aprendida';
const VALE_MS = 14 * 24 * 3600 * 1000;

export const esAndroid = (): boolean => typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);

let gpu: string | null = null;
/** Nombre de la parte grafica, si el navegador lo dice. */
export function nombreGpu(): string {
  if (gpu !== null) return gpu;
  gpu = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch { /* sin dato */ }
  return gpu;
}

/** Graficas de gama de entrada y media en Android. Las que no conoce se quedan en media y se ajustan jugando. */
export function graficaModesta(nombre: string): boolean {
  const adreno = /Adreno[^0-9]*(\d{3})/i.exec(nombre);
  if (adreno) { const n = Number(adreno[1]); return n < 640 || (n >= 700 && n <= 720); }
  if (/Mali-(T|[234]\d\d)/i.test(nombre)) return true;
  const mali = /Mali-G(\d+)/i.exec(nombre);
  if (mali) return [31, 51, 52, 57, 68].includes(Number(mali[1]));
  return /PowerVR/i.test(nombre);
}

export function celularModesto(): boolean {
  if (!esAndroid()) return false;
  const memoria = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return (typeof memoria === 'number' && memoria <= 4) || graficaModesta(nombreGpu());
}

export function calidadAprendida(ahora = Date.now()): QualityLevel | null {
  try {
    const d = JSON.parse(window.localStorage.getItem(CLAVE) ?? 'null') as { q?: unknown; t?: unknown } | null;
    if (d && (d.q === 'low' || d.q === 'medium') && typeof d.t === 'number' && ahora - d.t < VALE_MS) return d.q;
  } catch { /* sin dato */ }
  return null;
}
export function aprenderCalidad(q: QualityLevel): void {
  try { window.localStorage.setItem(CLAVE, JSON.stringify({ q, t: Date.now() })); } catch { /* modo privado */ }
}
export function olvidarCalidad(): void {
  try { window.localStorage.removeItem(CLAVE); } catch { /* modo privado */ }
}

/** Tope de cuadros por segundo. 0: sin tope (computador). */
export const topeFps = (tactil: boolean, q: QualityLevel): number => (!tactil ? 0 : q === 'low' ? 30 : 60);

/** Guarda el ultimo minuto de cuadros para el medidor. */
export class Medicion {
  private readonly dts: number[] = [];
  private total = 0;
  public cpu = 0;
  public cuadro(dtMs: number, cpuMs: number): void {
    if (dtMs > 1500) return;
    this.dts.push(dtMs);
    this.total += dtMs;
    while (this.total > 60000 && this.dts.length > 1) this.total -= this.dts.shift()!;
    this.cpu += (cpuMs - this.cpu) * 0.05;
  }
  public borrar(): void { this.dts.length = 0; this.total = 0; }
  /** promedio del minuto y el 5 % de cuadros mas lentos */
  public resumen(): { promedio: number; bajo: number; segundos: number } {
    if (this.dts.length < 5) return { promedio: 0, bajo: 0, segundos: 0 };
    const orden = [...this.dts].sort((a, b) => b - a), n = Math.max(1, Math.floor(orden.length * 0.05));
    let s = 0;
    for (let i = 0; i < n; i++) s += orden[i];
    return { promedio: Math.round((1000 * this.dts.length) / this.total), bajo: Math.round((1000 * n) / s), segundos: Math.round(this.total / 1000) };
  }
}

export interface Medidas {
  fps: number; promedio: number; bajo: number; segundos: number; tope: number;
  cpuMs: number; calidad: QualityLevel; auto: boolean; pantalla: string;
  dibujos: number; triangulos: number; luces: number; gpu: string;
  freno: 'ninguno' | 'grafica' | 'procesador';
}
