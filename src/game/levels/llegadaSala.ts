import * as THREE from 'three';
import type { Level1PoolScene } from './level1Pool';
import type { ControlRoomLevel } from './controlRoom';

// Como llego el capturado a la sala: el monstruo sale de un portal con el en brazos, lo suelta y se va.
const PORTAL_EN = new THREE.Vector3(1.25, 1.5, 2.62);
const ALTO_BRAZOS = 1.32;
export const DURA_LLEGADA = 7.2;

const suave = (a: number, b: number, t: number): number => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

export type SonidoLlegada = 'portal' | 'gruñido' | 'caida' | 'cierra';

export class LlegadaSala {
  private t = 0;
  private readonly portal = new THREE.Group();
  private readonly material: THREE.ShaderMaterial;
  private readonly luz = new THREE.PointLight(0xff3b2f, 0, 7, 1.6);
  private readonly sonados = new Set<SonidoLlegada>();
  private readonly padre: THREE.Object3D | null;
  private readonly relleno = new THREE.PointLight(0x9fc4ff, 5, 9, 1.4);
  private acabada = false;

  constructor(private readonly sala: ControlRoomLevel, private readonly piscina: Level1PoolScene, private readonly fin: { x: number; y: number; z: number; yaw: number }) {
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { t: { value: 0 }, k: { value: 0 } },
      vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 u;uniform float t,k;
        void main(){float r=length(u),a=atan(u.y,u.x);
        float borde=.86+.05*sin(a*5.+t*2.3)+.04*sin(a*9.-t*3.1);
        if(r>borde)discard;
        float g=sin(a*3.+r*9.-t*3.5)*.5+.5;
        vec3 c=mix(vec3(.01,0.,.02),vec3(.42,.02,.05),g*smoothstep(.15,.9,r));
        c+=vec3(1.,.28,.12)*smoothstep(borde-.16,borde,r)*1.3;
        gl_FragColor=vec4(c,k);}`,
    });
    const disco = new THREE.Mesh(new THREE.PlaneGeometry(3, 3.2), this.material);
    disco.rotation.y = -Math.PI / 2;
    this.portal.add(disco, this.luz);
    this.portal.position.copy(PORTAL_EN);
    this.portal.scale.setScalar(0.001);
    this.relleno.position.set(-3.6, 2.6, 0.8);
    this.padre = piscina.demonRoot.parent;
    sala.group.add(this.portal, this.relleno, piscina.demonRoot);
    piscina.setDemonVisible(false);
  }

  /** Avanza la escena. Devuelve true cuando el jugador ya puede moverse. */
  public update(dt: number, gato: THREE.Object3D, brazos: { izq: THREE.Object3D; der: THREE.Object3D }, camara: THREE.PerspectiveCamera, quieto: boolean, suena: (s: SonidoLlegada) => void): boolean {
    this.t += dt;
    const t = this.t, uni = (s: SonidoLlegada, a: number): void => { if (t >= a && !this.sonados.has(s)) { this.sonados.add(s); suena(s); } };
    uni('portal', 0.35); uni('gruñido', 1.5); uni('caida', 3.75); uni('cierra', 5.6);
    const abre = suave(0.3, 1.3, t) * (1 - suave(5.5, 6.2, t));
    this.portal.scale.set(1, Math.max(0.001, abre), Math.max(0.001, abre));
    this.material.uniforms.t.value = quieto ? 0 : t;
    this.material.uniforms.k.value = Math.min(1, abre * 1.6);
    this.luz.intensity = abre * 26;

    // El monstruo: entra, suelta, mira y se devuelve de espaldas
    const adelante = suave(1.2, 3.2, t) * (1 - suave(4.5, 5.6, t));
    const x = THREE.MathUtils.lerp(PORTAL_EN.x + 0.9, this.fin.x + 1.35, adelante);
    const seVe = t > 1.2 && t < 5.65;
    this.piscina.setDemonVisible(seVe);
    if (seVe) {
      if (!this.sonados.has('gruñido') || t < 1.3) this.piscina.playDemonClip('emerger', 0, false);
      if (t > 3.3) this.piscina.playDemonClip('agarrar', 0.25, false);
      this.piscina.setDemonPose(x, quieto ? 0 : Math.abs(Math.sin(t * 5)) * 0.04, PORTAL_EN.z, -Math.PI / 2, 0);
      this.piscina.setDemonGlow(3.6, 2.6);
      this.piscina.updateDemon(dt);
    }

    // El gato: en brazos y luego al piso
    const cae = Math.min(1, Math.max(0, (t - 3.35) / 0.42));
    gato.visible = t > 1.25;
    const bx = x - 0.82, bz = PORTAL_EN.z;
    gato.position.set(THREE.MathUtils.lerp(bx, this.fin.x, cae), THREE.MathUtils.lerp(ALTO_BRAZOS, this.fin.y, cae * cae), THREE.MathUtils.lerp(bz, this.fin.z, cae));
    const tumbado = (1 - suave(4.3, 5.1, t)) * 1.35;
    gato.rotation.set(0, this.fin.yaw, 0);
    gato.rotation.z = t < 3.35 ? 0.35 + (quieto ? 0 : Math.sin(t * 11) * 0.09) : tumbado;
    if (t < 3.6) { brazos.izq.rotation.x = -2.2 + Math.sin(t * 12) * 0.35; brazos.der.rotation.x = -2.0 - Math.sin(t * 12) * 0.35; }

    const giro = suave(3.4, 5.4, t);
    camara.position.set(THREE.MathUtils.lerp(-4.0, -3.95, giro), THREE.MathUtils.lerp(1.55, 1.25, giro), THREE.MathUtils.lerp(0.25, 0.45, giro));
    camara.lookAt(THREE.MathUtils.lerp(0.35, -1.0, giro), THREE.MathUtils.lerp(1.45, 1.0, giro), 2.5);
    camara.updateMatrixWorld(true);
    return t >= DURA_LLEGADA - 0.9;
  }

  public terminar(gato: THREE.Object3D): void {
    if (this.acabada) return;
    this.acabada = true;
    gato.visible = true;
    gato.rotation.set(0, this.fin.yaw, 0);
    this.sala.group.remove(this.portal, this.relleno);
    this.piscina.setDemonVisible(false);
    this.piscina.setDemonGlow(0, 0);
    this.piscina.setDemonPose(0, 0, 0, 0, 0);
    (this.padre ?? this.piscina.group).add(this.piscina.demonRoot);
    this.portal.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    this.material.dispose();
  }
}

/** Lo que el capturado aprende mientras los demas vacian la piscina. */
export interface PasoSala { estacion: string | null; texto: string; segundos: number }
export const PASOS_SALA: readonly PasoSala[] = [
  { estacion: null, texto: 'Te encerraron en esta sala\nTus amigos vienen por ti, pero no conocen el camino. Tú los vas a guiar con tu voz', segundos: 9 },
  { estacion: 'telefono', texto: 'Ve al teléfono: búscalo por la luz verde, a tu izquierda\nEn el bosque tu voz solo les llega si lo estás usando. También puedes escribirles', segundos: 45 },
  { estacion: 'consola_centro', texto: 'Ahora la consola del centro\nAhí saldrán las respuestas que ellos no ven: válvulas, relojes y corazones. Prende cuando armen la torre de radio', segundos: 45 },
  { estacion: 'mesa', texto: 'Mira la mesa\nAhí aparece el mapa que ellos encuentren. Toca un punto y a ellos les sale marcado', segundos: 45 },
  { estacion: null, texto: 'Listo, ya conoces la sala\nLa palanca prende la luz de la mina y los relojes dan las horas correctas. Los vas a necesitar en el bosque', segundos: 9 },
];
