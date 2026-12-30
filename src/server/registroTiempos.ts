import type { PublicPuzzleState, ZonaPartida } from '../shared/protocol';
import type { PasoTiempo, TiemposPartida } from '../shared/tiempos';

export type Hecho = [id: string, nombre: string];
const AL_SALIR: Record<ZonaPartida, string> = { bosque: 'Reunirse y cruzar el portal', pueblo: 'Salir por el portón', laboratorio: 'Volver a casa' };

export function hechosBosque(p: PublicPuzzleState): Hecho[] {
  const h: Hecho[] = [];
  if (p.keyCollected || !p.backDoorLocked) h.push(['llave', 'Encontrar la llave']);
  if (!p.backDoorLocked) h.push(['puerta', 'Abrir la puerta de atrás']);
  Object.values(p.pieces).filter((q) => q.placed).forEach((_, i) => h.push([`pieza${i}`, `Poner la pieza ${i + 1} de la antena`]));
  if (p.radioPowered) h.push(['radio', 'Encender la torre de radio']);
  if (p.lakeDrained) h.push(['lago', 'Válvulas del lago']);
  if (p.clocksSolved) h.push(['relojes', 'Relojes de la cabaña']);
  if (p.mineSolved) h.push(['mina', 'Cristales de la mina']);
  p.burnedHearts.forEach((c, i) => h.push([`corazon_${c}`, `Quemar el corazón ${i + 1}`]));
  return h;
}

export class RegistroTiempos {
  private total = 0; private desde = 0; private ayudas = 0; private zona: ZonaPartida | null = null;
  private vistos = new Set<string>(); private readonly pasos: PasoTiempo[] = [];

  ayuda(): void { this.ayudas++; }

  tick(dt: number, zona: ZonaPartida, hechos: Hecho[]): void {
    if (this.zona !== null && this.zona !== zona) { this.anotar(this.zona, AL_SALIR[this.zona]); this.vistos.clear(); }
    this.zona = zona; this.total += dt;
    for (const [id, nombre] of hechos) if (!this.vistos.has(id)) { this.vistos.add(id); this.anotar(zona, nombre); }
  }

  cerrar(resultado: TiemposPartida['resultado'], dificultad: TiemposPartida['dificultad'], jugadores: number, falta: string): TiemposPartida {
    const base = { resultado, dificultad, jugadores, total: Math.round(this.total), pasos: this.pasos };
    if (this.zona === null) return base;
    if (resultado === 'ganaron') { this.anotar(this.zona, AL_SALIR[this.zona]); return base; }
    return { ...base, pendiente: { zona: this.zona, texto: falta, seg: Math.round(this.total - this.desde), ayudas: this.ayudas } };
  }

  private anotar(zona: ZonaPartida, nombre: string): void {
    this.pasos.push({ zona, nombre, seg: Math.round(this.total - this.desde), ayudas: this.ayudas });
    this.desde = this.total; this.ayudas = 0;
  }
}
