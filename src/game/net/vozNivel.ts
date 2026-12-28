/** Que tan duro habla alguien. Todo es matematica pura: no toca el microfono ni la red. */

/** 0 callado, 1 susurro, 2 normal, 3 grito */
export type NivelVoz = 0 | 1 | 2 | 3;

export interface CalibracionVoz {
  /** ruido del cuarto en dBFS */
  piso: number;
  /** voz normal en dBFS */
  normal: number;
}

export const SIN_CALIBRAR: CalibracionVoz = { piso: -55, normal: -28 };
/** Cada cuanto se mide. Cinco medidas son 250 ms. */
export const MEDIR_CADA_MS = 50;
const CLAVE = 'no-maulles-voz';
const SOBRE_PISO = 8;
const BAJO_NORMAL = 9;
const SOBRE_NORMAL = 10;

export function clasificarVoz(db: number, piso: number, normal: number): NivelVoz {
  if (!(db >= piso + SOBRE_PISO)) return 0;
  if (db >= normal + SOBRE_NORMAL) return 3;
  return db < normal - BAJO_NORMAL ? 1 : 2;
}

export function decibeles(muestras: Float32Array): number {
  let suma = 0;
  for (let i = 0; i < muestras.length; i++) suma += muestras[i] * muestras[i];
  return Math.max(-100, 10 * Math.log10(suma / muestras.length + 1e-12));
}

const mediana = (v: number[]): number => [...v].sort((a, b) => a - b)[v.length >> 1] ?? -100;

/**
 * Suaviza con la mediana de las ultimas 5 medidas: un golpe en la mesa dura una o dos y no cuenta,
 * y las pausas entre silabas tampoco bajan el nivel.
 */
export class MedidorVoz {
  private ultimas: number[] = [];

  reiniciar(): void {
    this.ultimas.length = 0;
  }

  /** Devuelve los dB ya suavizados, o null mientras no haya medidas suficientes. */
  agregar(db: number): number | null {
    this.ultimas.push(db);
    if (this.ultimas.length > 5) this.ultimas.shift();
    return this.ultimas.length < 4 ? null : mediana(this.ultimas);
  }
}

/** null: no se oyo voz suficiente para saber como habla. */
export function calcularCalibracion(silencio: number[], habla: number[]): CalibracionVoz | null {
  const piso = Math.min(-35, Math.max(-62, mediana(silencio)));
  const conVoz = habla.filter((db) => db > piso + SOBRE_PISO);
  if (conVoz.length < 12) return null;
  return { piso, normal: Math.min(-12, mediana(conVoz)) };
}

export function cargarCalibracion(): CalibracionVoz | null {
  try {
    const c = JSON.parse(window.localStorage.getItem(CLAVE) ?? 'null') as CalibracionVoz | null;
    const ok = c && Number.isFinite(c.piso) && Number.isFinite(c.normal) && c.piso >= -62 && c.piso <= -35 && c.normal > c.piso && c.normal <= -12;
    return ok ? { piso: c.piso, normal: c.normal } : null;
  } catch {
    return null;
  }
}

export function guardarCalibracion(c: CalibracionVoz): void {
  try {
    window.localStorage.setItem(CLAVE, JSON.stringify(c));
  } catch {
    // Sin almacenamiento: vale solo por esta sesion
  }
}
