"""Render docs/capy-plus.gif (the README / PR demo) from pet/spritesheet.webp: one captioned segment per
behavior, in the order a user meets them. Rerun after any change to a shown row.

    uv run --with pillow python tools/make_demo_gif.py
"""
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
W, H = 192, 208
SIZE, BG, INK = (520, 270), (231, 229, 225), (58, 56, 52)
SCALE, TOP = 1.125, 32  # the cell, centred under the caption
FRAME_MS, HOLD_MS = 110, 550  # one-shots hold their last frame

# caption, row, frames shown (loops the row), one-shot
PLAN = [
    ("walks", "running-right", 16, False),
    ("works: cycles its own rows", "laptop", 12, False),
    ("works: cycles its own rows", "thinking", 12, False),
    ("failed → crying", "crying", 12, False),
    ("naps", "onsen", 12, False),
    ("poked awake", "waking", 0, True),
    ("poked", "poked", 12, False),
    ("picked up", "held", 12, False),
    ("dropped", "falling", 12, False),
    ("lands", "landing", 0, True),
]


def font(px):
    # needs the → glyph: Helvetica lacks it
    for path in ("/System/Library/Fonts/SFNS.ttf", "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
                 "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(path, px)
        except OSError:
            continue
    return ImageFont.load_default()


def frames_in(sheet, r):
    """Columns up to the first fully transparent one, as the renderer plays them."""
    n = 0
    while n < sheet.width // W and sheet.crop((n * W, r * H, (n + 1) * W, (r + 1) * H)).getchannel("A").getbbox():
        n += 1
    return n


def main():
    rows = json.loads((ROOT / "pet" / "pet.json").read_text())["stateRows"]
    sheet = Image.open(ROOT / "pet" / "spritesheet.webp").convert("RGBA")
    cap_font = font(16)
    cw, ch = round(W * SCALE), round(H * SCALE)
    out, durations = [], []
    for caption, row, shown, one_shot in PLAN:
        r = rows.index(row)
        n = frames_in(sheet, r)
        count = n if one_shot else shown
        for k in range(count):
            c = k % n
            cell = sheet.crop((c * W, r * H, (c + 1) * W, (r + 1) * H)).resize((cw, ch), Image.LANCZOS)
            # walking crosses the strip left to right; everything else stands in the middle
            x = round(k * (SIZE[0] - cw) / (count - 1)) if row == "running-right" else (SIZE[0] - cw) // 2
            frame = Image.new("RGBA", SIZE, BG + (255,))
            frame.alpha_composite(cell, (x, TOP))
            d = ImageDraw.Draw(frame)
            d.text((SIZE[0] // 2, 24), caption, fill=INK, font=cap_font, anchor="ms")
            out.append(frame.convert("RGB"))
            durations.append(HOLD_MS if one_shot and k == count - 1 else FRAME_MS)
    dest = ROOT / "docs" / "capy-plus.gif"
    dest.parent.mkdir(exist_ok=True)
    # one shared palette: the art has few colours, and per-frame palettes double the file
    strip = Image.new("RGB", (SIZE[0], SIZE[1] * len(out)))
    for i, f in enumerate(out):
        strip.paste(f, (0, i * SIZE[1]))
    pal = strip.quantize(colors=255, method=Image.Quantize.MEDIANCUT)
    out = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in out]
    out[0].save(dest, save_all=True, append_images=out[1:], duration=durations, loop=0, optimize=True)
    print(f"{dest.relative_to(ROOT)}: {len(out)} frames, {sum(durations) / 1000:.1f} s, {dest.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
