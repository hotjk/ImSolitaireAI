import { Container, Sprite } from "pixi.js";
import { settings, SCENE_UNLOCK } from "../settings";
import { background, frame, frameRegion, frameSize } from "../view/atlas";
import { DESIGN_W } from "../view/layout";
import { easeOutBack, tween } from "../view/tween";
import { atlasButton, atlasSprite, coverSprite, placeCenter } from "../view/ui";

const Page = {
  HOME: 0,
  SETTINGS: 1,
  ABOUT: 2,
  SCENES: 3,
} as const;

const SUIT_GRAVITY = 175;
const SUIT_RESTITUTION = 0.88;
const SUIT_MIN_BOUNCE = 76;
const SUIT_AIR_DRAG = 0.07;
const SUIT_SQUASH_RECOVER = 5;
const SUIT_MIN_SIDE = 95;
const SUIT_MAX_SIDE = 165;

interface SuitBody {
  node: Container;
  velX: number;
  velY: number;
  radius: number;
  scaleX: number;
  scaleY: number;
}

export class HomeScene extends Container {
  onStarted: ((sceneIndex: number) => void) | null = null;
  onContinued: (() => void) | null = null;

  private page: number = Page.HOME;
  private busy = false;
  private panel: Sprite;
  private homeLayer = new Container();
  private settingsLayer = new Container();
  private aboutLayer = new Container();
  private sceneLayer = new Container();
  private settingButtons = new Map<string, Container>();
  private sceneThumbs: Container[] = [];
  private scenePlays: Container[] = [];
  private sceneScores: Container[] = [];
  private scoreBox = new Container();
  private suits: SuitBody[] = [];
  private suitReady = false;

  constructor() {
    super();
    this.addChild(coverSprite(background("home_bg")));
    this.panel = coverSprite(background("home_panel"));
    this.panel.anchor.set(0.5, 0);
    this.panel.y = 0;
    this.panel.height = 180;
    this.panel.scale.x = DESIGN_W / this.panel.texture.width;
    this.panel.scale.y = 180 / this.panel.texture.height;
    this.panel.x = DESIGN_W * 0.5;
    this.addChild(this.panel);
    this.addChild(this.homeLayer, this.settingsLayer, this.aboutLayer, this.sceneLayer);
    this.buildHome();
    this.buildSettings();
    this.buildAbout();
    this.buildScenes();
    this.showPage(Page.HOME, false);
    this.startSuitAnims();
  }

  update(delta: number): void {
    if (this.page !== Page.HOME || !this.suitReady) {
      return;
    }
    let remain = delta;
    while (remain > 0) {
      const step = Math.min(remain, 1 / 90);
      this.integrateSuits(step);
      remain -= step;
    }
    this.applySuitPoses();
  }

  private buildHome(): void {
    const atlas = "home";
    this.addSuit(atlas, "home_spade.png", 0.38, 0.16);
    this.addSuit(atlas, "home_heart.png", 0.46, 0.18);
    this.addSuit(atlas, "home_club.png", 0.54, 0.17);
    this.addSuit(atlas, "home_diamond.png", 0.62, 0.15);
    const logo = atlasSprite(atlas, "home_logo.png", 0.55);
    placeCenter(logo, 0.5, 0.38);
    this.homeLayer.addChild(logo);
    const start = atlasButton(atlas, "home_start.png", 0.55, () => this.onStartPressed());
    const settingsBtn = atlasButton(atlas, "home_settings.png", 0.55, () => this.showPage(Page.SETTINGS, true));
    const about = atlasButton(atlas, "home_about.png", 0.55, () => this.showPage(Page.ABOUT, true));
    placeCenter(start, 0.5, 0.52);
    placeCenter(settingsBtn, 0.5, 0.64);
    placeCenter(about, 0.5, 0.76);
    this.homeLayer.addChild(start, settingsBtn, about);
  }

  private buildSettings(): void {
    const atlas = "home";
    const rows: Array<[string, string]> = [
      ["settings_flip.png", "draw"],
      ["settings_animation.png", "anim"],
      ["settings_autoflip.png", "auto"],
      ["settings_shakecard.png", "shake"],
    ];
    rows.forEach((row, i) => {
      const y = 0.28 + i * 0.14;
      const label = atlasSprite(atlas, row[0], 0.5);
      placeCenter(label, 0.38, y);
      const value = atlasButton(atlas, "settings_on.png", 0.5, () => this.toggleSetting(row[1]));
      placeCenter(value, 0.66, y);
      this.settingButtons.set(row[1], value);
      this.settingsLayer.addChild(label, value);
    });
    const back = atlasButton(atlas, "btn_menu.png", 0.55, () => this.showPage(Page.HOME, true));
    placeCenter(back, 0.08, 0.9);
    this.settingsLayer.addChild(back);
    this.refreshSettings();
  }

  private buildAbout(): void {
    const credits = new Container();
    const texture = frameRegion("home", 372, 1, 382, 238);
    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5);
    const boxW = 382 * 1.05;
    const boxH = 238 * 1.05;
    const scale = Math.min(boxW / texture.width, boxH / texture.height);
    sprite.scale.set(scale);
    credits.addChild(sprite);
    placeCenter(credits, 0.5, 0.5);
    const back = atlasButton("home", "btn_menu.png", 0.55, () => this.showPage(Page.HOME, true));
    placeCenter(back, 0.08, 0.9);
    this.aboutLayer.addChild(credits, back);
  }

  private buildScenes(): void {
    const scoreLabel = atlasSprite("home", "my_score.png", 0.7);
    placeCenter(scoreLabel, 0.18, 0.12);
    placeCenter(this.scoreBox, 0.38, 0.12);
    this.sceneLayer.addChild(scoreLabel, this.scoreBox);

    const positions = [
      [0.28, 0.38],
      [0.72, 0.38],
      [0.28, 0.72],
      [0.72, 0.72],
    ];
    for (let i = 0; i < 4; i += 1) {
      const thumb = new Container();
      thumb.eventMode = "static";
      thumb.cursor = "pointer";
      const index = i;
      thumb.on("pointertap", () => {
        if (settings.isSceneUnlocked(index)) {
          settings.cardBack = index;
          this.onStarted?.(index);
        }
      });
      placeCenter(thumb, positions[i][0], positions[i][1]);
      this.sceneLayer.addChild(thumb);
      this.sceneThumbs.push(thumb);

      const play = atlasSprite("scene", "scene_play.png", 72 / 120);
      placeCenter(play, positions[i][0], positions[i][1]);
      this.sceneLayer.addChild(play);
      this.scenePlays.push(play);

      const score = new Container();
      placeCenter(score, positions[i][0], positions[i][1] + 0.12);
      this.sceneLayer.addChild(score);
      this.sceneScores.push(score);
    }
    const back = atlasButton("scene", "btn_menu_1.png", 0.55, () => this.showPage(Page.HOME, true));
    placeCenter(back, 0.08, 0.9);
    this.sceneLayer.addChild(back);
    this.refreshScenes();
  }

  private addSuit(atlas: string, frameName: string, ax: number, ay: number): void {
    const node = atlasSprite(atlas, frameName, 0.7);
    placeCenter(node, ax, ay);
    const size = frameSize(atlas, frameName);
    this.homeLayer.addChild(node);
    this.suits.push({
      node,
      velX: 0,
      velY: 0,
      radius: Math.min(size.w, size.h) * 0.7 * 0.43,
      scaleX: 1,
      scaleY: 1,
    });
  }

  private startSuitAnims(): void {
    for (const suit of this.suits) {
      const side = Math.random() < 0.5 ? -1 : 1;
      suit.velX = side * (SUIT_MIN_SIDE + Math.random() * (SUIT_MAX_SIDE - SUIT_MIN_SIDE));
      suit.velY = -108 + Math.random() * 54;
      suit.scaleX = 1;
      suit.scaleY = 1;
    }
    this.suitReady = true;
  }

  private integrateSuits(delta: number): void {
    const bounds = { x: DESIGN_W * 0.12, y: 4, w: DESIGN_W * 0.76, h: 172 };
    for (const suit of this.suits) {
      suit.velY += SUIT_GRAVITY * delta;
      const drag = Math.max(0, 1 - SUIT_AIR_DRAG * delta);
      suit.velX *= drag;
      suit.velY *= drag;
      suit.node.x += suit.velX * delta;
      suit.node.y += suit.velY * delta;
      this.resolveSuitWalls(suit, bounds);
      const recover = 1 - Math.exp(-SUIT_SQUASH_RECOVER * delta);
      suit.scaleX += (1 - suit.scaleX) * recover;
      suit.scaleY += (1 - suit.scaleY) * recover;
    }
    for (let i = 0; i < this.suits.length; i += 1) {
      for (let j = i + 1; j < this.suits.length; j += 1) {
        this.resolveSuitPair(this.suits[i], this.suits[j]);
      }
    }
  }

  private resolveSuitWalls(suit: SuitBody, bounds: { x: number; y: number; w: number; h: number }): void {
    if (suit.node.x - suit.radius < bounds.x) {
      suit.node.x = bounds.x + suit.radius;
      suit.velX = Math.abs(suit.velX) * SUIT_RESTITUTION;
    } else if (suit.node.x + suit.radius > bounds.x + bounds.w) {
      suit.node.x = bounds.x + bounds.w - suit.radius;
      suit.velX = -Math.abs(suit.velX) * SUIT_RESTITUTION;
    }
    if (suit.node.y - suit.radius < bounds.y) {
      suit.node.y = bounds.y + suit.radius;
      suit.velY = Math.abs(suit.velY) * SUIT_RESTITUTION;
    } else if (suit.node.y + suit.radius > bounds.y + bounds.h) {
      suit.node.y = bounds.y + bounds.h - suit.radius;
      suit.velY = -Math.max(Math.abs(suit.velY) * SUIT_RESTITUTION, SUIT_MIN_BOUNCE);
      if (Math.abs(suit.velX) < SUIT_MIN_SIDE) {
        let dir = suit.velX < 0 ? -1 : 1;
        if (Math.abs(suit.velX) < 8) {
          dir = Math.random() < 0.5 ? -1 : 1;
        }
        suit.velX = dir * (SUIT_MIN_SIDE + Math.random() * (SUIT_MAX_SIDE - SUIT_MIN_SIDE));
      } else {
        suit.velX = Math.min(SUIT_MAX_SIDE, Math.max(-SUIT_MAX_SIDE, suit.velX));
      }
      suit.scaleX = 1.16;
      suit.scaleY = 0.82;
    }
  }

  private resolveSuitPair(a: SuitBody, b: SuitBody): void {
    const dx = b.node.x - a.node.x;
    const dy = b.node.y - a.node.y;
    const dist = Math.hypot(dx, dy);
    const minDist = a.radius + b.radius;
    if (dist >= minDist) {
      return;
    }
    const nx = dist < 0.001 ? 1 : dx / dist;
    const ny = dist < 0.001 ? 0 : dy / dist;
    const overlap = minDist - Math.max(dist, 0.001);
    a.node.x -= nx * overlap * 0.5;
    a.node.y -= ny * overlap * 0.5;
    b.node.x += nx * overlap * 0.5;
    b.node.y += ny * overlap * 0.5;
    const relX = a.velX - b.velX;
    const relY = a.velY - b.velY;
    const closing = relX * nx + relY * ny;
    if (closing <= 0) {
      return;
    }
    const impulse = (1 + SUIT_RESTITUTION) * closing * 0.5;
    a.velX -= nx * impulse;
    a.velY -= ny * impulse;
    b.velX += nx * impulse;
    b.velY += ny * impulse;
    a.scaleX = 1.1;
    a.scaleY = 0.88;
    b.scaleX = 1.1;
    b.scaleY = 0.88;
  }

  private applySuitPoses(): void {
    for (const suit of this.suits) {
      suit.node.scale.set(suit.scaleX, suit.scaleY);
    }
  }

  private toggleSetting(key: string): void {
    if (key === "draw") {
      settings.drawCount = settings.drawCount === 3 ? 1 : 3;
    } else if (key === "anim") {
      settings.startAnimation = !settings.startAnimation;
    } else if (key === "auto") {
      settings.autoFlip = !settings.autoFlip;
    } else if (key === "shake") {
      settings.shakeCard = !settings.shakeCard;
    }
    settings.saveAll();
    this.refreshSettings();
    const button = this.settingButtons.get(key);
    if (!button) {
      return;
    }
    void tween(0.08, (t) => button.scale.set(1 - 0.8 * t)).then(() =>
      tween(0.12, (t) => button.scale.set(0.2 + 0.8 * t), easeOutBack),
    );
  }

  private refreshSettings(): void {
    this.replaceButtonTexture("draw", settings.drawCount === 1 ? "settings_flip_1.png" : "settings_flip_3.png");
    this.replaceButtonTexture("anim", settings.startAnimation ? "settings_on.png" : "settings_off.png");
    this.replaceButtonTexture("auto", settings.autoFlip ? "settings_on.png" : "settings_off.png");
    this.replaceButtonTexture("shake", settings.shakeCard ? "settings_on.png" : "settings_off.png");
  }

  private replaceButtonTexture(key: string, frameName: string): void {
    const button = this.settingButtons.get(key);
    if (!button) {
      return;
    }
    const sprite = button.children[0] as Sprite;
    sprite.texture = frame("home", frameName);
    const size = frameSize("home", frameName);
    const boxW = size.w * 0.5;
    const boxH = size.h * 0.5;
    const scale = Math.min(boxW / sprite.texture.width, boxH / sprite.texture.height);
    sprite.scale.set(scale);
    sprite.position.set(boxW * 0.5, boxH * 0.5);
    button.pivot.set(boxW * 0.5, boxH * 0.5);
  }

  private refreshScenes(): void {
    this.scoreBox.removeChildren().forEach((child) => child.destroy());
    const digits = String(settings.score);
    let x = 0;
    for (const ch of digits) {
      const sprite = new Sprite(frame("scene", `font_${ch}.png`));
      sprite.width = 22;
      sprite.height = 32;
      sprite.x = x;
      sprite.y = -16;
      this.scoreBox.addChild(sprite);
      x += 22;
    }
    this.scoreBox.pivot.set(x * 0.5, 0);

    for (let i = 0; i < 4; i += 1) {
      const unlocked = settings.isSceneUnlocked(i);
      const thumb = this.sceneThumbs[i];
      thumb.removeChildren().forEach((child) => child.destroy());
      const texture = unlocked ? frame("scene", `scene_${i + 1}.png`) : frame("scene", `scene_lock_${i + 1}.png`);
      const sprite = new Sprite(texture);
      sprite.anchor.set(0.5);
      const scale = Math.min(240 / texture.width, 170 / texture.height);
      sprite.scale.set(scale);
      thumb.addChild(sprite);
      thumb.eventMode = unlocked ? "static" : "none";
      this.scenePlays[i].visible = unlocked;
      this.sceneScores[i].visible = !unlocked;
      this.sceneScores[i].removeChildren().forEach((child) => child.destroy());
      if (!unlocked) {
        const scoreTex = frame("scene", `score_${SCENE_UNLOCK[i]}.png`);
        const scoreSprite = new Sprite(scoreTex);
        scoreSprite.anchor.set(0.5);
        const scoreScale = Math.min(120 / scoreTex.width, 42 / scoreTex.height);
        scoreSprite.scale.set(scoreScale);
        this.sceneScores[i].addChild(scoreSprite);
      }
    }
  }

  private showPage(page: number, animate: boolean): void {
    if (this.busy) {
      return;
    }
    this.page = page;
    this.homeLayer.visible = page === Page.HOME;
    this.settingsLayer.visible = page === Page.SETTINGS;
    this.aboutLayer.visible = page === Page.ABOUT;
    this.sceneLayer.visible = page === Page.SCENES;
    this.panel.visible = page === Page.HOME || page === Page.SCENES;
    if (page === Page.SETTINGS) {
      this.refreshSettings();
    }
    if (page === Page.SCENES) {
      this.refreshScenes();
    }
    if (animate) {
      const layer = this.layerFor(page);
      layer.alpha = 0;
      this.busy = true;
      void tween(0.2, (t) => {
        layer.alpha = t;
      }).then(() => {
        this.busy = false;
      });
    }
  }

  private layerFor(page: number): Container {
    if (page === Page.SETTINGS) {
      return this.settingsLayer;
    }
    if (page === Page.ABOUT) {
      return this.aboutLayer;
    }
    if (page === Page.SCENES) {
      return this.sceneLayer;
    }
    return this.homeLayer;
  }

  private onStartPressed(): void {
    if (settings.hasSavedGame) {
      this.onContinued?.();
      return;
    }
    this.showPage(Page.SCENES, true);
  }
}
