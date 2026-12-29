// No Maúlles: quien lleva cada pistola de agua, cuanta carga le queda y donde estan las que nadie lleva. Una por sala y zona.
import { ALCANCE_ARMA, ARMAS, type AccionArma, type ArmaId, type ArmaSuelta, type ArmasEstado } from '../shared/armas';

interface Punto { x: number; y: number; z: number }
interface Arma extends ArmaSuelta { de: string | null; carga: number }

export class ArmasSala {
  private armas: Arma[];
  private usando = new Set<string>();
  private cambio = true;
  constructor(sueltas: ArmaSuelta[], private readonly agua: Punto[]) { this.armas = sueltas.map((a) => ({ ...a, de: null, carga: 100 })); }

  /** En el Pozo aparecen mas, para la pelea. */
  agregar(sueltas: ArmaSuelta[]): void { for (const a of sueltas) if (!this.armas.some((q) => q.id === a.id)) { this.armas.push({ ...a, de: null, carga: 100 }); this.cambio = true; } }
  de(id: string): ArmaId | null { return this.armas.find((a) => a.de === id)?.tipo ?? null; }
  /** Tiene un arma con carga y la esta usando. */
  dispara(id: string): boolean { return this.usando.has(id); }
  accion(id: string, p: Punto, a: AccionArma): string | null {
    const cerca = (q: Punto): boolean => Math.hypot(q.x - p.x, q.z - p.z) <= ALCANCE_ARMA && Math.abs(q.y - p.y) < 1.8;
    const mia = this.armas.find((q) => q.de === id);
    if (a.accion === 'recargar') {
      if (!mia) return 'No llevas nada para llenar.';
      if (!this.agua.some(cerca)) return 'Acércate más.';
      mia.carga = 100; this.cambio = true; return null;
    }
    if (mia) return 'Ya llevas una.';
    const nueva = this.armas.find((q) => q.id === a.id && q.de === null);
    if (!nueva) return 'Ya no está.';
    if (!cerca(nueva)) return 'Acércate más.';
    nueva.de = id; this.cambio = true; return null;
  }
  /** Cayo o se fue: queda en el piso donde estaba. */
  soltar(id: string, p: Punto): void { const a = this.armas.find((q) => q.de === id); if (a) this.dejar(a, p); this.usando.delete(id); }
  private dejar(a: Arma, p: Punto): void { a.de = null; a.x = p.x; a.y = p.y; a.z = p.z; this.cambio = true; }

  tick(dt: number, quiere: (id: string) => boolean): void {
    this.usando.clear();
    for (const a of this.armas) {
      const i = ARMAS[a.tipo], antes = Math.ceil(a.carga / 4);
      if (a.de && quiere(a.de) && a.carga > 0) { this.usando.add(a.de); a.carga = Math.max(0, a.carga - i.gasto * dt); }
      else if (a.carga < i.tope) a.carga = Math.min(i.tope, a.carga + i.vuelve * dt);
      if (Math.ceil(a.carga / 4) !== antes && a.de) this.cambio = true;
    }
  }
  hayCambio(): boolean { const c = this.cambio; this.cambio = false; return c; }
  estado(id: string | null): ArmasEstado {
    const m = id === null ? undefined : this.armas.find((a) => a.de === id);
    return { sueltas: this.armas.filter((a) => a.de === null).map(({ id: i, tipo, x, y, z }) => ({ id: i, tipo, x, y, z })), mia: m ? { tipo: m.tipo, carga: Math.round(m.carga) } : null };
  }
}
