import { LevelBlueprint, LevelId } from '../types';

/**
 * Central level registry designed to support all 4 campaign chapters.
 * Levels 1 & 2 are fully playable in this prototype; Levels 3 & 4 declare
 * their environment mood and enemy rosters ready for direct expansion.
 */
export const LEVEL_BLUEPRINTS: Record<LevelId, LevelBlueprint> = {
  level1_pool: {
    id: 'level1_pool',
    order: 1,
    title: 'Capítulo 1 · La Piscina',
    subtitle: 'Intro cinematográfica',
    implemented: true,
    description:
      'Noche de verano de 1984. Una visita solitaria a la piscina municipal se tuerce cuando las luces parpadean y un demonio emerge del fondo.',
    plannedEnemies: ['slow_heavy'],
    environmentMood: {
      fogColor: 0x050b16,
      fogDensity: 0.032,
      skyColor: 0x040812,
      keyLightColor: 0x93c5fd,
      hemiSkyColor: 0x1e3a5f,
      hemiGroundColor: 0x070b12,
    },
  },
  level2_forest: {
    id: 'level2_forest',
    order: 2,
    title: 'Capítulo 2 · Bosque Invertido',
    subtitle: 'Jugable',
    implemented: true,
    description:
      'Tras escapar de la guarida en el Umbral, cruza el sendero entre la niebla con la linterna, evita a las criaturas y alcanza la grieta hacia el pueblo.',
    plannedEnemies: ['slow_heavy', 'fast_weak', 'phantom'],
    environmentMood: {
      fogColor: 0x060b16,
      fogDensity: 0.044,
      skyColor: 0x050912,
      keyLightColor: 0x7dd3fc,
      hemiSkyColor: 0x1e3a5f,
      hemiGroundColor: 0x070a10,
    },
  },
  level2_other_side: {
    id: 'level2_other_side',
    order: 2,
    title: 'El Otro Lado · Mapa nuevo (prueba)',
    subtitle: 'Exploración',
    implemented: true,
    description:
      'Casa con piscina y bosque abierto de 190 x 230 m en modo de exploración y recorrido.',
    plannedEnemies: [],
    environmentMood: {
      fogColor: 0x071020,
      fogDensity: 0.03,
      skyColor: 0x050b16,
      keyLightColor: 0x8db8e6,
      hemiSkyColor: 0x26446b,
      hemiGroundColor: 0x09111b,
    },
  },
  level3_town: {
    id: 'level3_town',
    order: 3,
    title: 'Capítulo 3 · Pueblo Abandonado',
    subtitle: 'Próximamente',
    implemented: false,
    description:
      'Calles desiertas, semáforos rotos y bicicletas tiradas bajo una lluvia de ceniza. Introduce rastreadores rápidos y emboscadas coordinadas.',
    plannedEnemies: ['slow_heavy', 'fast_weak', 'phantom'],
    environmentMood: {
      fogColor: 0x080c15,
      fogDensity: 0.04,
      skyColor: 0x060810,
      keyLightColor: 0x94a3b8,
      hemiSkyColor: 0x26354d,
      hemiGroundColor: 0x080a0f,
    },
  },
  level4_lab: {
    id: 'level4_lab',
    order: 4,
    title: 'Capítulo 4 · El Laboratorio',
    subtitle: 'Próximamente',
    implemented: false,
    description:
      'Pasillos con sirenas rojas de emergencia y el generador abierto hacia el mundo real, custodiado por el Guardián del Umbral.',
    plannedEnemies: ['slow_heavy', 'fast_weak', 'phantom', 'boss_portal'],
    environmentMood: {
      fogColor: 0x12060b,
      fogDensity: 0.048,
      skyColor: 0x0b0408,
      keyLightColor: 0xf87171,
      hemiSkyColor: 0x3b131c,
      hemiGroundColor: 0x080406,
    },
  },
};

export const ORDERED_LEVELS: LevelBlueprint[] = [
  LEVEL_BLUEPRINTS.level1_pool,
  LEVEL_BLUEPRINTS.level2_forest,
  LEVEL_BLUEPRINTS.level3_town,
  LEVEL_BLUEPRINTS.level4_lab,
];
