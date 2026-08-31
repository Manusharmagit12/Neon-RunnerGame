import { audio } from "./audio";
import { Particles, P_DEBRIS, P_DUST, type RGB } from "./particles";
import * as K from "./config";
import { hexToRgb, mixRgb, rgbStr } from "./config";

export type Phase = "ready" | "running" | "paused" | "dying" | "over";
export type Action = "left" | "right" | "jump" | "slide";

export type Stats = {
  score: number;
  coins: number;
  dist: number;
  mult: number;
  combo: number;
  speed: number;
  speedPct: number;
  shield: number;
  magnet: number;
  boost: number;
  fps: number;
};

export type RunResult = { score: number; coins: number; dist: number };

const E_TRAIN = 0;
const E_BARRIER = 1;
const E_OVERHEAD = 2;
const E_ARCH = 3;
const E_COIN = 4;
const E_SHIELD = 5;
const E_MAGNET = 6;
const E_BOOST = 7;

type Ent = {
  kind: number;
  x: number;
  z: number;
  len: number;
  halfW: number;
  y0: number;
  y1: number;
  lane: number;
  variant: number;
  seed: number;
  gone: boolean;
  judged: boolean;
  phase: number;
};

type Building = {
  side: number;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  tone: number;
  neon: number;
};

const KIND_IS_SOLID = new Set([E_TRAIN, E_BARRIER, E_OVERHEAD]);
const COIN_RGB: RGB = hexToRgb(K.C.coin);
const HOT_RGB: RGB = hexToRgb(K.C.coinHot);
const PINK_RGB: RGB = hexToRgb(K.C.winA);
const CYAN_RGB: RGB = hexToRgb(K.C.winB);
const HAZE_RGB: RGB = hexToRgb(K.C.haze);
const TRAIN_A: RGB = hexToRgb(K.C.trainBody);
const TRAIN_B: RGB = hexToRgb(K.C.trainBody2);
const BARR_A: RGB = hexToRgb(K.C.barrier);
const OVER_A: RGB = hexToRgb(K.C.overhead);
const OVER_D: RGB = hexToRgb(K.C.overheadDark);
const BUILD_RGB: RGB = hexToRgb(K.C.building);
const BUILD_DARK: RGB = hexToRgb(K.C.buildingDark);
const PLAYER_RGB: RGB = hexToRgb(K.C.player);
const SHIELD_RGB: RGB = hexToRgb(K.C.shield);
const BOOST_RGB: RGB = hexToRgb(K.C.boost);

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(arr: T[]): T => arr[(Math.random() * arr.length) | 0];
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export class Game {
  canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  phase: Phase = "ready";

  stats: Stats = {
    score: 0,
    coins: 0,
    dist: 0,
    mult: 1,
    combo: 0,
    speed: K.BASE_SPEED,
    speedPct: 0,
    shield: 0,
    magnet: 0,
    boost: 0,
    fps: 60,
  };

  particles = new Particles();
  onPhase: (p: Phase) => void = () => {};
  onOver: (r: RunResult) => void = () => {};

  // ---- view ----
  private W = 800;
  private H = 600;
  private dpr = 1;
  private ox = 400;
  private horizon = 200;
  private focal = 800;
  private scale0 = 100;
  private skyGrad: CanvasGradient | null = null;
  private roadGrad: CanvasGradient | null = null;
  private hazeGrad: CanvasGradient | null = null;
  private vignette: CanvasGradient | null = null;
  private auraGrad: CanvasGradient | null = null;
  private stars: Float32Array = new Float32Array(0);

  // ---- run state ----
  private speed = K.BASE_SPEED;
  private targetLane = 1;
  private px = 0;
  private py = 0;
  private vy = 0;
  private grounded = true;
  private slideT = 0;
  private curH = K.PLAYER_H;
  private runPhase = 0;
  private scroll = 0;
  private startT = 0;
  private deadT = 0;
  private camZoom = 1;
  private timeScale = 1;
  private freeze = 0;
  private jumpBuffer = 0;
  private wantSlide = false;
  private shieldT = 0;
  private magnetT = 0;
  private boostT = 0;
  private comboT = 0;
  private comboCount = 0;
  private mult = 1;
  private nextMilestone = 500;
  private shake = 0;
  private shakeX = 0;
  private shakeY = 0;
  private flash = 0;
  private flashColor: RGB = [255, 255, 255];
  private trail: number[] = [];
  private coinsRun = 0;

  private items: Ent[] = [];
  private pool: Ent[] = [];
  private buildings: Building[] = [];
  private nextSpawnZ = 0;
  private archCursor = 0;
  private lampCursor = 0;

  // ---- loop ----
  private raf = 0;
  private last = 0;
  private acc = 0;
  private fpsAcc = 0;
  private fpsN = 0;

  /* ================= lifecycle ================= */

  mount(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.resize();
    this.resetWorld();
    this.last = performance.now() / 1000;
    this.raf = requestAnimationFrame(this.loop);
  }

  unmount() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  resize() {
    const c = this.canvas;
    if (!c) return;
    const rect = c.getBoundingClientRect();
    const cssW = Math.max(320, rect.width || window.innerWidth);
    const cssH = Math.max(360, rect.height || window.innerHeight);
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (cssW * cssH * dpr * dpr > 2_600_000) {
      dpr = Math.max(1, Math.sqrt(2_600_000 / (cssW * cssH)));
    }
    this.W = cssW;
    this.H = cssH;
    this.dpr = dpr;
    c.width = Math.round(cssW * dpr);
    c.height = Math.round(cssH * dpr);

    const ref = Math.min(cssW, cssH * 1.15);
    this.scale0 = ref * 0.142;
    this.focal = this.scale0 * K.CAM_BACK;
    this.ox = cssW / 2;
    this.horizon = cssH * 0.84 - K.CAM_H * this.scale0;

    const ctx = this.ctx;
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const g = ctx.createLinearGradient(0, 0, 0, Math.max(1, this.horizon + 4));
      g.addColorStop(0, K.C.skyTop);
      g.addColorStop(0.45, K.C.skyMid);
      g.addColorStop(0.82, K.C.skyLow);
      g.addColorStop(1, "#b8337a");
      this.skyGrad = g;

      const r = ctx.createLinearGradient(0, this.horizon, 0, cssH);
      r.addColorStop(0, "#2b1a55");
      r.addColorStop(0.25, K.C.road);
      r.addColorStop(1, "#0a0620");
      this.roadGrad = r;

      const h = ctx.createLinearGradient(0, this.horizon - cssH * 0.16, 0, this.horizon + cssH * 0.1);
      h.addColorStop(0, rgbStr(HAZE_RGB, 0));
      h.addColorStop(0.55, rgbStr(HAZE_RGB, 0.55));
      h.addColorStop(1, rgbStr(HAZE_RGB, 0));
      this.hazeGrad = h;

      const v = ctx.createRadialGradient(
        this.ox,
        cssH * 0.55,
        Math.min(cssW, cssH) * 0.28,
        this.ox,
        cssH * 0.55,
        Math.max(cssW, cssH) * 0.78,
      );
      v.addColorStop(0, "rgba(0,0,0,0)");
      v.addColorStop(1, "rgba(4,2,16,0.72)");
      this.vignette = v;

      const a = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      a.addColorStop(0, "rgba(125,249,255,0.34)");
      a.addColorStop(0.55, "rgba(125,249,255,0.10)");
      a.addColorStop(1, "rgba(125,249,255,0)");
      this.auraGrad = a;
    }

    // stars
    const n = 90;
    const s = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      s[i * 4] = Math.random();
      s[i * 4 + 1] = Math.random() * 0.62;
      s[i * 4 + 2] = rnd(0.6, 2.1);
      s[i * 4 + 3] = Math.random() * Math.PI * 2;
    }
    this.stars = s;
  }

  /* ================= state machine ================= */

  private setPhase(p: Phase) {
    if (this.phase === p) return;
    this.phase = p;
    this.onPhase(p);
  }

  private resetWorld() {
    this.items.length = 0;
    for (const p of this.pool) p.gone = true;
    this.particles.clear();
    this.speed = K.BASE_SPEED;
    this.targetLane = 1;
    this.px = 0;
    this.py = 0;
    this.vy = 0;
    this.grounded = true;
    this.slideT = 0;
    this.curH = K.PLAYER_H;
    this.scroll = 0;
    this.shieldT = this.magnetT = this.boostT = 0;
    this.comboT = this.comboCount = 0;
    this.mult = 1;
    this.coinsRun = 0;
    this.camZoom = 1;
    this.timeScale = 1;
    this.freeze = 0;
    this.shake = 0;
    this.flash = 0;
    this.deadT = 0;
    this.trail.length = 0;
    this.nextMilestone = 500;
    this.nextSpawnZ = 104;
    this.archCursor = 30;
    this.lampCursor = 14;
    this.buildings.length = 0;
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < 18; i++) {
        this.buildings.push(this.makeBuilding(side, i * 19 + rnd(0, 6)));
      }
    }
    // opening coin trail: instant dopamine + teaches the collect loop
    this.coinLine(1, 30, 9, 2.6);
    this.coinLine(0, 56, 4, 2.6);
    this.coinLine(2, 56, 4, 2.6);
    this.ent(E_MAGNET, K.LANES[1], 82, 0.1, 0.62, 1.15, 1.15);

    this.stats.score = 0;
    this.stats.coins = 0;
    this.stats.dist = 0;
    this.stats.mult = 1;
    this.stats.combo = 0;
    this.stats.speed = K.BASE_SPEED;
    this.stats.speedPct = 0;
    this.stats.shield = 0;
    this.stats.magnet = 0;
    this.stats.boost = 0;
  }

  private makeBuilding(side: number, z: number): Building {
    return {
      side,
      x: side * rnd(6.4, 13),
      z,
      w: rnd(3.2, 7),
      d: rnd(6, 14),
      h: rnd(5, 26) * (Math.random() < 0.16 ? 1.7 : 1),
      tone: Math.random(),
      neon: Math.random() < 0.5 ? 0 : Math.random() < 0.5 ? 1 : 2,
    };
  }

  /** Enter the ready/attract screen. */
  toReady() {
    this.resetWorld();
    this.setPhase("ready");
  }

  startRun() {
    this.resetWorld();
    this.startT = 0;
    this.setPhase("running");
    audio.init();
    audio.startMusic();
  }

  togglePause() {
    if (this.phase === "running") {
      this.setPhase("paused");
      audio.stopMusic(0.2);
      audio.ui();
    } else if (this.phase === "paused") {
      this.setPhase("running");
      this.last = performance.now() / 1000;
      audio.startMusic();
      audio.ui();
    }
  }

  pause() {
    if (this.phase === "running") {
      this.setPhase("paused");
      audio.stopMusic(0.2);
    }
  }

  /* ================= input ================= */

  input(a: Action) {
    if (this.phase === "ready") {
      if (a === "jump") this.startRun();
      return;
    }
    if (this.phase !== "running") return;

    if (a === "left" || a === "right") {
      const dir = a === "left" ? -1 : 1;
      const next = clamp(this.targetLane + dir, 0, 2);
      if (next !== this.targetLane) {
        this.targetLane = next;
        audio.lane();
        this.puff(this.px, 0.1, 6, 0.55);
      } else {
        this.shake = Math.max(this.shake, 2.2);
        audio.lane();
      }
      return;
    }

    if (a === "jump") {
      if (this.grounded) {
        if (this.slideT > 0) this.slideT = 0;
        this.vy = K.JUMP_V;
        this.grounded = false;
        audio.jump();
        this.puff(this.px, 0.08, 10, 0.9);
        this.particles.burst(this.px, 0.1, 0, 6, CYAN_RGB, 3.2, {
          size: 0.1,
          life: 0.4,
          grav: -14,
          kind: P_DUST,
        });
      } else {
        this.jumpBuffer = 0.16;
      }
      return;
    }

    if (a === "slide") {
      if (this.grounded) {
        this.slideT = K.SLIDE_TIME;
        audio.slide();
        this.puff(this.px, 0.06, 14, 1.3);
        this.shake = Math.max(this.shake, 2.5);
      } else {
        this.vy = Math.min(this.vy, -12);
        this.wantSlide = true;
      }
    }
  }

  /* ================= main loop ================= */

  private loop = (ts: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const now = ts / 1000;
    let frame = now - this.last;
    if (frame > 0.2) frame = 0.2;
    this.last = now;

    this.fpsAcc += frame;
    this.fpsN++;
    if (this.fpsAcc > 0.5) {
      this.stats.fps = Math.round(this.fpsN / this.fpsAcc);
      this.fpsAcc = 0;
      this.fpsN = 0;
    }

    if (this.freeze > 0) {
      this.freeze -= frame;
    } else if (this.phase === "over") {
      this.particles.update(frame, this.speed * 0.25);
    } else if (this.phase !== "paused") {
      this.acc += frame * this.timeScale;
      const step = 1 / 120;
      let n = 0;
      while (this.acc >= step && n < 8) {
        this.update(step);
        this.acc -= step;
        n++;
      }
      if (n >= 8) this.acc = 0;
    }

    this.render(frame);
  };

  private update(dt: number) {
    const running = this.phase === "running";
    const dying = this.phase === "dying";
    const ready = this.phase === "ready";
    if (!running && !dying && !ready) return;

    // ---- speed ramp ----
    if (running) {
      this.startT += dt;
      const rollIn = lerp(0.62, 1, clamp(this.startT / 1.8, 0, 1));
      const target = lerp(K.BASE_SPEED, K.MAX_SPEED, clamp((this.startT - 2) / 72, 0, 1));
      this.speed = Math.min(K.MAX_SPEED, target * rollIn);
      if (this.boostT > 0) this.speed = Math.min(K.MAX_SPEED * 1.3, this.speed * 1.32);
    } else if (ready) {
      this.speed = 17;
    } else {
      this.speed *= Math.pow(0.5, dt * 1.6);
    }

    const dz = this.speed * dt;
    this.scroll += dz;
    if (running) {
      this.stats.dist += dz;
      this.stats.score += dz * 1.1 * this.mult;
    }

    // ---- player vertical ----
    if (!this.grounded) {
      this.vy += K.GRAVITY * dt;
      this.py += this.vy * dt;
      if (this.py <= 0) {
        this.py = 0;
        this.vy = 0;
        this.grounded = true;
        audio.land();
        this.puff(this.px, 0.06, 9, 1.1);
        this.shake = Math.max(this.shake, 1.6);
        if (this.jumpBuffer > 0) {
          this.jumpBuffer = 0;
          this.vy = K.JUMP_V;
          this.grounded = false;
          audio.jump();
        } else if (this.wantSlide) {
          this.wantSlide = false;
          this.slideT = K.SLIDE_TIME * 0.8;
          audio.slide();
        }
      }
    }
    if (this.jumpBuffer > 0) this.jumpBuffer -= dt;
    if (this.slideT > 0) {
      this.slideT -= dt;
      if (Math.random() < dt * 40) {
        this.particles.spawn(this.px + rnd(-0.3, 0.3), 0.08, 0.4, {
          vx: rnd(-2, 2),
          vy: rnd(1, 4),
          vz: rnd(4, 12),
          color: CYAN_RGB,
          size: 0.12,
          life: 0.4,
          grav: -18,
          kind: P_DUST,
        });
      }
    }
    this.curH = this.slideT > 0 ? K.SLIDE_H : K.PLAYER_H;

    // ---- lateral ----
    const tx = K.LANES[this.targetLane];
    this.px += (tx - this.px) * Math.min(1, K.LANE_LERP * dt);

    // ---- timers ----
    if (this.shieldT > 0) this.shieldT -= dt;
    if (this.magnetT > 0) this.magnetT -= dt;
    if (this.boostT > 0) this.boostT -= dt;
    if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) {
        this.comboCount = 0;
        this.mult = 1;
        this.coinsRun = 0;
      }
    }

    this.runPhase += dt * (5.5 + this.speed * 0.36);

    // ---- world scroll ----
    for (const b of this.buildings) {
      b.z -= dz;
      if (b.z < -K.CAM_BACK - b.d - 4) {
        const nb = this.makeBuilding(b.side, b.z + 18 * 19);
        Object.assign(b, nb);
      }
    }

    for (const it of this.items) it.z -= dz;
    this.nextSpawnZ -= dz;
    this.archCursor -= dz;
    this.lampCursor -= dz;
    if (this.archCursor < K.VIEW_DIST) {
      this.spawnArch(this.archCursor);
      this.archCursor += 52;
    }
    if (this.lampCursor < K.VIEW_DIST) {
      this.spawnLamps(this.lampCursor);
      this.lampCursor += 26;
    }
    if (running) this.genPatterns();

    // ---- collisions & pickups ----
    if (running) this.judge(dt);
    if (dying) {
      this.deadT += dt;
      this.py = Math.max(0, this.py + this.vy * dt);
      this.vy += K.GRAVITY * 0.55 * dt;
    }

    // ---- cull ----
    let w = 0;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (!it.gone && it.z > -K.CAM_BACK - 2) this.items[w++] = it;
    }
    this.items.length = w;

    // ---- particles ----
    this.particles.update(dt, this.speed);

    // ---- run dust ----
    if ((this.grounded && this.slideT <= 0) || ready) {
      if (Math.random() < dt * 34) {
        this.particles.spawn(this.px + rnd(-0.25, 0.25), 0.05, 0.3, {
          vx: rnd(-1.6, 1.6),
          vy: rnd(0.6, 3),
          vz: rnd(2, 8),
          color: CYAN_RGB,
          size: 0.1,
          life: 0.35,
          grav: -16,
          kind: P_DUST,
        });
      }
    }

    // ---- boost trail ----
    if (this.boostT > 0 || this.magnetT > 0) {
      this.trail.push(this.px, this.py, this.slideT > 0 ? 0.4 : 0.9);
      if (this.trail.length > 33) this.trail.splice(0, 3);
    } else if (this.trail.length) {
      this.trail.splice(0, 3);
    }

    // ---- milestones ----
    if (running && this.stats.dist > this.nextMilestone) {
      this.nextMilestone += 500;
      audio.milestone();
      this.pop("!", `${Math.floor(this.stats.dist / 500) * 500}m`, "#7df9ff", 30);
      this.shake = Math.max(this.shake, 5);
    }

    // ---- stats ----
    this.stats.speed = this.speed;
    this.stats.speedPct = clamp((this.speed - K.BASE_SPEED * 0.6) / (K.MAX_SPEED - K.BASE_SPEED * 0.6), 0, 1);
    this.stats.mult = this.mult;
    this.stats.combo = this.comboT > 0 ? clamp(this.comboT / K.COMBO_WINDOW, 0, 1) : 0;
    this.stats.shield = Math.max(0, this.shieldT / K.SHIELD_TIME);
    this.stats.magnet = Math.max(0, this.magnetT / K.MAGNET_TIME);
    this.stats.boost = Math.max(0, this.boostT / K.BOOST_TIME);

    if (dying && this.deadT > 0.34) {
      this.setPhase("over");
      audio.stopMusic(0.8);
      this.onOver({
        score: Math.floor(this.stats.score),
        coins: this.stats.coins,
        dist: Math.floor(this.stats.dist),
      });
    }
  }

  /* ================= spawning ================= */

  private ent(kind: number, x: number, z: number, len: number, halfW: number, y0: number, y1: number): Ent {
    let e = this.pool.pop();
    if (!e) {
      e = {
        kind,
        x,
        z,
        len,
        halfW,
        y0,
        y1,
        lane: 1,
        variant: 0,
        seed: 0,
        gone: false,
        judged: false,
        phase: 0,
      };
    }
    e.kind = kind;
    e.x = x;
    e.z = z;
    e.len = len;
    e.halfW = halfW;
    e.y0 = y0;
    e.y1 = y1;
    e.lane = 1;
    e.variant = (Math.random() * 3) | 0;
    e.seed = Math.random() * 6.28;
    e.gone = false;
    e.judged = false;
    e.phase = 0;
    this.items.push(e);
    return e;
  }

  private recycle(e: Ent) {
    e.gone = true;
    if (this.pool.length < 120) this.pool.push(e);
  }

  private spawnArch(z: number) {
    const a = this.ent(E_ARCH, 0, z, 1.6, K.LANES[2] + 1.9, 0, 5.6);
    a.variant = 0;
  }

  private spawnLamps(z: number) {
    for (let s = -1; s <= 1; s += 2) {
      this.ent(E_ARCH, s * 5.6, z, 0.3, 0.18, 0, 4.4).variant = 1;
    }
  }

  private coin(x: number, z: number, y = 0.95) {
    this.ent(E_COIN, x, z, 0.1, 0.5, y, y);
  }

  private coinLine(lane: number, z: number, n: number, step = 2.4, y = 0.95) {
    for (let i = 0; i < n; i++) this.coin(K.LANES[lane], z + i * step, y);
  }

  private coinArc(lane: number, z: number, n = 7, step = 2.1, peak = 2.0) {
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0 : i / (n - 1);
      this.coin(K.LANES[lane], z + i * step, 0.9 + Math.sin(t * Math.PI) * peak);
    }
  }

  private diff() {
    return clamp((this.speed - K.BASE_SPEED) / (K.MAX_SPEED - K.BASE_SPEED), 0, 1);
  }

  private genPatterns() {
    let guard = 0;
    while (this.nextSpawnZ < K.VIEW_DIST && guard++ < 12) {
      const len = this.spawnPattern(this.nextSpawnZ);
      const gap = Math.max(15, this.speed * 0.42) + rnd(2, 12);
      this.nextSpawnZ += len + gap;
    }
  }

  private spawnPattern(z: number): number {
    const d = this.diff();
    const laneA = (Math.random() * 3) | 0;
    const others = [0, 1, 2].filter((l) => l !== laneA);
    const laneB = pick(others);
    const laneC = 3 - laneA - laneB;

    const bag: number[] = [1, 1, 4, 5, 6, 3];
    if (d > 0.12) bag.push(2, 2, 7, 8);
    if (d > 0.35) bag.push(2, 7, 8, 9);
    if (d > 0.6) bag.push(2, 8, 9, 9);
    if (this.stats.dist < 140) {
      bag.length = 0;
      bag.push(4, 5, 1, 3, 1);
    }

    const kind = pick(bag);
    switch (kind) {
      case 1: {
        // single train + coin lane
        const len = rnd(13, 24);
        this.ent(E_TRAIN, K.LANES[laneA], z, len, 1.05, 0, 3.05);
        if (Math.random() < 0.75) this.coinLine(laneB, z + rnd(0, 4), 6, 2.4);
        if (Math.random() < 0.4) this.coinLine(laneC, z + rnd(0, 6), 4, 2.4);
        return len;
      }
      case 2: {
        // two trains, one open lane
        const len = rnd(15, 27);
        this.ent(E_TRAIN, K.LANES[laneA], z, len, 1.05, 0, 3.05);
        this.ent(E_TRAIN, K.LANES[laneB], z + rnd(-2, 3), len * rnd(0.7, 1.1), 1.05, 0, 3.05);
        this.coinLine(laneC, z + rnd(0, 3), Math.floor(len / 2.6), 2.6);
        return len;
      }
      case 3: {
        // hurdle row (jump)
        for (let l = 0; l < 3; l++) this.ent(E_BARRIER, K.LANES[l], z, 1.1, 1.05, 0, 1.02);
        this.coinArc(laneA, z - 5, 7, 2.0, 1.5);
        return 11;
      }
      case 4: {
        // duck row (slide)
        this.ent(E_OVERHEAD, 0, z, 1.4, K.LANES[2] + 1.5, 1.22, 3.1);
        this.coinLine(laneA, z - 2, 5, 2.0, 0.62);
        return 10;
      }
      case 5: {
        // coin run / breather
        this.coinLine(laneA, z, 8, 2.3);
        if (Math.random() < 0.5) this.coinLine(laneB, z + 10, 5, 2.3);
        return 20;
      }
      case 6: {
        // mixed: barrier + train
        const len = rnd(12, 18);
        this.ent(E_TRAIN, K.LANES[laneA], z, len, 1.05, 0, 3.05);
        this.ent(E_BARRIER, K.LANES[laneB], z + rnd(2, 6), 1.1, 1.05, 0, 1.02);
        this.coinLine(laneC, z + 2, 6, 2.4);
        return len;
      }
      case 7: {
        // slalom
        this.ent(E_BARRIER, K.LANES[0], z, 1.1, 1.05, 0, 1.02);
        this.ent(E_BARRIER, K.LANES[2], z + 13, 1.1, 1.05, 0, 1.02);
        this.coinLine(1, z + 1, 4, 2.2);
        this.coinLine(1, z + 14, 4, 2.2);
        return 22;
      }
      case 8: {
        // gauge: two side trains, open middle
        const len = rnd(16, 26);
        this.ent(E_TRAIN, K.LANES[0], z, len, 1.05, 0, 3.05);
        this.ent(E_TRAIN, K.LANES[2], z + rnd(0, 2), len * 0.9, 1.05, 0, 3.05);
        this.coinLine(1, z + 2, Math.floor(len / 2.5), 2.5);
        return len;
      }
      case 9: {
        // powerup + light obstacles
        const pu = pick([E_SHIELD, E_MAGNET, E_BOOST]);
        this.ent(pu, K.LANES[laneA], z, 0.1, 0.62, 1.15, 1.15);
        if (Math.random() < 0.6) this.ent(E_BARRIER, K.LANES[laneB], z + 8, 1.1, 1.05, 0, 1.02);
        this.coinLine(laneA, z - 6, 3, 2.2);
        return 16;
      }
      default: {
        const len = rnd(13, 20);
        this.ent(E_TRAIN, K.LANES[laneA], z, len, 1.05, 0, 3.05);
        this.coinLine(laneB, z, 6, 2.4);
        return len;
      }
    }
  }

  /* ================= interactions ================= */

  private pop(_prefix: string, text: string, color: string, size = 22) {
    const s = this.scaleAt(0.4);
    const x = this.ox + this.px * s;
    const y = this.horizon + (K.CAM_H - (this.py + 2.3)) * s;
    this.particles.text(x, y, text, color, size, 1.0, -84);
  }

  private puff(x: number, y: number, n: number, power: number) {
    for (let i = 0; i < n; i++) {
      this.particles.spawn(x + rnd(-0.3, 0.3), y, rnd(-0.2, 0.4), {
        vx: rnd(-2, 2) * power,
        vy: rnd(0.5, 2.4) * power,
        vz: rnd(1, 6) * power,
        color: CYAN_RGB,
        size: 0.1,
        life: 0.34,
        grav: -14,
        kind: P_DUST,
        drag: 0.9,
      });
    }
  }

  private addCombo(n = 1) {
    this.comboCount += n;
    this.comboT = K.COMBO_WINDOW;
    this.mult = 1 + Math.min(4, Math.floor(this.comboCount / 5));
  }

  private judge(dt: number) {
    const halfW = K.PLAYER_HALF_W;
    const pz0 = -K.PLAYER_HALF_D;
    const pz1 = K.PLAYER_HALF_D;
    const pTop = this.py + this.curH;

    for (const it of this.items) {
      if (it.gone) continue;

      if (it.kind === E_COIN) {
        if (this.magnetT > 0 && it.z > -1 && it.z < 30) {
          const pull = Math.min(1, dt * 5.2);
          it.x += (this.px - it.x) * pull;
          it.y0 += (this.py + 0.9 - it.y0) * pull;
          it.z -= dt * 26;
        }
        if (
          it.z > -1.0 &&
          it.z < 1.0 &&
          Math.abs(it.x - this.px) < 0.95 &&
          it.y0 > this.py - 0.45 &&
          it.y0 < this.py + 2.15
        ) {
          this.collectCoin(it);
        }
        continue;
      }

      if (it.kind >= E_SHIELD && it.kind <= E_BOOST) {
        if (
          it.z > -1.0 &&
          it.z < 1.0 &&
          Math.abs(it.x - this.px) < 1.0 &&
          it.y0 > this.py - 0.6 &&
          it.y0 < this.py + 2.4
        ) {
          this.collectPower(it);
        }
        continue;
      }

      if (!KIND_IS_SOLID.has(it.kind)) continue;
      if (it.judged) continue;

      const zHit = it.z < pz1 && it.z + it.len > pz0;
      if (!zHit) continue;
      const dx = Math.abs(it.x - this.px);
      const xHit = dx < it.halfW + halfW;

      if (xHit) {
        let hit = false;
        if (it.kind === E_TRAIN) hit = true;
        else if (it.kind === E_BARRIER) hit = this.py < it.y1 - 0.08;
        else if (it.kind === E_OVERHEAD) hit = pTop > it.y0 + 0.04;

        if (hit) {
          if (this.boostT > 0) {
            this.smash(it);
          } else if (this.shieldT > 0) {
            this.shieldT = 0;
            this.phaseThrough(it);
          } else {
            it.judged = true;
            this.die(it);
            return;
          }
        }
      }

      // clearance bonus: "CLEAN" for vaulting/sliding in-lane, "NEAR MISS" for shaving past
      if (!it.judged && !it.gone) {
        it.judged = true;
        const edge = it.halfW + halfW;
        const inLane = dx < edge + 0.05;
        const adjacent = dx < edge + 1.2;
        const clean = (it.kind === E_BARRIER || it.kind === E_OVERHEAD) && inLane;
        const near = (it.kind === E_TRAIN || it.kind === E_BARRIER) && !inLane && adjacent;
        if (clean || near) {
          const v = Math.floor(K.NEAR_MISS_VALUE * this.mult);
          this.stats.score += v;
          this.addCombo();
          audio.lane();
          this.pop("", clean ? "CLEAN!" : "NEAR MISS", clean ? "#7df9ff" : "#ff8ac4", clean ? 24 : 22);
          this.shake = Math.max(this.shake, 3.2);
          this.particles.burst(this.px, 0.7, 0.2, 6, clean ? CYAN_RGB : PINK_RGB, 3.6, {
            size: 0.1,
            life: 0.4,
            grav: -10,
          });
        }
      }
    }
  }

  private collectCoin(it: Ent) {
    this.recycle(it);
    this.stats.coins++;
    this.coinsRun++;
    const v = Math.floor(K.COIN_VALUE * this.mult);
    this.stats.score += v;
    this.addCombo();
    audio.coin(this.coinsRun);
    this.particles.burst(it.x, it.y0, it.z, 7, this.coinsRun % 3 === 0 ? HOT_RGB : COIN_RGB, 4.2, {
      size: 0.11,
      life: 0.42,
      grav: -20,
    });
    if (this.coinsRun % 5 === 0) {
      this.pop("", `x${this.mult}`, this.mult > 2 ? "#ffd23f" : "#fff6c9", 24 + this.mult * 2);
      this.shake = Math.max(this.shake, 2.4);
    }
  }

  private collectPower(it: Ent) {
    this.recycle(it);
    try {
      navigator.vibrate?.(18);
    } catch {
      /* unsupported */
    }
    if (it.kind === E_SHIELD) {
      this.shieldT = K.SHIELD_TIME;
      this.pop("", "SHIELD", "#c4b5fd", 26);
    } else if (it.kind === E_MAGNET) {
      this.magnetT = K.MAGNET_TIME;
      this.pop("", "MAGNET", "#7df9ff", 26);
    } else {
      this.boostT = K.BOOST_TIME;
      this.pop("", "BOOST!", "#ffb03a", 30);
    }
    audio.power();
    this.flash = 0.5;
    this.flashColor = it.kind === E_BOOST ? hexToRgb(K.C.boost) : it.kind === E_SHIELD ? hexToRgb(K.C.shield) : CYAN_RGB;
    this.shake = Math.max(this.shake, 6);
    this.particles.burst(it.x, it.y0, it.z, 26, CYAN_RGB, 8, { size: 0.16, life: 0.7, grav: -12 });
    this.stats.score += 120 * this.mult;
  }

  private smash(it: Ent) {
    it.judged = true;
    this.recycle(it);
    audio.smash();
    this.freeze = 0.05;
    this.shake = Math.max(this.shake, 13);
    this.flash = 0.34;
    this.flashColor = hexToRgb(K.C.boost);
    const v = Math.floor(180 * this.mult);
    this.stats.score += v;
    this.pop("", `SMASH +${v}`, "#ffb03a", 26);
    this.particles.burst(it.x, 1.2, 0, 30, hexToRgb(K.C.barrier), 11, {
      size: 0.22,
      life: 0.8,
      grav: -26,
      kind: P_DEBRIS,
    });
  }

  private phaseThrough(it: Ent) {
    it.judged = true;
    this.recycle(it);
    audio.shieldBreak();
    this.freeze = 0.06;
    this.shake = Math.max(this.shake, 11);
    this.flash = 0.42;
    this.flashColor = hexToRgb(K.C.shield);
    this.pop("", "SHIELD USED", "#c4b5fd", 24);
    this.particles.burst(it.x, 1.4, 0, 26, hexToRgb(K.C.shield), 9, {
      size: 0.18,
      life: 0.7,
      grav: -20,
      kind: P_DEBRIS,
    });
  }

  private die(it: Ent) {
    this.setPhase("dying");
    try {
      navigator.vibrate?.([28, 40, 60]);
    } catch {
      /* unsupported */
    }
    this.timeScale = 0.3;
    this.deadT = 0;
    this.vy = 8.5;
    this.grounded = false;
    this.shake = 26;
    this.flash = 0.85;
    this.flashColor = hexToRgb(K.C.danger);
    audio.crash();
    this.freeze = 0.09;
    const col: RGB = it.kind === E_TRAIN ? TRAIN_A : hexToRgb(K.C.barrier);
    this.particles.burst(this.px, 1.1, 0, 40, col, 13, {
      size: 0.22,
      life: 1.1,
      grav: -28,
      kind: P_DEBRIS,
    });
    this.particles.burst(this.px, 1.0, 0, 22, PLAYER_RGB, 9, {
      size: 0.16,
      life: 0.9,
      grav: -24,
    });
  }

  /* ================= glow sprites (cached) ================= */

  private glows = new Map<string, HTMLCanvasElement>();

  private glowSprite(key: string, rgb: RGB) {
    let c = this.glows.get(key);
    if (c) return c;
    const size = 128;
    c = document.createElement("canvas");
    c.width = c.height = size;
    const g = c.getContext("2d");
    if (g) {
      const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      grad.addColorStop(0, rgbStr(rgb, 0.8));
      grad.addColorStop(0.28, rgbStr(rgb, 0.34));
      grad.addColorStop(0.62, rgbStr(rgb, 0.08));
      grad.addColorStop(1, rgbStr(rgb, 0));
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
    }
    this.glows.set(key, c);
    return c;
  }

  private drawGlow(
    ctx: CanvasRenderingContext2D,
    key: string,
    rgb: RGB,
    x: number,
    y: number,
    r: number,
    alpha = 1,
  ) {
    if (r <= 0.5 || alpha <= 0.01) return;
    const sp = this.glowSprite(key, rgb);
    const prev = ctx.globalAlpha;
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = prev * clamp(alpha, 0, 1);
    ctx.drawImage(sp, x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = prev;
    ctx.globalCompositeOperation = "source-over";
  }

  /* ================= math helpers ================= */

  private scaleAt(z: number) {
    return this.focal / (Math.max(z, -K.CAM_BACK + 0.72) + K.CAM_BACK);
  }
  private sx(x: number, s: number) {
    return this.ox + x * s;
  }
  private sy(y: number, s: number) {
    return this.horizon + (K.CAM_H - y) * s;
  }
  private fogA(z: number) {
    if (z < K.FOG_START) return 1;
    return clamp(1 - (z - K.FOG_START) / (K.VIEW_DIST - K.FOG_START), 0, 1);
  }

  /* ================= render ================= */

  private render(frame: number) {
    const ctx = this.ctx;
    if (!ctx) return;

    // effect decay (real time)
    this.shake *= Math.pow(0.0025, frame);
    if (this.shake < 0.05) this.shake = 0;
    this.flash *= Math.pow(0.002, frame);
    if (this.phase === "dying") {
      // ease out of slow-motion while the crash settles
      this.timeScale = Math.min(0.62, this.timeScale + frame * 0.32);
    } else if (this.timeScale < 1) {
      this.timeScale = Math.min(1, this.timeScale + frame * 2);
    }

    const sh = this.shake;
    this.shakeX = (Math.random() - 0.5) * sh * 2.2;
    this.shakeY = (Math.random() - 0.5) * sh * 1.7;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.save();
    ctx.translate(this.shakeX, this.shakeY);

    const zoomTarget = this.phase === "dying" ? 1.16 : 1;
    this.camZoom = lerp(this.camZoom, zoomTarget, Math.min(1, frame * (this.phase === "dying" ? 9 : 4)));
    const zoom = this.camZoom;
    if (zoom !== 1) {
      ctx.translate(this.ox, this.horizon);
      ctx.scale(zoom, zoom);
      ctx.translate(-this.ox, -this.horizon);
    }

    this.drawSky(ctx);
    this.drawGround(ctx);
    this.drawScenery(ctx);

    // entities far -> near
    const items = this.items;
    items.sort((a, b) => b.z - a.z);
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.gone) continue;
      ctx.globalAlpha = this.fogA(it.z);
      this.drawItem(ctx, it);
    }
    ctx.globalAlpha = 1;

    if (this.phase !== "over") this.drawPlayer(ctx);

    // particles
    this.drawParticles(ctx);

    // horizon haze
    ctx.fillStyle = this.hazeGrad!;
    ctx.fillRect(0, this.horizon - this.H * 0.16, this.W, this.H * 0.26);

    this.drawSpeedLines(ctx);
    this.drawScreenText(ctx);

    ctx.restore();

    // vignette + flash (unshaken)
    ctx.fillStyle = this.vignette!;
    ctx.fillRect(0, 0, this.W, this.H);
    if (this.flash > 0.01) {
      ctx.fillStyle = rgbStr(this.flashColor, clamp(this.flash, 0, 0.8));
      ctx.fillRect(0, 0, this.W, this.H);
    }
    if (this.boostT > 0) {
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = `rgba(255,140,40,${0.05 + 0.05 * Math.sin(this.scroll)})`;
      ctx.fillRect(0, 0, this.W, this.H);
      ctx.globalCompositeOperation = "source-over";
    }
  }

  private drawSky(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = this.skyGrad!;
    ctx.fillRect(-40, -40, this.W + 80, this.horizon + 42);

    // stars
    const n = this.stars.length / 4;
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < n; i++) {
      const u = this.stars[i * 4];
      const v = this.stars[i * 4 + 1];
      const r = this.stars[i * 4 + 2];
      const ph = this.stars[i * 4 + 3];
      const tw = 0.45 + 0.55 * Math.abs(Math.sin(ph + this.scroll * 0.9));
      const x = ((u * this.W * 1.4 - this.px * 6 - this.scroll * 1.2) % (this.W * 1.4) + this.W * 1.4) % (this.W * 1.4) - this.W * 0.2;
      ctx.fillStyle = `rgba(210,225,255,${(0.5 * tw).toFixed(2)})`;
      ctx.fillRect(x, v * this.horizon, r, r);
    }
    ctx.globalCompositeOperation = "source-over";

    // sun
    const sunR = Math.min(this.W, this.H) * 0.19;
    const sunY = this.horizon - sunR * 0.32;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, this.W, this.horizon + 1);
    ctx.clip();
    this.drawGlow(ctx, "sun", [255, 96, 168], this.ox, sunY, sunR * 2.7, 0.95);
    ctx.globalCompositeOperation = "lighter";
    ctx.beginPath();
    ctx.arc(this.ox, sunY, sunR, 0, Math.PI * 2);
    const sg = ctx.createLinearGradient(0, sunY - sunR, 0, sunY + sunR);
    sg.addColorStop(0, K.C.sunCore);
    sg.addColorStop(0.55, K.C.sun);
    sg.addColorStop(1, "#ff2e88");
    ctx.fillStyle = sg;
    ctx.fill();
    // sun slats
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "rgba(38,9,74,0.85)";
    for (let i = 0; i < 6; i++) {
      const y = sunY + sunR * 0.1 + i * (sunR * 0.17);
      ctx.fillRect(this.ox - sunR, y, sunR * 2, 2 + i * 1.5);
    }
    ctx.restore();

    // skyline silhouettes (parallax, cheap rects)
    const layers = [
      { sp: 0.5, h: 0.13, col: "rgba(24,10,54,0.95)" },
      { sp: 1.1, h: 0.09, col: "rgba(16,6,38,0.98)" },
    ];
    for (const L of layers) {
      const baseY = this.horizon + 1;
      const bw = Math.max(34, this.W * 0.055);
      const off = ((this.scroll * L.sp * 1.6) % bw + bw) % bw;
      ctx.fillStyle = L.col;
      for (let x = -off - bw; x < this.W + bw; x += bw) {
        const seed = Math.abs(Math.round((x + this.scroll * L.sp * 1.6) / bw));
        const hh = this.H * L.h * (0.45 + ((seed * 9301 + 49297) % 233280) / 233280 * 0.9);
        ctx.fillRect(x, baseY - hh, bw * 0.86, hh);
      }
    }
  }

  private drawGround(ctx: CanvasRenderingContext2D) {
    const s = this.scaleAt(0);
    const roadHW = 4.3;
    // ground plane
    ctx.fillStyle = this.roadGrad!;
    ctx.fillRect(0, this.horizon, this.W, this.H - this.horizon + 2);

    // road trapezoid
    const zFar = K.VIEW_DIST;
    const sFar = this.focal / (zFar + K.CAM_BACK);
    const zNear = -K.CAM_BACK + 0.72;
    const sNear = this.focal / (zNear + K.CAM_BACK);
    ctx.beginPath();
    ctx.moveTo(this.sx(-roadHW, sNear), this.sy(0, sNear));
    ctx.lineTo(this.sx(-roadHW, sFar), this.sy(0, sFar));
    ctx.lineTo(this.sx(roadHW, sFar), this.sy(0, sFar));
    ctx.lineTo(this.sx(roadHW, sNear), this.sy(0, sNear));
    ctx.closePath();
    ctx.fillStyle = "#191238";
    ctx.fill();

    // station platforms: a bright safety edge and a darker raised shoulder make
    // the three-lane track read immediately at a glance.
    for (const side of [-1, 1]) {
      const inner = side * 4.3;
      const outer = side * 6.15;
      ctx.beginPath();
      ctx.moveTo(this.sx(inner, sNear), this.sy(0, sNear));
      ctx.lineTo(this.sx(inner, sFar), this.sy(0, sFar));
      ctx.lineTo(this.sx(outer, sFar), this.sy(0.06, sFar));
      ctx.lineTo(this.sx(outer, sNear), this.sy(0.06, sNear));
      ctx.closePath();
      ctx.fillStyle = "rgba(29,20,62,0.72)";
      ctx.fill();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = "rgba(255,210,63,0.82)";
      ctx.lineWidth = Math.max(1.5, 0.075 * s);
      ctx.beginPath();
      ctx.moveTo(this.sx(inner + side * 0.08, sNear), this.sy(0.075, sNear));
      ctx.lineTo(this.sx(inner + side * 0.08, sFar), this.sy(0.075, sFar));
      ctx.stroke();
      ctx.globalCompositeOperation = "source-over";
    }

    // overhead transit wires, converging toward the vanishing point.
    ctx.globalCompositeOperation = "lighter";
    for (const wire of [-2.25, 0, 2.25]) {
      ctx.strokeStyle = "rgba(125,227,255,0.34)";
      ctx.lineWidth = Math.max(1, 0.035 * s);
      ctx.beginPath();
      ctx.moveTo(this.sx(wire * 0.28, sFar), this.sy(4.7, sFar));
      ctx.lineTo(this.sx(wire, sNear), this.sy(4.7, sNear));
      ctx.stroke();
    }
    ctx.globalCompositeOperation = "source-over";

    // cross ties
    const SPACING = 5.4;
    const mod = this.scroll % SPACING;
    ctx.fillStyle = "rgba(90,60,160,0.16)";
    for (let i = 0; i < 34; i++) {
      const z0 = i * SPACING - mod;
      const z1 = z0 + 0.75;
      if (z0 > 165) break;
      if (z1 + K.CAM_BACK < 0.8) continue;
      const a0 = this.scaleAt(z0);
      const a1 = this.scaleAt(z1);
      ctx.beginPath();
      ctx.moveTo(this.sx(-roadHW, a0), this.sy(0, a0));
      ctx.lineTo(this.sx(-roadHW, a1), this.sy(0, a1));
      ctx.lineTo(this.sx(roadHW, a1), this.sy(0, a1));
      ctx.lineTo(this.sx(roadHW, a0), this.sy(0, a0));
      ctx.closePath();
      ctx.fill();
    }

    // lane divider dashes (neon)
    ctx.globalCompositeOperation = "lighter";
    const DASH = 3.0;
    const dmod = this.scroll % (DASH * 2);
    for (const lx of [K.LANES[0] + K.LANE_W / 2, K.LANES[2] - K.LANE_W / 2]) {
      for (let i = 0; i < 40; i++) {
        const z0 = i * DASH * 2 - dmod;
        const z1 = z0 + DASH;
        if (z1 + K.CAM_BACK < 1.2) continue;
        if (z0 > K.VIEW_DIST) break;
        const fade = this.fogA(z0);
        if (fade <= 0.02) continue;
        const a0 = this.scaleAt(z0);
        const a1 = this.scaleAt(z1);
        ctx.strokeStyle = `rgba(120,235,255,${(0.5 * fade).toFixed(2)})`;
        ctx.lineWidth = Math.max(1, 0.055 * a0);
        ctx.beginPath();
        ctx.moveTo(this.sx(lx, a0), this.sy(0.02, a0));
        ctx.lineTo(this.sx(lx, a1), this.sy(0.02, a1));
        ctx.stroke();
      }
    }

    // glowing rails at road edges
    for (const rx of [-roadHW + 0.12, roadHW - 0.12]) {
      ctx.strokeStyle = "rgba(125,227,255,0.85)";
      ctx.lineWidth = Math.max(1.4, 0.09 * s);
      ctx.beginPath();
      ctx.moveTo(this.sx(rx, sNear), this.sy(0.02, sNear));
      ctx.lineTo(this.sx(rx, sFar), this.sy(0.02, sFar));
      ctx.stroke();
      ctx.strokeStyle = "rgba(125,227,255,0.18)";
      ctx.lineWidth = Math.max(3, 0.34 * s);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = "source-over";
  }

  private drawScenery(ctx: CanvasRenderingContext2D) {
    const bs = this.buildings;
    bs.sort((a, b) => b.z - a.z);
    for (const b of bs) {
      if (b.z + K.CAM_BACK < 0.9) continue;
      if (b.z > K.VIEW_DIST) continue;
      ctx.globalAlpha = this.fogA(b.z) * 0.96;
      const z0 = Math.max(b.z, -K.CAM_BACK + 0.9);
      const z1 = b.z + b.d;
      const col = mixRgb(BUILD_DARK, BUILD_RGB, b.tone);
      this.box(ctx, b.x, 0, b.h, b.w / 2, z0, z1, col, 0.55, false);

      // window floors on the camera-facing side
      const s0 = this.scaleAt(z0);
      const side = b.x > 0 ? b.x - b.w / 2 : b.x + b.w / 2;
      const accent = b.neon === 1 ? CYAN_RGB : b.neon === 2 ? PINK_RGB : null;
      if (accent) {
        const yTop = this.sy(b.h, s0);
        const yBot = this.sy(0, s0);
        ctx.globalCompositeOperation = "lighter";
        ctx.strokeStyle = rgbStr(accent, 0.5);
        ctx.lineWidth = Math.max(1, 0.07 * s0);
        ctx.beginPath();
        ctx.moveTo(this.sx(side, s0), yTop);
        ctx.lineTo(this.sx(side, s0), yBot);
        ctx.stroke();
        ctx.globalCompositeOperation = "source-over";
      }

      // Occasional luminous station signage gives the distant city a readable
      // rhythm and adds a sense of place without image assets.
      if (b.neon > 0 && b.z > 10 && b.z < 105) {
        const signY = Math.min(b.h * 0.72, 10.5);
        const signS = this.scaleAt(z0);
        const signSide = b.x > 0 ? side - 0.02 : side + 0.02;
        const sx = this.sx(signSide, signS);
        const sy = this.sy(signY, signS);
        const signW = Math.max(7, Math.min(42, b.w * signS * 1.3));
        const signH = Math.max(3, Math.min(16, signS * 0.34));
        const signCol = b.neon === 1 ? "rgba(34,224,255,0.92)" : "rgba(255,46,136,0.92)";
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = signCol;
        ctx.shadowColor = signCol;
        ctx.shadowBlur = Math.max(4, signS * 0.4);
        ctx.fillRect(sx - (b.x > 0 ? signW : 0), sy - signH, signW, signH);
        ctx.shadowBlur = 0;
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = "rgba(7,4,26,0.86)";
        ctx.fillRect(sx - (b.x > 0 ? signW * 0.82 : signW * 0.18), sy - signH * 0.76, signW * 0.64, Math.max(1, signH * 0.16));
      }
      if (b.z > 120) continue;
      const floors = Math.min(6, Math.max(2, Math.floor(b.h / 3.4)));
      ctx.fillStyle = `rgba(255,210,120,${(0.35 * this.fogA(b.z)).toFixed(2)})`;
      for (let f = 0; f < floors; f++) {
        const fy = (b.h * (f + 0.55)) / floors;
        if (fy > b.h - 0.4) continue;
        const yy = this.sy(fy, s0);
        const wpx = Math.max(1, 0.35 * s0);
        const xoff = this.sx(side, s0) + (b.x > 0 ? wpx * 0.6 : -wpx * 1.6);
        ctx.fillRect(xoff, yy, wpx, Math.max(1, 0.16 * s0));
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Pseudo-3D box. Draws far face, visible side, top, then near face. */
  private box(
    ctx: CanvasRenderingContext2D,
    cx: number,
    y0: number,
    y1: number,
    halfW: number,
    z0: number,
    z1: number,
    col: RGB,
    shade = 0.6,
    edge = true,
    edgeColor = "rgba(180,245,255,0.9)",
  ) {
    if (z1 + K.CAM_BACK < 0.8) return;
    z0 = Math.max(z0, -K.CAM_BACK + 0.8);
    const s0 = this.focal / (z0 + K.CAM_BACK);
    const s1 = this.focal / (z1 + K.CAM_BACK);
    const xl0 = this.sx(cx - halfW, s0);
    const xr0 = this.sx(cx + halfW, s0);
    const yb0 = this.sy(y0, s0);
    const yt0 = this.sy(y1, s0);
    const xl1 = this.sx(cx - halfW, s1);
    const xr1 = this.sx(cx + halfW, s1);
    const yb1 = this.sy(y0, s1);
    const yt1 = this.sy(y1, s1);

    // far face
    ctx.fillStyle = rgbStr(mixRgb(col, HAZE_RGB, 0.45), 1);
    ctx.beginPath();
    ctx.moveTo(xl1, yt1);
    ctx.lineTo(xr1, yt1);
    ctx.lineTo(xr1, yb1);
    ctx.lineTo(xl1, yb1);
    ctx.closePath();
    ctx.fill();

    // visible side
    if (cx > 0.02) {
      ctx.fillStyle = rgbStr(mixRgb(col, HAZE_RGB, shade * 0.55), 1);
      ctx.beginPath();
      ctx.moveTo(xl0, yt0);
      ctx.lineTo(xl1, yt1);
      ctx.lineTo(xl1, yb1);
      ctx.lineTo(xl0, yb0);
      ctx.closePath();
      ctx.fill();
    } else if (cx < -0.02) {
      ctx.fillStyle = rgbStr(mixRgb(col, HAZE_RGB, shade * 0.55), 1);
      ctx.beginPath();
      ctx.moveTo(xr0, yt0);
      ctx.lineTo(xr1, yt1);
      ctx.lineTo(xr1, yb1);
      ctx.lineTo(xr0, yb0);
      ctx.closePath();
      ctx.fill();
    }

    // top
    if (y1 < K.CAM_H - 0.15) {
      ctx.fillStyle = rgbStr(mixRgb(col, [255, 255, 255], 0.16), 1);
      ctx.beginPath();
      ctx.moveTo(xl0, yt0);
      ctx.lineTo(xr0, yt0);
      ctx.lineTo(xr1, yt1);
      ctx.lineTo(xl1, yt1);
      ctx.closePath();
      ctx.fill();
    }

    // near face
    ctx.fillStyle = rgbStr(col, 1);
    ctx.fillRect(xl0, yt0, xr0 - xl0, yb0 - yt0);

    if (edge) {
      ctx.strokeStyle = edgeColor;
      ctx.lineWidth = Math.max(1, 0.045 * s0);
      ctx.strokeRect(xl0, yt0, xr0 - xl0, yb0 - yt0);
    }
  }

  private drawItem(ctx: CanvasRenderingContext2D, it: Ent) {
    switch (it.kind) {
      case E_TRAIN:
        this.drawTrain(ctx, it);
        break;
      case E_BARRIER:
        this.drawBarrier(ctx, it);
        break;
      case E_OVERHEAD:
        this.drawOverhead(ctx, it);
        break;
      case E_ARCH:
        if (it.variant === 1) this.drawLamp(ctx, it);
        else this.drawArch(ctx, it);
        break;
      case E_COIN:
        this.drawCoin(ctx, it);
        break;
      default:
        this.drawPower(ctx, it);
    }
  }

  private drawTrain(ctx: CanvasRenderingContext2D, it: Ent) {
    const body = it.variant === 1 ? TRAIN_B : it.variant === 2 ? mixRgb(TRAIN_A, PINK_RGB, 0.25) : TRAIN_A;
    this.box(ctx, it.x, 0, 3.05, it.halfW, it.z, it.z + it.len, body, 0.62, false);

    // stripe + windows on camera-facing side, via bilinear interp of the side quad
    const z0 = Math.max(it.z, -K.CAM_BACK + 0.8);
    const z1 = it.z + it.len;
    if (z1 + K.CAM_BACK < 1) return;
    const s0 = this.focal / (z0 + K.CAM_BACK);
    const s1 = this.focal / (z1 + K.CAM_BACK);
    const side = it.x > 0 ? it.x - it.halfW : it.x + it.halfW;
    const x0 = this.sx(side, s0);
    const x1 = this.sx(side, s1);
    const yTop0 = this.sy(3.05, s0);
    const yBot0 = this.sy(0.35, s0);
    const yTop1 = this.sy(3.05, s1);
    const yBot1 = this.sy(0.35, s1);

    // magenta stripe
    ctx.strokeStyle = rgbStr(PINK_RGB, 0.95);
    ctx.lineWidth = Math.max(1.5, 0.2 * s0);
    ctx.beginPath();
    ctx.moveTo(x0, lerp(yTop0, yBot0, 0.62));
    ctx.lineTo(x1, lerp(yTop1, yBot1, 0.62));
    ctx.stroke();

    // windows
    const nWin = Math.max(2, Math.floor(it.len / 3.2));
    ctx.fillStyle = "rgba(190,245,255,0.9)";
    for (let i = 0; i < nWin; i++) {
      const t0 = (i + 0.22) / nWin;
      const t1 = (i + 0.78) / nWin;
      const ax = lerp(x0, x1, t0);
      const bx = lerp(x0, x1, t1);
      const ay = lerp(lerp(yTop0, yBot0, 0.16), lerp(yTop1, yBot1, 0.16), t0);
      const by = lerp(lerp(yTop0, yBot0, 0.5), lerp(yTop1, yBot1, 0.5), t0);
      ctx.globalAlpha *= 0.92;
      ctx.fillRect(ax, ay, bx - ax, by - ay);
      ctx.globalAlpha /= 0.92;
    }

    // headlight glow when approaching
    if (it.z > 4) {
      const s = this.scaleAt(it.z);
      this.drawGlow(ctx, "head", [255, 238, 196], this.sx(it.x, s), this.sy(1.5, s), 1.6 * s, 0.75);
    }
  }

  private drawBarrier(ctx: CanvasRenderingContext2D, it: Ent) {
    this.box(ctx, it.x, 0, 1.02, it.halfW, it.z, it.z + it.len, BARR_A, 0.5, true, "rgba(255,240,200,0.95)");
    const s = this.scaleAt(it.z);
    const xl = this.sx(it.x - it.halfW, s);
    const xr = this.sx(it.x + it.halfW, s);
    const yt = this.sy(1.02, s);
    const yb = this.sy(0, s);
    ctx.save();
    ctx.beginPath();
    ctx.rect(xl, yt, xr - xl, yb - yt);
    ctx.clip();
    ctx.fillStyle = "rgba(30,10,4,0.85)";
    const w = xr - xl;
    const step = Math.max(6, w / 5);
    for (let x = xl - w; x < xr + w; x += step * 2) {
      ctx.beginPath();
      ctx.moveTo(x, yb);
      ctx.lineTo(x + step, yt);
      ctx.lineTo(x + step * 1.6, yt);
      ctx.lineTo(x + step * 0.6, yb);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // blinking beacon
    const blink = 0.5 + 0.5 * Math.sin(this.scroll * 6 + it.seed);
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = `rgba(255,190,60,${(0.35 + 0.5 * blink).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(this.sx(it.x, s), yt - 0.16 * s, Math.max(1.5, 0.11 * s), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
  }

  private drawOverhead(ctx: CanvasRenderingContext2D, it: Ent) {
    // support legs
    for (const lx of [-4.0, 4.0]) {
      this.box(ctx, it.x + lx, 0, it.y1, 0.16, it.z, it.z + it.len, OVER_D, 0.6, false);
    }
    this.box(ctx, it.x, it.y0, it.y1, it.halfW, it.z, it.z + it.len, OVER_A, 0.55, true, "rgba(255,190,225,0.95)");
    // hazard chevrons on near face pointing down
    const s = this.scaleAt(it.z);
    const xl = this.sx(it.x - it.halfW, s);
    const xr = this.sx(it.x + it.halfW, s);
    const yt = this.sy(it.y1, s);
    const yb = this.sy(it.y0, s);
    ctx.save();
    ctx.beginPath();
    ctx.rect(xl, yt, xr - xl, yb - yt);
    ctx.clip();
    ctx.strokeStyle = "rgba(255,225,240,0.9)";
    ctx.lineWidth = Math.max(2, 0.1 * s);
    const cy = (yt + yb) / 2;
    for (let x = xl + 12; x < xr; x += Math.max(26, 0.7 * s)) {
      ctx.beginPath();
      ctx.moveTo(x, cy - (yb - yt) * 0.3);
      ctx.lineTo(x + 10, cy);
      ctx.lineTo(x, cy + (yb - yt) * 0.3);
      ctx.stroke();
    }
    ctx.restore();
    // under-glow marking the safe gap
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = `rgba(255,90,170,${0.4 + 0.25 * Math.sin(this.scroll * 5)})`;
    ctx.lineWidth = Math.max(1.5, 0.09 * s);
    ctx.beginPath();
    ctx.moveTo(xl, yb);
    ctx.lineTo(xr, yb);
    ctx.stroke();
    ctx.globalCompositeOperation = "source-over";
  }

  private drawArch(ctx: CanvasRenderingContext2D, it: Ent) {
    const s = this.scaleAt(it.z);
    const halfW = it.halfW;
    const h = it.y1;
    const a = this.fogA(it.z) * 0.85;
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = `rgba(160,90,255,${a.toFixed(2)})`;
    ctx.lineWidth = Math.max(1.5, 0.14 * s);
    ctx.beginPath();
    const x0 = this.sx(-halfW, s);
    const x1 = this.sx(halfW, s);
    const y0 = this.sy(0, s);
    const y1 = this.sy(h, s);
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0, y1);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x1, y0);
    ctx.stroke();
    ctx.strokeStyle = `rgba(255,90,200,${(a * 0.35).toFixed(2)})`;
    ctx.lineWidth = Math.max(4, 0.5 * s);
    ctx.stroke();
    ctx.globalCompositeOperation = "source-over";
  }

  private drawLamp(ctx: CanvasRenderingContext2D, it: Ent) {
    const s = this.scaleAt(it.z);
    const a = this.fogA(it.z);
    if (a <= 0.02) return;
    const x = this.sx(it.x, s);
    const yTop = this.sy(it.y1, s);
    const yBot = this.sy(0, s);
    ctx.strokeStyle = `rgba(120,140,200,${(0.5 * a).toFixed(2)})`;
    ctx.lineWidth = Math.max(1, 0.07 * s);
    ctx.beginPath();
    ctx.moveTo(x, yBot);
    ctx.lineTo(x, yTop);
    ctx.stroke();
    this.drawGlow(ctx, "lamp", [255, 226, 165], x, yTop, Math.max(2, 0.75 * s), 0.65 * a);
  }

  private drawCoin(ctx: CanvasRenderingContext2D, it: Ent) {
    const s = this.scaleAt(it.z);
    const x = this.sx(it.x, s);
    const y = this.sy(it.y0 + Math.sin(this.scroll * 3 + it.seed) * 0.07, s);
    const r = 0.4 * s;
    if (r < 0.7) return;
    const spin = Math.abs(Math.cos(this.scroll * 2.6 + it.seed));
    const rx = Math.max(r * 0.22, r * (0.28 + 0.72 * spin));

    this.drawGlow(ctx, "gold", COIN_RGB, x, y, r * 2.9, 0.62);

    ctx.beginPath();
    ctx.ellipse(x, y, rx, r, 0, 0, Math.PI * 2);
    ctx.fillStyle = K.C.coin;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x, y, rx * 0.55, r * 0.55, 0, 0, Math.PI * 2);
    ctx.fillStyle = K.C.coinHot;
    ctx.fill();
  }

  private drawPower(ctx: CanvasRenderingContext2D, it: Ent) {
    const s = this.scaleAt(it.z);
    const bob = Math.sin(this.scroll * 3.4 + it.seed) * 0.12;
    const x = this.sx(it.x, s);
    const y = this.sy(it.y0 + bob, s);
    const r = 0.62 * s;
    if (r < 1) return;
    const col =
      it.kind === E_SHIELD ? SHIELD_RGB : it.kind === E_MAGNET ? CYAN_RGB : BOOST_RGB;
    const key = it.kind === E_SHIELD ? "shield" : it.kind === E_MAGNET ? "magnet" : "boost";
    this.drawGlow(ctx, key, col, x, y, r * 2.6, 0.8);
    const solid = rgbStr(col, 1);

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(this.scroll * 2 + it.seed) * 0.25);
    ctx.strokeStyle = solid;
    ctx.lineWidth = Math.max(1.5, 0.09 * s);
    ctx.fillStyle = "rgba(10,6,30,0.8)";
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = solid;
    ctx.strokeStyle = solid;
    if (it.kind === E_SHIELD) {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.5);
      ctx.lineTo(r * 0.42, -r * 0.2);
      ctx.lineTo(r * 0.42, r * 0.2);
      ctx.lineTo(0, r * 0.55);
      ctx.lineTo(-r * 0.42, r * 0.2);
      ctx.lineTo(-r * 0.42, -r * 0.2);
      ctx.closePath();
      ctx.fill();
    } else if (it.kind === E_MAGNET) {
      ctx.lineWidth = Math.max(2, 0.14 * s);
      ctx.beginPath();
      ctx.arc(0, r * 0.08, r * 0.36, Math.PI, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.36, r * 0.08);
      ctx.lineTo(-r * 0.36, r * 0.42);
      ctx.moveTo(r * 0.36, r * 0.08);
      ctx.lineTo(r * 0.36, r * 0.42);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(-r * 0.1, -r * 0.55);
      ctx.lineTo(r * 0.32, -r * 0.05);
      ctx.lineTo(r * 0.05, -r * 0.05);
      ctx.lineTo(r * 0.22, r * 0.55);
      ctx.lineTo(-r * 0.3, -r * 0.02);
      ctx.lineTo(-r * 0.04, -r * 0.02);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private drawPlayer(ctx: CanvasRenderingContext2D) {
    const s = this.scaleAt(0.0);
    const x = this.sx(this.px, s);
    const groundY = this.sy(0, s);
    const bodyY = this.sy(this.py, s);
    const u = s; // px per world unit

    // shadow
    const sh = clamp(1 - this.py / 3.2, 0.15, 1);
    ctx.fillStyle = `rgba(0,0,0,${(0.42 * sh).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(x, groundY, 0.62 * u * sh, 0.17 * u * sh, 0, 0, Math.PI * 2);
    ctx.fill();

    // boost / magnet aura
    if (this.boostT > 0 || this.magnetT > 0 || this.shieldT > 0) {
      const auraR = 1.9 * u;
      ctx.save();
      ctx.translate(x, bodyY - 0.9 * u);
      ctx.scale(auraR, auraR);
      ctx.fillStyle = this.auraGrad!;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }

    // speed trail
    if (this.trail.length >= 9) {
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < this.trail.length; i += 3) {
        const a = (i / this.trail.length) * 0.3;
        const txp = this.sx(this.trail[i], s);
        const typ = this.sy(this.trail[i + 1] + 0.9, s);
        ctx.fillStyle = `rgba(255,160,60,${a.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(txp, typ, 0.5 * u * (0.4 + a), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
    }

    // shield bubble
    if (this.shieldT > 0) {
      const pulse = 0.6 + 0.4 * Math.sin(this.scroll * 8);
      const fade = this.shieldT < 2 ? 0.35 + 0.5 * Math.abs(Math.sin(this.shieldT * 9)) : 1;
      ctx.strokeStyle = `rgba(196,181,253,${(0.85 * pulse * fade).toFixed(2)})`;
      ctx.lineWidth = Math.max(1.5, 0.07 * u);
      ctx.beginPath();
      ctx.ellipse(x, bodyY - 0.9 * u, 1.15 * u, 1.5 * u, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = `rgba(139,92,246,${(0.1 * fade).toFixed(2)})`;
      ctx.fill();
    }

    // ---- figure ----
    const sliding = this.slideT > 0;
    const airborne = !this.grounded;
    const ph = this.runPhase;
    const hipY = bodyY - (sliding ? 0.42 : 0.84) * u;
    const lean = sliding ? 1.28 : airborne ? -0.12 : 0.08 + Math.sin(ph * 2) * 0.03;

    ctx.save();
    ctx.translate(x, sliding ? bodyY - 0.42 * u : hipY);
    ctx.rotate(lean * (sliding ? 1 : 1));
    if (this.phase === "dying") ctx.rotate(this.deadT * 7);

    const legSwing = airborne ? 0.55 : sliding ? 0.1 : Math.sin(ph) * 0.95;
    const legSwing2 = airborne ? -0.35 : sliding ? -0.55 : Math.sin(ph + Math.PI) * 0.95;
    const armSwing = sliding ? -1.1 : Math.sin(ph + Math.PI) * 0.8;
    const armSwing2 = sliding ? 0.9 : Math.sin(ph) * 0.8;
    const legLen = sliding ? 0.68 * u : 0.8 * u;
    const bodyH = sliding ? 0.58 * u : 0.68 * u;

    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // legs
    ctx.strokeStyle = K.C.playerDark;
    ctx.lineWidth = 0.19 * u;
    for (const sw of [legSwing, legSwing2]) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      const kx = Math.sin(sw) * legLen * 0.55;
      const ky = Math.cos(sw) * legLen * 0.5;
      const fx = kx + Math.sin(sw * 0.6) * legLen * 0.6;
      const fy = ky + (airborne ? 0.1 : 0.42) * legLen;
      ctx.quadraticCurveTo(kx, ky, fx, Math.min(fy, sliding ? 0.7 * u : legLen));
      ctx.stroke();
    }

    // torso
    const grad = ctx.createLinearGradient(0, -bodyH, 0, 0);
    grad.addColorStop(0, "#d9fbff");
    grad.addColorStop(0.5, K.C.player);
    grad.addColorStop(1, K.C.playerDark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    const tw = 0.3 * u;
    ctx.moveTo(-tw, 0);
    ctx.quadraticCurveTo(-tw * 1.15, -bodyH * 0.6, -tw * 0.8, -bodyH);
    ctx.lineTo(tw * 0.8, -bodyH);
    ctx.quadraticCurveTo(tw * 1.15, -bodyH * 0.6, tw, 0);
    ctx.closePath();
    ctx.fill();

    // scarf
    ctx.strokeStyle = K.C.scarf;
    ctx.lineWidth = 0.13 * u;
    ctx.beginPath();
    ctx.moveTo(0, -bodyH * 0.92);
    ctx.quadraticCurveTo(
      -0.5 * u - Math.sin(this.scroll) * 0.1 * u,
      -bodyH * 0.7,
      -1.15 * u - (this.speed * 0.012) * u,
      -bodyH * 0.35 + Math.sin(ph * 2) * 0.12 * u,
    );
    ctx.stroke();

    // arms
    ctx.strokeStyle = "#a9f3ff";
    ctx.lineWidth = 0.15 * u;
    for (const sw of [armSwing, armSwing2]) {
      ctx.beginPath();
      ctx.moveTo(0, -bodyH * 0.86);
      ctx.quadraticCurveTo(
        Math.sin(sw) * 0.3 * u,
        -bodyH * 0.5,
        Math.sin(sw) * 0.62 * u + (sliding ? 0.3 * u : 0),
        -bodyH * (sliding ? 0.15 : 0.34) + Math.cos(sw) * 0.12 * u,
      );
      ctx.stroke();
    }

    // head + visor
    const hy = -bodyH - 0.2 * u;
    ctx.fillStyle = "#e8feff";
    ctx.beginPath();
    ctx.arc(0, hy, 0.23 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#0b2a3d";
    ctx.beginPath();
    ctx.ellipse(0.1 * u, hy - 0.02 * u, 0.17 * u, 0.1 * u, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(34,224,255,0.95)";
    ctx.beginPath();
    ctx.ellipse(0.14 * u, hy - 0.02 * u, 0.1 * u, 0.055 * u, -0.15, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // magnet field ring
    if (this.magnetT > 0) {
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = `rgba(125,249,255,${(0.18 + 0.12 * Math.sin(this.scroll * 7)).toFixed(2)})`;
      ctx.lineWidth = Math.max(1, 0.06 * u);
      ctx.beginPath();
      ctx.ellipse(x, groundY, 2.4 * u, 0.65 * u, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalCompositeOperation = "source-over";
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D) {
    const pool = this.particles.pool;
    ctx.globalCompositeOperation = "lighter";
    for (const p of pool) {
      if (!p.active) continue;
      if (p.z + K.CAM_BACK < 0.9) continue;
      const t = p.life / p.max;
      const s = this.focal / (p.z + K.CAM_BACK);
      const x = this.sx(p.x, s);
      const y = this.sy(p.y, s);
      const r = Math.max(0.6, p.size * s * (p.kind === P_DEBRIS ? 1 : 0.6 + t * 0.7));
      const a = clamp(t, 0, 1) * this.fogA(p.z);
      if (p.kind === P_DEBRIS) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(p.rot);
        ctx.fillStyle = rgbStr(p.color, a);
        ctx.fillRect(-r, -r * 0.7, r * 2, r * 1.4);
        ctx.restore();
      } else {
        ctx.fillStyle = rgbStr(p.color, a);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = "source-over";
  }

  private drawSpeedLines(ctx: CanvasRenderingContext2D) {
    const intensity = clamp((this.speed - 30) / 34, 0, 1) * 0.7 + (this.boostT > 0 ? 0.7 : 0);
    if (intensity <= 0.02) return;
    ctx.globalCompositeOperation = "lighter";
    const n = 16;
    const cx = this.ox;
    const cy = this.horizon + this.H * 0.12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this.scroll * 0.35;
      const r0 = Math.max(this.W, this.H) * (0.34 + ((i * 37) % 11) / 60);
      const len = 40 + intensity * 150 * (0.5 + ((i * 13) % 7) / 7);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      ctx.strokeStyle = `rgba(160,225,255,${(0.05 + intensity * 0.1).toFixed(2)})`;
      ctx.lineWidth = 1 + intensity * 2;
      ctx.beginPath();
      ctx.moveTo(cx + ca * r0, cy + sa * r0);
      ctx.lineTo(cx + ca * (r0 + len), cy + sa * (r0 + len));
      ctx.stroke();
    }
    ctx.globalCompositeOperation = "source-over";
  }

  private drawScreenText(ctx: CanvasRenderingContext2D) {
    const texts = this.particles.texts;
    if (!texts.some((t) => t.active)) return;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const t of texts) {
      if (!t.active) continue;
      const k = t.life / t.max;
      const pop = 1 + (1 - Math.min(1, (1 - k) * 5)) * 0.35;
      const size = t.size * pop;
      ctx.font = `${t.weight} ${size.toFixed(1)}px Orbitron, Impact, sans-serif`;
      ctx.globalAlpha = clamp(k * 1.6, 0, 1);
      ctx.lineWidth = Math.max(2, size * 0.16);
      ctx.strokeStyle = "rgba(6,3,20,0.85)";
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }
}
