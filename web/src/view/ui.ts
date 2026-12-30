import { Container, Sprite, Texture } from "pixi.js";
import { frame, frameSize } from "./atlas";
import { DESIGN_H, DESIGN_W } from "./layout";

export function coverSprite(texture: Texture, viewW = DESIGN_W, viewH = DESIGN_H): Sprite {
  const sprite = new Sprite(texture);
  sprite.anchor.set(0.5);
  const scale = Math.max(viewW / texture.width, viewH / texture.height);
  sprite.scale.set(scale);
  sprite.position.set(viewW * 0.5, viewH * 0.5);
  sprite.eventMode = "none";
  return sprite;
}

export function fitSprite(texture: Texture, boxW: number, boxH: number): Sprite {
  const sprite = new Sprite(texture);
  sprite.anchor.set(0.5);
  const scale = Math.min(boxW / texture.width, boxH / texture.height);
  sprite.scale.set(scale);
  sprite.position.set(boxW * 0.5, boxH * 0.5);
  return sprite;
}

export function atlasSprite(atlasId: string, frameName: string, scale: number): Container {
  const size = frameSize(atlasId, frameName);
  const box = new Container();
  const sprite = fitSprite(frame(atlasId, frameName), size.w * scale, size.h * scale);
  box.addChild(sprite);
  box.pivot.set(size.w * scale * 0.5, size.h * scale * 0.5);
  return box;
}

export function atlasButton(
  atlasId: string,
  frameName: string,
  scale: number,
  onPress: () => void,
): Container {
  const button = atlasSprite(atlasId, frameName, scale);
  button.eventMode = "static";
  button.cursor = "pointer";
  button.on("pointertap", onPress);
  return button;
}

export function placeCenter(node: Container, anchorX: number, anchorY: number, viewW = DESIGN_W, viewH = DESIGN_H): void {
  node.position.set(viewW * anchorX, viewH * anchorY);
}
