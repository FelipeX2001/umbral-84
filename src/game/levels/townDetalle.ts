import * as THREE from 'three';
import { VIENTO } from '../assets/forest3d/naturaleza';
import { PROP_INFO } from '../assets/town3d/propInfo';
import { OBJETOS_PUEBLO, type PiezaPueblo } from '../assets/town3d/townLayout';

/**
 * Textura, mugre, ventanas con vela y matas de pasto para Valdeluna.
 * Los modelos vienen pintados por vertice y sin UV: la textura se proyecta por la cara dominante, en metros,
 * y se escoge segun el color y la pieza. Todas las piezas comparten dos texturas y un solo programa.
 */
const LADO = 512;

// ---------- texturas generadas, repetibles ----------
const lim = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));
const suave = (a: number, b: number, v: number): number => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
function azar(x: number, y: number, s: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** ruido de valor que se repite cada "px" por "py" celdas */
function ruido(u: number, v: number, px: number, py: number, s: number): number {
  const x = u * px, y = v * py, i = Math.floor(x), j = Math.floor(y);
  const fx = x - i, fy = y - j, a = fx * fx * (3 - 2 * fx), b = fy * fy * (3 - 2 * fy);
  const i0 = ((i % px) + px) % px, j0 = ((j % py) + py) % py, i1 = (i0 + 1) % px, j1 = (j0 + 1) % py;
  const p = azar(i0, j0, s), q = azar(i1, j0, s), r = azar(i0, j1, s), t = azar(i1, j1, s);
  return p + (q - p) * a + (r - p) * b + (p - q - r + t) * a * b;
}
const fbm = (u: number, v: number, p: number, s: number, oct = 4): number => { let r = 0, k = 0.5, f = p; for (let o = 0; o < oct; o++) { r += ruido(u, v, f, f, s + o) * k; k /= 2; f *= 2; } return r / (1 - Math.pow(0.5, oct)); };

/** R pañete, G ladrillo (junta en 0), B tablas con veta, A asfalto */
export function pixelesDetalle(): Uint8Array {
  const d = new Uint8Array(LADO * LADO * 4);
  for (let y = 0; y < LADO; y++) for (let x = 0; x < LADO; x++) {
    const u = x / LADO, v = y / LADO, k = (y * LADO + x) * 4;
    const grano = azar(x, y, 7), n1 = fbm(u, v, 8, 11);
    d[k] = lim(0.5 + (n1 - 0.5) * 0.75 + (ruido(u, v, 128, 128, 5) - 0.5) * 0.28 + (grano - 0.5) * 0.14);
    const fila = Math.floor(v * 24), corr = fila % 2 ? 0.5 : 0, bx = u * 8 + corr, col = ((Math.floor(bx) % 8) + 8) % 8;
    const borde = Math.min(Math.min(bx - Math.floor(bx), 1 - (bx - Math.floor(bx))) * 0.25, Math.min(v * 24 - fila, 1 - (v * 24 - fila)) * 0.083) + (ruido(u, v, 96, 96, 21) - 0.5) * 0.006;
    d[k + 1] = lim(suave(0.003, 0.011, borde) * (0.52 + (azar(col, fila, 31) - 0.5) * 0.5 + (ruido(u, v, 64, 64, 33) - 0.5) * 0.3 + (grano - 0.5) * 0.12));
    const t = v * 10, tabla = Math.floor(t), ft = t - tabla, largo = Math.floor(u * 2 + azar(tabla, 1, 41)) + tabla * 7;
    const junta = suave(0, 0.07, ft) * (Math.abs(((u * 2 + azar(tabla, 1, 41)) % 1) - 0.5) > 0.497 ? 0.4 : 1);
    d[k + 2] = lim(junta * (0.55 + (azar(largo, tabla, 43) - 0.5) * 0.26 + (ruido(u, v, 14, 220, 45) - 0.5) * 0.36 - ft * 0.12 + (grano - 0.5) * 0.06));
    d[k + 3] = lim(0.5 + (grano - 0.5) * 0.4 + (ruido(u, v, 160, 160, 51) - 0.5) * 0.5 + (fbm(u, v, 6, 53) - 0.5) * 0.35);
  }
  return d;
}
/** R manchas, G escurridos verticales, B grietas (0 en la grieta), A desgaste fino */
export function pixelesMugre(): Uint8Array {
  const d = new Uint8Array(LADO * LADO * 4), pts: [number, number][] = [];
  for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) pts.push([(i + 0.15 + azar(i, j, 61) * 0.7) / 5, (j + 0.15 + azar(i, j, 62) * 0.7) / 5]);
  for (let y = 0; y < LADO; y++) for (let x = 0; x < LADO; x++) {
    const u = x / LADO, v = y / LADO, k = (y * LADO + x) * 4;
    d[k] = lim(suave(0.28, 0.74, fbm(u, v, 4, 71, 5)));
    const an = ruido(u, 0, 70, 1, 81) * 0.6 + ruido(u, 0, 23, 1, 82) * 0.4;
    d[k + 1] = lim(suave(0.45, 0.85, an * 0.75 + ruido(u, v, 40, 5, 83) * 0.45));
    const w = 0.05, wu = u + (fbm(u, v, 8, 91, 3) - 0.5) * w, wv = v + (fbm(u, v, 8, 95, 3) - 0.5) * w;
    let a = 9, b = 9;
    for (const [px, py] of pts) { let dx = Math.abs(wu - px), dy = Math.abs(wv - py); if (dx > 0.5) dx = Math.abs(1 - dx); if (dy > 0.5) dy = Math.abs(1 - dy); const q = Math.hypot(dx, dy); if (q < a) { b = a; a = q; } else if (q < b) b = q; }
    d[k + 2] = lim(Math.max(suave(0.0005, 0.004, b - a), suave(0.42, 0.56, fbm(u, v, 5, 99, 3))));
    d[k + 3] = lim(fbm(u, v, 24, 101, 3));
  }
  return d;
}
function textura(px: Uint8Array, aniso: number): THREE.DataTexture {
  const t = new THREE.DataTexture(px, LADO, LADO, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

// ---------- que lleva cada pieza ----------
const VEHICULO = new Set(['sedan', 'taxi', 'van', 'bus', 'ambulancia', 'camion', 'tractor', 'bicicleta', 'casa_rodante', 'barril_fuego', 'caneca', 'buzon', 'contenedor', 'hidrante', 'poste', 'semaforo', 'torre_radio', 'tanque', 'generador', 'planta', 'cabina', 'camioneta', 'bidon', 'chatarra', 'reflector']);
/** 1 tablas acostadas, 2 paradas (aunque la pared sea roja, como en el granero) */
const tablasDe = (p: string): number => /^(granero|refugio_base|torre_vigia|cerca)$/.test(p) ? 2 : /^(casa|casa_angosta|casa_baja|panaderia|barberia|quiosco|motel|ferreteria)$/.test(p) ? 1 : 0;
/** Donde puede haber alguien con una vela: no en las tiendas a las que se entra a buscar fusibles */
export const conVelas = (p: string): boolean => /^(casa|casa_angosta|casa_baja|biblioteca|cine)$/.test(p);
/** El rojo exacto del ladrillo de cada pieza. Lo demas que sea rojo (carros, puertas, bancas, sofas) no es ladrillo. */
const LADRILLO: Record<string, readonly [number, number, number]> = {
  muro_ladrillo: [0.4, 0.12, 0.07], tienda: [0.55, 0.26, 0.15], colegio: [0.49, 0.14, 0.08], estacion_bomberos: [0.46, 0.06, 0.04],
  panaderia: [0.49, 0.14, 0.08], casa: [0.39, 0.16, 0.1], casa_baja: [0.49, 0.14, 0.08], casa_angosta: [0.49, 0.14, 0.08],
};
/** 0 objeto, 1 edificio, 2 calle, 3 lata */
function tipoDe(pieza: string): number {
  if (pieza.startsWith('calle_')) return 2;
  if (VEHICULO.has(pieza)) return 3;
  if (pieza === 'muro_ladrillo' || pieza === 'porton') return 1;
  const t = (PROP_INFO as Record<string, { tamano: number[] } | undefined>)[pieza]?.tamano;
  return t && t[0] * t[2] > 24 && t[1] > 2.6 ? 1 : 0;
}

const FRAG_COLOR = /* glsl */ `
  vec3 dN = abs(vDetN);
  bool dArriba = dN.y > dN.x && dN.y > dN.z;
  vec2 dUv = dArriba ? vDetP.xz : (dN.x > dN.z ? vDetP.zy : vDetP.xy);
  vec3 dBase = diffuseColor.rgb;
  float dLum = dot(dBase, vec3(0.3, 0.6, 0.1));
  vec4 dMugre = texture2D(uMugre, dUv * 0.085 + vDetS);
  vec4 dDet = texture2D(uDetalle, dUv * 0.5);
  bool dLadrillo = uLadrillo.r > 0.0 && distance(dBase, uLadrillo) < 0.03;
  bool dVivo = dBase.r > dBase.g * 3.4 && dBase.r > 0.3;
  bool dMadera = dBase.r > dBase.g * 1.25 && dBase.g > dBase.b * 1.25 && dLum < 0.3 && !(dVivo && uTablas < 1.5);
  bool dHoja = dBase.g > dBase.r * 1.35 && dBase.g > dBase.b * 1.35 && dLum < 0.12;
  float dH = 0.0, dMancha = 1.0;
  float dPie = 1.0;
  if (uTipo > 1.5 && uTipo < 2.5) {
    // calle: asfalto, anden y pintura gastada
    float asf = texture2D(uDetalle, dUv * 0.42).a;
    float gri = mix(1.0, texture2D(uMugre, dUv * 0.13 + 0.37).b, 0.8 * smoothstep(0.1, 0.45, dMugre.r));
    if (dLum > 0.42) dBase = mix(vec3(0.05, 0.055, 0.065), dBase * 0.86, smoothstep(0.30, 0.52, dMugre.a * 0.75 + asf * 0.3));
    dBase *= (0.42 + asf * 1.16) * (0.35 + 0.65 * gri) * (0.70 + 0.42 * dMugre.r);
    dH = asf * 0.005 + gri * 0.014;
  } else if (uTipo > 2.5) {
    // lata: polvo abajo y oxido en manchas
    float ox = smoothstep(0.60, 0.92, dMugre.r * 0.65 + dMugre.a * 0.55 + (vDetP.y < 0.7 ? 0.08 : 0.0));
    dBase *= 0.82 + 0.36 * dDet.r;
    dBase = mix(dBase, vec3(0.16, 0.055, 0.02) * (0.5 + dDet.r), ox * 0.72);
    dH = -ox * 0.004;
  } else {
    float muro = uTipo > 0.5 ? 1.0 : 0.0;
    if (muro > 0.5 && !dArriba && dLadrillo && dN.y < 0.35 && uTablas < 1.5) {
      // ladrillo: la junta es clara y hundida
      float l = dDet.g;
      float junta = 1.0 - smoothstep(0.02, 0.22, l);
      dBase = mix(dBase * (0.42 + l * 1.15), vec3(0.17, 0.145, 0.125), junta * 0.75);
      dH = l * 0.02;
    } else if (muro > 0.5 && dN.y > 0.25 && dN.y < 0.97 && vDetP.y > 2.0 && !dVivo) {
      // teja
      vec2 tu = dN.x > dN.z ? vDetP.zx : vDetP.xz;
      float l = texture2D(uDetalle, tu * vec2(0.42, 0.26)).g;
      dBase *= 0.45 + l * 1.05;
      dH = l * 0.03;
    } else if (dMadera || (uTablas > 0.5 && !dArriba && !dHoja && !(dVivo && uTablas < 1.5) && dLum > (uTablas > 1.5 ? 0.02 : 0.09))) {
      vec2 tu = !dArriba && (uTablas > 1.5 || (dMadera && uTablas < 0.5)) ? dUv.yx : dUv;
      float l = texture2D(uDetalle, tu * 0.5).b;
      dBase *= 0.38 + l * 1.18;
      dH = l * 0.016;
    } else {
      dBase *= 0.66 + dDet.r * 0.68;
      dH = dDet.r * 0.0022;
      if (muro > 0.5 && !dArriba) { float g = mix(1.0, texture2D(uMugre, dUv * 0.16 + 0.61).b, 0.65 * smoothstep(0.25, 0.6, dMugre.r)); dBase *= 0.45 + 0.55 * g; dH += g * 0.008; }
    }
    if (muro > 0.5) {
      if (!dArriba) {
        dMancha = 1.0 - 0.42 * dMugre.g * smoothstep(0.15, 0.75, dMugre.r);
        dPie = mix(0.46, 1.0, smoothstep(0.0, 1.0, vDetP.y + (dMugre.a - 0.5) * 0.9));
      }
      dMancha *= 0.74 + 0.36 * dMugre.r;
    } else dMancha = 0.84 + 0.24 * dMugre.r;
  }
  dBase *= dMancha * mix(vec3(0.74, 0.62, 0.46), vec3(1.0), dPie) * mix(0.62, 1.0, dPie);
  diffuseColor.rgb = dBase;
`;
const FRAG_RELIEVE = /* glsl */ `
  #ifdef RELIEVE
  {
    float cerca = 1.0 - smoothstep(9.0, 22.0, length(vViewPosition));
    if (cerca > 0.0) {
      vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
      vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
      float det = dot(sx, r1) * faceDirection;
      vec2 dh = vec2(dFdx(dH), dFdy(dH)) * cerca;
      normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2));
    }
  }
  #endif
`;

export interface UniformesDetalle {
  uDetalle: { value: THREE.Texture };
  uMugre: { value: THREE.Texture };
  /** 0 a 1: con la luz de vuelta hay mas ventanas encendidas */
  uLuz: { value: number };
  uTiempo: { value: number };
}

export class DetallePueblo {
  readonly uniformes: UniformesDetalle;
  private readonly texturas: THREE.Texture[];

  constructor(aniso: number, private readonly relieve: boolean) {
    this.texturas = [textura(pixelesDetalle(), aniso), textura(pixelesMugre(), aniso)];
    this.uniformes = { uDetalle: { value: this.texturas[0] }, uMugre: { value: this.texturas[1] }, uLuz: { value: 0 }, uTiempo: { value: 0 } };
  }

  /** Material "pueblo" de una pieza. */
  aplicar(mat: THREE.Material, pieza: PiezaPueblo | string): void {
    const u = this.uniformes, tipo = { value: tipoDe(pieza) }, tablas = { value: tablasDe(pieza) }, ladrillo = { value: new THREE.Vector3(...(LADRILLO[pieza] ?? [0, 0, 0])) };
    if (this.relieve) mat.defines = { ...(mat.defines ?? {}), RELIEVE: '' };
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uDetalle: u.uDetalle, uMugre: u.uMugre, uTipo: tipo, uTablas: tablas, uLadrillo: ladrillo });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vDetP;\nvarying vec3 vDetN;\nvarying float vDetS;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
  vDetP = position; vDetN = normal; vDetS = 0.0;
  #ifdef USE_INSTANCING
  vDetS = fract(instanceMatrix[3].x * 0.137 + instanceMatrix[3].z * 0.231);
  #endif`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uDetalle;\nuniform sampler2D uMugre;\nuniform float uTipo;\nuniform float uTablas;\nuniform vec3 uLadrillo;\nvarying vec3 vDetP;\nvarying vec3 vDetN;\nvarying float vDetS;')
        .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_COLOR}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FRAG_RELIEVE}`);
    };
    mat.customProgramCacheKey = () => `pueblo_detalle_${this.relieve ? 1 : 0}`;
    mat.needsUpdate = true;
  }

  /** Vidrios de los edificios: unas pocas ventanas con una vela adentro, distintas en cada casa. */
  aplicarVentanas(mat: THREE.Material, geo: THREE.BufferGeometry): void {
    marcarPanos(geo);
    const u = this.uniformes;
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uLuz: u.uLuz, uTiempo: u.uTiempo });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aPano;\nuniform float uLuz;\nuniform float uTiempo;\nvarying float vVela;\nvarying float vAlto;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
  float sem = aPano.x;
  #ifdef USE_INSTANCING
  sem += instanceMatrix[3].x * 3.17 + instanceMatrix[3].z * 5.71;
  #endif
  float suerte = fract(sin(sem * 12.9898) * 43758.5453);
  float fase = suerte * 400.0;
  float llama = 0.86 + 0.09 * sin(uTiempo * 5.1 + fase) + 0.05 * sin(uTiempo * 8.3 + fase * 1.7);
  vVela = step(suerte, mix(0.30, 0.55, uLuz)) * llama;
  vAlto = aPano.y;`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vVela;\nvarying float vAlto;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  totalEmissiveRadiance += vec3(1.0, 0.42, 0.11) * vVela * mix(0.62, 0.22, vAlto);
  diffuseColor.a = mix(diffuseColor.a, 0.92, step(0.01, vVela));`);
    };
    mat.customProgramCacheKey = () => 'pueblo_ventanas';
    mat.needsUpdate = true;
  }

  dispose(): void {
    for (const t of this.texturas) t.dispose();
  }
}

/** aPano: x identifica cada vidrio suelto, y va de 0 abajo a 1 arriba dentro de el. */
function marcarPanos(geo: THREE.BufferGeometry): void {
  const p = geo.getAttribute('position'), ix = geo.getIndex(), n = p.count, padre = Array.from({ length: n }, (_, i) => i);
  const raiz = (i: number): number => { while (padre[i] !== i) { padre[i] = padre[padre[i]]; i = padre[i]; } return i; };
  const visto = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(p.getX(i) * 50)},${Math.round(p.getY(i) * 50)},${Math.round(p.getZ(i) * 50)}`, o = visto.get(k);
    if (o === undefined) visto.set(k, i); else padre[raiz(i)] = raiz(o);
  }
  const t = ix ? ix.count : n;
  for (let i = 0; i < t; i += 3) { const a = ix ? ix.getX(i) : i, b = ix ? ix.getX(i + 1) : i + 1, c = ix ? ix.getX(i + 2) : i + 2; padre[raiz(b)] = raiz(a); padre[raiz(c)] = raiz(a); }
  const caja = new Map<number, [number, number]>();
  for (let i = 0; i < n; i++) { const r = raiz(i), y = p.getY(i), c = caja.get(r); if (c) { c[0] = Math.min(c[0], y); c[1] = Math.max(c[1], y); } else caja.set(r, [y, y]); }
  const a = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { const r = raiz(i), [y0, y1] = caja.get(r)!; a[i * 2] = (r % 997) * 0.731; a[i * 2 + 1] = (p.getY(i) - y0) / Math.max(0.01, y1 - y0); }
  geo.setAttribute('aPano', new THREE.BufferAttribute(a, 2));
}

// ---------- matas de pasto y basura cerca del jugador ----------
const PASO = 1, RADIO = 21, CELDA = 0.5, X0 = -110, Z0 = -190, ANCHO = 440, FONDO = 480;
/** 0 pasto libre, 1 calle o anden, 2 tapado por un objeto */
function mascaraSuelo(): Uint8Array {
  const m = new Uint8Array(ANCHO * FONDO);
  const info = PROP_INFO as Record<string, { tamano: number[] } | undefined>;
  const pinta = (o: (typeof OBJETOS_PUEBLO)[number], valor: number, borde: number): void => {
    const t = info[o.prop]?.tamano ?? [9, 3, 9], c = Math.cos(o.yaw), s = Math.sin(o.yaw), hx = t[0] / 2 + borde, hz = t[2] / 2 + borde, r = Math.hypot(hx, hz);
    for (let z = Math.floor((o.z - r - Z0) / CELDA); z <= (o.z + r - Z0) / CELDA; z++) for (let x = Math.floor((o.x - r - X0) / CELDA); x <= (o.x + r - X0) / CELDA; x++) {
      if (x < 0 || z < 0 || x >= ANCHO || z >= FONDO) continue;
      const dx = (x + 0.5) * CELDA + X0 - o.x, dz = (z + 0.5) * CELDA + Z0 - o.z;
      if (Math.abs(dx * c - dz * s) < hx && Math.abs(dx * s + dz * c) < hz) m[z * ANCHO + x] = Math.max(valor, m[z * ANCHO + x]);
    }
  };
  for (const o of OBJETOS_PUEBLO) pinta(o, o.prop.startsWith('calle_') ? 1 : 2, o.prop.startsWith('calle_') ? 0.15 : 0.2);
  return m;
}

function geoMata(): THREE.BufferGeometry {
  const p: number[] = [], c: number[] = [], n: number[] = [];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = 0.03 + (i % 4) * 0.05, h = 0.2 + azar(i, 3, 201) * 0.26, w = 0.018 + azar(i, 4, 201) * 0.012, d = a + 1.57, cae = 0.06 + azar(i, 5, 201) * 0.14;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, dx = Math.cos(d) * w, dz = Math.sin(d) * w, mx = x + Math.cos(a) * cae * 0.4, mz = z + Math.sin(a) * cae * 0.4;
    const v = [[x - dx, 0, z - dz], [x + dx, 0, z + dz], [mx + dx * 0.7, h * 0.6, mz + dz * 0.7], [mx - dx * 0.7, h * 0.6, mz - dz * 0.7], [x + Math.cos(a) * cae, h, z + Math.sin(a) * cae]];
    const seca = azar(i, 6, 201) > 0.62;
    for (const k of [0, 1, 2, 0, 2, 3, 3, 2, 4]) { p.push(...v[k]); const t = v[k][1] / 0.46; c.push(...(seca ? [0.08 + t * 0.2, 0.075 + t * 0.15, 0.03 + t * 0.05] : [0.03 + t * 0.08, 0.06 + t * 0.17, 0.02 + t * 0.04])); n.push(0, 1, 0); }
  }
  return armar(p, c, n);
}
function armar(p: number[], c: number[], n: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(c), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n), 3));
  return g;
}
/** una hoja de periodico arrugada, una lata y una botella acostadas: cada mancha de basura es un grupito */
function geoBasura(): THREE.BufferGeometry {
  const p: number[] = [], c: number[] = [], n: number[] = [];
  const cara = (v: number[][], col: number[], nn: number[]): void => { for (const k of [0, 1, 2, 0, 2, 3]) { p.push(...v[k]); c.push(...col); n.push(...nn); } };
  const papel = (x: number, z: number, a: number, w: number, h: number, g: number): void => {
    const ca = Math.cos(a), sa = Math.sin(a), q = (u: number, v: number, y: number): number[] => [x + u * ca - v * sa, y, z + u * sa + v * ca];
    cara([q(-w, -h, 0.015), q(-w, 0, 0.05), q(w, 0, 0.03), q(w, -h, 0.012)], [g, g * 0.95, g * 0.8], [0, 1, 0]);
    cara([q(-w, 0, 0.05), q(-w, h, 0.02), q(w, h, 0.012), q(w, 0, 0.03)], [g * 0.82, g * 0.78, g * 0.66], [0, 1, 0]);
  };
  const tubo = (x: number, z: number, a: number, r: number, l: number, col: number[]): void => {
    for (let i = 0; i < 6; i++) {
      const b = (i / 6) * 6.283, d = ((i + 1) / 6) * 6.283, q = (t: number, k: number): number[] => { const u = t * l, v = Math.cos(k) * r; return [x + u * Math.cos(a) - v * Math.sin(a), r + Math.sin(k) * r, z + u * Math.sin(a) + v * Math.cos(a)]; };
      cara([q(-0.5, b), q(-0.5, d), q(0.5, d), q(0.5, b)], col, [-Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)]);
    }
  };
  papel(0, 0, 0.3, 0.16, 0.21, 0.5); papel(0.38, 0.2, 1.4, 0.1, 0.14, 0.36); papel(-0.3, 0.32, 2.2, 0.07, 0.09, 0.42);
  tubo(-0.32, -0.12, 0.8, 0.033, 0.12, [0.32, 0.05, 0.04]); tubo(0.2, -0.3, 2.1, 0.035, 0.24, [0.05, 0.13, 0.06]);
  return armar(p, c, n);
}

export class MatasPueblo {
  readonly grupo = new THREE.Group();
  private readonly mascara = mascaraSuelo();
  private readonly mata: THREE.InstancedMesh;
  private readonly basura: THREE.InstancedMesh;
  private readonly foco = { value: new THREE.Vector3(1e6, 0, 0) };
  private readonly m = new THREE.Matrix4();
  private ux = 1e9;
  private uz = 1e9;

  constructor(private readonly maximo: number) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uFoco: this.foco, uT: VIENTO.tiempo, uF: VIENTO.fuerza });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uFoco;\nuniform float uT;\nuniform float uF;').replace('#include <begin_vertex>', `#include <begin_vertex>
  vec2 dc = instanceMatrix[3].xz;
  float dj = distance(dc, uFoco.xz);
  transformed *= 1.0 - smoothstep(${(RADIO * 0.62).toFixed(1)}, ${(RADIO - 1).toFixed(1)}, dj);
  transformed.x += sin(uT * 1.7 + dc.x * 0.6 + dc.y * 0.4) * 0.16 * uF * transformed.y;
  transformed.xz += normalize(dc - uFoco.xz + 0.001) * (1.0 - smoothstep(0.2, 0.75, dj)) * transformed.y * 0.8;`);
      // Las dos caras de cada hoja reciben la misma luz que el suelo
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal);');
    };
    mat.customProgramCacheKey = () => 'pueblo_matas';
    this.mata = new THREE.InstancedMesh(geoMata(), mat, maximo);
    this.basura = new THREE.InstancedMesh(geoBasura(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), 90);
    for (const q of [this.mata, this.basura]) { q.frustumCulled = false; q.castShadow = false; q.receiveShadow = true; q.count = 0; this.grupo.add(q); }
  }

  private suelo(x: number, z: number): number {
    const i = Math.floor((x - X0) / CELDA), j = Math.floor((z - Z0) / CELDA);
    return i < 0 || j < 0 || i >= ANCHO || j >= FONDO ? 2 : this.mascara[j * ANCHO + i];
  }

  /** Barato: solo vuelve a repartir cuando el jugador avanza unos metros. */
  actualizar(x: number, z: number): void {
    this.foco.value.set(x, 0, z);
    if (Math.hypot(x - this.ux, z - this.uz) < 1.5) return;
    this.ux = x; this.uz = z;
    let k = 0, b = 0;
    const ci = Math.round(x / PASO), cj = Math.round(z / PASO), r = Math.ceil(RADIO / PASO);
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      const px = (i + azar(i, j, 301) * 0.9) * PASO, pz = (j + azar(i, j, 302) * 0.9) * PASO;
      if (Math.hypot(px - x, pz - z) > RADIO) continue;
      const s = this.suelo(px, pz), q = azar(i, j, 303), grupo = ruido(px / 100 + 5, pz / 100 + 5, 22, 22, 305);
      if (s === 0 && q < 0.3 + grupo * 0.7 && k < this.maximo) {
        const e = 0.5 + azar(i, j, 304) * 0.6 + grupo * 0.3, g = azar(i, j, 306) * 6.283;
        this.m.makeRotationY(g).scale(_e.set(e, e * (0.8 + azar(i, j, 307) * 0.5), e)).setPosition(px, -0.03, pz);
        this.mata.setMatrixAt(k++, this.m);
      }
      if (s < 2 && azar(i, j, 308) < 0.028 && b < 90) {
        this.m.makeRotationY(azar(i, j, 309) * 6.283).setPosition(px, s === 1 ? 0.02 : -0.02, pz);
        this.basura.setMatrixAt(b++, this.m);
      }
    }
    this.mata.count = k; this.basura.count = b;
    this.mata.instanceMatrix.needsUpdate = true; this.basura.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const q of [this.mata, this.basura]) { q.geometry.dispose(); (q.material as THREE.Material).dispose(); q.dispose(); }
  }
}
const _e = new THREE.Vector3();
