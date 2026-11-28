#!/usr/bin/env python3
"""Generate the YTMLight PNG icons from code.

The extension intentionally has no Node/npm toolchain. This script uses only
the Python standard library (zlib + struct) so the icons are reproducible on a
clean macOS install.

Usage:
    python3 scripts/make_icons.py
"""

from __future__ import annotations

import math
import struct
import zlib
from pathlib import Path

OUT_DIR = Path(__file__).resolve().parent.parent / "src" / "icons"
SIZES = (16, 32, 48, 128)

# Palette
BG = (30, 32, 36)          # #1e2024 — dark rounded square, visible on any toolbar
SUN = (255, 209, 102)      # #ffd166 — warm light source
SUPERSAMPLE = 4


def _rounded_rect(x: float, y: float, size: float, radius: float) -> bool:
    """True when (x, y) is inside a rounded square of the given size."""
    cx = min(max(x, radius), size - radius)
    cy = min(max(y, radius), size - radius)
    dx = x - cx
    dy = y - cy
    return dx * dx + dy * dy <= radius * radius


def _segment_distance(
    px: float, py: float, ax: float, ay: float, bx: float, by: float
) -> float:
    vx, vy = bx - ax, by - ay
    wx, wy = px - ax, py - ay
    length_sq = vx * vx + vy * vy
    t = 0.0 if length_sq == 0 else max(0.0, min(1.0, (wx * vx + wy * vy) / length_sq))
    dx = px - (ax + t * vx)
    dy = py - (ay + t * vy)
    return math.hypot(dx, dy)


def _sample(x: float, y: float, size: float) -> tuple[int, int, int, int]:
    radius = size * 0.22
    if not _rounded_rect(x, y, size, radius):
        return (0, 0, 0, 0)

    cx = cy = size / 2.0
    distance = math.hypot(x - cx, y - cy)

    if distance <= size * 0.245:
        return (*SUN, 255)

    ray_inner = size * 0.335
    ray_outer = size * 0.455
    ray_half_width = size * 0.028
    for index in range(8):
        angle = index * math.pi / 4.0
        ax = cx + math.cos(angle) * ray_inner
        ay = cy + math.sin(angle) * ray_inner
        bx = cx + math.cos(angle) * ray_outer
        by = cy + math.sin(angle) * ray_outer
        if _segment_distance(x, y, ax, ay, bx, by) <= ray_half_width:
            return (*SUN, 255)

    return (*BG, 255)


def render(size: int) -> bytes:
    """Render one RGBA image and return raw PNG scanlines."""
    scale = SUPERSAMPLE
    width = size * scale
    rows: list[bytearray] = []
    samples = scale * scale

    for py in range(size):
        row = bytearray()
        for px in range(size):
            r = g = b = a = 0
            for sy in range(scale):
                for sx in range(scale):
                    x = (px * scale + sx + 0.5) / scale
                    y = (py * scale + sy + 0.5) / scale
                    sr, sg, sb, sa = _sample(x, y, float(size))
                    # Premultiply to avoid dark fringes at the rounded corners.
                    r += sr * sa
                    g += sg * sa
                    b += sb * sa
                    a += sa
            if a == 0:
                row.extend((0, 0, 0, 0))
            else:
                row.extend(
                    (
                        round(r / a),
                        round(g / a),
                        round(b / a),
                        round(a / samples),
                    )
                )
        rows.append(row)

    raw = b"".join(b"\x00" + bytes(row) for row in rows)
    return raw


def png_chunk(kind: bytes, payload: bytes) -> bytes:
    return (
        struct.pack(">I", len(payload))
        + kind
        + payload
        + struct.pack(">I", zlib.crc32(kind + payload) & 0xFFFFFFFF)
    )


def write_png(path: Path, size: int) -> None:
    raw = render(size)
    header = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    data = (
        b"\x89PNG\r\n\x1a\n"
        + png_chunk(b"IHDR", header)
        + png_chunk(b"IDAT", zlib.compress(raw, 9))
        + png_chunk(b"IEND", b"")
    )
    path.write_bytes(data)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for size in SIZES:
        target = OUT_DIR / f"icon{size}.png"
        write_png(target, size)
        print(f"wrote {target.relative_to(OUT_DIR.parent.parent)} ({size}px)")


if __name__ == "__main__":
    main()
