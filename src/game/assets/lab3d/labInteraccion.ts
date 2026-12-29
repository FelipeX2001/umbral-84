// No Maúlles: que puede usar un rescatador desde donde esta parado. Sin three.js. Probado aparte contra labMision.
// El servidor vuelve a revisar todo: esto solo decide el texto de la tecla de interactuar y que accion mandar.
import type { AccionLab, EstadoLab } from './labMision';
import {
  BOCINAS, CAMPANA, LECTORES, LUGARES_CARNE, LUGARES_FRASCO, MONTACARGAS, PALANCAS, SUBESTACION, TABLERO_LAB, TURBINAS, pisoDe, type Punto3,
} from './labLayout';

/**
 * pulsar: mandar "accion" al oprimir.
 * mantener: mandar "accion" al oprimir y { accion: 'soltar_turbina' } al soltar.
 * bocina: al soltar, mandar { accion: 'maullar_bocina', nota, larga }. Larga si se sostuvo LARGA_MS o mas.
 * panel: abrir esa pantalla.
 * aviso: solo se muestra el texto.
 */
export interface ObjetivoLab {
  /** estable mientras sea el mismo objeto */
  id: string;
  texto: string;
  modo: 'pulsar' | 'mantener' | 'bocina' | 'panel' | 'aviso';
  accion?: AccionLab;
  nota?: number;
  panel?: 'montacargas';
  /** cuchilla elegida (0 a 4) o 5, la palanca de la entrada */
  cuchilla?: number;
  /** donde poner la marca, en metros */
  punto: Punto3;
}
/** Lo que se ve sobre cada cuchilla, para nombrarla en la tecla de interactuar. */
const SIGNOS_TXT = ['del pez', 'de la luna', 'de la campana', 'de la llave', 'de la estrella', 'del hueso', 'del ojo', 'de la taza'];
/** Por donde mira el jugador: de donde sale la camara y hacia donde. */
export interface MiraLab { x: number; y: number; z: number; dx: number; dz: number }
/** La palanca del tablero que se esta mirando. Si no mira el tablero, la que tiene al frente. */
function cuchillaMirada(j: Punto3, m?: MiraLab): number {
  const s = Math.sin(TABLERO_LAB.yaw), c = Math.cos(TABLERO_LAB.yaw), lado = (x: number, z: number): number => (x - TABLERO_LAB.x) * c - (z - TABLERO_LAB.z) * s;
  let u = lado(j.x, j.z);
  if (m) { const v = m.dx * s + m.dz * c; if (v < -0.2) { const t = (0.3 - ((m.x - TABLERO_LAB.x) * s + (m.z - TABLERO_LAB.z) * c)) / v; if (t > 0) u = lado(m.x + m.dx * t, m.z + m.dz * t); } }
  return TABLERO_LAB.palancas.reduce((a, q, i) => (Math.abs(q - u) < Math.abs(TABLERO_LAB.palancas[a] - u) ? i : a), 0);
}
export const LARGA_MS = 550;
const ALCANCE = 1.95; // un poco menos que el del servidor, para que nunca ofrezca algo que va a rechazar

export function objetivoLab(e: EstadoLab, j: Punto3, yo: string, mira?: MiraLab): ObjetivoLab | null {
  if (e.cruzaron.includes(yo) || e.etapa === 'fin') return null;
  let mejor: ObjetivoLab | null = null, menor = ALCANCE;
  const prueba = (p: Punto3, o: () => Omit<ObjetivoLab, 'punto'> | null): void => {
    const d = Math.hypot(j.x - p.x, j.z - p.z);
    if (d > menor || Math.abs(j.y - p.y) > 1.6) return;
    const q = o();
    if (q) { menor = d; mejor = { ...q, punto: { x: p.x, y: p.y, z: p.z } }; }
  };
  if (e.etapa === 'subestacion') prueba(SUBESTACION, () => {
    const n = cuchillaMirada(j, mira);
    if (n === 5) return e.carga > 0 ? { id: 'cuchilla_5', texto: 'Bajar la palanca de la entrada', modo: 'pulsar', cuchilla: 5, accion: { accion: 'probar_carga' } } : { id: 'cuchilla_5', texto: 'La palanca de la entrada no tiene carga', modo: 'aviso', cuchilla: 5 };
    return { id: `cuchilla_${n}`, texto: `${e.cuchillas[n] ? 'Bajar' : 'Subir'} la cuchilla ${SIGNOS_TXT[e.signos[n]]}`, modo: 'pulsar', cuchilla: n, accion: { accion: 'cuchilla', n } };
  });
  if (e.etapa === 'carne') {
    for (const c of e.carnes) {
      const [id, lugar] = c.split('@'), l = LUGARES_CARNE.find((q) => q.id === lugar);
      if (l) prueba(l, () => ({ id, texto: e.carne ? 'Cambiar de carné' : 'Tomar el carné', modo: 'pulsar', accion: { accion: 'tomar_carne', id } }));
    }
    for (const l of LECTORES) prueba(l, () => e.bloqueoLector > 0 ? { id: l.id, texto: `Lector bloqueado: ${e.bloqueoLector} s`, modo: 'aviso' } : e.carne ? { id: l.id, texto: 'Pasar el carné', modo: 'pulsar', accion: { accion: 'usar_carne' } } : { id: l.id, texto: 'Falta un carné', modo: 'aviso' });
  }
  if (!e.energia) TURBINAS.forEach((p, n) => prueba(p, () => e.turbinas[n].lista ? null : { id: `turbina_${n}`, texto: 'Mantén para girar. Suelta cuando te avisen', modo: 'mantener', accion: { accion: 'girar_turbina', n } }));
  if (!e.sellos.quimico) {
    for (const f of e.frascos) { const l = LUGARES_FRASCO.find((q) => q.id === f.id); if (l) prueba(l, () => ({ id: f.id, texto: `Tomar el frasco ${f.color}`, modo: 'pulsar', accion: { accion: 'tomar_frasco', id: f.id } })); }
    prueba(CAMPANA, () => e.humo > 0 ? { id: 'campana', texto: `Humo tóxico: ${e.humo} s`, modo: 'aviso' } : e.frascosMios?.length ? { id: 'campana', texto: `Verter un frasco (${e.vertidos.length} de 3)`, modo: 'pulsar', accion: { accion: 'verter' } } : { id: 'campana', texto: 'Trae los frascos aquí', modo: 'aviso' });
  }
  if (!e.sellos.sonido) BOCINAS.forEach((p, nota) => prueba(p, () => ({ id: `bocina_${nota}`, texto: 'Maullar: toca para corto, sostén para largo', modo: 'bocina', nota })));
  if (e.etapa === 'palancas') PALANCAS.forEach((p, n) => prueba(p, () => ({ id: `palanca_${n}`, texto: e.palancas[n] > 0 ? `Sostener la palanca: ${e.palancas[n]} s` : 'Subir la palanca', modo: 'pulsar', accion: { accion: 'palanca', n } })));
  prueba(MONTACARGAS[pisoDe(j.y)], () => e.montacargas ? { id: 'montacargas', texto: 'Llamar el montacargas', modo: 'panel', panel: 'montacargas' } : { id: 'montacargas', texto: 'Montacargas sin energía', modo: 'aviso' });
  return mejor;
}
