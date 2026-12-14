"""RETIRED (Local Hunts rebrand). Do not run.

The app icons / splash / favicon are now the Local Hunts brand assets,
prepared outside this repo (in /workspace/nch/brand) and copied as-is:

    icon_1024.png        -> assets/icon.png          (1024, RGB, no alpha)
    adaptive_fg.png      -> assets/adaptive-icon.png (1024, RGBA; bg #F3EAE1 in app.json)
    favicon_48.png       -> assets/favicon.png
    local-hunts-logo.png -> assets/splash-icon.png   (+ assets/logo.png, 600px, in-app)

This script used to recolor the old NorCalHunt website logo into the dark
pre-dawn palette and write over those files. It now refuses to run unless
given --legacy, so it can't clobber the new brand by accident.

    python3 scripts/make-icons.py --legacy ../public/media/c287c898-f222-4e06-ba3e-f9d2131869ad.png
"""
import sys

if "--legacy" not in sys.argv:
    sys.exit("make-icons.py is retired: brand assets in assets/ come from /workspace/nch/brand. Pass --legacy to regenerate the OLD dark icons.")
sys.argv.remove("--legacy")

from PIL import Image, ImageOps

BG = (13, 20, 16)
INK = (224, 159, 62)

src = Image.open(sys.argv[1]).convert("L")
# Ink coverage: 0 on the cream paper, 1 on solid black ink.
ink = ImageOps.autocontrast(ImageOps.invert(src), cutoff=1)
# Drop the paper grain so the background is a flat marsh color, not a box.
ink = ink.point(lambda v: 0 if v < 40 else min(255, int((v - 40) * 255 / 175)))

def colorize(mask, size, pad, transparent):
    inner = int(size * (1 - 2 * pad))
    m = mask.resize((inner, inner), Image.LANCZOS)
    solid = Image.new("RGB", (inner, inner), INK)
    if transparent:
        out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        tile = Image.new("RGBA", (inner, inner), INK + (0,))
        tile.putalpha(m)
        out.paste(tile, ((size - inner) // 2,) * 2, tile)
        return out
    out = Image.new("RGB", (size, size), BG)
    out.paste(Image.composite(solid, Image.new("RGB", (inner, inner), BG), m), ((size - inner) // 2,) * 2)
    return out

colorize(ink, 1024, 0.02, False).save("assets/icon.png")
colorize(ink, 1024, 0.18, True).save("assets/adaptive-icon.png")
colorize(ink, 1024, 0.04, True).save("assets/splash-icon.png")
colorize(ink, 48, 0.0, False).save("assets/favicon.png")
print("ok")
