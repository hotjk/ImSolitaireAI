import type { GameSave, GameState } from "./core/gameState";

const SAVE_KEY = "im_solitaire.json";
export const SCENE_UNLOCK = [0, 100, 1000, 10000];

export class Settings {
  drawCount = 3;
  startAnimation = false;
  autoFlip = true;
  shakeCard = true;
  score = 0;
  sceneIndex = 0;
  cardBack = 0;
  hasSavedGame = false;
  savedGame: GameSave | Record<string, never> = {};

  loadAll(): void {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) {
      return;
    }
    try {
      const data = JSON.parse(raw) as Record<string, unknown>;
      this.drawCount = Number(data.draw_count) === 1 ? 1 : 3;
      this.startAnimation = Boolean(data.start_animation);
      this.autoFlip = data.auto_flip === undefined ? true : Boolean(data.auto_flip);
      this.shakeCard = data.shake_card === undefined ? true : Boolean(data.shake_card);
      this.score = Number(data.score ?? 0);
      this.sceneIndex = clamp(Number(data.scene_index ?? 0), 0, 3);
      this.cardBack = clamp(Number(data.card_back ?? 0), 0, 3);
      const saved = data.saved_game;
      this.savedGame = saved && typeof saved === "object" ? (saved as GameSave) : {};
      this.hasSavedGame = Object.keys(this.savedGame).length > 0;
      if (!this.isSceneUnlocked(this.sceneIndex)) {
        this.sceneIndex = 0;
      }
    } catch {
      // Ignore corrupt saves and keep defaults.
    }
  }

  saveAll(): void {
    const data = {
      draw_count: this.drawCount,
      start_animation: this.startAnimation,
      auto_flip: this.autoFlip,
      shake_card: this.shakeCard,
      score: this.score,
      scene_index: this.sceneIndex,
      card_back: this.cardBack,
      saved_game: this.hasSavedGame ? this.savedGame : {},
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  }

  isSceneUnlocked(index: number): boolean {
    if (index < 0 || index >= SCENE_UNLOCK.length) {
      return false;
    }
    return this.score >= SCENE_UNLOCK[index];
  }

  storeGame(state: GameState | null): void {
    if (!state || state.isWon()) {
      this.clearSavedGame();
      return;
    }
    this.savedGame = state.toDict();
    this.hasSavedGame = true;
    this.saveAll();
  }

  clearSavedGame(): void {
    this.savedGame = {};
    this.hasSavedGame = false;
    this.saveAll();
  }

  addScore(points: number): void {
    this.score += points;
    this.saveAll();
  }

  rollBonusPoints(): number {
    const points = this.drawCount === 1 ? [10, 50, 100, 500] : [20, 100, 200, 1000];
    const rates = [1, 2, 3, 10];
    let point = points[0];
    for (let i = 3; i >= 0; i -= 1) {
      if (Math.floor(Math.random() * rates[i]) === 0) {
        point = points[i];
        break;
      }
    }
    return point;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export const settings = new Settings();
