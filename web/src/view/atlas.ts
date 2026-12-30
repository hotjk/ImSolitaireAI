import { Assets, Rectangle, Texture } from "pixi.js";
import cardJson from "../../../godot/assets/atlases/cards/card-hd.json";
import cardPng from "../../../godot/assets/atlases/cards/card-hd.png";
import homeJson from "../../../godot/assets/atlases/home/home-hd.json";
import homePng from "../../../godot/assets/atlases/home/home-hd.png";
import sceneJson from "../../../godot/assets/atlases/scene/scene-hd.json";
import scenePng from "../../../godot/assets/atlases/scene/scene-hd.png";
import bonusJson from "../../../godot/assets/atlases/bonus/bonus-hd.json";
import bonusPng from "../../../godot/assets/atlases/bonus/bonus-hd.png";
import homeBg from "../../../godot/assets/backgrounds/home_bg-hd.png";
import homePanel from "../../../godot/assets/backgrounds/home_panel-hd.png";
import bg0 from "../../../godot/assets/backgrounds/b0-hd.png";
import bg1 from "../../../godot/assets/backgrounds/b1-hd.png";
import bg2 from "../../../godot/assets/backgrounds/b2-hd.png";
import bg3 from "../../../godot/assets/backgrounds/b3-hd.png";
import firePng from "../../../godot/assets/particles/fire.png";

export interface FrameInfo {
  x: number;
  y: number;
  w: number;
  h: number;
  offset_x?: number;
  offset_y?: number;
  orig_w?: number;
  orig_h?: number;
}

interface AtlasFile {
  texture: string;
  frames: Record<string, FrameInfo>;
}

interface LoadedAtlas {
  source: Texture;
  frames: Record<string, FrameInfo>;
  cache: Map<string, Texture>;
}

const ATLAS_FILES: Record<string, { json: AtlasFile; url: string }> = {
  cards: { json: cardJson as AtlasFile, url: cardPng },
  home: { json: homeJson as AtlasFile, url: homePng },
  scene: { json: sceneJson as AtlasFile, url: scenePng },
  bonus: { json: bonusJson as AtlasFile, url: bonusPng },
};

const atlases = new Map<string, LoadedAtlas>();
const backgrounds = new Map<string, Texture>();

export async function loadAssets(): Promise<void> {
  const urls = [
    cardPng,
    homePng,
    scenePng,
    bonusPng,
    homeBg,
    homePanel,
    bg0,
    bg1,
    bg2,
    bg3,
    firePng,
  ];
  const loaded = await Assets.load(urls);
  for (const [id, file] of Object.entries(ATLAS_FILES)) {
    atlases.set(id, {
      source: loaded[file.url] as Texture,
      frames: file.json.frames,
      cache: new Map(),
    });
  }
  backgrounds.set("home_bg", loaded[homeBg] as Texture);
  backgrounds.set("home_panel", loaded[homePanel] as Texture);
  backgrounds.set("b0", loaded[bg0] as Texture);
  backgrounds.set("b1", loaded[bg1] as Texture);
  backgrounds.set("b2", loaded[bg2] as Texture);
  backgrounds.set("b3", loaded[bg3] as Texture);
  backgrounds.set("fire", loaded[firePng] as Texture);
}

export function frame(atlasId: string, frameName: string): Texture {
  const atlas = atlases.get(atlasId);
  if (!atlas) {
    throw new Error(`Missing atlas ${atlasId}`);
  }
  const cached = atlas.cache.get(frameName);
  if (cached) {
    return cached;
  }
  const info = atlas.frames[frameName];
  if (!info) {
    throw new Error(`Missing frame ${frameName} in ${atlasId}`);
  }
  const texture = new Texture({
    source: atlas.source.source,
    frame: new Rectangle(info.x, info.y, info.w, info.h),
  });
  atlas.cache.set(frameName, texture);
  return texture;
}

export function frameRegion(atlasId: string, x: number, y: number, w: number, h: number): Texture {
  const atlas = atlases.get(atlasId);
  if (!atlas) {
    throw new Error(`Missing atlas ${atlasId}`);
  }
  return new Texture({
    source: atlas.source.source,
    frame: new Rectangle(x, y, w, h),
  });
}

export function frameSize(atlasId: string, frameName: string): { w: number; h: number } {
  const info = atlases.get(atlasId)?.frames[frameName];
  if (!info) {
    return { w: 128, h: 156 };
  }
  return { w: info.orig_w ?? info.w, h: info.orig_h ?? info.h };
}

export function frameMeta(atlasId: string, frameName: string): FrameInfo {
  return atlases.get(atlasId)?.frames[frameName] ?? { x: 0, y: 0, w: 1, h: 1 };
}

export function background(name: string): Texture {
  const texture = backgrounds.get(name);
  if (!texture) {
    throw new Error(`Missing background ${name}`);
  }
  return texture;
}

export function sceneBackground(index: number): Texture {
  return background(`b${index}`);
}
