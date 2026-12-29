# Cuts the Mud brand files out of the source images in brand/ and writes every size the app serves.
# Run from the repo root after replacing a file in brand/: python scripts/brand_assets.py  (needs Pillow)
from PIL import Image, ImageChops, ImageDraw, ImageFilter
B, APP = "brand", "app"

def key_white(im, tol=18):
    """Alpha from a flood fill of near-white from the edges, so light pixels inside the object stay opaque."""
    rgb = im.convert("RGB")
    w, h = rgb.size
    near = ImageChops.darker(ImageChops.darker(*rgb.split()[:2]), rgb.split()[2]).point(lambda v: 255 if v >= 255 - tol else 0)
    seed = near.copy()
    for xy in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        ImageDraw.floodfill(seed, xy, 128)
    bg = seed.point(lambda v: 255 if v == 128 else 0)
    alpha = ImageChops.invert(bg).filter(ImageFilter.GaussianBlur(1.2))
    out = rgb.copy(); out.putalpha(alpha)
    return out.crop(out.getbbox())

def fit(im, size, pad=0.0):
    """Centre on a transparent square with `pad` share of empty space around it."""
    side = round(max(im.size) * (1 + 2 * pad))
    sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    sq.paste(im, ((side - im.width) // 2, (side - im.height) // 2), im)
    return sq.resize((size, size), Image.LANCZOS)

# The 3D mark, seen three-quarter on (tilted, like Clay's), is the logo everywhere: sign-in, sidebar and browser tab.
mark = key_white(Image.open(f"{B}/mud-mark-3d.png"))
fit(mark, 384, 0.02).save(f"{APP}/public/mud-mark.png", optimize=True)     # sign-in, 56px
fit(mark, 96, 0.02).save(f"{APP}/public/mud-mark-sm.png", optimize=True)   # sidebar, 28px at 3x
tab = fit(mark, 256, 0.04)
tab.save(f"{APP}/app/icon.png", optimize=True)                              # favicon
# iOS shows a transparent home-screen icon on black: the mark sits on the flat icon's cream instead
cream = Image.open(f"{B}/mud-icon-flat.png").convert("RGB").getpixel((8, 8))
apple = Image.new("RGBA", (180, 180), cream + (255,)); apple.alpha_composite(fit(mark, 180, 0.14))
apple.convert("RGB").save(f"{APP}/app/apple-icon.png", optimize=True)
# HubSpot's app logo (hubspot-app/, a small tile in HubSpot's app lists): the mark alone on transparent
fit(mark, 512, 0.06).save("hubspot-app/src/app/app-logo.png", optimize=True)

# The wordmark: the black "mud" from the lockup, as an alpha mask so CSS can paint it in the theme's ink.
lock = Image.open(f"{B}/mud-lockup.png").convert("L")
w, h = lock.size
word = lock.crop((int(w * 0.45), 0, w, h))
alpha = word.point(lambda v: max(0, min(255, round((235 - v) * 255 / 200))))
box = alpha.point(lambda v: 255 if v > 40 else 0).getbbox()
alpha = alpha.crop(box)
ink = Image.new("RGBA", alpha.size, (20, 20, 20, 0)); ink.putalpha(alpha)
ink = ink.resize((round(ink.width * 120 / ink.height), 120), Image.LANCZOS)
ink.save(f"{APP}/public/mud-wordmark.png", optimize=True)
print("mark", mark.size, "word", ink.size)
# /favicon.ico: browsers ask for it by default, and an old cached one wins until this path answers.
tab.save(f"{APP}/app/favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
