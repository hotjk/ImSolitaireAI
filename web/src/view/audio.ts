import dropUrl from "../../../godot/assets/sounds/drop.ogg";
import fireUrl from "../../../godot/assets/sounds/fire.ogg";
import flipUrl from "../../../godot/assets/sounds/flip.ogg";

class Sfx {
  private unlocked = false;
  private flip = new Audio(flipUrl);
  private drop = new Audio(dropUrl);
  private fire = new Audio(fireUrl);

  constructor() {
    this.flip.preload = "auto";
    this.drop.preload = "auto";
    this.fire.preload = "auto";
  }

  unlock(): void {
    if (this.unlocked) {
      return;
    }
    this.unlocked = true;
    for (const clip of [this.flip, this.drop, this.fire]) {
      clip.muted = true;
      void clip.play().then(() => {
        clip.pause();
        clip.currentTime = 0;
        clip.muted = false;
      }).catch(() => {
        clip.muted = false;
      });
    }
  }

  playFlip(): void {
    this.play(this.flip);
  }

  playDrop(): void {
    this.play(this.drop);
  }

  playFire(): void {
    this.play(this.fire);
  }

  private play(clip: HTMLAudioElement): void {
    clip.currentTime = 0;
    void clip.play().catch(() => undefined);
  }
}

export const sfx = new Sfx();
