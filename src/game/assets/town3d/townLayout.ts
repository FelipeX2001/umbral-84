// Umbral 84: mapa del pueblo de Valdeluna. 1 unidad = 1 m, Y arriba, yaw en radianes. Norte = -Z.
// Sin three.js: lo usan el servidor y el cliente. Probado aparte con Node.
// Se llega por el sur (LLEGADA) y se sale por el porton del norte (SALIDA), camino al laboratorio.
import type { ArmaSuelta } from '../../../shared/armas';
import { WorldCollision, localAMundo } from '../forest3d/worldCollision';
import type { InfoColision, Lugar } from '../forest3d/worldCollision';
import { FUENTE_INFO } from '../world3d/fuente_leones';
import { PROP_INFO } from './propInfo';
import type { PropName } from './props';

export type PiezaPueblo = PropName | 'fuente_leones';
export interface ObjetoPueblo extends Lugar { id: string; prop: PiezaPueblo }
export const infoDe = (p: PiezaPueblo): InfoColision & { puntos: Record<string, number[]>; tamano: number[] } => (p === 'fuente_leones' ? FUENTE_INFO : PROP_INFO[p]);

/** Lo caminable. Afuera solo hay arboles y niebla. */
export const LIMITES = { x0: -84, x1: 84, z0: -164, z1: 38 } as const;
export const LLEGADA = { x: 0, y: 0, z: 31, yaw: Math.PI } as const;
/** Aqui se juntan para irse al laboratorio, despues de abrir el porton. */
export const SALIDA = { x: 0, y: 0, z: -157, radio: 5 } as const;

const G = Math.PI / 180;
export const OBJETOS_PUEBLO: ObjetoPueblo[] = [];
const cuenta = new Map<string, number>();
const p = (prop: PiezaPueblo, x: number, z: number, grados = 0, id?: string, y = 0): void => {
  const n = (cuenta.get(prop) ?? 0) + 1;
  cuenta.set(prop, n);
  OBJETOS_PUEBLO.push({ id: id ?? `${prop}_${n}`, prop, x, y, z, yaw: grados * G });
};

// ---------- calles: cuadros de 12 m. Avenidas en x = -60, 0, 60 y calles en z = 0, -60, -120
for (const x of [-60, 0, 60]) for (let z = 36; z >= -156; z -= 12) {
  const cruce = z === 0 || z === -60 || z === -120;
  if (x !== 0 && (z > 0 || z < -120)) continue;
  if (!cruce) { p(x === 0 && z === -96 ? 'calle_rota' : 'calle_recta', x, z); continue; }
  if (x === 0) { p('calle_cruce', x, z); continue; }
  // calle_t une en z = -6, z = 6 y x = 6; calle_curva une en z = 6 y x = 6
  if (z === -60) p('calle_t', x, z, x < 0 ? 0 : 180);
  else if (z === 0) p('calle_curva', x, z, x < 0 ? 90 : 180);
  else p('calle_curva', x, z, x < 0 ? 0 : -90);
}
for (const z of [0, -60, -120]) for (const x of [-48, -36, -24, -12, 12, 24, 36, 48]) p('calle_recta', x, z, 90);

// ---------- entrada sur
p('letrero', 8.6, 25, -20, 'letrero_entrada');
p('barricada', -3.4, 20.5, 14); p('barricada', 3.6, 16, -24);
p('sedan', 2.6, 24.5, 12); p('bicicleta', -7.4, 17, 40);
p('motel', -27, 14.4, 180, 'motel'); p('taxi', -18.5, 22.5, 78);
p('casa_rodante', 21, 13.2, 180, 'casa_rodante'); p('granero', 41, 14.6, 180, 'granero');
p('tractor', 50.5, 15.5, 200); p('monton_paja', 33.2, 14.5, 30); p('paca_paja', 34, 10.6, 10); p('paca_paja', 35, 11.8, 80);
p('invernadero', 60, 18, 180, 'invernadero'); p('huerta', 54.3, 20.5, 90); p('recolector_agua', 28.4, 18.5);

// ---------- parque central (manzana noroeste de la entrada)
p('fuente_leones', -30, -30, 0, 'fuente');
for (const [x, z, g] of [[-30, -22.2, 180], [-30, -37.8, 0], [-22.2, -30, -90], [-37.8, -30, 90]] as const) p('banca', x, z, g);
for (const [x, z, g] of [[-21.5, -21.5, 0], [-38.5, -21.5, 90], [-21.5, -38.5, 180], [-38.5, -38.5, 270], [-49, -30, 30], [-30, -49.5, 80]] as const) p('arbol_seco_plaza', x, z, g);
p('quiosco', -44, -46, 45, 'quiosco'); p('estatua_gato', -30, -12, 0, 'estatua');
p('columpio', -15, -47.5, 0); p('rodadero', -10.5, -45, 0); p('mesa_picnic', -14, -38, 20); p('mesa_picnic', -12.5, -33.5, -15);
p('cancha_aro', -48.5, -14, 90); p('cancha_aro', -39.5, -14, -90);
p('parada_bus', -8.6, -22, 90, 'parada'); p('caneca', -9, -27, 40); p('buzon', -8, -16.5, 90);
p('barril_fuego', -17, -24, 0, 'barril_parque');

// ---------- comercio (manzana noreste de la entrada)
p('cine', 13.6, -14.4, -90, 'cine'); p('alcaldia', 13.4, -29.4, -90, 'alcaldia'); p('biblioteca', 11.4, -44.8, -90, 'biblioteca');
p('tienda', 26, -10.4, 0, 'tienda'); p('barberia', 34.4, -10.6, 0, 'barberia'); p('farmacia', 43, -10.4, 0, 'farmacia');
p('videoclub', 49.4, -21.6, 90, 'videoclub'); p('restaurante', 49.6, -33, 90, 'restaurante');
p('ferreteria', 23, -48.4, 180, 'ferreteria'); p('panaderia', 33, -49, 180, 'panaderia'); p('taller', 43.6, -49.4, 180, 'taller');
p('contenedor', 30, -17.6, 180); p('contenedor', 40.6, -17.4, 180); p('contenedor', 29, -41, 0);
p('chatarra', 38, -41.5, 20); p('caja_madera', 24.6, -20.5, 12); p('caja_madera', 25.9, -20.4, 0); p('van', 33, -28.5, 65, 'van');
p('cabina', 8.4, -22, -90, 'cabina_alcaldia'); p('banca', 8.2, -36.6, -90);

// ---------- colegio, iglesia y cementerio (manzana noroeste)
p('colegio', -30, -76.4, 0, 'colegio'); p('bus', -26, -63.6, 82, 'bus_escolar');
p('iglesia', -43.6, -101, -90, 'iglesia');
for (let k = 0; k < 8; k++) { const x = -31.5 + k * 3; if (x < -9) { p('reja', x, -90.6); p('reja', x, -112.6); } }
for (const z of [-92.2, -95.2, -107.6, -110.8]) p('reja', -8.6, z, 90);
p('porton', -8.6, -101.4, 90, 'porton_cementerio');
for (const [x, z, k] of [[-29, -95, 0], [-25.5, -95.4, 1], [-22, -94.8, 0], [-18.5, -95.2, 0], [-15, -95, 1], [-29, -107.5, 1], [-25.4, -108, 0], [-22, -107.6, 0], [-18.6, -107.8, 1], [-15, -107.4, 0]] as const) p(k ? 'tumba_cruz' : 'tumba_lapida', x, z, z > -100 ? 0 : 180);
p('tumba_obelisco', -24.4, -101.4, 0, 'obelisco'); p('arbol_seco_plaza', -31.4, -101.4, 60);

// ---------- mercado, bomberos, clinica y refugio (manzana noreste)
p('supermercado', 14.4, -76.6, -90, 'supermercado'); p('estacion_bomberos', 10.6, -93.4, -90, 'bomberos');
p('clinica', 15, -109, 180, 'clinica'); p('ambulancia', 24.4, -112, 95, 'ambulancia');
p('gasolinera', 43, -72, 0, 'gasolinera'); p('camioneta', 36.6, -72.5, 170); p('bidon', 41, -70.4, 0);
p('refugio_base', 40, -95, 0, 'refugio'); p('fogata', 32.5, -86.5, 0, 'fogata'); p('sacos_paja', 34, -84.8, 20); p('sacos_paja', 45.6, -85.5, -30);
p('camion', 28.2, -91, 0, 'camion'); p('tanque', 50.4, -108, 0, 'tanque');

// ---------- casas del oeste y del este
p('casa', -71.6, -13, 90, 'casa_1'); p('casa_angosta', -72, -31, 90, 'casa_2'); p('casa_baja', -71.4, -48, 90, 'casa_3'); p('casa', -71.6, -75, 90, 'casa_4'); p('casa_angosta', -72, -94, 90, 'casa_5');
p('casa_baja', 71.4, -12.6, -90, 'casa_6'); p('casa', 71.6, -31, -90, 'casa_7'); p('casa_angosta', 72, -48, -90, 'casa_8'); p('casa', 71.6, -77, -90, 'casa_9'); p('casa_baja', 71.4, -96, -90, 'casa_10');
p('torre_vigia', -72, -112, 90, 'torre_vigia');
for (const z of [-21.6, -39.5, -56, -66, -84.5]) { p('cerca', -67.4, z, 90); p('cerca', 67.4, z, 90); }

// ---------- norte: planta electrica y porton
p('planta', 15, -131, 0, 'planta'); p('torre_radio', 26, -138, 0, 'antena'); p('generador', 19.6, -130.4, 0, 'generador');
p('reflector', 7.6, -140, 200, 'reflector_1'); p('reflector', -7.6, -140, 160, 'reflector_2');
p('porton', 0, -150, 0, 'porton');
for (let x = 4.5; x < 84; x += 3) { p('muro_ladrillo', x, -150); p('muro_ladrillo', -x, -150); }
p('barricada', -3.2, -136, 20); p('sedan', 3, -128.4, 205);

// ---------- calle
p('sedan', -2.8, -13, 170); p('camioneta', 2.7, -41, 8); p('taxi', -2.6, -72, 200); p('sedan', -33, -2, 95); p('van', 30, -57.6, 88); p('camioneta', 61.5, -44, 4); p('sedan', -62, -86, 186); p('sedan', 58, -108, 12);
p('barricada', -6.8, -58, 70); p('barricada', 3.8, -106, 0); p('barricada', 34, -122, 90);
for (const z of [-12, -36, -84, -108]) { p('poste', -6.8, z, 0); p('poste', 6.8, z - 7, 180); }
for (const z of [-24, -48, -72, -100]) { p('poste', -66.8, z, 0); p('poste', 66.8, z, 180); }
for (const x of [-42, -18, 18, 42]) { p('poste', x, 6.8, 90); p('poste', x, -126.8, 90); p('poste', x + 6, -66.8, 90); }
p('semaforo', 7, -53, 0); p('semaforo', -7, -67, 180); p('semaforo', 7, -113.2, 0); p('semaforo', -7, -6.8, 180);
p('hidrante', -7, -51); p('hidrante', 53, -7); p('hidrante', 7, -100.4); p('buzon', 7.4, -66.8, -90); p('caneca', 20, -7.4, 70); p('caneca', -53, -67.2, 10);
p('cabina', -7.6, -78.6, 90, 'cabina_colegio');

const buscar = (id: string): ObjetoPueblo => { const o = OBJETOS_PUEBLO.find((q) => q.id === id); if (!o) throw new Error('No existe ' + id); return o; };
export function puntoPueblo(id: string, punto: string): { x: number; y: number; z: number } {
  const o = buscar(id), q = infoDe(o.prop).puntos[punto];
  if (!q) throw new Error(`${id} no tiene el punto ${punto}`);
  return localAMundo(o, q[0], q[1], q[2]);
}
const desde = (id: string, x: number, y: number, z: number): { x: number; y: number; z: number } => localAMundo(buscar(id), x, y, z);

/** Donde pueden estar los fusibles. lugar: lo que ve el capturado en su pantalla. */
export const LUGARES_FUSIBLE: { id: string; x: number; y: number; z: number; lugar: string }[] = ([
  ['motel', 'botin_1', 'Motel Luna, en la recepción'], ['granero', 'botin_1', 'Granero'], ['alcaldia', 'botin_1', 'Alcaldía, primer piso'],
  ['barberia', 'botin_1', 'Barbería'], ['farmacia', 'botin_1', 'Farmacia'], ['videoclub', 'botin_1', 'Videoclub'],
  ['taller', 'botin_1', 'Taller mecánico'], ['colegio', 'botin_1', 'Colegio, salón de la esquina'], ['iglesia', 'botin_1', 'Iglesia, junto al altar'],
  ['supermercado', 'botin_5', 'Supermercado, en el depósito del fondo'], ['bomberos', 'botin_1', 'Estación de bomberos'], ['clinica', 'botin_1', 'Clínica'],
] as const).map(([o, b, lugar]) => ({ id: o, lugar, ...puntoPueblo(o, b) }));
/** Pistolas de agua: una a la llegada y otra en los bomberos. */
export const ARMAS_PUEBLO: ArmaSuelta[] = [
  { id: 'agua_1', tipo: 'agua', ...desde('bomberos', 0, 0, 7.4) }, { id: 'agua_2', tipo: 'agua', x: -7.4, y: 0, z: -9 },
];
/** Aqui se llena la pistola de agua. */
export const HIDRANTES = OBJETOS_PUEBLO.filter((o) => o.prop === 'hidrante').map(({ x, z }) => ({ x, y: 0, z }));
/** Al frente de la planta: poner fusibles y bajar la palanca. */
export const PUNTO_PLANTA = desde('planta', 0, 0, 1.7);
/** Campana de la iglesia: distrae a los monstruos. */
export const PUNTO_CAMPANA = puntoPueblo('iglesia', 'tocar_campana_1');
/** Cabinas: aqui se habla con el capturado, igual que en los telefonos del bosque. */
export const CABINAS = ['cabina_alcaldia', 'cabina_colegio'].map((id) => ({ id, ...desde(id, 0, 0, 1.1) })).concat([{ id: 'planta', ...PUNTO_PLANTA }]);

/** Rutas de los monstruos, en el formato de ENEMIGOS del bosque. nivel: desde que dificultad aparecen (0 normal). */
export const ENEMIGOS_PUEBLO: { id: string; tipo: 'stalker' | 'runner' | 'phantom'; nivel: 0 | 1 | 2; ruta: [number, number][] }[] = [
  { id: 'demonio_alcaldia', tipo: 'stalker', nivel: 0, ruta: [[4, -20], [4, -52], [-12, -57], [-4, -30]] },
  { id: 'demonio_mercado', tipo: 'stalker', nivel: 1, ruta: [[27, -66], [27, -82], [36, -80], [50, -66]] },
  { id: 'lobo_parque_1', tipo: 'runner', nivel: 0, ruta: [[-20, -34], [-36, -42], [-44, -30], [-34, -18]] },
  { id: 'lobo_parque_2', tipo: 'runner', nivel: 1, ruta: [[-46, -22], [-52, -40], [-34, -53]] },
  { id: 'lobo_norte_1', tipo: 'runner', nivel: 0, ruta: [[12, -121], [34, -118], [50, -122], [24, -124]] },
  { id: 'lobo_este', tipo: 'runner', nivel: 2, ruta: [[57, -20], [57, -52], [44, -60]] },
  { id: 'fantasma_cementerio', tipo: 'phantom', nivel: 0, ruta: [[-27, -98], [-14, -98], [-14, -104], [-27, -104]] },
  { id: 'fantasma_motel', tipo: 'phantom', nivel: 1, ruta: [[-38, 2], [-14, 2], [-26, -2]] },
];
/** Lugares donde se para el Imitador. */
export const LUGARES_IMITADOR_PUEBLO: { id: string; x: number; z: number; yaw: number }[] = [
  { id: 'callejon', x: 36, z: -34, yaw: -2 }, { id: 'patio', x: -20, z: -87.4, yaw: 0 }, { id: 'refugio', x: 48, z: -100, yaw: -1.5 }, { id: 'casas_oeste', x: -76, z: -62, yaw: 1.5 }, { id: 'antena', x: 31, z: -134, yaw: -1 }, { id: 'granja', x: 48, z: 24, yaw: 3 },
];

/** Nadie persigue a quien acaba de llegar o de reaparecer. */
export const zonaSeguraPueblo = (x: number, z: number): boolean => (Math.abs(x) < 9 && z > 22) || z < -151;
export const terrenoPueblo = (): number => 0;
export const fueraDelPueblo = (x: number, z: number): boolean => x < LIMITES.x0 || x > LIMITES.x1 || z < LIMITES.z0 || z > LIMITES.z1 || (z > 8 && Math.abs(x) > 8 && z > 27) || (z < -151 && Math.abs(x) > 8);

const PORTON_CERRADO: InfoColision = { colisiones: [{ tipo: 'caja', x0: -2.5, x1: 2.5, z0: -0.2, z1: 0.2, y0: 0, y1: 3 }], pisos: [], articulaciones: [] };
/** Colisiones del pueblo, una por sala. Las puertas de los edificios quedan abiertas en su reposo. */
export function crearColisionesPueblo(): WorldCollision {
  const w = new WorldCollision(terrenoPueblo, fueraDelPueblo);
  for (const o of OBJETOS_PUEBLO) w.agregar(o.id, infoDe(o.prop), o);
  w.agregar('porton_cerrado', PORTON_CERRADO, buscar('porton'));
  for (const a of ARBOLES) w.agregar('arboles', { colisiones: [{ tipo: 'circulo', x: 0, z: 0, r: 0.3 * a.s, y0: 0, y1: 6 }], pisos: [], articulaciones: [] }, { x: a.x, y: 0, z: a.z, yaw: 0 });
  return w;
}
export function abrirPorton(w: WorldCollision): void { w.activar('porton_cerrado', false); }

/** Arboles del borde, con los modelos de naturaleza.ts. Dibujar con InstancedMesh, igual que en el bosque. */
export const ARBOLES: { prop: 'pino_alto' | 'pino_joven' | 'pino_muerto' | 'roble_viejo'; x: number; z: number; yaw: number; s: number }[] = [];
{
  let s = 84;
  const r = (): number => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const tipos = ['pino_alto', 'pino_alto', 'pino_joven', 'pino_muerto', 'pino_alto', 'roble_viejo'] as const;
  for (let x = -112; x <= 112; x += 6.5) for (let z = -186; z <= 66; z += 6.5) {
    const ax = x + (r() - 0.5) * 4.5, az = z + (r() - 0.5) * 4.5, t = tipos[Math.floor(r() * 6)], yaw = r() * 6.28, e = 0.8 + r() * 0.5;
    const afuera = Math.abs(ax) > 80 || az > 30 || az < -153;
    if (!afuera || (Math.abs(ax) < 8.5 && (az > 0 || az < -150))) continue;
    ARBOLES.push({ prop: t, x: Math.round(ax * 100) / 100, z: Math.round(az * 100) / 100, yaw: Math.round(yaw * 100) / 100, s: Math.round(e * 100) / 100 });
  }
}
/** Un puesto por rescatador al llegar o reaparecer. */
export const INICIOS_PUEBLO = [[0, 31], [-1.6, 30], [1.6, 30], [-1.6, 33], [1.6, 33]].map(([x, z]) => ({ x, y: 0, z, yaw: Math.PI }));
/** Plano para el mapa en pantalla: rectangulos ya girados, en metros. Las calles van primero. */
export const PLANO_PUEBLO: { id: string; clase: 'calle' | 'edificio' | 'lugar'; x: number; z: number; ancho: number; fondo: number; titulo: string }[] = OBJETOS_PUEBLO
  .map((o) => {
    const calle = o.prop.startsWith('calle_'), t = infoDe(o.prop).tamano, gira = Math.abs(Math.sin(o.yaw)) > 0.7;
    const clase = calle ? ('calle' as const) : o.prop === 'fuente_leones' || o.id === 'planta' || o.id === 'porton' ? ('lugar' as const) : t[0] * t[2] > 24 && t[1] > 2.6 ? ('edificio' as const) : null;
    const titulo = o.id === 'planta' ? 'Planta eléctrica' : o.id === 'porton' ? 'Portón norte' : o.prop === 'fuente_leones' ? 'Parque' : PROP_INFO[o.prop].titulo;
    return clase && { id: o.id, clase, x: o.x, z: o.z, ancho: gira ? t[2] : t[0], fondo: gira ? t[0] : t[2], titulo: calle ? '' : titulo };
  })
  .filter((q) => q !== null)
  .sort((a, b) => Number(b.clase === 'calle') - Number(a.clase === 'calle'));
