import type { ArmaId } from '../../shared/armas';
import * as THREE from 'three';
import {
  animateCatRig,
  CharacterLibrary,
  CharacterRig,
  disposeCharacterRig,
  setCharacterRigCameraFade,
} from '../assets/characterLibrary';
import { createVolumetricBeamMaterial, setBeamMaterialOpacity } from '../assets/fxShaders';
import { RetroSynthAudio } from '../audio/synthAudio';
import { CatModelId, getCatProfile } from '../characters';
import { createWalkieInstance, setWalkieSignalVisible } from '../assets/walkieModel';
import { WorldAdapter } from '../levels/worldAdapter';
import { Postura, QualityLevel } from '../types';
import { PieceId, PublicPuzzleState, RemotePlayerSnapshot } from '../../shared/protocol';

const INTERP_DELAY_MS = 120;
const MAX_BUFFER_SAMPLES = 24;
const MAX_REMOTE_FLASHLIGHTS = 4;
const NAMEPLATE_MAX_DIST = 25;
const SOFT_PUSH_RADIUS = 0.78;
const SOFT_PUSH_STRENGTH = 2.6;
const FOOTSTEP_AUDIBLE_DIST = 24;
const CAM_FADE_START_DIST = 1.3;
const CAM_FADE_END_DIST = 0.45;

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(a: number, b: number, t: number): number {
  return normalizeAngle(a + normalizeAngle(b - a) * t);
}

interface SnapshotSample {
  ts: number;
  data: RemotePlayerSnapshot;
}

interface RemotePlayerActor {
  id: string;
  name: string;
  catId: CatModelId;
  rig: CharacterRig;
  isGhost: boolean;
  nameplate: THREE.Sprite;
  nameplateTex: THREE.CanvasTexture;
  samples: SnapshotSample[];
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  yaw: number;
  pitch: number;
  postura: Postura;
  crouchWeight: number;
  proneWeight: number;
  aplastado: number;
  moveMag: number;
  isSprinting: boolean;
  flashlightOn: boolean;
  flashlightFocused: boolean;
  animPhase: number;
  lastFootstepStride: number;
  connected: boolean;
  lightSlot: number;
  carriedPieceId: PieceId | null;
  carriedPieceNode: THREE.Object3D | null;
  carriedFuseNode: THREE.Object3D | null;
  holdingMap: boolean;
  holdingMapNode: THREE.Object3D | null;
  holdingWalkieNode: THREE.Object3D | null;
  accentHex: string;
  speaking: boolean;
}

interface PooledFlashlight {
  spot: THREE.SpotLight;
  target: THREE.Object3D;
  beamCone: THREE.Mesh;
  beamMat: THREE.ShaderMaterial;
}

function drawNameplateCanvas(
  canvas: HTMLCanvasElement,
  name: string,
  accentHex: string,
  speaking: boolean,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const label = name.slice(0, 16);
  ctx.font = '600 24px system-ui, -apple-system, sans-serif';
  const maxTextW = speaking ? 182 : 210;
  const textW = Math.min(maxTextW, Math.ceil(ctx.measureText(label).width));
  const extraW = speaking ? 28 : 0;
  const pillW = textW + 34 + extraW;
  const pillH = 38;
  const x0 = (canvas.width - pillW) * 0.5;
  const y0 = (canvas.height - pillH) * 0.5;

  ctx.fillStyle = 'rgba(5, 10, 20, 0.76)';
  ctx.beginPath();
  ctx.roundRect(x0, y0, pillW, pillH, 10);
  ctx.fill();

  ctx.strokeStyle = speaking ? 'rgba(52, 211, 153, 0.85)' : 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = speaking ? 2 : 1.5;
  ctx.stroke();

  // Accent dot
  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.arc(x0 + 14, y0 + pillH * 0.5, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Player name
  ctx.fillStyle = '#f1f5f9';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(label, x0 + 24, y0 + pillH * 0.5 + 1, maxTextW);

  // Small emerald speaking wave icon next to name while talking
  if (speaking) {
    const ix = x0 + pillW - 22;
    const iy = y0 + pillH * 0.5;
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ix - 5, iy - 3);
    ctx.lineTo(ix - 5, iy + 3);
    ctx.moveTo(ix, iy - 7);
    ctx.lineTo(ix, iy + 7);
    ctx.moveTo(ix + 5, iy - 4);
    ctx.lineTo(ix + 5, iy + 4);
    ctx.stroke();
  }
}

function createNameplateSprite(name: string, accentHex: string): {
  sprite: THREE.Sprite;
  texture: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  drawNameplateCanvas(canvas, name, accentHex, false);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(1.15, 0.29, 1);
  sprite.renderOrder = 6;
  return { sprite, texture };
}

export class RemotePlayerManager {
  public readonly group = new THREE.Group();
  private readonly library: CharacterLibrary;
  private readonly contactShadowTex: THREE.Texture;
  private readonly isSoftwareGl: boolean;
  private quality: QualityLevel = 'medium';

  private readonly actors = new Map<string, RemotePlayerActor>();
  private readonly lightPool: PooledFlashlight[] = [];
  private readonly beamGeo: THREE.ConeGeometry;

  private readonly _tipWorld = new THREE.Vector3();
  private readonly _beamTarget = new THREE.Vector3();
  private readonly _headWorld = new THREE.Vector3();

  constructor(
    library: CharacterLibrary,
    contactShadowTex: THREE.Texture,
    isSoftwareGl: boolean,
    quality: QualityLevel,
  ) {
    this.library = library;
    this.contactShadowTex = contactShadowTex;
    this.isSoftwareGl = isSoftwareGl;
    this.quality = quality;
    this.group.name = 'remote_players_group';

    // Shared beam geometry pointing along +Z so Mesh.lookAt points it toward target
    this.beamGeo = new THREE.ConeGeometry(1.05, 8.2, 16, 1, true);
    this.beamGeo.translate(0, -4.1, 0);
    this.beamGeo.rotateX(-Math.PI / 2);

    // Fixed pool of 4 remote flashlights (zero add/remove during match)
    for (let i = 0; i < MAX_REMOTE_FLASHLIGHTS; i++) {
      const spot = new THREE.SpotLight(0xd9ebff, 0, 22, Math.PI / 5.2, 0.58, 1.4);
      spot.castShadow = false;
      spot.shadow.mapSize.set(512, 512);
      spot.shadow.bias = -0.0005;
      const target = new THREE.Object3D();
      spot.target = target;

      const beamMat = createVolumetricBeamMaterial({
        color: 0xd0e7ff,
        opacity: 0.08,
        waterY: -100,
      });
      const beamCone = new THREE.Mesh(this.beamGeo, beamMat);
      beamCone.visible = false;
      beamCone.renderOrder = 3;
      beamCone.userData.sharedGeometry = true;

      this.group.add(spot);
      this.group.add(target);
      this.group.add(beamCone);
      this.lightPool.push({ spot, target, beamCone, beamMat });
    }
    this.applyQuality(quality);
  }

  /** Cuantas linternas de companeros alumbran de verdad. Una luz apagada cuesta igual que una prendida. */
  public setLuces(n: number): void {
    for (let i = 0; i < this.lightPool.length; i++) this.lightPool[i].spot.visible = i < n;
  }

  public applyQuality(quality: QualityLevel): void {
    this.quality = quality;
    const allowShadows = quality === 'high' && !this.isSoftwareGl;
    for (const slot of this.lightPool) {
      slot.spot.castShadow = allowShadows;
    }
  }

  public syncFromSnapshot(
    players: Record<string, RemotePlayerSnapshot>,
    localPlayerId: string | null,
    snapshotServerTime: number,
  ): void {
    const incomingIds = new Set<string>();

    for (const [pid, snap] of Object.entries(players)) {
      if (pid === localPlayerId) continue;
      incomingIds.add(pid);

      let actor = this.actors.get(pid);
      if (actor && (actor.catId !== snap.catId || actor.name !== snap.name)) {
        this.removeActor(pid);
        actor = undefined;
      }

      if (!actor) {
        actor = this.createActor(pid, snap, snapshotServerTime);
        this.actors.set(pid, actor);
      }

      actor.connected = snap.connected;
      this.setGhostVisual(actor, !snap.connected);

      const sampleTs = snapshotServerTime;
      const last = actor.samples[actor.samples.length - 1];
      if (!last || sampleTs > last.ts) {
        actor.samples.push({ ts: sampleTs, data: { ...snap } });
        if (actor.samples.length > MAX_BUFFER_SAMPLES) {
          actor.samples.shift();
        }
      }
    }

    // Remove players who left or expired
    for (const pid of Array.from(this.actors.keys())) {
      if (!incomingIds.has(pid)) {
        this.removeActor(pid);
      }
    }
  }

  public removeActorsByIds(ids: Iterable<string>): void {
    for (const pid of ids) {
      if (this.actors.has(pid)) {
        this.removeActor(pid);
      }
    }
  }

  private createActor(
    id: string,
    snap: RemotePlayerSnapshot,
    serverTime: number,
  ): RemotePlayerActor {
    const rig = this.library.createCatRig(snap.catId, this.contactShadowTex, {
      withBat: false,
      showFlashlight: true,
    });
    rig.root.position.set(snap.x, snap.y, snap.z);
    rig.root.rotation.set(0, snap.yaw, 0);

    const profile = getCatProfile(snap.catId);
    const { sprite, texture } = createNameplateSprite(snap.name, profile.accentHex);
    sprite.position.set(snap.x, snap.y + rig.height + 0.34, snap.z);

    this.group.add(rig.root);
    this.group.add(sprite);

    const actor: RemotePlayerActor = {
      id,
      name: snap.name,
      catId: snap.catId,
      rig,
      isGhost: !snap.connected,
      nameplate: sprite,
      nameplateTex: texture,
      samples: [{ ts: serverTime, data: { ...snap } }],
      pos: new THREE.Vector3(snap.x, snap.y, snap.z),
      prevPos: new THREE.Vector3(snap.x, snap.y, snap.z),
      yaw: snap.yaw,
      pitch: snap.pitch,
      postura: snap.postura,
      crouchWeight: snap.postura === 'agachado' ? 1 : 0,
      proneWeight: snap.postura === 'acostado' ? 1 : 0,
      aplastado: snap.aplastado,
      moveMag: snap.moveMag,
      isSprinting: snap.isSprinting,
      flashlightOn: snap.flashlightOn,
      flashlightFocused: snap.flashlightFocused,
      animPhase: snap.animPhase,
      lastFootstepStride: Math.floor(snap.animPhase / Math.PI),
      connected: snap.connected,
      lightSlot: -1,
      carriedPieceId: null,
      carriedPieceNode: null,
      carriedFuseNode: null,
      holdingMap: Boolean(snap.holdingMap),
      holdingMapNode: null,
      holdingWalkieNode: null,
      accentHex: getCatProfile(snap.catId).accentHex,
      speaking: false,
    };

    setCharacterRigCameraFade(actor.rig, 1.0, snap.connected ? 1.0 : 0.4);
    (actor.nameplate.material as THREE.SpriteMaterial).opacity = snap.connected ? 0.94 : 0.55;
    return actor;
  }

  /** Los companeros que llevan un arma de juguete, con lo que hace falta para dibujarla. */
  public conArmas(cb: (id: string, tipo: ArmaId, usando: boolean, pos: THREE.Vector3, yaw: number, pitch: number) => void): void {
    for (const a of this.actors.values()) {
      const d = a.samples[a.samples.length - 1]?.data;
      if (d?.arma && a.connected) cb(a.id, d.arma, Boolean(d.armaViva), a.pos, a.yaw, a.pitch);
    }
  }

  public getHeadWorldPosition(id: string): { x: number; y: number; z: number } | null {
    const actor = this.actors.get(id);
    if (!actor || !actor.connected) return null;
    const headOffset =
      actor.postura === 'acostado'
        ? 0.36
        : actor.postura === 'agachado'
          ? 0.72
          : Math.max(0.85, actor.rig.height - 0.12);
    return {
      x: actor.pos.x,
      y: actor.pos.y + headOffset,
      z: actor.pos.z,
    };
  }

  public setSpeakingIds(ids: readonly string[]): void {
    const speakingSet = new Set(ids);
    for (const actor of this.actors.values()) {
      const next = speakingSet.has(actor.id);
      if (actor.speaking === next) continue;
      actor.speaking = next;
      const canvas = actor.nameplateTex.image as HTMLCanvasElement | undefined;
      if (canvas && typeof canvas.getContext === 'function') {
        drawNameplateCanvas(canvas, actor.name, actor.accentHex, next);
        actor.nameplateTex.needsUpdate = true;
      }
    }
  }

  public syncCarriedPieces(
    puzzleState: PublicPuzzleState | null,
    getPieceTemplate: (pieceId: PieceId) => THREE.Group | null,
  ): void {
    for (const actor of this.actors.values()) {
      let desired: PieceId | null = null;
      if (puzzleState) {
        for (const pid of ['plato', 'varilla', 'bobina'] as const) {
          const piece = puzzleState.pieces[pid];
          if (!piece.placed && piece.holderId === actor.id) {
            desired = pid;
            break;
          }
        }
      }
      if (actor.carriedPieceId === desired) continue;

      if (actor.carriedPieceNode) {
        actor.carriedPieceNode.parent?.remove(actor.carriedPieceNode);
        actor.carriedPieceNode = null;
      }
      actor.carriedPieceId = desired;

      if (desired) {
        const tpl = getPieceTemplate(desired);
        if (tpl) {
          const clone = tpl.clone(true);
          clone.scale.setScalar(0.68);
          clone.position.set(0, 0.22, -0.24);
          clone.rotation.set(0.25, Math.PI, 0);
          clone.traverse((c) => {
            if (c instanceof THREE.Mesh) {
              c.castShadow = false;
              c.receiveShadow = true;
              c.userData.sharedGeometry = true;
            }
          });
          const attachParent = actor.rig.body ?? actor.rig.root;
          attachParent.add(clone);
          actor.carriedPieceNode = clone;
        }
      }
    }
  }

  public syncTownCarriedFuses(
    llevan: Record<string, number> | null,
    cloneFuse: () => THREE.Object3D | null,
  ): void {
    for (const actor of this.actors.values()) {
      const shouldCarry = Boolean(actor.connected && llevan && (llevan[actor.id] ?? 0) > 0);
      if (shouldCarry) {
        if (!actor.carriedFuseNode) {
          const fuse = cloneFuse();
          if (fuse) {
            fuse.position.set(0.18, 0.24, -0.22);
            fuse.rotation.set(0.18, 0.3, 0.35);
            const attachParent = actor.rig.body ?? actor.rig.root;
            attachParent.add(fuse);
            actor.carriedFuseNode = fuse;
          }
        }
        if (actor.carriedFuseNode) {
          actor.carriedFuseNode.visible = true;
        }
      } else if (actor.carriedFuseNode) {
        actor.carriedFuseNode.visible = false;
      }
    }
  }

  public clearTownCarriedFuses(): void {
    for (const actor of this.actors.values()) {
      if (actor.carriedFuseNode) {
        actor.carriedFuseNode.parent?.remove(actor.carriedFuseNode);
        actor.carriedFuseNode = null;
      }
    }
  }

  public getNearbyTeammates(
    playerPos: THREE.Vector3,
    maxDist: number,
  ): Array<{ id: string; name: string; x: number; z: number; yaw: number; accentHex: string }> {
    const out: Array<{ id: string; name: string; x: number; z: number; yaw: number; accentHex: string }> = [];
    for (const actor of this.actors.values()) {
      if (!actor.connected) continue;
      const dist = Math.hypot(actor.pos.x - playerPos.x, actor.pos.z - playerPos.z);
      if (dist < maxDist) {
        out.push({
          id: actor.id,
          name: actor.name,
          x: actor.pos.x,
          z: actor.pos.z,
          yaw: actor.yaw,
          accentHex: actor.accentHex,
        });
      }
    }
    return out;
  }

  public syncHoldingMapNodes(
    getOpenMapTemplate: () => THREE.Object3D | null,
    applyTexture: (obj: THREE.Object3D) => void,
  ): void {
    for (const actor of this.actors.values()) {
      const shouldShow = actor.connected && actor.holdingMap;
      if (shouldShow) {
        if (!actor.holdingMapNode) {
          const tpl = getOpenMapTemplate();
          if (tpl) {
            const clone = tpl.clone(true);
            clone.traverse((c) => {
              if (c instanceof THREE.Mesh) {
                c.castShadow = false;
                c.receiveShadow = false;
                c.userData.sharedGeometry = true;
                if (Array.isArray(c.material)) {
                  c.material = c.material.map((m) => m.clone());
                } else if (c.material) {
                  c.material = c.material.clone();
                }
              }
            });
            applyTexture(clone);
            clone.scale.setScalar(0.8);
            clone.position.set(0, 0.06, 0.42);
            clone.rotation.set(-0.38, Math.PI, 0);
            const attachParent = actor.rig.body ?? actor.rig.root;
            attachParent.add(clone);
            actor.holdingMapNode = clone;
          }
        }
        if (actor.holdingMapNode) {
          actor.holdingMapNode.visible = true;
        }
      } else if (actor.holdingMapNode) {
        actor.holdingMapNode.visible = false;
      }
    }
  }

  public syncWalkieNodes(walkieHolderId: string | null, signalVisible: boolean): void {
    for (const actor of this.actors.values()) {
      const shouldHold = Boolean(actor.connected && walkieHolderId && actor.id === walkieHolderId);
      if (shouldHold) {
        if (!actor.holdingWalkieNode) {
          const walkie = createWalkieInstance({ held: true });
          if (walkie) {
            // Attach to left paw so it never clips the flashlight/bat on the right arm
            walkie.position.set(0, -0.14, 0.08);
            walkie.rotation.set(-0.35, 0, 0);
            const attachParent = actor.rig.leftArm ?? actor.rig.body ?? actor.rig.root;
            attachParent.add(walkie);
            actor.holdingWalkieNode = walkie;
          }
        }
        if (actor.holdingWalkieNode) {
          actor.holdingWalkieNode.visible = true;
          setWalkieSignalVisible(actor.holdingWalkieNode, signalVisible);
        }
      } else if (actor.holdingWalkieNode) {
        actor.holdingWalkieNode.visible = false;
        setWalkieSignalVisible(actor.holdingWalkieNode, false);
      }
    }
  }

  private setGhostVisual(actor: RemotePlayerActor, ghost: boolean): void {
    if (actor.isGhost === ghost) return;
    actor.isGhost = ghost;
    const spriteMat = actor.nameplate.material as THREE.SpriteMaterial;
    spriteMat.opacity = ghost ? 0.55 : 0.94;
  }

  private removeActor(id: string): void {
    const actor = this.actors.get(id);
    if (!actor) return;
    this.group.remove(actor.rig.root);
    this.group.remove(actor.nameplate);
    if (actor.holdingMapNode) {
      actor.holdingMapNode.traverse((c) => {
        if (c instanceof THREE.Mesh) {
          if (!c.userData?.sharedGeometry) {
            c.geometry?.dispose();
          }
          const mats = Array.isArray(c.material) ? c.material : [c.material];
          for (const m of mats) m?.dispose();
        }
      });
      actor.holdingMapNode.parent?.remove(actor.holdingMapNode);
      actor.holdingMapNode = null;
    }
    if (actor.carriedFuseNode) {
      actor.carriedFuseNode.parent?.remove(actor.carriedFuseNode);
      actor.carriedFuseNode = null;
    }
    if (actor.holdingWalkieNode) {
      actor.holdingWalkieNode.parent?.remove(actor.holdingWalkieNode);
      actor.holdingWalkieNode = null;
    }
    disposeCharacterRig(actor.rig);
    actor.nameplateTex.dispose();
    (actor.nameplate.material as THREE.SpriteMaterial).dispose();
    this.actors.delete(id);
  }

  public resetInterpolationAfterTabResume(estimatedServerTime: number): void {
    for (const actor of this.actors.values()) {
      if (actor.samples.length > 1) {
        const latest = actor.samples[actor.samples.length - 1];
        actor.samples = [{ ts: estimatedServerTime - INTERP_DELAY_MS, data: latest.data }];
      }
    }
  }

  public update(
    dt: number,
    elapsed: number,
    estimatedServerTime: number,
    cameraPos: THREE.Vector3,
    world: WorldAdapter,
    audio: RetroSynthAudio,
  ): void {
    const renderTs = estimatedServerTime - INTERP_DELAY_MS;

    // Reset all pooled flashlights each frame before assigning to active remote cats
    for (let i = 0; i < this.lightPool.length; i++) {
      this.lightPool[i].spot.intensity = 0;
      this.lightPool[i].beamCone.visible = false;
    }

    let slotIdx = 0;
    for (const actor of this.actors.values()) {
      actor.prevPos.copy(actor.pos);

      // 1. Interpolate snapshot at 120 ms behind server time
      const samples = actor.samples;
      if (samples.length > 0 && actor.connected) {
        // Trim samples older than needed while keeping one bracket sample before renderTs
        while (samples.length > 2 && samples[1].ts <= renderTs) {
          samples.shift();
        }

        let s0 = samples[0];
        let s1 = samples[samples.length - 1];
        for (let i = 0; i < samples.length - 1; i++) {
          if (samples[i].ts <= renderTs && samples[i + 1].ts >= renderTs) {
            s0 = samples[i];
            s1 = samples[i + 1];
            break;
          }
        }

        if (renderTs <= s0.ts || s0 === s1) {
          const d = s0.data;
          actor.pos.set(d.x, d.y, d.z);
          actor.yaw = d.yaw;
          actor.pitch = d.pitch;
          actor.postura = d.postura;
          actor.aplastado = d.aplastado;
          actor.moveMag = d.moveMag;
          actor.isSprinting = d.isSprinting;
          actor.flashlightOn = d.flashlightOn;
          actor.flashlightFocused = d.flashlightFocused;
          actor.holdingMap = Boolean(d.holdingMap);
          actor.animPhase = d.animPhase;
        } else if (renderTs >= s1.ts) {
          const d = s1.data;
          const catchup = 1 - Math.exp(-14 * dt);
          actor.pos.x += (d.x - actor.pos.x) * catchup;
          actor.pos.y += (d.y - actor.pos.y) * catchup;
          actor.pos.z += (d.z - actor.pos.z) * catchup;
          actor.yaw = lerpAngle(actor.yaw, d.yaw, catchup);
          actor.pitch += (d.pitch - actor.pitch) * catchup;
          actor.postura = d.postura;
          actor.aplastado = d.aplastado;
          actor.moveMag = d.moveMag;
          actor.isSprinting = d.isSprinting;
          actor.flashlightOn = d.flashlightOn;
          actor.flashlightFocused = d.flashlightFocused;
          actor.holdingMap = Boolean(d.holdingMap);
          actor.animPhase = d.animPhase;
        } else {
          const span = Math.max(1, s1.ts - s0.ts);
          const t = THREE.MathUtils.clamp((renderTs - s0.ts) / span, 0, 1);
          const a = s0.data;
          const b = s1.data;
          actor.pos.set(
            THREE.MathUtils.lerp(a.x, b.x, t),
            THREE.MathUtils.lerp(a.y, b.y, t),
            THREE.MathUtils.lerp(a.z, b.z, t),
          );
          actor.yaw = lerpAngle(a.yaw, b.yaw, t);
          actor.pitch = THREE.MathUtils.lerp(a.pitch, b.pitch, t);
          actor.postura = t < 0.5 ? a.postura : b.postura;
          actor.aplastado = THREE.MathUtils.lerp(a.aplastado, b.aplastado, t);
          actor.moveMag = THREE.MathUtils.lerp(a.moveMag, b.moveMag, t);
          actor.isSprinting = t < 0.5 ? a.isSprinting : b.isSprinting;
          actor.flashlightOn = t < 0.5 ? a.flashlightOn : b.flashlightOn;
          actor.flashlightFocused = t < 0.5 ? a.flashlightFocused : b.flashlightFocused;
          actor.holdingMap = Boolean(t < 0.5 ? a.holdingMap : b.holdingMap);
          actor.animPhase = THREE.MathUtils.lerp(a.animPhase, b.animPhase, t);
        }
      } else if (!actor.connected) {
        actor.moveMag = 0;
        actor.isSprinting = false;
        actor.holdingMap = false;
      }

      // Compute actual horizontal displacement & walk direction relative to facing yaw
      const stepDx = actor.pos.x - actor.prevPos.x;
      const stepDz = actor.pos.z - actor.prevPos.z;
      const stepDist = Math.hypot(stepDx, stepDz);
      let walkBackward = false;
      if (stepDist > 0.002) {
        const fwdDot = stepDx * Math.sin(actor.yaw) + stepDz * Math.cos(actor.yaw);
        walkBackward = fwdDot < -stepDist * 0.25;
      }

      // Smooth posture blend weights
      const postureStep = dt / 0.22;
      const targetCrouch = actor.postura === 'agachado' ? 1 : 0;
      const targetProne = actor.postura === 'acostado' ? 1 : 0;
      actor.crouchWeight += THREE.MathUtils.clamp(targetCrouch - actor.crouchWeight, -postureStep, postureStep);
      actor.proneWeight += THREE.MathUtils.clamp(targetProne - actor.proneWeight, -postureStep, postureStep);

      actor.rig.root.position.copy(actor.pos);
      actor.rig.root.rotation.set(0, actor.yaw, 0);

      animateCatRig(actor.rig, {
        dt,
        elapsed,
        animPhase: actor.animPhase,
        moveMag: actor.moveMag,
        isSprinting: actor.isSprinting,
        postura: actor.postura,
        crouchWeight: actor.crouchWeight,
        proneWeight: actor.proneWeight,
        aplastado: actor.aplastado,
        dangerLevel: 0,
        holdingFlashlight: !actor.holdingMap,
        flashlightOn: actor.flashlightOn && actor.connected && !actor.holdingMap,
        flashlightFocused: actor.flashlightFocused && actor.connected && !actor.holdingMap,
        aimTwistYaw: 0,
        aimPitch: actor.holdingMap ? -0.65 : actor.pitch,
        walkBackward,
      });

      // Positional footsteps on stride crossings
      if (actor.connected && actor.moveMag > 0.08) {
        const stride = Math.floor(actor.animPhase / Math.PI);
        if (stride !== actor.lastFootstepStride) {
          actor.lastFootstepStride = stride;
          const distToCam = cameraPos.distanceTo(actor.pos);
          if (distToCam <= FOOTSTEP_AUDIBLE_DIST) {
            const pace = actor.isSprinting
              ? 'sprint'
              : actor.postura === 'acostado'
                ? 'prone'
                : actor.postura === 'agachado'
                  ? 'crouch'
                  : 'walk';
            audio.playCatFootstep(pace, { x: actor.pos.x, y: actor.pos.y, z: actor.pos.z });
          }
        }
      } else {
        actor.lastFootstepStride = Math.floor(actor.animPhase / Math.PI);
      }

      // Fade remote cat smoothly when within < 1.3 m of camera (combined with ghost translucency if disconnected)
      const centerY =
        actor.postura === 'acostado' ? 0.28 : actor.postura === 'agachado' ? 0.5 : 0.78;
      this._headWorld.set(actor.pos.x, actor.pos.y + centerY, actor.pos.z);
      const bodyCamDist = cameraPos.distanceTo(this._headWorld);
      const camOpacity =
        bodyCamDist < CAM_FADE_START_DIST
          ? THREE.MathUtils.clamp(
              (bodyCamDist - CAM_FADE_END_DIST) / (CAM_FADE_START_DIST - CAM_FADE_END_DIST),
              0,
              1,
            )
          : 1.0;
      setCharacterRigCameraFade(actor.rig, camOpacity, actor.connected ? 1.0 : 0.4);

      // Nameplate placement, distance (< 25 m), and line-of-sight visibility check
      const headOffset =
        actor.postura === 'acostado' ? 0.42 : actor.postura === 'agachado' ? 0.88 : actor.rig.height + 0.28;
      this._headWorld.set(actor.pos.x, actor.pos.y + headOffset, actor.pos.z);
      actor.nameplate.position.set(actor.pos.x, actor.pos.y + headOffset + 0.16, actor.pos.z);

      const camDist = cameraPos.distanceTo(this._headWorld);
      if (camDist <= NAMEPLATE_MAX_DIST && camDist > 1.05 && camOpacity > 0.25) {
        const visible = world.hasLineOfSight(
          cameraPos.x,
          cameraPos.y,
          cameraPos.z,
          this._headWorld.x,
          this._headWorld.y,
          this._headWorld.z,
        );
        actor.nameplate.visible = visible;
      } else {
        actor.nameplate.visible = false;
      }

      // Assign pooled flashlight & soft beam cone
      if (actor.connected && actor.flashlightOn && slotIdx < this.lightPool.length) {
        const poolSlot = this.lightPool[slotIdx++];
        actor.rig.root.updateMatrixWorld(true);
        if (actor.rig.flashlightTip) {
          actor.rig.flashlightTip.getWorldPosition(this._tipWorld);
        } else {
          this._tipWorld.set(actor.pos.x, actor.pos.y + 0.72, actor.pos.z);
        }

        const cosP = Math.cos(actor.pitch);
        const dirX = Math.sin(actor.yaw) * cosP;
        const dirY = -Math.sin(actor.pitch);
        const dirZ = Math.cos(actor.yaw) * cosP;

        this._beamTarget.set(
          this._tipWorld.x + dirX * 10,
          this._tipWorld.y + dirY * 10,
          this._tipWorld.z + dirZ * 10,
        );

        poolSlot.spot.position.copy(this._tipWorld);
        poolSlot.target.position.copy(this._beamTarget);
        poolSlot.target.updateMatrixWorld(true);
        poolSlot.spot.intensity = actor.flashlightFocused ? 22 : 12;
        poolSlot.spot.angle = actor.flashlightFocused ? Math.PI / 8.5 : Math.PI / 5.0;
        poolSlot.spot.distance = actor.flashlightFocused ? 26 : 19;
        poolSlot.spot.castShadow = this.quality === 'high' && !this.isSoftwareGl;

        poolSlot.beamCone.visible = true;
        poolSlot.beamCone.position.copy(this._tipWorld);
        poolSlot.beamCone.lookAt(this._beamTarget);
        poolSlot.beamCone.scale.set(
          actor.flashlightFocused ? 0.65 : 1.0,
          actor.flashlightFocused ? 0.65 : 1.0,
          actor.flashlightFocused ? 1.25 : 0.9,
        );
        setBeamMaterialOpacity(poolSlot.beamMat, actor.flashlightFocused ? 0.12 : 0.06);
      }
    }
  }

  /**
   * Soft separation between local cat and remote cats: gently nudges local player out of direct
   * overlap without ever becoming a hard blocker in tight doorways.
   */
  public applySoftSeparation(
    localPos: THREE.Vector3,
    world: WorldAdapter,
    actorRadius: number,
    postureHeight: number,
    dt: number,
  ): void {
    let pushX = 0;
    let pushZ = 0;
    for (const actor of this.actors.values()) {
      if (Math.abs(actor.pos.y - localPos.y) > 1.1) continue;
      const dx = localPos.x - actor.pos.x;
      const dz = localPos.z - actor.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < SOFT_PUSH_RADIUS && dist > 0.001) {
        const overlap = (SOFT_PUSH_RADIUS - dist) / SOFT_PUSH_RADIUS;
        const step = overlap * SOFT_PUSH_STRENGTH * dt;
        pushX += (dx / dist) * step;
        pushZ += (dz / dist) * step;
      }
    }
    if (Math.hypot(pushX, pushZ) > 0.0005) {
      const maxPush = 0.09;
      const len = Math.hypot(pushX, pushZ);
      if (len > maxPush) {
        pushX = (pushX / len) * maxPush;
        pushZ = (pushZ / len) * maxPush;
      }
      const moved = world.moveActor(
        localPos.x,
        localPos.z,
        localPos.y,
        pushX,
        pushZ,
        actorRadius,
        postureHeight,
      );
      localPos.x = moved.x;
      localPos.z = moved.z;
    }
  }

  public clear(): void {
    for (const pid of Array.from(this.actors.keys())) {
      this.removeActor(pid);
    }
    for (const slot of this.lightPool) {
      slot.spot.intensity = 0;
      slot.beamCone.visible = false;
    }
  }

  public dispose(): void {
    this.clear();
    this.beamGeo.dispose();
    for (const slot of this.lightPool) {
      slot.beamMat.dispose();
    }
    this.group.clear();
  }
}
