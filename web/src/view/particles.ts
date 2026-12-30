import { Container, Sprite, Texture } from "pixi.js";
import { sfx } from "./audio";

const COLORS = [
  0xff0606,
  0xf1de58,
  0x95f56b,
  0xfeeb43,
  0x72cfc6,
  0xf051d9,
  0x21e3d7,
  0xff8040,
];

interface Particle {
  sprite: Sprite;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

export class FireworkLayer extends Container {
  private particles: Particle[] = [];
  private texture: Texture;
  private running = true;

  constructor(texture: Texture) {
    super();
    this.texture = texture;
    this.eventMode = "none";
    this.zIndex = 1;
  }

  spawnShow(viewW: number, viewH: number): void {
    for (let i = 0; i < 8; i += 1) {
      const delay = i === 0 ? 0 : 0.42 * i + Math.random() * 0.16;
      window.setTimeout(() => {
        if (!this.running || this.destroyed) {
          return;
        }
        this.burst(viewW, viewH);
      }, delay * 1000);
    }
  }

  update(delta: number): void {
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const particle = this.particles[i];
      particle.life += delta;
      particle.vy += 140 * delta;
      particle.sprite.x += particle.vx * delta;
      particle.sprite.y += particle.vy * delta;
      const t = particle.life / particle.maxLife;
      particle.sprite.alpha = Math.max(0, 1 - t);
      if (particle.life >= particle.maxLife) {
        particle.sprite.destroy();
        this.particles.splice(i, 1);
      }
    }
  }

  stop(): void {
    this.running = false;
  }

  private burst(viewW: number, viewH: number): void {
    sfx.playFire();
    const color = COLORS[Math.floor(Math.random() * COLORS.length)];
    const originX = viewW * (0.12 + Math.random() * 0.76);
    const originY = viewH * (0.10 + Math.random() * 0.32);
    for (let i = 0; i < 36; i += 1) {
      const sprite = new Sprite(this.texture);
      sprite.anchor.set(0.5);
      sprite.tint = color;
      sprite.x = originX;
      sprite.y = originY;
      const scale = 0.4 + Math.random() * 0.35;
      sprite.scale.set(scale);
      this.addChild(sprite);
      const angle = Math.random() * Math.PI * 2;
      const speed = 80 + Math.random() * 100;
      this.particles.push({
        sprite,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        life: 0,
        maxLife: 1.8,
      });
    }
  }
}
