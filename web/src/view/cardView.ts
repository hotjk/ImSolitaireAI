import { Container, PerspectiveMesh, Sprite, Texture } from "pixi.js";

const FLIP_PERSPECTIVE = 0.0036;

export class CardView extends Container {
  readonly sprite: Sprite;
  cardId = -1;
  private mesh: PerspectiveMesh | null = null;
  private cardW = 96;
  private cardH = 117;

  constructor(texture: Texture) {
    super();
    this.sprite = new Sprite(texture);
    this.addChild(this.sprite);
  }

  setTexture(texture: Texture): void {
    this.sprite.texture = texture;
    if (this.mesh) {
      this.mesh.texture = texture;
    }
  }

  setCardSize(width: number, height: number): void {
    this.cardW = width;
    this.cardH = height;
    this.sprite.width = width;
    this.sprite.height = height;
    this.pivot.set(width * 0.5, height * 0.5);
    this.applyFlip(0);
  }

  setFlipAngle(angle: number, zoom = 1): void {
    this.scale.set(zoom);
    this.applyFlip(angle);
  }

  finishFlip(): void {
    this.scale.set(1);
    this.applyFlip(0);
  }

  private applyFlip(angle: number): void {
    if (Math.abs(angle) < 0.0001) {
      this.sprite.visible = true;
      if (this.mesh) {
        this.mesh.visible = false;
      }
      return;
    }
    this.sprite.visible = false;
    const mesh = this.ensureMesh();
    mesh.visible = true;
    const corners = flipCorners(this.cardW, this.cardH, angle);
    mesh.setCorners(
      corners[0].x, corners[0].y,
      corners[1].x, corners[1].y,
      corners[2].x, corners[2].y,
      corners[3].x, corners[3].y,
    );
  }

  private ensureMesh(): PerspectiveMesh {
    if (!this.mesh) {
      this.mesh = new PerspectiveMesh({
        texture: this.sprite.texture,
        verticesX: 12,
        verticesY: 12,
      });
      this.addChild(this.mesh);
    }
    return this.mesh;
  }
}

function flipCorners(width: number, height: number, angle: number): { x: number; y: number }[] {
  const points = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
  const cx = width * 0.5;
  const cy = height * 0.5;
  return points.map((point) => {
    const px = point.x - cx;
    const py = point.y - cy;
    const rotatedX = px * Math.cos(angle);
    const depth = px * Math.sin(angle);
    const scale = 1 / Math.max(0.42, 1 + depth * FLIP_PERSPECTIVE);
    return {
      x: cx + rotatedX * scale,
      y: cy + py * scale,
    };
  });
}
