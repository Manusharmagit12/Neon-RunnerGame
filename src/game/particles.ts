/** Pooled world-space particles + screen-space floating text. Zero allocation per frame. */

export type RGB = [number, number, number];

export const P_SPARK = 0;
export const P_DUST = 1;
export const P_DEBRIS = 2;
export const P_TRAIL = 3;
export const P_STAR = 4;

export type Particle = {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  size: number;
  drag: number;
  grav: number;
  color: RGB;
  kind: number;
  spin: number;
  rot: number;
};

export type FloatText = {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  text: string;
  color: string;
  size: number;
  weight: number;
};

const MAX_PARTICLES = 460;
const MAX_TEXTS = 22;

export class Particles {
  pool: Particle[] = [];
  texts: FloatText[] = [];
  private cursor = 0;
  live = 0;

  constructor() {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.pool.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        max: 1,
        size: 1,
        drag: 0.9,
        grav: 0,
        color: [255, 255, 255],
        kind: P_SPARK,
        spin: 0,
        rot: 0,
      });
    }
    for (let i = 0; i < MAX_TEXTS; i++) {
      this.texts.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        max: 1,
        text: "",
        color: "#fff",
        size: 20,
        weight: 800,
      });
    }
  }

  clear() {
    for (const p of this.pool) p.active = false;
    for (const t of this.texts) t.active = false;
    this.live = 0;
  }

  spawn(
    x: number,
    y: number,
    z: number,
    opts: Partial<Omit<Particle, "active" | "life">> & { life?: number } = {},
  ) {
    const n = this.pool.length;
    for (let i = 0; i < n; i++) {
      const p = this.pool[(this.cursor + i) % n];
      if (!p.active) {
        this.cursor = (this.cursor + i + 1) % n;
        p.active = true;
        p.x = x;
        p.y = y;
        p.z = z;
        p.vx = opts.vx ?? 0;
        p.vy = opts.vy ?? 0;
        p.vz = opts.vz ?? 0;
        p.max = p.life = opts.life ?? 0.6;
        p.size = opts.size ?? 0.16;
        p.drag = opts.drag ?? 0.9;
        p.grav = opts.grav ?? 0;
        p.color = opts.color ?? [255, 255, 255];
        p.kind = opts.kind ?? P_SPARK;
        p.spin = opts.spin ?? 0;
        p.rot = opts.rot ?? 0;
        this.live++;
        return p;
      }
    }
    return null;
  }

  burst(
    x: number,
    y: number,
    z: number,
    count: number,
    color: RGB,
    power = 5,
    opts: { size?: number; life?: number; grav?: number; kind?: number; spread?: number } = {},
  ) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const b = (Math.random() - 0.5) * Math.PI;
      const sp = power * (0.45 + Math.random() * 0.85);
      this.spawn(x, y, z, {
        vx: Math.cos(a) * sp * Math.cos(b) * (opts.spread ?? 1),
        vy: Math.sin(b) * sp + power * 0.35,
        vz: Math.sin(a) * sp * (opts.spread ?? 1),
        color,
        size: opts.size ?? 0.14,
        life: (opts.life ?? 0.55) * (0.7 + Math.random() * 0.7),
        grav: opts.grav ?? -22,
        kind: opts.kind ?? P_SPARK,
        spin: (Math.random() - 0.5) * 22,
        drag: 0.86,
      });
    }
  }

  text(
    x: number,
    y: number,
    str: string,
    color = "#ffd23f",
    size = 22,
    life = 0.9,
    vy = -70,
    weight = 800,
  ) {
    for (const t of this.texts) {
      if (!t.active) {
        t.active = true;
        t.x = x;
        t.y = y;
        t.vx = (Math.random() - 0.5) * 26;
        t.vy = vy;
        t.text = str;
        t.color = color;
        t.size = size;
        t.life = t.max = life;
        t.weight = weight;
        return;
      }
    }
  }

  update(dt: number, scrollSpeed: number) {
    let live = 0;
    for (const p of this.pool) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.z -= scrollSpeed * dt;
      if (p.z < -16) {
        p.active = false;
        continue;
      }
      p.vy += p.grav * dt;
      const d = Math.pow(p.drag, dt * 60);
      p.vx *= d;
      p.vy *= p.kind === P_DUST ? d : 1;
      p.vz *= d;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += p.spin * dt;
      if (p.kind !== P_STAR && p.y < 0.02) {
        p.y = 0.02;
        p.vy *= -0.35;
        p.vx *= 0.7;
      }
      live++;
    }
    this.live = live;

    for (const t of this.texts) {
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.active = false;
        continue;
      }
      t.y += t.vy * dt;
      t.x += t.vx * dt;
      t.vy *= Math.pow(0.93, dt * 60);
    }
  }
}
