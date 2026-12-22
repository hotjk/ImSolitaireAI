#!/usr/bin/env python3
"""Convert cocos2d atlases, copy backgrounds, and transcode sound effects."""

from __future__ import annotations

import json
import plistlib
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "ImSolitaire" / "aSolitaire" / "Resources"
DST = ROOT / "godot" / "assets"


def convert_atlas(plist_path: Path, png_path: Path, out_dir: Path) -> None:
    with plist_path.open("rb") as handle:
        data = plistlib.load(handle)

    frames = {}
    for name, frame in data["frames"].items():
        frames[name] = {
            "x": int(frame["x"]),
            "y": int(frame["y"]),
            "w": int(frame["width"]),
            "h": int(frame["height"]),
            "offset_x": float(frame.get("offsetX", 0)),
            "offset_y": float(frame.get("offsetY", 0)),
            "orig_w": int(frame.get("originalWidth", frame["width"])),
            "orig_h": int(frame.get("originalHeight", frame["height"])),
        }

    out_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(png_path, out_dir / png_path.name)
    atlas = {
        "texture": png_path.name,
        "width": int(data["texture"]["width"]),
        "height": int(data["texture"]["height"]),
        "origin": "top-left",
        "frames": frames,
    }
    (out_dir / (plist_path.stem + ".json")).write_text(
        json.dumps(atlas, indent=2), encoding="utf-8"
    )
    print(f"atlas {plist_path.name}: {len(frames)} frames")


def convert_sounds() -> None:
    sound_dir = DST / "sounds"
    sound_dir.mkdir(parents=True, exist_ok=True)
    for src in (SRC / "Sounds").glob("*.acf"):
        dst = sound_dir / (src.stem + ".ogg")
        cmd = [
            "ffmpeg",
            "-y",
            "-i",
            str(src),
            "-c:a",
            "libvorbis",
            "-q:a",
            "5",
            str(dst),
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        print(f"sound {src.name} -> {dst.name}")


def copy_backgrounds() -> None:
    bg_dir = DST / "backgrounds"
    bg_dir.mkdir(parents=True, exist_ok=True)
    names = [
        "b0-hd.png",
        "b1-hd.png",
        "b2-hd.png",
        "b3-hd.png",
        "home_bg-hd.png",
        "home_panel-hd.png",
    ]
    for name in names:
        src = SRC / "Backgrounds" / name
        if not src.exists():
            src = SRC / "Texture" / name
        shutil.copy2(src, bg_dir / name)
        print(f"background {name}")

    icon_src = SRC / "icon@2x.png"
    if icon_src.exists():
        shutil.copy2(icon_src, DST / "icon.png")


def main() -> int:
    texture = SRC / "Texture"
    atlases = [
        ("card-hd.plist", "card-hd.png", DST / "atlases" / "cards"),
        ("home-hd.plist", "home-hd.png", DST / "atlases" / "home"),
        ("home_eng-hd.plist", "home_eng-hd.png", DST / "atlases" / "home_eng"),
        ("scene-hd.plist", "scene-hd.png", DST / "atlases" / "scene"),
        ("bonus-hd.plist", "bonus-hd.png", DST / "atlases" / "bonus"),
    ]
    for plist_name, png_name, out_dir in atlases:
        convert_atlas(texture / plist_name, texture / png_name, out_dir)

    fire = texture / "fire.png"
    if fire.exists():
        particle_dir = DST / "particles"
        particle_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(fire, particle_dir / "fire.png")

    copy_backgrounds()
    convert_sounds()
    return 0


if __name__ == "__main__":
    sys.exit(main())
