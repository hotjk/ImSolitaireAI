import { Container, FederatedPointerEvent, Graphics, Sprite } from "pixi.js";
import { GameState } from "../core/gameState";
import type { PlayingCard } from "../core/playingCard";
import { settings } from "../settings";
import { background, frame, frameMeta, sceneBackground } from "../view/atlas";
import { sfx } from "../view/audio";
import { CardView } from "../view/cardView";
import { computeBoardLayout, DESIGN_H, DESIGN_W, hitRect, type BoardLayout, type Vec2 } from "../view/layout";
import { FireworkLayer } from "../view/particles";
import { delay, easeInOutQuad, easeOutQuad, easeSine, lerp, tween } from "../view/tween";
import { atlasButton, coverSprite, placeCenter } from "../view/ui";

const DragSource = {
  NONE: 0,
  WASTE: 1,
  FOUNDATION: 2,
  TABLEAU: 3,
} as const;

const FLIP_DURATION = 0.6;
const TABLEAU_FLIP_DURATION = 0.28;
const FLIP_DELAY = 0.15;
const FLIP_BACK_DELAY = 0.1;
const FLIP_SCALE = 1.1;
const WASTE_FAN_RATIO = 0.3;
const WASTE_EXPAND_DURATION = 0.2;
const TABLEAU_DOWN_FAN = 14;
const DRAG_WOBBLE_MAX = 14;
const DRAG_WOBBLE_STIFFNESS = 112;
const DRAG_WOBBLE_DAMPING = 10.4;
const DRAG_WOBBLE_VEL_GAIN = 0.018;
const DRAG_LAG_STIFFNESS = 128;
const DRAG_LAG_DAMPING = 16.5;
const Z_ANIM = 100;
const Z_DRAG = 200;

interface HitInfo {
  kind: "waste" | "foundation" | "tableau_up" | "tableau_down";
  col?: number;
  index?: number;
}

export class GameScene extends Container {
  onExited: (() => void) | null = null;

  private state = new GameState();
  private bg: Sprite;
  private board = new Container();
  private menuBtn: Container;
  private pauseLayer = new Container();
  private bonusLayer = new Container();
  private pauseButtons: Container[] = [];
  private pauseRestY: number[] = [];
  private layout: BoardLayout = computeBoardLayout();
  private busy = false;
  private paused = false;
  private pauseAnimating = false;
  private dragging = false;
  private dragSource: number = DragSource.NONE;
  private dragIndex = -1;
  private dragCol = -1;
  private dragCards: PlayingCard[] = [];
  private dragOffset: Vec2 = { x: 0, y: 0 };
  private dragPos: Vec2 = { x: 0, y: 0 };
  private dragVel: Vec2 = { x: 0, y: 0 };
  private dragSample: Vec2 = { x: 0, y: 0 };
  private dragAngles: number[] = [];
  private dragAngVels: number[] = [];
  private dragLags: Vec2[] = [];
  private dragLagVels: Vec2[] = [];
  private dragViews: CardView[] = [];
  private hideTableauFaces = false;
  private flipHideIds = new Set<number>();
  private lastClickMs = 0;
  private lastClickKey = "";
  private debugScenario = "";
  private bonusButtons: CardView[] = [];
  private bonusBusy = false;
  private bonusRevealed = false;
  private bonusFinished = false;
  private bonusPoints = 0;
  private fireworks: FireworkLayer | null = null;
  private views = new Map<number, CardView>();

  constructor() {
    super();
    this.bg = coverSprite(sceneBackground(settings.sceneIndex));
    this.addChild(this.bg);
    this.board.eventMode = "static";
    this.board.hitArea = { contains: () => true };
    this.board.sortableChildren = true;
    this.board.on("pointerdown", (event) => this.onPointerDown(event));
    this.board.on("pointermove", (event) => this.onPointerMove(event));
    this.board.on("pointerup", (event) => this.onPointerUp(event));
    this.board.on("pointerupoutside", (event) => this.onPointerUp(event));
    this.addChild(this.board);

    this.menuBtn = atlasButton("home", "btn_menu.png", 64 / 104, () => this.togglePause());
    this.menuBtn.position.set(12 + 32, DESIGN_H - 12 - 33);
    this.addChild(this.menuBtn);

    this.buildPause();
    this.bonusLayer.visible = false;
    this.bonusLayer.eventMode = "static";
    this.bonusLayer.hitArea = { contains: () => true };
    this.bonusLayer.sortableChildren = true;
    this.bonusLayer.on("pointertap", (event) => this.onBonusTap(event));
    this.addChild(this.pauseLayer, this.bonusLayer);
  }

  startNewGame(): void {
    this.debugScenario = "";
    this.startDeal(-1);
  }

  startDebugGame(scenario: string, seed: number): void {
    this.debugScenario = scenario;
    if (!scenario) {
      this.startDeal(seed);
      return;
    }
    this.startDebugLayout(seed);
  }

  continueGame(): void {
    if (settings.hasSavedGame) {
      this.state.fromDict(settings.savedGame as ReturnType<GameState["toDict"]>);
    } else {
      this.state.newGame(-1, settings.drawCount, settings.autoFlip);
    }
    this.refresh();
    this.maybeStartAutoCollect();
  }

  restartCurrentGame(): void {
    if (!this.debugScenario) {
      this.startDeal(this.state.seedValue);
      return;
    }
    this.startDebugLayout(this.state.seedValue);
  }

  update(delta: number): void {
    this.fireworks?.update(delta);
    if (!this.dragging || this.paused || this.busy || this.bonusLayer.visible) {
      return;
    }
    if (settings.shakeCard) {
      this.stepDragWobble(delta);
    }
    this.applyDragWobble();
  }

  handleKey(event: KeyboardEvent): void {
    if (this.bonusLayer.visible) {
      return;
    }
    if (event.key === "Escape") {
      this.togglePause();
      return;
    }
    if (this.busy) {
      return;
    }
    if (event.code === "Space") {
      event.preventDefault();
      this.clickStock();
    } else if (event.key.toLowerCase() === "z" && event.ctrlKey && event.shiftKey) {
      this.redo();
    } else if (event.key.toLowerCase() === "z" && event.ctrlKey) {
      this.undo();
    } else if (event.key.toLowerCase() === "y" && event.ctrlKey) {
      this.redo();
    }
  }

  private startDeal(seed: number): void {
    this.state.newGame(seed, settings.drawCount, settings.autoFlip);
    this.resetRoundUi();
    if (settings.startAnimation) {
      this.hideTableauFaces = true;
      this.busy = true;
    }
    this.refresh();
    settings.storeGame(this.state);
    if (settings.startAnimation) {
      void this.playDealAnimation();
    }
  }

  private startDebugLayout(seed: number): void {
    this.state.applyDebugLayout(this.debugScenario, seed, settings.drawCount, settings.autoFlip);
    this.resetRoundUi();
    this.refresh();
    this.maybeStartAutoCollect();
  }

  private resetRoundUi(): void {
    this.paused = false;
    this.bonusRevealed = false;
    this.bonusBusy = false;
    this.bonusFinished = false;
    this.pauseLayer.visible = false;
    this.pauseLayer.alpha = 1;
    this.restorePauseBar();
    this.bonusLayer.visible = false;
    this.hideTableauFaces = false;
    this.busy = false;
    this.fireworks?.stop();
    this.fireworks = null;
  }

  private buildPause(): void {
    this.pauseLayer.visible = false;
    this.pauseLayer.eventMode = "static";
    const dim = new Graphics().rect(0, 0, DESIGN_W, DESIGN_H).fill({ color: 0x000000, alpha: 0.45 });
    this.pauseLayer.addChild(dim);
    this.addPauseTipsAndSmoke();
    this.addPauseButton("pause_resume.png", 0.32, () => this.togglePause());
    this.addPauseButton("pause_restart.png", 0.5, () => this.restartFromPause());
    this.addPauseButton("pause_exit.png", 0.68, () => this.exitFromPause());
  }

  private addPauseTipsAndSmoke(): void {
    const tipsWidth = 420;
    const scale = tipsWidth / 260;
    const hdScale = scale / 2;
    const tipsCenter = { x: DESIGN_W * 0.5, y: DESIGN_H * 0.46 };
    const smokeCenter = {
      x: tipsCenter.x - tipsWidth * 0.5 + 25 * scale,
      y: tipsCenter.y - 35 * scale,
    };
    this.addPauseAtlasSprite("pause_tips.png", tipsCenter, hdScale);
    this.addPauseAtlasSprite("pause_smoke.png", smokeCenter, hdScale);
  }

  private addPauseAtlasSprite(frameName: string, center: Vec2, hdScale: number): void {
    const meta = frameMeta("home", frameName);
    const drawW = meta.w * hdScale;
    const drawH = meta.h * hdScale;
    const offsetX = (meta.offset_x ?? 0) * hdScale;
    const offsetY = (meta.offset_y ?? 0) * hdScale;
    const sprite = new Sprite(frame("home", frameName));
    sprite.width = drawW;
    sprite.height = drawH;
    sprite.position.set(center.x - drawW * 0.5 + offsetX, center.y - drawH * 0.5 - offsetY);
    this.pauseLayer.addChild(sprite);
  }

  private addPauseButton(frameName: string, anchorX: number, onPress: () => void): void {
    const button = atlasButton("home", frameName, 200 / 240, onPress);
    placeCenter(button, anchorX, 0.93);
    this.pauseLayer.addChild(button);
    this.pauseButtons.push(button);
    this.pauseRestY.push(button.y);
  }

  private refresh(): void {
    this.views.clear();
    this.dragViews = [];
    this.board.removeChildren().forEach((child) => child.destroy({ children: true }));
    this.drawPlaceholder(this.layout.stock, "ph0.png");
    this.drawPlaceholder(this.layout.waste, "ph1.png");
    for (let i = 0; i < 4; i += 1) {
      this.drawPlaceholder(this.layout.foundations[i], "ph2.png");
    }
    for (let i = 0; i < 7; i += 1) {
      this.drawPlaceholder(this.layout.tableaus[i], "ph3.png");
    }
    this.drawPileBackStack(this.state.stock, this.layout.stock);
    this.drawWaste();
    for (let i = 0; i < 4; i += 1) {
      this.drawFoundation(i);
    }
    for (let i = 0; i < 7; i += 1) {
      this.drawTableau(i);
    }
    if (this.dragging) {
      this.drawDragStack();
    }
    if (this.state.isWon() && !this.bonusLayer.visible) {
      void this.showBonus();
    }
  }

  private drawPlaceholder(pos: Vec2, frameName: string): void {
    const sprite = new Sprite(frame("cards", frameName));
    sprite.position.set(pos.x, pos.y);
    sprite.width = this.layout.cardW;
    sprite.height = this.layout.cardH;
    sprite.zIndex = 0;
    this.board.addChild(sprite);
  }

  private drawPileBackStack(cards: PlayingCard[], pos: Vec2): void {
    if (cards.length === 0) {
      return;
    }
    this.addCardView(cards[cards.length - 1], pos);
  }

  private drawWaste(): void {
    if (this.state.waste.length === 0) {
      return;
    }
    if (this.state.drawCount <= 1) {
      this.drawWasteSingle();
      return;
    }
    const fanStart = this.wasteFanStart();
    if (fanStart > 0) {
      this.addCardView(this.state.waste[fanStart - 1], this.layout.waste);
    }
    for (let i = fanStart; i < this.state.waste.length; i += 1) {
      if (this.dragging && this.dragSource === DragSource.WASTE && i === this.state.waste.length - 1) {
        continue;
      }
      this.addCardView(this.state.waste[i], this.wasteCardPos(i));
    }
  }

  private drawWasteSingle(): void {
    const topIndex = this.state.waste.length - 1;
    const draggingTop = this.dragging && this.dragSource === DragSource.WASTE;
    if (topIndex > 0) {
      this.addCardView(this.state.waste[topIndex - 1], this.layout.waste);
    }
    if (draggingTop) {
      return;
    }
    this.addCardView(this.state.waste[topIndex], this.layout.waste);
  }

  private drawFoundation(index: number): void {
    const pile = this.state.foundations[index];
    if (pile.length === 0) {
      return;
    }
    if (this.dragging && this.dragSource === DragSource.FOUNDATION && this.dragIndex === index) {
      if (pile.length >= 2) {
        this.addCardView(pile[pile.length - 2], this.layout.foundations[index]);
      }
      return;
    }
    this.addCardView(pile[pile.length - 1], this.layout.foundations[index]);
  }

  private drawTableau(col: number): void {
    const down = this.state.tableaus[col].down;
    const up = this.state.tableaus[col].up;
    let pos = { ...this.layout.tableaus[col] };
    for (const card of down) {
      this.addCardView(card, pos);
      pos = { x: pos.x, y: pos.y + TABLEAU_DOWN_FAN };
    }
    const fan = this.state.tableauFanOffset(col) * (this.layout.cardH / 156);
    for (let i = 0; i < up.length; i += 1) {
      if (this.dragging && this.dragSource === DragSource.TABLEAU && this.dragCol === col && i >= this.dragIndex) {
        continue;
      }
      this.addCardView(up[i], pos);
      pos = { x: pos.x, y: pos.y + fan };
    }
  }

  private drawDragStack(): void {
    this.dragViews = [];
    const fan = 38 * (this.layout.cardH / 156);
    for (let i = 0; i < this.dragCards.length; i += 1) {
      const view = this.addCardView(this.dragCards[i], {
        x: this.dragPos.x,
        y: this.dragPos.y + fan * i,
      }, true);
      view.zIndex = Z_DRAG + i;
      this.dragViews.push(view);
    }
    this.applyDragWobble();
  }

  private applyDragWobble(): void {
    if (this.dragViews.length !== this.dragCards.length) {
      return;
    }
    const fan = 38 * (this.layout.cardH / 156);
    const grab = { x: this.dragPos.x + this.dragOffset.x, y: this.dragPos.y + this.dragOffset.y };
    const liftX = this.layout.cardW * 0.2;
    const liftY = this.layout.cardH * 0.2;
    const wobble = settings.shakeCard;
    for (let i = 0; i < this.dragViews.length; i += 1) {
      const view = this.dragViews[i];
      const lag = wobble && i < this.dragLags.length ? this.dragLags[i] : { x: 0, y: 0 };
      const topLeft = {
        x: this.dragPos.x + lag.x - liftX,
        y: this.dragPos.y + lag.y + fan * i - liftY,
      };
      if (wobble) {
        this.placeCard(view, topLeft, ((this.dragAngles[i] ?? 0) * Math.PI) / 180, {
          x: grab.x - topLeft.x,
          y: grab.y - topLeft.y,
        });
      } else {
        this.placeCard(view, topLeft, 0, this.cardPivot(view));
      }
    }
  }

  private placeCard(view: CardView, topLeft: Vec2, rotation: number, pivot: Vec2 = this.cardPivot(view)): void {
    view.pivot.set(pivot.x, pivot.y);
    view.position.set(topLeft.x + pivot.x, topLeft.y + pivot.y);
    view.rotation = rotation;
  }

  private moveCard(view: CardView, topLeft: Vec2): void {
    view.position.set(topLeft.x + view.pivot.x, topLeft.y + view.pivot.y);
  }

  private cardPivot(view: CardView): Vec2 {
    return { x: view.sprite.width * 0.5, y: view.sprite.height * 0.5 };
  }

  private cardTopLeft(view: CardView): Vec2 {
    return { x: view.x - view.pivot.x, y: view.y - view.pivot.y };
  }

  private cardShakeRotation(cardId: number): number {
    return settings.shakeCard ? (this.cardShakeDegrees(cardId) * Math.PI) / 180 : 0;
  }

  private addCardView(card: PlayingCard, pos: Vec2, lifted = false): CardView {
    const showFront = card.faceUp && !this.hideTableauFaces && !this.flipHideIds.has(card.id);
    const texture = showFront ? frame("cards", card.frontFrame()) : frame("cards", `bg${settings.cardBack}.png`);
    const view = new CardView(texture);
    const scale = lifted ? 1.4 : 1;
    view.setCardSize(this.layout.cardW * scale, this.layout.cardH * scale);
    const topLeft = {
      x: lifted ? pos.x - this.layout.cardW * ((scale - 1) * 0.5) : pos.x,
      y: lifted ? pos.y - this.layout.cardH * ((scale - 1) * 0.5) : pos.y,
    };
    view.cardId = card.id;
    view.zIndex = 10 + this.board.children.length;
    this.placeCard(view, topLeft, this.cardShakeRotation(card.id));
    this.board.addChild(view);
    this.views.set(card.id, view);
    return view;
  }

  private onPointerDown(event: FederatedPointerEvent): void {
    if (this.paused || this.bonusLayer.visible || this.busy) {
      return;
    }
    const pos = this.board.toLocal(event.global);
    if (hitRect(pos.x, pos.y, this.layout.stock, this.layout.cardW, this.layout.cardH)) {
      this.clickStock();
      return;
    }
    const hit = this.hitCard(pos);
    if (!hit) {
      return;
    }
    const key = JSON.stringify(hit);
    const now = performance.now();
    if (key === this.lastClickKey && now - this.lastClickMs < 280) {
      this.tryDoubleClick(hit);
      this.lastClickKey = "";
      return;
    }
    this.lastClickKey = key;
    this.lastClickMs = now;
    if (hit.kind === "tableau_down") {
      if (this.state.flipTableau(hit.col ?? 0)) {
        this.afterAction({ tableauFlips: [hit.col ?? 0] });
      }
      return;
    }
    this.beginDrag(hit, pos);
  }

  private onPointerMove(event: FederatedPointerEvent): void {
    if (!this.dragging) {
      return;
    }
    const pos = this.board.toLocal(event.global);
    this.dragPos = { x: pos.x - this.dragOffset.x, y: pos.y - this.dragOffset.y };
    this.applyDragWobble();
  }

  private onPointerUp(event: FederatedPointerEvent): void {
    if (!this.dragging) {
      return;
    }
    const pos = this.board.toLocal(event.global);
    const pending = this.tableauHiddenTops();
    const wasteBefore = this.state.waste.length;
    const dropped = this.tryDrop(pos);
    this.dragging = false;
    this.dragCards = [];
    this.dragSource = DragSource.NONE;
    this.clearDragWobble();
    if (dropped) {
      sfx.playDrop();
      const anim: { tableauFlips: number[]; wasteExpandFrom?: number } = {
        tableauFlips: this.tableauFlipsSince(pending),
      };
      if (this.state.waste.length < wasteBefore) {
        anim.wasteExpandFrom = wasteBefore;
      }
      this.afterAction(anim);
    } else {
      this.refresh();
    }
  }

  private clickStock(): void {
    const recycling = this.state.stock.length === 0;
    const wasteBefore = this.state.waste.length;
    const recycleIds = recycling ? this.state.waste.map((card) => card.id) : [];
    if (this.state.drawFromStock()) {
      if (recycling) {
        settings.storeGame(this.state);
        this.busy = true;
        void this.animateRecycle(recycleIds);
      } else {
        this.afterAction({ wasteFrom: wasteBefore });
      }
    }
  }

  private undo(): void {
    if (this.state.undo()) {
      this.afterAction();
    }
  }

  private redo(): void {
    if (this.state.redo()) {
      this.afterAction();
    }
  }

  private beginDrag(hit: HitInfo, pos: Vec2): void {
    this.dragCards = [];
    if (hit.kind === "waste") {
      if (this.state.waste.length === 0) {
        return;
      }
      this.dragSource = DragSource.WASTE;
      this.dragCards.push(this.state.waste[this.state.waste.length - 1]);
      this.dragPos = this.wasteTopPos();
    } else if (hit.kind === "foundation") {
      const found = hit.index ?? 0;
      if (this.state.foundations[found].length === 0) {
        return;
      }
      this.dragSource = DragSource.FOUNDATION;
      this.dragIndex = found;
      this.dragCards.push(this.state.foundations[found][this.state.foundations[found].length - 1]);
      this.dragPos = { ...this.layout.foundations[found] };
    } else if (hit.kind === "tableau_up") {
      const col = hit.col ?? 0;
      const index = hit.index ?? 0;
      this.dragSource = DragSource.TABLEAU;
      this.dragCol = col;
      this.dragIndex = index;
      for (let i = index; i < this.state.tableaus[col].up.length; i += 1) {
        this.dragCards.push(this.state.tableaus[col].up[i]);
      }
      this.dragPos = this.tableauCardPos(col, index);
    } else {
      return;
    }
    this.dragging = true;
    this.dragOffset = { x: pos.x - this.dragPos.x, y: pos.y - this.dragPos.y };
    this.resetDragWobble();
    sfx.playFlip();
    this.refresh();
  }

  private tryDrop(pos: Vec2): boolean {
    for (let i = 0; i < 4; i += 1) {
      if (
        hitRect(pos.x, pos.y, this.layout.foundations[i], this.layout.cardW, this.layout.cardH) ||
        hitRect(this.dragPos.x, this.dragPos.y, this.layout.foundations[i], this.layout.cardW, this.layout.cardH)
      ) {
        if (this.dragCards.length !== 1) {
          continue;
        }
        if (this.dragSource === DragSource.WASTE && this.state.moveWasteToFoundation(i)) {
          return true;
        }
        if (this.dragSource === DragSource.TABLEAU && this.state.moveTableauToFoundation(this.dragCol, i)) {
          return true;
        }
      }
    }
    for (let col = 0; col < 7; col += 1) {
      if (this.hitTableau(pos, col) || this.hitTableau({ x: this.dragPos.x + this.layout.cardW * 0.5, y: this.dragPos.y + this.layout.cardH * 0.5 }, col)) {
        if (this.dragSource === DragSource.WASTE && this.state.moveWasteToTableau(col)) {
          return true;
        }
        if (this.dragSource === DragSource.FOUNDATION && this.state.moveFoundationToTableau(this.dragIndex, col)) {
          return true;
        }
        if (this.dragSource === DragSource.TABLEAU && this.state.moveTableauToTableau(this.dragCol, this.dragIndex, col)) {
          return true;
        }
      }
    }
    return false;
  }

  private tryDoubleClick(hit: HitInfo): void {
    const pending = this.tableauHiddenTops();
    const wasteBefore = this.state.waste.length;
    let moved = false;
    if (hit.kind === "waste") {
      moved = this.state.tryAutoFoundationFromWaste();
    } else if (hit.kind === "tableau_up") {
      const col = hit.col ?? 0;
      if ((hit.index ?? -1) === this.state.tableaus[col].up.length - 1) {
        moved = this.state.tryAutoFoundationFromTableau(col);
      }
    }
    if (moved) {
      sfx.playDrop();
      const anim: { tableauFlips: number[]; wasteExpandFrom?: number } = {
        tableauFlips: this.tableauFlipsSince(pending),
      };
      if (this.state.waste.length < wasteBefore) {
        anim.wasteExpandFrom = wasteBefore;
      }
      this.afterAction(anim);
    }
  }

  private hitCard(pos: Vec2): HitInfo | null {
    for (let col = 6; col >= 0; col -= 1) {
      const down = this.state.tableaus[col].down;
      const up = this.state.tableaus[col].up;
      for (let i = up.length - 1; i >= 0; i -= 1) {
        const cardPos = this.tableauCardPos(col, i);
        if (hitRect(pos.x, pos.y, cardPos, this.layout.cardW, this.layout.cardH)) {
          return { kind: "tableau_up", col, index: i };
        }
      }
      if (up.length === 0 && down.length > 0) {
        const topPos = {
          x: this.layout.tableaus[col].x,
          y: this.layout.tableaus[col].y + TABLEAU_DOWN_FAN * (down.length - 1),
        };
        if (hitRect(pos.x, pos.y, topPos, this.layout.cardW, this.layout.cardH)) {
          return { kind: "tableau_down", col };
        }
      }
    }
    if (this.state.waste.length > 0) {
      const wastePos = this.wasteTopPos();
      if (hitRect(pos.x, pos.y, wastePos, this.layout.cardW, this.layout.cardH)) {
        return { kind: "waste" };
      }
    }
    for (let i = 0; i < 4; i += 1) {
      if (this.state.foundations[i].length > 0 && hitRect(pos.x, pos.y, this.layout.foundations[i], this.layout.cardW, this.layout.cardH)) {
        return { kind: "foundation", index: i };
      }
    }
    return null;
  }

  private tableauCardPos(col: number, upIndex: number): Vec2 {
    const downCount = this.state.tableaus[col].down.length;
    const fan = this.state.tableauFanOffset(col) * (this.layout.cardH / 156);
    return {
      x: this.layout.tableaus[col].x,
      y: this.layout.tableaus[col].y + TABLEAU_DOWN_FAN * downCount + fan * upIndex,
    };
  }

  private wasteFan(): number {
    return this.layout.cardW * WASTE_FAN_RATIO;
  }

  private wasteFanStart(): number {
    return this.wasteFanStartFor(this.state.waste.length);
  }

  private wasteFanStartFor(count: number): number {
    if (this.state.drawCount <= 1 || count <= 0) {
      return count;
    }
    return Math.max(count - this.state.drawCount, 0);
  }

  private wasteCardPos(index: number): Vec2 {
    return this.wasteCardPosFor(index, this.state.waste.length);
  }

  private wasteCardPosFor(index: number, count: number): Vec2 {
    const fanStart = this.wasteFanStartFor(count);
    if (index < fanStart) {
      return { ...this.layout.waste };
    }
    return { x: this.layout.waste.x + this.wasteFan() * (index - fanStart), y: this.layout.waste.y };
  }

  private wasteTopPos(): Vec2 {
    if (this.state.waste.length === 0) {
      return { ...this.layout.waste };
    }
    return this.wasteCardPos(this.state.waste.length - 1);
  }

  private hitTableau(pos: Vec2, col: number): boolean {
    const down = this.state.tableaus[col].down;
    const up = this.state.tableaus[col].up;
    if (up.length === 0 && down.length === 0) {
      return hitRect(pos.x, pos.y, this.layout.tableaus[col], this.layout.cardW, this.layout.cardH);
    }
    let lastPos: Vec2;
    if (up.length === 0) {
      lastPos = {
        x: this.layout.tableaus[col].x,
        y: this.layout.tableaus[col].y + TABLEAU_DOWN_FAN * Math.max(down.length - 1, 0),
      };
    } else {
      lastPos = this.tableauCardPos(col, up.length - 1);
    }
    return (
      pos.x >= this.layout.tableaus[col].x &&
      pos.x <= this.layout.tableaus[col].x + this.layout.cardW &&
      pos.y >= this.layout.tableaus[col].y &&
      pos.y <= lastPos.y + this.layout.cardH
    );
  }

  private afterAction(anim: { wasteFrom?: number; wasteExpandFrom?: number; tableauFlips?: number[] } = {}): void {
    settings.storeGame(this.state);
    this.flipHideIds.clear();
    if (anim.wasteFrom !== undefined) {
      for (let i = anim.wasteFrom; i < this.state.waste.length; i += 1) {
        this.flipHideIds.add(this.state.waste[i].id);
      }
    }
    const flipCols = anim.tableauFlips ?? [];
    for (const col of flipCols) {
      const up = this.state.tableaus[col].up;
      if (up.length > 0) {
        this.flipHideIds.add(up[up.length - 1].id);
      }
    }
    this.refresh();
    if (anim.wasteFrom !== undefined) {
      this.busy = true;
      void this.animateWasteFlips(anim.wasteFrom);
    } else if (anim.wasteExpandFrom !== undefined) {
      void this.animateWasteExpand(anim.wasteExpandFrom);
    }
    if (flipCols.length > 0) {
      this.busy = true;
      void this.animateTableauFlips(flipCols);
    } else if (anim.wasteFrom === undefined && anim.wasteExpandFrom === undefined) {
      this.maybeStartAutoCollect();
    }
  }

  private tableauHiddenTops(): number[] {
    return this.state.tableaus.map((col) => (col.down.length === 0 ? -1 : col.down[col.down.length - 1].id));
  }

  private tableauFlipsSince(before: number[]): number[] {
    const cols: number[] = [];
    for (let col = 0; col < 7; col += 1) {
      if (col >= before.length || before[col] < 0) {
        continue;
      }
      const up = this.state.tableaus[col].up;
      if (up.length === 0) {
        continue;
      }
      const top = up[up.length - 1];
      if (top.faceUp && top.id === before[col]) {
        cols.push(col);
      }
    }
    return cols;
  }

  private viewForCard(cardId: number): CardView | undefined {
    return this.views.get(cardId);
  }

  private cardShakeDegrees(cardId: number): number {
    return (cardId % 11) - 5;
  }

  private resetDragWobble(): void {
    this.dragVel = { x: 0, y: 0 };
    this.dragSample = { ...this.dragPos };
    this.dragAngles = this.dragCards.map(() => 0);
    this.dragAngVels = this.dragCards.map(() => 0);
    this.dragLags = this.dragCards.map(() => ({ x: 0, y: 0 }));
    this.dragLagVels = this.dragCards.map(() => ({ x: 0, y: 0 }));
  }

  private clearDragWobble(): void {
    this.dragVel = { x: 0, y: 0 };
    this.dragAngles = [];
    this.dragAngVels = [];
    this.dragLags = [];
    this.dragLagVels = [];
    this.dragViews = [];
  }

  private stepDragWobble(delta: number): void {
    if (delta <= 0 || this.dragCards.length === 0) {
      return;
    }
    if (this.dragAngles.length !== this.dragCards.length) {
      this.resetDragWobble();
    }
    const rawVel = {
      x: (this.dragPos.x - this.dragSample.x) / delta,
      y: (this.dragPos.y - this.dragSample.y) / delta,
    };
    this.dragSample = { ...this.dragPos };
    const blend = 1 - Math.exp(-16 * delta);
    this.dragVel = {
      x: this.dragVel.x + (rawVel.x - this.dragVel.x) * blend,
      y: this.dragVel.y + (rawVel.y - this.dragVel.y) * blend,
    };
    const heldTarget = Math.min(DRAG_WOBBLE_MAX, Math.max(-DRAG_WOBBLE_MAX, -this.dragVel.x * DRAG_WOBBLE_VEL_GAIN));
    let remain = delta;
    while (remain > 0) {
      const step = Math.min(remain, 1 / 60);
      this.integrateDragWobble(step, heldTarget);
      remain -= step;
    }
  }

  private integrateDragWobble(delta: number, heldTarget: number): void {
    for (let i = 0; i < this.dragCards.length; i += 1) {
      let target = heldTarget;
      let stiffness = DRAG_WOBBLE_STIFFNESS;
      let damping = DRAG_WOBBLE_DAMPING;
      if (i > 0) {
        target = this.dragAngles[i - 1] + heldTarget * 0.12;
        stiffness *= 0.78;
        damping *= 0.88;
      }
      const angAcc = (target - this.dragAngles[i]) * stiffness - this.dragAngVels[i] * damping;
      this.dragAngVels[i] = Math.min(220, Math.max(-220, this.dragAngVels[i] + angAcc * delta));
      this.dragAngles[i] = Math.min(DRAG_WOBBLE_MAX * 1.15, Math.max(-DRAG_WOBBLE_MAX * 1.15, this.dragAngles[i] + this.dragAngVels[i] * delta));

      const lagLimit = 3.5 + 2 * i;
      let lagTarget = { x: 0, y: 0 };
      if (i > 0) {
        lagTarget = {
          x: this.dragLags[i - 1].x + -this.dragVel.x * (0.0032 + 0.0014 * i),
          y: this.dragLags[i - 1].y + -this.dragVel.y * 0.25 * (0.0032 + 0.0014 * i),
        };
        const length = Math.hypot(lagTarget.x, lagTarget.y);
        if (length > lagLimit) {
          lagTarget.x *= lagLimit / length;
          lagTarget.y *= lagLimit / length;
        }
      }
      const lagAcc = {
        x: (lagTarget.x - this.dragLags[i].x) * DRAG_LAG_STIFFNESS - this.dragLagVels[i].x * DRAG_LAG_DAMPING,
        y: (lagTarget.y - this.dragLags[i].y) * DRAG_LAG_STIFFNESS - this.dragLagVels[i].y * DRAG_LAG_DAMPING,
      };
      this.dragLagVels[i] = {
        x: this.dragLagVels[i].x + lagAcc.x * delta,
        y: this.dragLagVels[i].y + lagAcc.y * delta,
      };
      const velLen = Math.hypot(this.dragLagVels[i].x, this.dragLagVels[i].y);
      if (velLen > 240) {
        this.dragLagVels[i].x *= 240 / velLen;
        this.dragLagVels[i].y *= 240 / velLen;
      }
      this.dragLags[i] = {
        x: this.dragLags[i].x + this.dragLagVels[i].x * delta,
        y: this.dragLags[i].y + this.dragLagVels[i].y * delta,
      };
      const lagLen = Math.hypot(this.dragLags[i].x, this.dragLags[i].y);
      if (lagLen > lagLimit) {
        this.dragLags[i].x *= lagLimit / lagLen;
        this.dragLags[i].y *= lagLimit / lagLen;
      }
    }
  }

  private async flipView(
    view: CardView,
    fromTex: ReturnType<typeof frame>,
    toTex: ReturnType<typeof frame>,
    duration: number,
    zoom: boolean,
    reverse = false,
    onMidpoint?: () => void,
  ): Promise<void> {
    view.setTexture(fromTex);
    this.placeCard(view, this.cardTopLeft(view), view.rotation);
    const half = duration * 0.5;
    const firstTo = reverse ? -Math.PI * 0.5 : Math.PI * 0.5;
    const secondFrom = reverse ? Math.PI * 0.5 : -Math.PI * 0.5;
    await tween(half, (t) => {
      view.setFlipAngle(lerp(0, firstTo, t), zoom ? lerp(1, FLIP_SCALE, Math.min(1, t * 2)) : 1);
    }, easeSine);
    view.setTexture(toTex);
    view.setFlipAngle(secondFrom, zoom ? FLIP_SCALE : 1);
    onMidpoint?.();
    await tween(half, (t) => {
      view.setFlipAngle(lerp(secondFrom, 0, t), zoom ? lerp(FLIP_SCALE, 1, t) : 1);
    }, easeSine);
    view.finishFlip();
    if (settings.shakeCard && view.cardId >= 0) {
      view.rotation = (this.cardShakeDegrees(view.cardId) * Math.PI) / 180;
    }
  }

  private async animateWasteFlips(wasteFrom: number): Promise<void> {
    this.busy = true;
    this.gatherWasteStack(wasteFrom);
    const drawn = this.state.waste.length - wasteFrom;
    const cards: PlayingCard[] = [];
    const views: Array<CardView | undefined> = [];
    for (let i = 0; i < drawn; i += 1) {
      const card = this.state.waste[wasteFrom + i];
      const view = this.viewForCard(card.id);
      cards.push(card);
      views.push(view);
      if (view) {
        view.setTexture(frame("cards", `bg${settings.cardBack}.png`));
        this.placeCard(view, this.layout.stock, this.cardShakeRotation(card.id));
        view.zIndex = Z_ANIM + (drawn - 1 - i);
      }
    }
    for (let i = 0; i < drawn; i += 1) {
      void this.runWasteCardFlip(views[i], cards[i], i);
    }
    let wait = FLIP_DELAY * Math.max(drawn - 1, 0) + FLIP_DURATION;
    if (drawn > 1 && this.state.drawCount > 1) {
      wait += 0.5;
    }
    await delay(wait);
    this.finishBusyRefresh();
  }

  private gatherWasteStack(wasteFrom: number): void {
    if (this.state.drawCount <= 1 || wasteFrom <= 0) {
      return;
    }
    const shown = Math.min(this.state.drawCount, wasteFrom);
    const start = wasteFrom - shown;
    for (let i = start; i < wasteFrom; i += 1) {
      const view = this.viewForCard(this.state.waste[i].id);
      if (!view) {
        continue;
      }
      const fromX = this.layout.waste.x + this.wasteFan() * (i - start);
      this.placeCard(view, { x: fromX, y: this.layout.waste.y }, view.rotation);
      view.zIndex = Z_ANIM + i;
      void tween(0.2, (t) => {
        this.moveCard(view, { x: lerp(fromX, this.layout.waste.x, t), y: this.layout.waste.y });
      }, easeOutQuad);
    }
  }

  private async runWasteCardFlip(view: CardView | undefined, card: PlayingCard, index: number): Promise<void> {
    if (!view) {
      return;
    }
    if (index > 0) {
      await delay(FLIP_DELAY * index);
    }
    if (view.destroyed) {
      return;
    }
    view.zIndex = Z_ANIM + 20 - index;
    void delay(FLIP_DURATION * 0.5).then(() => sfx.playFlip());
    const start = this.cardTopLeft(view);
    void tween(FLIP_DURATION, (t) => {
      this.moveCard(view, {
        x: lerp(start.x, this.layout.waste.x, t),
        y: lerp(start.y, this.layout.waste.y, t),
      });
    }, easeOutQuad);
    await this.flipView(view, frame("cards", `bg${settings.cardBack}.png`), frame("cards", card.frontFrame()), FLIP_DURATION, true, false, () => {
      view.zIndex = Z_ANIM + 40 + index;
    });
    if (this.state.drawCount > 1) {
      const wasteIndex = this.state.waste.findIndex((item) => item.id === card.id);
      if (wasteIndex >= this.wasteFanStart()) {
        await delay(Math.max(0, 0.3 - FLIP_DURATION * 0.25 * index));
        if (!view.destroyed) {
          const dest = this.wasteCardPos(wasteIndex);
          const from = this.cardTopLeft(view);
          void tween(0.2, (t) => {
            this.moveCard(view, { x: lerp(from.x, dest.x, t), y: dest.y });
          });
        }
      }
    }
  }

  private async animateTableauFlips(cols: number[]): Promise<void> {
    this.busy = true;
    for (let i = 0; i < cols.length; i += 1) {
      const col = cols[i];
      const up = this.state.tableaus[col].up;
      if (up.length === 0) {
        continue;
      }
      const card = up[up.length - 1];
      const view = this.viewForCard(card.id);
      if (view) {
        view.setTexture(frame("cards", `bg${settings.cardBack}.png`));
        view.zIndex = Z_ANIM + i;
      }
      void this.runTableauFlip(view, card, cols.length > 1 ? 0.1 * i : 0);
    }
    const wait = TABLEAU_FLIP_DURATION + 0.1 * Math.max(cols.length - 1, 0) + 0.04;
    await delay(wait);
    this.hideTableauFaces = false;
    this.finishBusyRefresh();
  }

  private async runTableauFlip(view: CardView | undefined, card: PlayingCard, wait: number): Promise<void> {
    if (wait > 0) {
      await delay(wait);
    }
    if (!view || view.destroyed) {
      return;
    }
    sfx.playFlip();
    await this.flipView(view, frame("cards", `bg${settings.cardBack}.png`), frame("cards", card.frontFrame()), TABLEAU_FLIP_DURATION, true);
  }

  private async animateWasteExpand(wasteBefore: number): Promise<void> {
    if (this.state.drawCount <= 1 || wasteBefore <= this.state.drawCount || this.state.waste.length < this.state.drawCount) {
      return;
    }
    this.busy = true;
    let moving = false;
    for (let i = 0; i < this.state.waste.length; i += 1) {
      const view = this.viewForCard(this.state.waste[i].id);
      if (!view) {
        continue;
      }
      const fromPos = this.wasteCardPosFor(i, wasteBefore);
      const toPos = this.wasteCardPos(i);
      this.placeCard(view, fromPos, view.rotation);
      if (Math.abs(fromPos.x - toPos.x) < 0.01 && Math.abs(fromPos.y - toPos.y) < 0.01) {
        continue;
      }
      moving = true;
      view.zIndex = Z_ANIM + 10 + i;
      void tween(WASTE_EXPAND_DURATION, (t) => {
        this.moveCard(view, {
          x: lerp(fromPos.x, toPos.x, t),
          y: lerp(fromPos.y, toPos.y, t),
        });
      }, easeOutQuad);
    }
    if (moving) {
      await delay(WASTE_EXPAND_DURATION + 0.02);
    }
    this.finishBusyRefresh();
  }

  private cardById(cardId: number): PlayingCard | undefined {
    return [...this.state.stock, ...this.state.waste].find((card) => card.id === cardId);
  }

  private async animateRecycle(cardIds: number[]): Promise<void> {
    this.busy = true;
    const views: CardView[] = [];
    const count = cardIds.length;
    for (let i = 0; i < count; i += 1) {
      const cardId = cardIds[i];
      let view = this.viewForCard(cardId);
      const card = this.cardById(cardId);
      if (!view && card) {
        view = this.addCardView(card, this.wasteCardPosFor(i, count));
      }
      if (view) {
        views.push(view);
        if (card) {
          view.setTexture(frame("cards", card.frontFrame()));
        }
        this.placeCard(view, this.cardTopLeft(view), 0);
        view.zIndex = Z_ANIM + i;
      }
    }
    for (const view of views) {
      const from = this.cardTopLeft(view);
      void tween(0.2, (t) => {
        this.moveCard(view, {
          x: lerp(from.x, this.layout.waste.x, t),
          y: lerp(from.y, this.layout.waste.y, t),
        });
      }, easeOutQuad);
    }
    await delay(0.22);
    for (let i = 0; i < views.length; i += 1) {
      void this.runRecycleCard(views[views.length - 1 - i], i);
    }
    await delay(FLIP_BACK_DELAY * Math.max(views.length - 1, 0) + FLIP_DURATION + 0.05);
    this.finishBusyRefresh();
  }

  private async runRecycleCard(view: CardView, index: number): Promise<void> {
    if (index > 0) {
      await delay(FLIP_BACK_DELAY * index);
    }
    if (view.destroyed) {
      return;
    }
    view.zIndex = Z_ANIM + 30 - index;
    this.placeCard(view, this.cardTopLeft(view), 0);
    const from = this.cardTopLeft(view);
    void tween(FLIP_DURATION, (t) => {
      this.moveCard(view, {
        x: lerp(from.x, this.layout.stock.x, t),
        y: lerp(from.y, this.layout.stock.y, t),
      });
    }, easeInOutQuad);
    const front = view.sprite.texture;
    await this.flipView(view, front, frame("cards", `bg${settings.cardBack}.png`), FLIP_DURATION, true, true, () => {
      view.zIndex = Z_ANIM + 50 + index;
      sfx.playFlip();
    });
  }

  private finishBusyRefresh(): void {
    this.busy = false;
    this.flipHideIds.clear();
    this.hideTableauFaces = false;
    this.refresh();
    this.maybeStartAutoCollect();
  }

  private maybeStartAutoCollect(): void {
    if (this.busy || this.paused || this.bonusLayer.visible || this.state.isWon()) {
      return;
    }
    if (this.state.canAutoCollect()) {
      void this.playAutoCollect();
    }
  }

  private async playAutoCollect(): Promise<void> {
    this.busy = true;
    const moves = this.state.previewAutoCollectMoves();
    let lastEnd = 0;
    for (let i = 0; i < moves.length; i += 1) {
      const move = moves[i];
      const view = this.viewForCard(move.card_id);
      const wait = 0.3 + 0.2 * i;
      const dest = this.layout.foundations[move.found];
      lastEnd = wait + 1;
      if (!view) {
        continue;
      }
      void delay(wait).then(() => {
        if (view.destroyed) {
          return;
        }
        view.zIndex = Z_ANIM + 60 + i;
        this.placeCard(view, this.cardTopLeft(view), 0);
        sfx.playDrop();
        const from = this.cardTopLeft(view);
        void tween(1, (t) => {
          this.moveCard(view, {
            x: lerp(from.x, dest.x, t),
            y: lerp(from.y, dest.y, t),
          });
        }, easeOutQuad);
      });
    }
    await delay(lastEnd + 0.05);
    this.state.finishAutoCollect();
    settings.storeGame(this.state);
    this.busy = false;
    this.refresh();
  }

  private togglePause(): void {
    if (this.bonusLayer.visible || this.pauseAnimating || this.busy) {
      return;
    }
    if (this.paused) {
      void this.hidePause();
    } else {
      void this.showPause();
    }
  }

  private async showPause(): Promise<void> {
    this.paused = true;
    this.pauseAnimating = true;
    settings.storeGame(this.state);
    this.pauseLayer.visible = true;
    this.pauseLayer.alpha = 0;
    this.shiftPauseBar(90);
    await tween(0.5, (t) => {
      this.pauseLayer.alpha = t;
      for (let i = 0; i < this.pauseButtons.length; i += 1) {
        this.pauseButtons[i].y = lerp(this.pauseRestY[i] + 90, this.pauseRestY[i], t);
      }
    });
    this.pauseAnimating = false;
  }

  private async hidePause(after?: () => void): Promise<void> {
    this.pauseAnimating = true;
    await tween(0.5, (t) => {
      this.pauseLayer.alpha = 1 - t;
      for (let i = 0; i < this.pauseButtons.length; i += 1) {
        this.pauseButtons[i].y = lerp(this.pauseRestY[i], this.pauseRestY[i] + 90, t);
      }
    });
    this.restorePauseBar();
    this.pauseLayer.visible = false;
    this.pauseLayer.alpha = 1;
    this.paused = false;
    this.pauseAnimating = false;
    after?.();
  }

  private shiftPauseBar(dy: number): void {
    for (let i = 0; i < this.pauseButtons.length; i += 1) {
      this.pauseButtons[i].y = this.pauseRestY[i] + dy;
    }
  }

  private restorePauseBar(): void {
    this.shiftPauseBar(0);
  }

  private restartFromPause(): void {
    if (this.pauseAnimating) {
      return;
    }
    void this.hidePause(() => this.restartCurrentGame());
  }

  private exitFromPause(): void {
    if (this.pauseAnimating) {
      return;
    }
    void this.hidePause(() => this.leaveToHome());
  }

  private leaveToHome(): void {
    settings.clearSavedGame();
    this.onExited?.();
  }

  private async playDealAnimation(): Promise<void> {
    this.busy = true;
    const cards = [...this.views.values()];
    for (let i = 0; i < cards.length; i += 1) {
      const view = cards[i];
      const target = this.cardTopLeft(view);
      const startX = -this.layout.cardW - 40;
      this.moveCard(view, { x: startX, y: target.y });
      void tween(0.28, (t) => {
        this.moveCard(view, { x: lerp(startX, target.x, t), y: target.y });
      }, easeOutQuad, 0.035 * i).then(() => undefined);
      void delay(0.035 * i).then(() => sfx.playDrop());
    }
    await delay(0.035 * cards.length + 0.32);
    if (settings.autoFlip) {
      await delay(0.2);
      await this.animateTableauFlips([0, 1, 2, 3, 4, 5, 6]);
    } else {
      this.hideTableauFaces = false;
      this.finishBusyRefresh();
    }
  }

  private async showBonus(): Promise<void> {
    this.bonusPoints = 0;
    this.bonusRevealed = false;
    this.bonusBusy = true;
    this.bonusFinished = false;
    this.bonusButtons = [];
    this.bonusLayer.removeChildren().forEach((child) => child.destroy({ children: true }));
    const dim = new Graphics().rect(0, 0, DESIGN_W, DESIGN_H).fill({ color: 0x000000, alpha: 0.55 });
    dim.zIndex = 0;
    this.bonusLayer.addChild(dim);
    this.fireworks = new FireworkLayer(background("fire"));
    this.bonusLayer.addChild(this.fireworks);
    const preview = this.state.drawCount === 1 ? [10, 50, 100, 500] : [20, 100, 200, 1000];
    const cardW = 140;
    const cardH = 180;
    for (let i = 0; i < 4; i += 1) {
      const card = new CardView(frame("bonus", "bonus_bg.png"));
      card.setCardSize(cardW, cardH);
      const rotation = settings.shakeCard ? (((Math.floor(Math.random() * 11) - 5) * Math.PI) / 180) : 0;
      this.placeCard(card, { x: -DESIGN_W * 0.5, y: DESIGN_H * 0.5 - cardH * 0.5 }, rotation);
      card.zIndex = 2;
      card.cardId = preview[i];
      this.bonusLayer.addChild(card);
      this.bonusButtons.push(card);
    }
    this.bonusLayer.visible = true;
    this.fireworks.spawnShow(DESIGN_W, DESIGN_H);
    settings.clearSavedGame();
    await this.playBonusIntro();
  }

  private async playBonusIntro(): Promise<void> {
    const cardW = 140;
    const cardH = 180;
    const interval = DESIGN_W / 5;
    const restY = DESIGN_H * 0.5 - cardH * 0.5;
    const center = { x: DESIGN_W * 0.5 - cardW * 0.5, y: restY };
    for (let i = 0; i < 4; i += 1) {
      const card = this.bonusButtons[i];
      const destX = (i + 1) * interval - cardW * 0.5;
      const fromX = this.cardTopLeft(card).x;
      void tween(1, (t) => {
        this.moveCard(card, { x: lerp(fromX, destX, t), y: restY });
      }, easeOutQuad);
    }
    await delay(1.05);
    sfx.playFlip();
    for (const card of this.bonusButtons) {
      void this.flipBonusCard(card, true);
    }
    await delay(2.25);
    sfx.playFlip();
    for (const card of this.bonusButtons) {
      void this.flipBonusCard(card, false);
    }
    await delay(0.25);
    for (const card of this.bonusButtons) {
      const fromX = this.cardTopLeft(card).x;
      void tween(0.5, (t) => {
        this.moveCard(card, { x: lerp(fromX, center.x, t), y: center.y });
      }, easeInOutQuad);
    }
    await delay(0.55);
    if (settings.shakeCard) {
      for (const card of this.bonusButtons) {
        card.rotation = ((Math.floor(Math.random() * 11) - 5) * Math.PI) / 180;
      }
    }
    await delay(0.5);
    for (let n = 0; n < 5; n += 1) {
      for (let i = 0; i < 4; i += 1) {
        const card = this.bonusButtons[i];
        const magic = cardW * (i % 2 === 0 ? 1 : -1);
        void tween(0.1, (t) => {
          this.moveCard(card, { x: lerp(center.x, center.x + magic, t), y: center.y });
        }).then(() => tween(0.1, (t) => {
          this.moveCard(card, { x: lerp(center.x + magic, center.x, t), y: center.y });
        }));
      }
      await delay(0.22);
    }
    for (let i = 0; i < 4; i += 1) {
      const destX = (i + 1) * interval - cardW * 0.5;
      const card = this.bonusButtons[i];
      const fromX = this.cardTopLeft(card).x;
      void tween(0.5, (t) => {
        this.moveCard(card, { x: lerp(fromX, destX, t), y: restY });
      }, easeInOutQuad);
    }
    await delay(0.55);
    this.bonusPoints = settings.rollBonusPoints();
    this.bonusBusy = false;
  }

  private async flipBonusCard(card: CardView, faceUp: boolean): Promise<void> {
    const fromTex = card.sprite.texture;
    const toTex = faceUp ? frame("bonus", `bonus_${card.cardId}.png`) : frame("bonus", "bonus_bg.png");
    await this.flipView(card, fromTex, toTex, TABLEAU_FLIP_DURATION, true);
  }

  private onBonusTap(event: FederatedPointerEvent): void {
    if (this.bonusFinished) {
      this.onExited?.();
      return;
    }
    if (this.bonusBusy || this.bonusRevealed) {
      return;
    }
    const pos = this.bonusLayer.toLocal(event.global);
    for (let i = 0; i < this.bonusButtons.length; i += 1) {
      const card = this.bonusButtons[i];
      if (hitRect(pos.x, pos.y, this.cardTopLeft(card), 140, 180)) {
        void this.pickBonus(i);
        return;
      }
    }
  }

  private async pickBonus(index: number): Promise<void> {
    if (this.bonusBusy || this.bonusRevealed) {
      return;
    }
    this.bonusRevealed = true;
    this.bonusBusy = true;
    sfx.playFlip();
    const card = this.bonusButtons[index];
    card.cardId = this.bonusPoints;
    for (let i = 0; i < this.bonusButtons.length; i += 1) {
      if (i !== index) {
        this.bonusButtons[i].alpha = 0.35;
      }
    }
    settings.addScore(this.bonusPoints);
    await this.flipBonusCard(card, true);
    this.bonusBusy = false;
    this.bonusFinished = true;
  }
}
