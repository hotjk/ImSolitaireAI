#!/usr/bin/env python3
"""Serve the Godot Web export with gzip and the headers threads need."""

from __future__ import annotations

import argparse
import gzip
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

COMPRESSIBLE = {".wasm", ".js", ".pck", ".html"}


class GodotHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".wasm": "application/wasm",
        ".pck": "application/octet-stream",
        ".js": "application/javascript",
    }

    def end_headers(self) -> None:
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def send_head(self):
        path = Path(self.translate_path(self.path))
        if path.is_dir():
            path = path / "index.html"
        if not path.is_file():
            return super().send_head()

        accept = self.headers.get("Accept-Encoding", "")
        gz_path = path.with_name(path.name + ".gz")
        wants_gzip = "gzip" in accept and path.suffix.lower() in COMPRESSIBLE
        if wants_gzip and gz_path.is_file():
            return self._send_gzip_file(gz_path, path)
        if wants_gzip:
            raw = path.read_bytes()
            packed = gzip.compress(raw, compresslevel=6)
            if len(packed) < len(raw):
                self.send_response(200)
                self.send_header("Content-Type", self.guess_type(str(path)))
                self.send_header("Content-Encoding", "gzip")
                self.send_header("Content-Length", str(len(packed)))
                self.send_header("Vary", "Accept-Encoding")
                self.end_headers()
                self.wfile.write(packed)
                return None
        return super().send_head()

    def _send_gzip_file(self, gz_path: Path, original: Path):
        data = gz_path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", self.guess_type(str(original)))
        self.send_header("Content-Encoding", "gzip")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Vary", "Accept-Encoding")
        self.end_headers()
        self.wfile.write(data)
        return None


def precompress(root: Path) -> None:
    for path in root.iterdir():
        if path.suffix.lower() not in COMPRESSIBLE or not path.is_file():
            continue
        packed = gzip.compress(path.read_bytes(), compresslevel=9)
        gz_path = path.with_name(path.name + ".gz")
        gz_path.write_bytes(packed)
        print(f"{path.name}: {path.stat().st_size} -> {gz_path.stat().st_size}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8060)
    parser.add_argument(
        "--root",
        default=str(Path(__file__).resolve().parents[1] / "dist" / "web"),
    )
    parser.add_argument("--precompress", action="store_true")
    args = parser.parse_args()
    root = Path(args.root)
    if args.precompress:
        precompress(root)
        return
    handler = partial(GodotHandler, directory=str(root))
    server = ThreadingHTTPServer(("127.0.0.1", args.port), handler)
    print(f"Serving {root} at http://127.0.0.1:{args.port}/", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
