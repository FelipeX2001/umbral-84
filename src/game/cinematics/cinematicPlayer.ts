import { SubtitleCue } from '../types';

export function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function easeOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}

export function easeInCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * x;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export interface CinematicCue<TCtx> {
  at: number;
  run: (ctx: TCtx) => void;
}

export interface CinematicSubtitleWindow<TCtx> {
  start: number;
  end: number;
  get: (ctx: TCtx) => SubtitleCue;
}

export interface CinematicShot<TCtx> {
  id: string;
  phaseLabel: string;
  duration: number;
  onEnter?: (ctx: TCtx) => void;
  onUpdate: (ctx: TCtx, localTime: number, dt: number, globalTime: number) => void;
  cues?: CinematicCue<TCtx>[];
  subtitles?: CinematicSubtitleWindow<TCtx>[];
}

export interface CinematicPlaybackState {
  progress: number;
  phaseLabel: string;
  subtitle: SubtitleCue | null;
  dangerLevel: number;
  fadeAlpha: number;
  finished: boolean;
  activeShotId: string;
}

export class CinematicPlayer<TCtx> {
  public readonly shots: CinematicShot<TCtx>[];
  public readonly totalDuration: number;

  private elapsed = 0;
  private activeShotIndex = -1;
  private firedCues = new Set<string>();
  private enteredShots = new Set<number>();

  constructor(shots: CinematicShot<TCtx>[]) {
    this.shots = shots;
    this.totalDuration = shots.reduce((sum, s) => sum + s.duration, 0);
  }

  public getElapsed(): number {
    return this.elapsed;
  }

  public reset(): void {
    this.elapsed = 0;
    this.activeShotIndex = -1;
    this.firedCues.clear();
    this.enteredShots.clear();
  }

  public update(
    dt: number,
    ctx: TCtx,
    getDanger: () => number,
    getFade: () => number,
  ): CinematicPlaybackState {
    this.elapsed = Math.min(this.totalDuration, this.elapsed + Math.max(0, dt));

    // Resolve shot index & local time
    let accum = 0;
    let targetIndex = this.shots.length - 1;
    let localTime = 0;
    for (let i = 0; i < this.shots.length; i++) {
      const s = this.shots[i];
      if (this.elapsed < accum + s.duration || i === this.shots.length - 1) {
        targetIndex = i;
        localTime = Math.min(s.duration, Math.max(0, this.elapsed - accum));
        break;
      }
      accum += s.duration;
    }

    // Ensure every entered shot (including any jumped past by a large dt) runs onEnter & cues cleanly
    if (targetIndex > this.activeShotIndex) {
      for (let i = Math.max(0, this.activeShotIndex + 1); i <= targetIndex; i++) {
        if (!this.enteredShots.has(i)) {
          this.enteredShots.add(i);
          this.shots[i].onEnter?.(ctx);
        }
        if (i < targetIndex) {
          this.fireCuesUpTo(i, this.shots[i].duration, ctx);
        }
      }
      this.activeShotIndex = targetIndex;
    }

    const activeShot = this.shots[targetIndex];
    this.fireCuesUpTo(targetIndex, localTime, ctx);
    activeShot.onUpdate(ctx, localTime, dt, this.elapsed);

    let subtitle: SubtitleCue | null = null;
    if (activeShot.subtitles) {
      for (const win of activeShot.subtitles) {
        if (localTime >= win.start && localTime <= win.end) {
          subtitle = win.get(ctx);
          break;
        }
      }
    }

    return {
      progress: this.totalDuration > 0 ? Math.min(1, this.elapsed / this.totalDuration) : 1,
      phaseLabel: activeShot.phaseLabel,
      subtitle,
      dangerLevel: getDanger(),
      fadeAlpha: getFade(),
      finished: this.elapsed >= this.totalDuration,
      activeShotId: activeShot.id,
    };
  }

  /**
   * Advances or seeks the cinematic to an authoritative external timestamp (e.g. server clock).
   * When seeking directly into the middle of an intro (late join / reconnect), runs Shot 0's
   * onEnter for cast initialization, enters the target shot, and skips stale cues older than 0.35 s.
   */
  public updateAtTime(
    targetElapsed: number,
    dt: number,
    ctx: TCtx,
    getDanger: () => number,
    getFade: () => number,
  ): CinematicPlaybackState {
    const clampedElapsed = Math.max(0, Math.min(this.totalDuration, targetElapsed));
    const isInitialSeek = this.activeShotIndex === -1 && clampedElapsed > 0.35;
    this.elapsed = clampedElapsed;

    let accum = 0;
    let targetIndex = this.shots.length - 1;
    let localTime = 0;
    for (let i = 0; i < this.shots.length; i++) {
      const s = this.shots[i];
      if (this.elapsed < accum + s.duration || i === this.shots.length - 1) {
        targetIndex = i;
        localTime = Math.min(s.duration, Math.max(0, this.elapsed - accum));
        break;
      }
      accum += s.duration;
    }

    if (isInitialSeek) {
      // Ensure shot 0 initializes the cast & level state, then enter target shot directly
      if (!this.enteredShots.has(0)) {
        this.enteredShots.add(0);
        this.shots[0].onEnter?.(ctx);
      }
      for (let i = 0; i < targetIndex; i++) {
        this.enteredShots.add(i);
        this.markCuesFiredUpTo(i, this.shots[i].duration);
      }
      if (!this.enteredShots.has(targetIndex)) {
        this.enteredShots.add(targetIndex);
        this.shots[targetIndex].onEnter?.(ctx);
      }
      // Skip stale cues that already passed before we joined
      this.markCuesFiredUpTo(targetIndex, Math.max(0, localTime - 0.35));
      this.activeShotIndex = targetIndex;
    } else if (targetIndex > this.activeShotIndex) {
      for (let i = Math.max(0, this.activeShotIndex + 1); i <= targetIndex; i++) {
        if (!this.enteredShots.has(i)) {
          this.enteredShots.add(i);
          this.shots[i].onEnter?.(ctx);
        }
        if (i < targetIndex) {
          this.fireCuesUpTo(i, this.shots[i].duration, ctx);
        }
      }
      this.activeShotIndex = targetIndex;
    }

    const activeShot = this.shots[targetIndex];
    this.fireCuesUpTo(targetIndex, localTime, ctx);
    activeShot.onUpdate(ctx, localTime, Math.max(0, dt), this.elapsed);

    let subtitle: SubtitleCue | null = null;
    if (activeShot.subtitles) {
      for (const win of activeShot.subtitles) {
        if (localTime >= win.start && localTime <= win.end) {
          subtitle = win.get(ctx);
          break;
        }
      }
    }

    return {
      progress: this.totalDuration > 0 ? Math.min(1, this.elapsed / this.totalDuration) : 1,
      phaseLabel: activeShot.phaseLabel,
      subtitle,
      dangerLevel: getDanger(),
      fadeAlpha: getFade(),
      finished: this.elapsed >= this.totalDuration,
      activeShotId: activeShot.id,
    };
  }

  private markCuesFiredUpTo(shotIndex: number, localTime: number): void {
    const cues = this.shots[shotIndex].cues;
    if (!cues) return;
    for (let c = 0; c < cues.length; c++) {
      if (localTime >= cues[c].at) {
        this.firedCues.add(`${shotIndex}:${c}`);
      }
    }
  }

  private fireCuesUpTo(shotIndex: number, localTime: number, ctx: TCtx): void {
    const cues = this.shots[shotIndex].cues;
    if (!cues) return;
    for (let c = 0; c < cues.length; c++) {
      const key = `${shotIndex}:${c}`;
      if (!this.firedCues.has(key) && localTime >= cues[c].at) {
        this.firedCues.add(key);
        cues[c].run(ctx);
      }
    }
  }
}
