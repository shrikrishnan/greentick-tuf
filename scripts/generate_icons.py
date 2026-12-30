"""Render the GreenTick mark: a check whose long stroke becomes an upload arrow.

Writes icons/logo.svg and icons/icon-{16,32,48,128}.png from one geometry. Needs Pillow.
"""
from pathlib import Path

from PIL import Image, ImageDraw

ACCENT = "#1f2328"
INK = "#3fb950"
GRID = 128
RADIUS = 28
STROKE = 12
# Proportions traced from a Gemini (Nano Banana) concept; check short leg down, long leg up into an open arrowhead.
CHECK = [(30, 71), (48, 89), (98, 39)]
ARROW = [(72, 39), (98, 39), (98, 65)]
SCALE = 8
OUT = Path(__file__).resolve().parent.parent / "icons"


def svg():
    pts = lambda ps: " ".join(f"{x},{y}" for x, y in ps)
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {GRID} {GRID}" role="img" aria-label="GreenTick">
  <rect width="{GRID}" height="{GRID}" rx="{RADIUS}" fill="{ACCENT}"/>
  <g fill="none" stroke="{INK}" stroke-width="{STROKE}" stroke-linecap="round" stroke-linejoin="round">
    <polyline points="{pts(CHECK)}"/>
    <polyline points="{pts(ARROW)}"/>
  </g>
</svg>
"""


def stroke(draw, points, width):
    scaled = [(x * SCALE, y * SCALE) for x, y in points]
    draw.line(scaled, fill=INK, width=width, joint="curve")
    r = width / 2
    for x, y in scaled:
        draw.ellipse([x - r, y - r, x + r, y + r], fill=INK)


def master():
    s = GRID * SCALE
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=RADIUS * SCALE, fill=ACCENT)
    stroke(d, CHECK, STROKE * SCALE)
    stroke(d, ARROW, STROKE * SCALE)
    return img


def main():
    OUT.mkdir(exist_ok=True)
    (OUT / "logo.svg").write_text(svg(), encoding="utf-8")
    print("logo.svg")
    big = master()
    for size in (16, 32, 48, 128):
        big.resize((size, size), Image.LANCZOS).save(OUT / f"icon-{size}.png")
        print(f"icon-{size}.png {size}x{size}")


if __name__ == "__main__":
    main()
