// Colisiones del mundo abierto de Umbral 84. No depende de three.js ni del DOM.
// Sirve para el bosque y, mas adelante, para el pueblo. Probado aparte con Node.
//
// Convenciones: 1 unidad = 1 m, Y arriba. yaw es el rotation.y del modelo, en radianes.
// "pies" es la altura del suelo bajo el actor. "alto" es cuanto mide en su postura.

export const POSTURAS = {
  de_pie: { alto: 1.4 },
  agachado: { alto: 0.8 },
  acostado: { alto: 0.33 },
} as const;
export type Postura = keyof typeof POSTURAS;

/** Altura maxima que un actor sube sin saltar. */
export const ESCALON = 0.4;
/** Un choque mas bajo que esto no frena (umbrales, tapetes). */
const LIBRE = 0.32;

type Caja = { tipo: 'caja'; x0: number; x1: number; z0: number; z1: number; y0: number; y1: number };
type Circulo = { tipo: 'circulo'; x: number; z: number; r: number; y0: number; y1: number };
type Piso =
  | { tipo: 'plano'; x0: number; x1: number; z0: number; z1: number; y: number }
  | { tipo: 'rampa'; x0: number; x1: number; z0: number; z1: number; eje: 'z'; yEnZ0: number; yEnZ1: number }
  | { tipo: 'rampa'; x0: number; x1: number; z0: number; z1: number; eje: 'x'; yEnX0: number; yEnX1: number };

export interface InfoColision {
  colisiones: (Caja | Circulo)[];
  pisos: Piso[];
  articulaciones: { nodo: string; bloqueo?: Omit<Caja, 'tipo'> }[];
}

export interface Lugar { x: number; y: number; z: number; yaw: number }

interface Solido {
  id: string;
  puerta: string | null;
  activo: boolean;
  /** centro en el mundo */
  cx: number; cz: number;
  /** medias medidas; en un circulo hx es el radio */
  hx: number; hz: number;
  circulo: boolean;
  cos: number; sin: number;
  y0: number; y1: number;
  /** true si tapa la vista y la camara */
  opaco: boolean;
}
interface Suelo { id: string; lugar: Lugar; cos: number; sin: number; piso: Piso }

export interface Posicion { x: number; z: number; y: number }

export function localAMundo(l: Lugar, x: number, y: number, z: number): { x: number; y: number; z: number } {
  const c = Math.cos(l.yaw), s = Math.sin(l.yaw);
  return { x: l.x + c * x + s * z, y: l.y + y, z: l.z - s * x + c * z };
}

export class WorldCollision {
  private readonly celda = 4;
  private solidos = new Map<number, Solido[]>();
  private suelos = new Map<number, Suelo[]>();
  private porId = new Map<string, Solido[]>();
  private marca = 0;
  private vistos = new WeakMap<Solido, number>();

  /**
   * @param terreno altura del terreno natural en (x, z)
   * @param prohibido zonas donde no se puede pisar el terreno (lago, fuera del mapa)
   */
  constructor(
    private readonly terreno: (x: number, z: number) => number,
    private readonly prohibido: (x: number, z: number) => boolean = () => false,
  ) {}

  private clave(i: number, j: number): number { return (i + 4096) * 8192 + (j + 4096); }

  private repartir<T>(mapa: Map<number, T[]>, v: T, x0: number, x1: number, z0: number, z1: number): void {
    const c = this.celda;
    for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++)
      for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++) {
        const k = this.clave(i, j);
        const lista = mapa.get(k);
        if (lista) lista.push(v); else mapa.set(k, [v]);
      }
  }

  private guardar(s: Solido): void {
    const lista = this.porId.get(s.id);
    if (lista) lista.push(s); else this.porId.set(s.id, [s]);
    const c = Math.abs(s.cos), n = Math.abs(s.sin);
    const ex = s.circulo ? s.hx : c * s.hx + n * s.hz;
    const ez = s.circulo ? s.hx : n * s.hx + c * s.hz;
    this.repartir(this.solidos, s, s.cx - ex, s.cx + ex, s.cz - ez, s.cz + ez);
  }

  /** Agrega un modelo con todas sus colisiones, pisos y puertas. Las puertas quedan abiertas. */
  agregar(id: string, info: InfoColision, lugar: Lugar): void {
    const cos = Math.cos(lugar.yaw), sin = Math.sin(lugar.yaw);
    const caja = (b: Omit<Caja, 'tipo'>, puerta: string | null): void => {
      const p = localAMundo(lugar, (b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2);
      this.guardar({
        id, puerta, activo: puerta === null, cx: p.x, cz: p.z,
        hx: Math.abs(b.x1 - b.x0) / 2, hz: Math.abs(b.z1 - b.z0) / 2, circulo: false,
        cos, sin, y0: lugar.y + b.y0, y1: lugar.y + b.y1, opaco: b.y1 - b.y0 > 0.5,
      });
    };
    for (const c of info.colisiones) {
      if (c.tipo === 'caja') { caja(c, null); continue; }
      const p = localAMundo(lugar, c.x, 0, c.z);
      this.guardar({
        id, puerta: null, activo: true, cx: p.x, cz: p.z, hx: c.r, hz: c.r, circulo: true,
        cos: 1, sin: 0, y0: lugar.y + c.y0, y1: lugar.y + c.y1, opaco: c.r > 0.15 && c.y1 - c.y0 > 0.5,
      });
    }
    for (const a of info.articulaciones) if (a.bloqueo) caja(a.bloqueo, a.nodo);
    for (const piso of info.pisos) {
      const s: Suelo = { id, lugar, cos, sin, piso };
      const e = [[piso.x0, piso.z0], [piso.x1, piso.z0], [piso.x0, piso.z1], [piso.x1, piso.z1]]
        .map(([x, z]) => localAMundo(lugar, x, 0, z));
      const xs = e.map((q) => q.x), zs = e.map((q) => q.z);
      this.repartir(this.suelos, s, Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs));
    }
  }

  /**
   * La hoja de una puerta abierta tambien estorba. Solo la usa el jugador: el servidor y los monstruos no.
   * Toma la caja de la puerta cerrada y la gira "grados" alrededor de su bisagra.
   */
  agregarHoja(id: string, nodo: string, bisagra: { x: number; z: number }, grados: number): void {
    const s = this.porId.get(id)?.find((q) => q.puerta === nodo);
    if (!s) return;
    const g = (grados * Math.PI) / 180, c = Math.cos(g), n = Math.sin(g), dx = s.cx - bisagra.x, dz = s.cz - bisagra.z;
    this.guardar({ ...s, puerta: `${nodo}:abierta`, activo: !s.activo, cx: bisagra.x + c * dx + n * dz, cz: bisagra.z - n * dx + c * dz, cos: s.cos * c - s.sin * n, sin: s.sin * c + s.cos * n, opaco: false });
  }

  /** Cierra o abre una puerta para el paso, la vista y la camara. */
  cerrarPuerta(id: string, nodo: string, cerrada: boolean): void {
    for (const s of this.porId.get(id) ?? []) if (s.puerta === nodo) s.activo = cerrada; else if (s.puerta === `${nodo}:abierta`) s.activo = !cerrada;
  }

  /** Activa o desactiva todas las colisiones fijas de un objeto (barrera de raices, corazon quemado). */
  activar(id: string, activo: boolean): void {
    for (const s of this.porId.get(id) ?? []) if (s.puerta === null) s.activo = activo;
  }

  private pisoDeModelo(x: number, z: number, pies: number): number {
    const lista = this.suelos.get(this.clave(Math.floor(x / this.celda), Math.floor(z / this.celda)));
    let y = -Infinity;
    if (!lista) return y;
    for (const { lugar, cos, sin, piso: f } of lista) {
      const dx = x - lugar.x, dz = z - lugar.z;
      const lx = cos * dx - sin * dz, lz = sin * dx + cos * dz;
      if (lx < f.x0 || lx > f.x1 || lz < f.z0 || lz > f.z1) continue;
      const h = lugar.y + (f.tipo === 'plano' ? f.y
        : f.eje === 'z' ? f.yEnZ0 + ((f.yEnZ1 - f.yEnZ0) * (lz - f.z0)) / (f.z1 - f.z0)
          : f.yEnX0 + ((f.yEnX1 - f.yEnX0) * (lx - f.x0)) / (f.x1 - f.x0));
      if (h > y && h <= pies + ESCALON) y = h;
    }
    return y;
  }

  /** Altura del piso que le corresponde a un actor cuyos pies estan en "pies". */
  pisoEn(x: number, z: number, pies: number): number {
    return Math.max(this.pisoDeModelo(x, z, pies), this.terreno(x, z));
  }

  private cerca(x: number, z: number, r: number, ver: (s: Solido) => boolean | void): boolean {
    const c = this.celda, m = ++this.marca;
    for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++)
      for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++)
        for (const s of this.solidos.get(this.clave(i, j)) ?? []) {
          if (!s.activo || this.vistos.get(s) === m) continue;
          this.vistos.set(s, m);
          if (ver(s)) return true;
        }
    return false;
  }

  /** Vector para sacar un circulo de un solido, o null si no se tocan. */
  private salida(s: Solido, x: number, z: number, r: number): [number, number] | null {
    const dx = x - s.cx, dz = z - s.cz;
    if (s.circulo) {
      const d = Math.hypot(dx, dz), f = s.hx + r - d;
      if (f <= 0) return null;
      return d > 1e-6 ? [(dx / d) * f, (dz / d) * f] : [f, 0];
    }
    const lx = s.cos * dx - s.sin * dz, lz = s.sin * dx + s.cos * dz;
    const px = Math.max(-s.hx, Math.min(s.hx, lx)), pz = Math.max(-s.hz, Math.min(s.hz, lz));
    let ex = lx - px, ez = lz - pz;
    const d = Math.hypot(ex, ez);
    if (d >= r) return null;
    if (d > 1e-6) { ex *= (r - d) / d; ez *= (r - d) / d; } else {
      const ax = s.hx - Math.abs(lx), az = s.hz - Math.abs(lz);
      if (ax < az) { ex = (lx < 0 ? -1 : 1) * (ax + r); ez = 0; } else { ex = 0; ez = (lz < 0 ? -1 : 1) * (az + r); }
    }
    return [s.cos * ex + s.sin * ez, -s.sin * ex + s.cos * ez];
  }

  private frena(s: Solido, pies: number, alto: number): boolean {
    return s.y0 < pies + alto && s.y1 > pies + LIBRE;
  }

  /** true si un actor con ese radio y alto cabe ahi sin tocar nada. */
  cabe(x: number, z: number, pies: number, radio: number, alto: number): boolean {
    return !this.cerca(x, z, radio, (s) => this.frena(s, pies, alto) && this.salida(s, x, z, radio - 0.01) !== null);
  }

  /** Usar antes de pasar a una postura mas alta: evita pararse debajo de una mesa o de una cama. */
  puedeCambiarA(postura: Postura, x: number, z: number, pies: number, radio: number): boolean {
    return this.cabe(x, z, pies, radio, POSTURAS[postura].alto);
  }

  /**
   * Mueve un actor deslizandolo contra las paredes. Devuelve su nueva posicion; y es la altura
   * del piso alli. Si y queda muy por debajo de los pies, el motor debe hacerlo caer con gravedad.
   */
  mover(x: number, z: number, pies: number, dx: number, dz: number, radio: number, alto: number): Posicion {
    const pasos = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.12));
    const px = dx / pasos, pz = dz / pasos;
    let cx = x, cz = z, cy = pies;
    for (let n = 0; n < pasos; n++) {
      const a = this.paso(cx, cz, cy, px, pz, radio, alto)
        ?? this.paso(cx, cz, cy, px, 0, radio, alto)
        ?? this.paso(cx, cz, cy, 0, pz, radio, alto);
      if (!a) break;
      cx = a.x; cz = a.z; cy = a.y;
    }
    return { x: cx, z: cz, y: cy };
  }

  private paso(x: number, z: number, pies: number, dx: number, dz: number, radio: number, alto: number): Posicion | null {
    if (dx === 0 && dz === 0) return null;
    let nx = x + dx, nz = z + dz;
    for (let k = 0; k < 4; k++) {
      let toco = false;
      this.cerca(nx, nz, radio, (s) => {
        if (!this.frena(s, pies, alto)) return;
        const e = this.salida(s, nx, nz, radio);
        if (e) { nx += e[0]; nz += e[1]; toco = true; }
      });
      if (!toco) break;
    }
    const modelo = this.pisoDeModelo(nx, nz, pies), suelo = this.terreno(nx, nz);
    if (modelo < suelo && this.prohibido(nx, nz)) return null;
    const y = Math.max(modelo, suelo);
    if (y > pies + ESCALON) return null;
    if (!this.cabe(nx, nz, Math.max(y, pies - ESCALON), radio, alto)) return null;
    return { x: nx, z: nz, y };
  }

  /**
   * Distancia libre desde un punto en una direccion (vector unitario), hasta "max".
   * Para la camara: usar grosor 0.2 y dejarla un poco antes del choque.
   */
  rayo(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, grosor = 0): number {
    const c = this.celda, m = ++this.marca;
    let mejor = max;
    const revisar = (i: number, j: number): void => {
      for (const s of this.solidos.get(this.clave(i, j)) ?? []) {
        if (!s.activo || !s.opaco || this.vistos.get(s) === m) continue;
        this.vistos.set(s, m);
        const t = this.corte(s, ox, oy, oz, dx, dy, dz, mejor, grosor);
        if (t < mejor) mejor = t;
      }
    };
    const n = Math.ceil(max / (c / 2));
    for (let k = 0; k <= n; k++) {
      const t = (max * k) / n;
      if (t > mejor + c) break;
      const i = Math.floor((ox + dx * t) / c), j = Math.floor((oz + dz * t) / c);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) revisar(i + a, j + b);
    }
    return mejor;
  }

  private corte(s: Solido, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, g: number): number {
    const rx = ox - s.cx, rz = oz - s.cz;
    let t0 = 0, t1 = max;
    const franja = (o: number, d: number, lo: number, hi: number): boolean => {
      if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
      let a = (lo - o) / d, b = (hi - o) / d;
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      return t0 <= t1;
    };
    if (!franja(oy, dy, s.y0 - g, s.y1 + g)) return Infinity;
    if (s.circulo) {
      const r = s.hx + g, A = dx * dx + dz * dz, B = rx * dx + rz * dz, C = rx * rx + rz * rz - r * r;
      if (A < 1e-9) return C <= 0 ? t0 : Infinity;
      const D = B * B - A * C;
      if (D < 0) return Infinity;
      const q = Math.sqrt(D);
      t0 = Math.max(t0, (-B - q) / A); t1 = Math.min(t1, (-B + q) / A);
      return t0 <= t1 ? t0 : Infinity;
    }
    const lx = s.cos * rx - s.sin * rz, lz = s.sin * rx + s.cos * rz;
    const ex = s.cos * dx - s.sin * dz, ez = s.sin * dx + s.cos * dz;
    return franja(lx, ex, -s.hx - g, s.hx + g) && franja(lz, ez, -s.hz - g, s.hz + g) ? t0 : Infinity;
  }

  /** true si nada tapa la linea entre dos puntos. Para la vision de los enemigos y la linterna. */
  seVe(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const d = Math.hypot(bx - ax, by - ay, bz - az);
    if (d < 1e-6) return true;
    return this.rayo(ax, ay, az, (bx - ax) / d, (by - ay) / d, (bz - az) / d, d) >= d - 1e-6;
  }

  /**
   * Ruta para enemigos y aliado: lista de puntos hasta el destino, o null si no hay camino corto.
   * Es costosa: maximo una por actor cada 0,5 s y nunca todas en el mismo cuadro.
   */
  buscarRuta(ax: number, az: number, pies: number, bx: number, bz: number, radio: number, alto = 1.4, limite = 3500): { x: number; z: number }[] | null {
    const S = 0.6;
    type N = { i: number; j: number; y: number; g: number; f: number; de: N | null };
    const meta = [Math.round((bx - ax) / S), Math.round((bz - az) / S)];
    const h = (i: number, j: number): number => Math.hypot(i - meta[0], j - meta[1]);
    const abiertos: N[] = [{ i: 0, j: 0, y: pies, g: 0, f: h(0, 0), de: null }];
    const mejores = new Map<string, number>([['0,0', 0]]);
    const subir = (n: N): void => {
      let k = abiertos.push(n) - 1;
      while (k > 0) { const p = (k - 1) >> 1; if (abiertos[p].f <= n.f) break; abiertos[k] = abiertos[p]; k = p; }
      abiertos[k] = n;
    };
    const sacar = (): N => {
      const top = abiertos[0], n = abiertos.pop() as N;
      if (abiertos.length) {
        let k = 0;
        for (;;) {
          let c = 2 * k + 1;
          if (c >= abiertos.length) break;
          if (c + 1 < abiertos.length && abiertos[c + 1].f < abiertos[c].f) c++;
          if (abiertos[c].f >= n.f) break;
          abiertos[k] = abiertos[c]; k = c;
        }
        abiertos[k] = n;
      }
      return top;
    };
    for (let vueltas = 0; abiertos.length && vueltas < limite; vueltas++) {
      const n = sacar();
      if (h(n.i, n.j) <= 1.5) {
        const ruta: { x: number; z: number }[] = [];
        for (let q: N | null = n; q && q.de; q = q.de) ruta.push({ x: ax + q.i * S, z: az + q.j * S });
        return ruta.reverse();
      }
      if (n.g > (mejores.get(n.i + ',' + n.j) ?? Infinity)) continue;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        if (!a && !b) continue;
        const i = n.i + a, j = n.j + b, g = n.g + Math.hypot(a, b), k = i + ',' + j;
        if (g >= (mejores.get(k) ?? Infinity)) continue;
        const x = ax + i * S, z = az + j * S;
        const modelo = this.pisoDeModelo(x, z, n.y), suelo = this.terreno(x, z), y = Math.max(modelo, suelo);
        if (Math.abs(y - n.y) > ESCALON + 0.1 || (modelo < suelo && this.prohibido(x, z))) continue;
        if (!this.cabe(x, z, y, radio, alto) || !this.cabe(x - (a * S) / 2, z - (b * S) / 2, y, radio, alto)) continue;
        mejores.set(k, g);
        subir({ i, j, y, g, f: g + h(i, j), de: n });
      }
    }
    return null;
  }
}
