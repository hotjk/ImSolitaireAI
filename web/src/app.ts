import { Application, Container } from "pixi.js";
import { parseDebugLaunch, shouldAutostart } from "./debug";
import { GameScene } from "./scenes/game";
import { HomeScene } from "./scenes/home";
import { settings } from "./settings";
import { loadAssets } from "./view/atlas";
import { sfx } from "./view/audio";
import { DESIGN_H, DESIGN_W } from "./view/layout";
import { stepTweens } from "./view/tween";

export class SolitaireApp {
  private app = new Application();
  private stageRoot = new Container();
  private current: Container | null = null;
  private home: HomeScene | null = null;
  private game: GameScene | null = null;

  async start(): Promise<void> {
    settings.loadAll();
    await this.app.init({
      resizeTo: window,
      background: 0x14381f,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
    });
    document.body.appendChild(this.app.canvas);
    await loadAssets();
    this.app.stage.addChild(this.stageRoot);
    this.layoutStage();
    window.addEventListener("resize", () => this.layoutStage());
    window.addEventListener("pointerdown", () => sfx.unlock(), { once: true });
    window.addEventListener("keydown", (event) => this.game?.handleKey(event));
    this.app.ticker.add((ticker) => {
      const delta = ticker.deltaMS / 1000;
      stepTweens(delta);
      this.home?.update(delta);
      this.game?.update(delta);
    });

    const debug = parseDebugLaunch();
    if (shouldAutostart(debug)) {
      this.startDebugGame(debug.scenario, debug.seedValue);
      return;
    }
    this.showHome();
  }

  private layoutStage(): void {
    const scale = Math.min(window.innerWidth / DESIGN_W, window.innerHeight / DESIGN_H);
    this.stageRoot.scale.set(scale);
    this.stageRoot.position.set(
      (window.innerWidth - DESIGN_W * scale) * 0.5,
      (window.innerHeight - DESIGN_H * scale) * 0.5,
    );
  }

  private showHome(): void {
    const home = new HomeScene();
    home.onStarted = (sceneIndex) => this.startGame(sceneIndex);
    home.onContinued = () => this.continueGame();
    this.swap(home);
    this.home = home;
    this.game = null;
  }

  private startGame(sceneIndex: number): void {
    settings.sceneIndex = sceneIndex;
    settings.clearSavedGame();
    const game = new GameScene();
    game.onExited = () => this.showHome();
    this.swap(game);
    this.game = game;
    this.home = null;
    game.startNewGame();
  }

  private startDebugGame(scenario: string, seed: number): void {
    settings.sceneIndex = settings.cardBack;
    const game = new GameScene();
    game.onExited = () => this.showHome();
    this.swap(game);
    this.game = game;
    this.home = null;
    game.startDebugGame(scenario, seed);
  }

  private continueGame(): void {
    const game = new GameScene();
    game.onExited = () => this.showHome();
    this.swap(game);
    this.game = game;
    this.home = null;
    game.continueGame();
  }

  private swap(next: Container): void {
    if (this.current) {
      this.stageRoot.removeChild(this.current);
      this.current.destroy({ children: true });
    }
    this.current = next;
    this.stageRoot.addChild(next);
  }
}
