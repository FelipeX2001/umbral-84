// Umbral 84: dibuja y anima en el cliente los monstruos que manda el servidor. No decide nada.
import type { VozMonstruo } from '../audio/musicaIndice';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { MONSTER_INFO, getMonsterBuffer } from '../assets/monsters3d/monsterData';
import type { MonsterModel } from '../assets/monsters3d/monsterData';
import type { RetroSynthAudio } from '../audio/synthAudio';
import type { EnemyArchetype, QualityLevel } from '../types';
import type { MonsterEvent, MonsterSnapshot } from '../../shared/monsterShared';

const RETRASO_MS = 130;
const VER_HASTA = 72;
const ANIMAR_HASTA = 55;
const MODELOS: MonsterModel[] = ['demonio', 'lobo', 'fantasma', 'imitador'];
const VOZ_ALERTA: Record<MonsterModel, VozMonstruo> = { demonio: 'demonioRuge', lobo: 'loboGrune', fantasma: 'fantasmaGrita', imitador: 'imitador' };
const VOZ_CERCA: Partial<Record<MonsterModel, VozMonstruo>> = { demonio: 'demonioRespira', lobo: 'loboGrune', fantasma: 'fantasmaGime' };
/** cuando lo aturden: cada uno se queja con su propia voz */
const VOZ_GOLPE: Record<MonsterModel, VozMonstruo> = { demonio: 'demonioRuge', lobo: 'loboGolpe', fantasma: 'fantasmaGrita', imitador: 'herido' };
const TONO_GOLPE: Record<MonsterModel, number> = { demonio: 1.3, lobo: 1, fantasma: 0.8, imitador: 1 };
const ARQUETIPO: Record<MonsterModel, EnemyArchetype> = { demonio: 'slow_heavy', lobo: 'fast_weak', fantasma: 'phantom', imitador: 'boss_portal' };
/** opacidad del Ahogado segun su estado: tranquilo, sospecha, caza, aturdido */
const OPACIDAD = [0.16, 0.6, 0.85, 1];

interface Actor {
  id: string;
  m: MonsterModel;
  raiz: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  acciones: Map<string, THREE.AnimationAction>;
  actual: string;
  n: number;
  muestras: { t: number; s: MonsterSnapshot }[];
  yaw: number;
  velo: { mat: THREE.Material; corte: number }[];
  opacidad: number;
  paso: number;
  susurro: number;
  /** vencido: se encoge y se deshace */
  fin: { t: number } | null;
}

export class MonsterView {
  public readonly group = new THREE.Group();
  private readonly modelos = new Map<MonsterModel, { escena: THREE.Object3D; clips: THREE.AnimationClip[] }>();
  private readonly actores = new Map<string, Actor>();
  private fantasmaAnclaMats: Map<THREE.Material, THREE.Material> | null = null;
  private carga: Promise<void> | null = null;
  private sombras = false;
  private tiempo = 0;

  constructor(quality: QualityLevel, private readonly softwareGl = false) {
    this.group.name = 'monster_view';
    this.applyQuality(quality);
  }

  /** Descarga los 4 modelos una sola vez. Llamar durante la carga del mapa, antes de map_loaded. */
  public cargar(): Promise<void> {
    if (!this.carga) {
      const loader = new GLTFLoader();
      this.carga = (async () => {
        for (const m of MODELOS) {
          const gltf = await loader.parseAsync(await getMonsterBuffer(m), '');
          this.modelos.set(m, { escena: gltf.scene, clips: gltf.animations });
        }
      })().catch((err: unknown) => { this.carga = null; throw err; });
    }
    return this.carga;
  }

  public applyQuality(quality: QualityLevel): void {
    this.sombras = quality === 'high' && !this.softwareGl;
    for (const a of this.actores.values()) this.ponerSombras(a.raiz);
  }

  /** Lista completa de monstruos cercanos en ese instante del servidor. Los que falten se quitan. */
  public syncFromSnapshot(lista: MonsterSnapshot[], serverTime: number): void {
    const vistos = new Set<string>();
    for (const s of lista) {
      vistos.add(s.id);
      let a = this.actores.get(s.id);
      if (!a) { const nuevo = this.crear(s); if (!nuevo) continue; a = nuevo; }
      const ult = a.muestras[a.muestras.length - 1];
      if (ult && serverTime <= ult.t) continue;
      // reaparecio en otro lugar: sin deslizarse por el mapa
      if (ult && Math.hypot(ult.s.x - s.x, ult.s.z - s.z) > 6) a.muestras.length = 0;
      a.muestras.push({ t: serverTime, s });
      if (a.muestras.length > 20) a.muestras.shift();
    }
    for (const id of [...this.actores.keys()]) if (!vistos.has(id)) this.quitar(id);
  }

  public update(dt: number, serverTime: number, camara: THREE.Vector3, audio: RetroSynthAudio): void {
    this.tiempo += dt;
    const t = serverTime - RETRASO_MS;
    for (const a of this.actores.values()) {
      const l = a.muestras;
      if (!l.length) continue;
      while (l.length > 2 && l[1].t <= t) l.shift();
      const p = l[0], q = l[1] ?? p;
      const k = q === p ? 1 : THREE.MathUtils.clamp((t - p.t) / (q.t - p.t), 0, 1);
      const s = k > 0.5 ? q.s : p.s;
      a.raiz.position.set(p.s.x + (q.s.x - p.s.x) * k, p.s.y + (q.s.y - p.s.y) * k, p.s.z + (q.s.z - p.s.z) * k);
      const dy = Math.atan2(Math.sin(q.s.yaw - p.s.yaw), Math.cos(q.s.yaw - p.s.yaw));
      a.yaw = p.s.yaw + dy * k;
      a.raiz.rotation.y = a.yaw;
      if (a.fin) {
        a.fin.t += dt;
        const f = Math.min(1, a.fin.t / 1.05);
        a.raiz.scale.setScalar(Math.max(0.02, 1 - f * f));
      } else if (a.raiz.scale.x !== 1) a.raiz.scale.setScalar(1);
      const d = Math.hypot(a.raiz.position.x - camara.x, a.raiz.position.z - camara.z);
      a.raiz.visible = d < VER_HASTA;
      this.clip(a, s);
      if (d < ANIMAR_HASTA) a.mixer.update(dt);
      if (a.velo.length) {
        a.opacidad += (OPACIDAD[s.a] - a.opacidad) * Math.min(1, dt * 3);
        for (const v of a.velo) { v.mat.opacity = a.opacidad; v.mat.alphaTest = v.corte * a.opacidad; }
      }
      this.pasos(a, s, d, audio);
    }
  }

  /** Sonido de cada evento. Lo que afecta al jugador (vida, linterna, reaparecer) lo aplica el motor. */
  public evento(e: MonsterEvent, audio: RetroSynthAudio): void {
    if (!('x' in e)) return;
    const pos = { x: e.x, y: e.y + 1.4, z: e.z };
    switch (e.tipo) {
      case 'alerta': if (!audio.playVozMonstruo(VOZ_ALERTA[e.m], pos)) audio.playEnemyAlert(ARQUETIPO[e.m], pos); break;
      case 'aullido': if (!audio.playVozMonstruo('loboAulla', pos, { fuerza: 1.2 })) { audio.playEnemyAlert('fast_weak', pos); audio.playDistantGrowl(pos); } break;
      case 'maullido': audio.playCatMeow(e.catId, 'maullido', pos, { raro: true }); break;
      case 'revelado': if (!audio.playVozMonstruo('imitador', pos, { fuerza: 1.2 })) audio.playEnemyAlert('boss_portal', pos); break;
      case 'aturdido': if (!audio.playVozMonstruo(VOZ_GOLPE[e.m], pos, { tono: TONO_GOLPE[e.m] })) audio.playMonsterStun(pos); break;
      case 'acecha': if (!audio.playVozMonstruo(VOZ_CERCA[e.m] ?? 'imitador', pos)) audio.playEnemyAlert(ARQUETIPO[e.m], pos); break;
      case 'huye': if (!audio.playVozMonstruo(e.m === 'lobo' ? 'loboHuye' : VOZ_GOLPE[e.m], pos, { tono: TONO_GOLPE[e.m] * 1.1 })) audio.playMonsterStun(pos); break;
      case 'vencido': if (e.m !== 'lobo' || !audio.playVozMonstruo('loboHuye', pos, { fuerza: 1.1, tono: 0.9 })) audio.playMonsterStun(pos); audio.playItemPickup(); break;
      case 'golpea_puerta': audio.playDoorSound(true, false, pos); break;
      default: break;
    }
  }

  public vencer(id: string): void {
    const a = this.actores.get(id);
    if (a) a.fin = { t: 0 };
  }

  public clear(): void { for (const id of [...this.actores.keys()]) this.quitar(id); }

  public getTemplateRoots(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const { escena } of this.modelos.values()) out.push(escena);
    return out;
  }

  private getFantasmaAnclaMat(orig: THREE.Material): THREE.Material {
    if (!this.fantasmaAnclaMats) {
      this.fantasmaAnclaMats = new Map();
    }
    let anchor = this.fantasmaAnclaMats.get(orig);
    if (!anchor) {
      anchor = orig.clone();
      anchor.transparent = true;
      anchor.depthWrite = true;
      anchor.opacity = OPACIDAD[1];
      if (anchor.alphaTest > 0) {
        anchor.alphaTest = anchor.alphaTest * OPACIDAD[1];
      }
      this.fantasmaAnclaMats.set(orig, anchor);
    }
    return anchor;
  }

  /**
   * Shows one temporary instance of each loaded monster model (including fantasma's persistent anchor
   * transparent materials) without creating network actors or playing audio. Returns an idempotent cleanup callback.
   */
  public showWarmupShowcase(origin: THREE.Vector3): () => void {
    const tempRoots: THREE.Object3D[] = [];
    const tempMixers: Array<{ mixer: THREE.AnimationMixer; root: THREE.Object3D }> = [];

    MODELOS.forEach((m, idx) => {
      const base = this.modelos.get(m);
      if (!base) return;
      const raiz = SkeletonUtils.clone(base.escena);
      raiz.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.frustumCulled = false;
        if (m !== 'fantasma') return;
        o.material = Array.isArray(o.material)
          ? o.material.map((mat) => this.getFantasmaAnclaMat(mat))
          : this.getFantasmaAnclaMat(o.material);
      });
      this.ponerSombras(raiz);
      const offsetX = (idx - 1.5) * 2.1;
      raiz.position.set(origin.x + offsetX, origin.y, origin.z);
      raiz.rotation.y = 0;
      raiz.visible = true;
      this.group.add(raiz);
      tempRoots.push(raiz);

      if (base.clips.length > 0) {
        const mixer = new THREE.AnimationMixer(raiz);
        const ac = mixer.clipAction(base.clips[0]);
        ac.reset().play();
        mixer.update(0.016);
        tempMixers.push({ mixer, root: raiz });
      }
    });

    let cleaned = false;
    return () => {
      if (cleaned) return;
      cleaned = true;
      for (const entry of tempMixers) {
        entry.mixer.stopAllAction();
        entry.mixer.uncacheRoot(entry.root);
      }
      for (const root of tempRoots) {
        this.group.remove(root);
      }
    };
  }

  public dispose(): void {
    this.clear();
    if (this.fantasmaAnclaMats) {
      for (const mat of this.fantasmaAnclaMats.values()) {
        mat.dispose();
      }
      this.fantasmaAnclaMats.clear();
      this.fantasmaAnclaMats = null;
    }
    for (const { escena } of this.modelos.values()) escena.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
    });
    this.modelos.clear();
    this.carga = null;
  }

  private crear(s: MonsterSnapshot): Actor | null {
    const base = this.modelos.get(s.m);
    if (!base) return null;
    const raiz = SkeletonUtils.clone(base.escena);
    const velo: Actor['velo'] = [];
    raiz.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      // la caja del modelo quieto no sirve para un esqueleto en movimiento: se oculta por distancia
      o.frustumCulled = false;
      if (s.m !== 'fantasma') return;
      const propio = (m: THREE.Material): THREE.Material => {
        const c = m.clone();
        c.transparent = true; c.depthWrite = true;
        velo.push({ mat: c, corte: c.alphaTest });
        return c;
      };
      o.material = Array.isArray(o.material) ? o.material.map(propio) : propio(o.material);
    });
    this.ponerSombras(raiz);
    raiz.position.set(s.x, s.y, s.z);
    raiz.rotation.y = s.yaw;
    this.group.add(raiz);
    const mixer = new THREE.AnimationMixer(raiz);
    const acciones = new Map<string, THREE.AnimationAction>();
    for (const c of base.clips) {
      const ac = mixer.clipAction(c);
      if (MONSTER_INFO[s.m].clips[c.name]?.ciclo === false) { ac.setLoop(THREE.LoopOnce, 1); ac.clampWhenFinished = true; }
      acciones.set(c.name, ac);
    }
    const a: Actor = { id: s.id, m: s.m, raiz, mixer, acciones, actual: '', n: -1, muestras: [], yaw: s.yaw, velo, opacidad: OPACIDAD[s.a], paso: 0, susurro: 2, fin: null };
    this.actores.set(s.id, a);
    return a;
  }

  private clip(a: Actor, s: MonsterSnapshot): void {
    const sig = a.acciones.get(s.c);
    if (!sig) return;
    if (a.actual !== s.c || a.n !== s.n) {
      const ant = a.acciones.get(a.actual), mezcla = s.c === 'atacar' ? 0.1 : 0.25;
      if (ant !== sig) {
        sig.reset().setEffectiveWeight(1).fadeIn(ant ? mezcla : 0).play();
        ant?.fadeOut(mezcla);
      } else if (MONSTER_INFO[a.m].clips[s.c].ciclo === false) sig.reset().play();
      a.actual = s.c; a.n = s.n;
    }
    const v = MONSTER_INFO[a.m].clips[s.c].velocidad;
    sig.timeScale = v ? THREE.MathUtils.clamp(s.v / v, 0.5, 2.6) : 1;
  }

  private pasos(a: Actor, s: MonsterSnapshot, d: number, audio: RetroSynthAudio): void {
    const pos = { x: a.raiz.position.x, y: a.raiz.position.y + 0.6, z: a.raiz.position.z };
    // Cada uno se deja oir cuando anda cerca. El Imitador no: suena a gato, y esa es la trampa
    const voz = VOZ_CERCA[a.m];
    if (voz && d < 24 && this.tiempo > a.susurro) {
      a.susurro = this.tiempo + 6 + Math.random() * 7;
      if (audio.playVozMonstruo(voz, pos, { fuerza: 0.75 }) || a.m !== 'fantasma') return;
      audio.playPhantomWhisper(pos, 1 - d / 26);
    }
    if (a.m === 'fantasma') return;
    if (s.v < 0.4 || d > 26) return;
    const ac = a.acciones.get(a.actual), dura = ac?.getClip().duration ?? 1;
    const fase = Math.floor(((ac?.time ?? 0) / dura) * 2);
    if (fase !== a.paso) { a.paso = fase; audio.playEnemyStep(ARQUETIPO[a.m], pos, s.a === 2); }
  }

  private ponerSombras(raiz: THREE.Object3D): void {
    raiz.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = this.sombras; o.receiveShadow = true; } });
  }

  private quitar(id: string): void {
    const a = this.actores.get(id);
    if (!a) return;
    a.mixer.stopAllAction();
    a.mixer.uncacheRoot(a.raiz);
    for (const v of a.velo) v.mat.dispose();
    this.group.remove(a.raiz);
    this.actores.delete(id);
  }
}
