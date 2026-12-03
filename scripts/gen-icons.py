"""Genera los íconos PNG de la PWA sin dependencias externas (solo stdlib).

Dibuja el mismo diseño que public/icons/icon.svg: fondo verde EcoPoli,
círculo acento y una hoja. Uso: python3 scripts/gen-icons.py
"""
import math
import struct
import zlib
from pathlib import Path

PRIMARY = (0x1F, 0x5E, 0x43)
ACCENT = (0x9F, 0xD3, 0xB4)
OUT = Path(__file__).resolve().parent.parent / "public" / "icons"


def inside_leaf(x: float, y: float) -> bool:
    """Hoja en coordenadas de 512: gota con punta arriba (cx=256, punta y=150, base circular r=86 en y=278)."""
    cx, cy, r = 256.0, 278.0, 86.0
    if (x - cx) ** 2 + (y - cy) ** 2 <= r * r:
        return True
    if 150 <= y <= cy:
        t = (y - 150) / (cy - 150)  # 0 en la punta, 1 en el centro del círculo
        half = r * math.sin(t * math.pi / 2)
        return abs(x - cx) <= half
    return False


def pixel(x: float, y: float, maskable: bool) -> tuple[int, int, int, int]:
    # Íconos "maskable": el diseño ocupa el 80 % central y el fondo llena todo.
    if maskable:
        x = 256 + (x - 256) / 0.8
        y = 256 + (y - 256) / 0.8
    else:
        rr = 112.0
        dx = max(rr - x, 0, x - (512 - rr))
        dy = max(rr - y, 0, y - (512 - rr))
        if dx * dx + dy * dy > rr * rr:
            return (0, 0, 0, 0)
    if abs(x - 256) <= 8 and 210 <= y <= 360:
        return (*ACCENT, 255)
    if inside_leaf(x, y):
        return (*PRIMARY, 255)
    if (x - 256) ** 2 + (y - 256) ** 2 <= 150 * 150:
        return (*ACCENT, 255)
    return (*PRIMARY, 255)


def render(size: int, maskable: bool = False, ss: int = 3) -> bytes:
    rows = []
    scale = 512 / size
    for j in range(size):
        row = bytearray([0])
        for i in range(size):
            acc = [0, 0, 0, 0]
            for sj in range(ss):
                for si in range(ss):
                    p = pixel((i + (si + 0.5) / ss) * scale, (j + (sj + 0.5) / ss) * scale, maskable)
                    for k in range(4):
                        acc[k] += p[k]
            n = ss * ss
            row.extend(round(a / n) for a in acc)
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    targets = {
        "icon-192.png": (192, False),
        "icon-512.png": (512, False),
        "icon-maskable-512.png": (512, True),
        "apple-touch-icon.png": (180, True),
    }
    for name, (size, maskable) in targets.items():
        (OUT / name).write_bytes(render(size, maskable, ss=2 if size > 256 else 3))
        print("escrito", OUT / name)


if __name__ == "__main__":
    main()
