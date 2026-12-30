import type { Maullido } from '../shared/maullidos';
/** Mando (Xbox, PlayStation y los que el navegador reconoce como estandar). Se lee una vez por cuadro. */
export type AccionMando =
  | 'saltar' | 'agacharse' | 'acostarse' | 'linterna' | 'mapa' | 'vista' | 'pausa' | 'cerrar';

export interface OyenteMando {
  /** true: hay un menu, un panel o la portada en pantalla y la cruceta mueve la seleccion */
  enMenu: () => boolean;
  /** true: esta escribiendo en el chat. El mando no mueve nada y B sale */
  escribiendo: () => boolean;
  accion: (a: AccionMando) => void;
  usar: (si: boolean) => void;
  maullar: (tono: Maullido) => void;
  hablar: (si: boolean) => void;
}

const B = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, select: 8, start: 9, r3: 11, arriba: 12, abajo: 13, izq: 14, der: 15 } as const;
const ZONA_MUERTA = 0.18;

const leer = (): Gamepad | null => {
  try {
    for (const g of navigator.getGamepads?.() ?? []) if (g?.connected && g.buttons.length >= 10 && g.axes.length >= 2) return g;
  } catch { /* el navegador no deja leer mandos aqui */ }
  return null;
};
export const hayMando = (): boolean => leer() !== null;

/** Quita el temblor del centro y suaviza el resto, sin cambiar la direccion. */
const palanca = (x: number, y: number, curva: number): [number, number] => {
  const l = Math.hypot(x, y);
  if (l < ZONA_MUERTA) return [0, 0];
  const k = Math.min(1, (l - ZONA_MUERTA) / (0.96 - ZONA_MUERTA)) ** curva / l;
  return [x * k, y * k];
};

const visibles = (): HTMLElement[] => {
  const dialogos = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].filter((d) => d.getClientRects().length > 0);
  const raiz: ParentNode = dialogos[dialogos.length - 1] ?? document;
  return [...raiz.querySelectorAll<HTMLElement>('button, input, select, a[href]')].filter((e) => {
    if ((e as HTMLButtonElement).disabled || e.tabIndex < 0 || e.getClientRects().length === 0) return false;
    const s = getComputedStyle(e);
    return s.visibility !== 'hidden' && s.opacity !== '0' && !e.closest('[aria-hidden="true"]');
  });
};
const mover = (paso: number): void => {
  const lista = visibles();
  if (!lista.length) return;
  const i = lista.indexOf(document.activeElement as HTMLElement);
  const e = lista[i < 0 ? 0 : (i + paso + lista.length) % lista.length];
  e.focus({ focusVisible: true } as FocusOptions);
  e.scrollIntoView({ block: 'nearest' });
};
/** En una barra, izquierda y derecha cambian el valor. */
const ajustar = (paso: number): boolean => {
  const e = document.activeElement;
  if (!(e instanceof HTMLInputElement) || e.type !== 'range') return false;
  const antes = e.value;
  if (paso > 0) e.stepUp(); else e.stepDown();
  const v = e.value;
  e.value = antes;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(e, v);
  e.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
};

export class Mando {
  public x = 0;
  public y = 0;
  /** -1 a 1, ya con la zona muerta quitada */
  public miraX = 0;
  public miraY = 0;
  public correr = false;
  public haz = false;
  public arma = false;
  private antes: boolean[] = [];
  private repetir = 0;
  private sostenida = false;
  private menu = false;
  private maullo = false;

  constructor(private readonly o: OyenteMando) {}

  public soltar(): void {
    this.x = this.y = this.miraX = this.miraY = 0;
    this.correr = this.haz = this.arma = false;
  }

  public leer(dt: number): void {
    const g = document.hidden ? null : leer();
    if (!g) {
      if (this.antes[B.x]) this.o.usar(false);
      if (this.antes[B.arriba] && !this.menu) this.o.hablar(false);
      if (this.antes.length) { this.antes = []; this.soltar(); }
      return;
    }
    const b = g.buttons.map((q) => q.pressed || q.value > 0.4);
    const antes = this.antes;
    this.antes = b;
    const nuevo = (n: number): boolean => b[n] === true && antes[n] !== true;
    const suelta = (n: number): boolean => b[n] !== true && antes[n] === true;
    const menu = this.o.enMenu();
    if (menu !== this.menu) {
      // Lo que estaba sostenido no pasa de un lado al otro
      if (menu) { if (b[B.x] || antes[B.x]) this.o.usar(false); if (b[B.arriba] || antes[B.arriba]) this.o.hablar(false); }
      this.menu = menu;
      this.repetir = 0.35;
      this.soltar();
      return;
    }
    if (this.o.escribiendo()) { if (nuevo(B.b)) this.o.accion('cerrar'); return; }
    if (nuevo(B.start)) { this.o.accion('pausa'); return; }

    const [x, y] = palanca(g.axes[0] ?? 0, g.axes[1] ?? 0, 1);
    if (menu) {
      const v = b[B.abajo] || y > 0.6 ? 1 : b[B.arriba] || y < -0.6 ? -1 : 0;
      const h = b[B.der] || x > 0.6 ? 1 : b[B.izq] || x < -0.6 ? -1 : 0;
      this.repetir = v || h ? this.repetir - dt : 0;
      if (!v && !h) this.sostenida = false;
      else if (this.repetir <= 0) {
        // Un toque avanza uno solo; al mantenerla, sigue de corrido
        this.repetir = this.sostenida ? 0.15 : 0.4;
        this.sostenida = true;
        if (v) mover(v); else if (!ajustar(h)) mover(h);
      }
      if (nuevo(B.a)) {
        const e = document.activeElement;
        if (e instanceof HTMLElement && e !== document.body && visibles().includes(e)) e.click(); else mover(0);
      }
      if (nuevo(B.b)) this.o.accion('cerrar');
      return;
    }

    this.x = x;
    this.y = -y;
    [this.miraX, this.miraY] = palanca(g.axes[2] ?? 0, g.axes[3] ?? 0, 1.7);
    this.correr = b[B.lt] === true;
    this.haz = b[B.rt] === true;
    this.arma = b[B.rb] === true;
    // LB sostenido convierte los cuatro botones en maullidos. Si se suelta sin escoger, llama
    if (nuevo(B.lb)) { this.maullo = false; if (antes[B.x]) this.o.usar(false); }
    if (b[B.lb]) {
      const t = nuevo(B.y) ? 'ven' : nuevo(B.a) ? 'si' : nuevo(B.b) ? 'no' : nuevo(B.x) ? 'peligro' : null;
      if (t) { this.maullo = true; this.o.maullar(t); }
      return;
    }
    if (suelta(B.lb) && !this.maullo) this.o.maullar('ven');
    if (nuevo(B.a)) this.o.accion('saltar');
    if (nuevo(B.b)) this.o.accion('agacharse');
    if (nuevo(B.y)) this.o.accion('linterna');
    if (nuevo(B.select)) this.o.accion('mapa');
    if (nuevo(B.r3)) this.o.accion('vista');
    if (nuevo(B.abajo)) this.o.accion('acostarse');
    if (nuevo(B.x)) this.o.usar(true);
    if (suelta(B.x)) this.o.usar(false);
    if (nuevo(B.arriba)) this.o.hablar(true);
    if (suelta(B.arriba)) this.o.hablar(false);
  }
}
