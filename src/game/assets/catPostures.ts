// Posturas bajas de los gatos de Umbral 84: agachado en cuatro patas y acostado.
// Funcion pura, sin three.js. Medida con los modelos reales: agachado <= 0,80 m y
// acostado <= 0,66 m con escala 1,3, sin aplastar ni estirar nada.
//
// Unidades del modelo (antes de la escala 1,3). Los angulos estan en radianes y son
// valores ABSOLUTOS para node.position y node.rotation (orden XYZ), no diferencias.

export interface EntradaPostura {
  /** 0..1 cada uno. De pie = 0 y 0. En una transicion agachado -> acostado suman 1. */
  crouchWeight: number;
  proneWeight: number;
  /** fase de la caminata, en radianes */
  fase: number;
  /** 0..1 cuanto se mueve */
  mover: number;
  /** 1 adelante, -1 atras */
  sentido: number;
  /** segundos, para respirar y mover la cola */
  tiempo: number;
  /** hacia donde apunta la linterna respecto al cuerpo, -1.22..1.22 */
  giroLinterna: number;
  /** inclinacion de la mirada: positivo mira hacia abajo */
  inclinacion: number;
  /**
   * true si sostiene la linterna encendida al frente. Con la linterna apagada camina en cuatro
   * patas: hay que ocultar el nodo flashlight mientras crouchWeight + proneWeight > 0.4,
   * o atravesaria el piso.
   */
  linterna: boolean;
}

export interface Hueso { x: number; y: number; z: number; rx: number; ry: number; rz: number }
export interface PoseGato {
  body: Hueso; head: Hueso; tail: Hueso;
  leftArm: Hueso; rightArm: Hueso; leftLeg: Hueso; rightLeg: Hueso;
}

const mezcla = (a: number, b: number, t: number): number => a + (b - a) * t;
const limitar = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/** Pasa un punto del espacio del gato al espacio del cuerpo inclinado. */
function enCuerpo(cuerpo: Hueso, x: number, y: number, z: number): { x: number; y: number; z: number } {
  const c = Math.cos(cuerpo.rx), s = Math.sin(cuerpo.rx), dy = y - cuerpo.y, dz = z - cuerpo.z;
  return { x, y: dy * c + dz * s, z: -dy * s + dz * c };
}

function agachado(e: EntradaPostura): PoseGato {
  const m = e.mover * e.sentido, f = e.fase;
  const body: Hueso = {
    x: 0, y: 0.238 + 0.006 * Math.sin(e.tiempo * 2.1) * (1 - e.mover) + 0.008 * Math.sin(f * 2) * e.mover, z: -0.1,
    rx: 1.38, ry: 0, rz: 0.05 * Math.sin(f) * e.mover,
  };
  // Paso de gato: se mueven juntas las patas en diagonal.
  const pata = (lado: number, fase: number): Hueso => {
    const a = -0.42 - 0.42 * Math.sin(fase) * m, alza = 0.045 * Math.max(0, Math.cos(fase)) * e.mover;
    return { x: 0.115 * lado, y: 0.27 * Math.cos(a) + alza, z: -0.13, rx: a, ry: 0, rz: 0.1 * lado };
  };
  const brazo = (lado: number, fase: number): Hueso => {
    const a = -0.12 - 0.5 * Math.sin(fase) * m, alza = 0.045 * Math.max(0, Math.cos(fase)) * e.mover;
    const p = enCuerpo(body, 0.13 * lado, 0.285 * Math.cos(a) + alza, 0.14);
    return { ...p, rx: a - body.rx, ry: 0, rz: 0.06 * lado };
  };
  const cabeza = enCuerpo(body, 0, 0.112 + 0.006 * Math.sin(f * 2) * e.mover, 0.27);
  const giro = limitar(e.giroLinterna, -1.22, 1.22);
  const rightArm = brazo(1, f + Math.PI);
  if (e.linterna) {
    const p = enCuerpo(body, 0.17, 0.17, 0.16);
    Object.assign(rightArm, p, { rx: -1.52 - body.rx + limitar(e.inclinacion, -0.5, 0.3) * 0.6, rz: giro });
  }
  return {
    body,
    head: { ...cabeza, rx: -body.rx + limitar(e.inclinacion, -0.35, 0.3) * 0.35, ry: giro * 0.8, rz: 0 },
    tail: { x: 0, y: 0.03, z: -0.1, rx: -2.35 + 0.05 * Math.sin(e.tiempo * 1.5), ry: 0, rz: 0.22 * Math.sin(e.tiempo * 2.2) },
    leftArm: brazo(-1, f), rightArm,
    leftLeg: pata(-1, f + Math.PI), rightLeg: pata(1, f),
  };
}

function acostado(e: EntradaPostura): PoseGato {
  const m = e.mover * e.sentido, f = e.fase, sf = Math.sin(f);
  const body: Hueso = { x: 0, y: 0.182 + 0.004 * Math.sin(e.tiempo * 1.8) * (1 - e.mover), z: -0.14, rx: 1.55, ry: 0, rz: 0.09 * sf * e.mover };
  const pata = (lado: number, s: number): Hueso => (
    { x: 0.13 * lado, y: 0.225, z: -0.15, rx: 1.2 - 0.14 * s * m, ry: 0, rz: -0.32 * lado }
  );
  const brazo = (lado: number, s: number): Hueso => {
    const p = enCuerpo(body, 0.16 * lado, 0.085, 0.14 + 0.07 * s * m);
    return { ...p, rx: -1.5 - body.rx, ry: 0, rz: 0.3 * lado };
  };
  const giro = limitar(e.giroLinterna, -1.22, 1.22), rightArm = brazo(1, -sf);
  if (e.linterna) {
    const p = enCuerpo(body, 0.2, 0.085, 0.14);
    Object.assign(rightArm, p, { rx: -1.5 - body.rx + limitar(e.inclinacion, -0.5, 0) * 0.5, rz: giro });
  }
  return {
    body,
    head: { ...enCuerpo(body, 0, 0.014, 0.25), rx: -body.rx + limitar(e.inclinacion, -0.3, 0) * 0.3, ry: giro * 0.6, rz: 0 },
    tail: { x: 0, y: 0.03, z: -0.06, rx: -3.0, ry: 0, rz: 0.16 * Math.sin(e.tiempo * 1.2) },
    leftArm: brazo(-1, sf), rightArm,
    leftLeg: pata(-1, sf), rightLeg: pata(1, -sf),
  };
}

const HUESOS = ['body', 'head', 'tail', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'] as const;

/**
 * Combina la pose de pie (la que ya calcula animateCatRig) con las posturas bajas.
 * El resultado son las posiciones y rotaciones que debe tener cada nodo.
 */
export function mezclarPosturas(dePie: PoseGato, e: EntradaPostura): PoseGato {
  const c = limitar(e.crouchWeight, 0, 1), p = limitar(e.proneWeight, 0, 1), bajo = Math.min(1, c + p);
  if (bajo <= 0) return dePie;
  const A = agachado(e), B = acostado(e), t = p / Math.max(1e-6, c + p);
  const r = {} as PoseGato;
  for (const h of HUESOS) {
    const o = {} as Hueso;
    for (const k of ['x', 'y', 'z', 'rx', 'ry', 'rz'] as const) o[k] = mezcla(dePie[h][k], mezcla(A[h][k], B[h][k], t), bajo);
    r[h] = o;
  }
  return r;
}
