import * as THREE from 'three';

// Modo ligero: el mismo material, con una luz mucho mas barata.
// Se activa solo cuando la escena no tiene mapa de ambiente (el motor lo quita en calidad baja), asi cambiar de
// calidad durante la partida recompila lo necesario sin tocar los materiales uno por uno.
// Un material que se dibuja sin mapa de ambiente y aun asi quiere la luz completa lleva defines.COMPLETO.

type Trozos = Record<string, string>;
let hecho = false;

const LIGERO = '#if defined( STANDARD ) && ! defined( USE_ENVMAP ) && ! defined( COMPLETO )';

/** Llamar una vez, antes de compilar el primer material. */
export function instalarSombreadoLigero(): void {
  if (hecho) return;
  hecho = true;
  const t = THREE.ShaderChunk as unknown as Trozos;
  const partir = (nombre: string, ligero: string): void => {
    if (typeof t[nombre] === 'string') t[nombre] = `${LIGERO}\n${ligero}\n#else\n${t[nombre]}\n#endif`;
  };
  // Sin relieve ni mapas de brillo: menos lecturas de textura por punto
  partir('normal_fragment_maps', '');
  partir('roughnessmap_fragment', 'float roughnessFactor = 1.0;');
  partir('metalnessmap_fragment', '#ifdef USE_METALNESSMAP\nfloat metalnessFactor = 0.0;\n#else\nfloat metalnessFactor = metalness;\n#endif');

  const pars = 'lights_physical_pars_fragment';
  if (typeof t[pars] === 'string') {
    t[pars] = `${LIGERO}
struct PhysicalMaterial { vec3 diffuseContribution; };
void RE_Direct_Ligero( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.directDiffuse += saturate( dot( geometryNormal, directLight.direction ) ) * directLight.color * material.diffuseContribution * RECIPROCAL_PI;
}
void RE_IndirectDiffuse_Ligero( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * material.diffuseContribution * RECIPROCAL_PI;
}
#define RE_Direct RE_Direct_Ligero
#define RE_IndirectDiffuse RE_IndirectDiffuse_Ligero
#else
${t[pars]}
#endif`;
  }
  // El metal sin reflejos se veria negro: conserva parte de su color
  partir('lights_physical_fragment', 'PhysicalMaterial material;\nmaterial.diffuseContribution = diffuseColor.rgb * ( 1.0 - 0.45 * metalnessFactor );');
  const inicio = 'lights_fragment_begin';
  if (typeof t[inicio] === 'string') {
    t[inicio] = t[inicio].replace('#ifdef STANDARD', '#if defined( STANDARD ) && ( defined( USE_ENVMAP ) || defined( COMPLETO ) )');
  }
}

/** Para objetos que se dibujan en una escena aparte, sin mapa de ambiente. */
export function conLuzCompleta(m: THREE.Material): void {
  if (m instanceof THREE.MeshStandardMaterial && m.defines?.COMPLETO === undefined) {
    m.defines = { ...m.defines, COMPLETO: '' };
    m.needsUpdate = true;
  }
}
