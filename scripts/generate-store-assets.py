"""Composes the App Store and Google Play marketing images in store-assets/
from raw simulator captures in screenshots/. Follows Apple's asset best practices:
a short caption that adds to the screen rather than restating it, the real UI
as the focal point, one consistent palette and type style across the set, the
story ordered the way a family would use the app, and no prices, awards,
URLs or references to other platforms.

Inputs (status bar overridden to 9:41, full battery):
  screenshots/sessions/*.png, screenshots/home/*.png, screenshots/done.png,
  screenshots/settings.png       iPhone 17 Pro captures, 1206 x 2622
  screenshots/ipad/*.png         iPad Pro 13-inch captures, 2064 x 2752

Outputs (RGB PNG, no alpha, as App Store Connect requires):
  store-assets/ios/iphone-6.9/   1320 x 2868
  store-assets/ios/iphone-6.3/   1206 x 2622 (required size)
  store-assets/ios/ipad-13/      2064 x 2752 (required, app supports iPad)
  store-assets/ios/creative/     product page header 3840 x 1646 (21:9),
                                 search results 3840 x 2560 (3:2)
  store-assets/android/phone/    1080 x 1920 (9:16; Play allows at most 2:1)
  store-assets/android/tablet/   1440 x 2560 (9:16; fits both the 7-inch and
                                 10-inch slots, which need 1080 px or more)
  store-assets/android/feature-graphic.png  1024 x 500
  store-assets/android/icon-512.png         512 x 512

Play takes at most 8 screenshots per device type, so the Android sets use
ANDROID, a subset of the iOS story. The captures come from iOS simulators,
so the Android images paint out the iOS status bar (clock, signal, battery)
and the iPadOS resize grip to keep other platforms' UI off the Play listing.

Requires Pillow and macOS (uses the system SF Pro Rounded font).
Run: python3 scripts/generate-store-assets.py
"""

import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / "screenshots"
OUT = ROOT / "store-assets" / "ios"
OUT_ANDROID = ROOT / "store-assets" / "android"
ICON = ROOT / "assets" / "images" / "icon.png"
FONT = "/System/Library/Fonts/SFNSRounded.ttf"

# Keep in sync with src/constants/theme.ts
SKY_TOP = (0x6F, 0xBD, 0xEB)
SKY_BOTTOM = (0xD4, 0xEE, 0xFB)
HILL = (0x8C, 0xCB, 0x7A)
HILL_SHADE = (0x76, 0xB8, 0x65)
INK = (0x22, 0x32, 0x4D)
INK_SOFT = (0x3A, 0x4B, 0x68)
BEZEL = (0x16, 0x1A, 0x22)

# Ordered as a story: the core moment, how it works, the scenes, the
# check-in at the end, then the grown-up controls.
IPHONE = [
    ("sessions/1-dandelion.png", "Big feelings?\nBig breaths.", "Slow, calming breathing for kids"),
    ("home/home-1-dandelion.png", "Breathe in.\nThen whoosh!", "Every scene is the same simple exercise"),
    ("sessions/3-bubbles.png", "Gentle breaths,\nbig bubbles", "Blow softly and watch them float away"),
    ("sessions/2-clouds.png", "Chase the\nclouds away", "There's a sleepy sun hiding behind them"),
    ("sessions/5-sailboat.png", "Sail across\nthe lake", "One stretch closer with every breath"),
    ("sessions/7-candles.png", "Make a wish", "Blow out the candles, breath after breath"),
    ("sessions/8-window.png", "Fog up a\nfrosty window", "A secret drawing appears each time"),
    ("sessions/6-balloon.png", "Float over\nthe hills", "Fill the balloon, then drift away"),
    ("done.png", "How does your\nbody feel?", "A calm check-in when you're done"),
    ("settings.png", "Grown-ups\nset the pace", "No ads. No accounts. No tracking."),
]

# Play allows 8 per device type: drop the balloon (another traveling scene)
# and the done check-in, keep the grown-up controls last.
ANDROID = [item for item in IPHONE if item[0] not in ("sessions/6-balloon.png", "done.png")]

# iOS chrome as boxes in capture pixels, keyed by capture width: iPhone 17
# Pro and iPad Pro 13-inch. Status bar glyphs (clock, date, signal, wifi,
# battery), plus the iPadOS window resize grip in the bottom-right corner.
IOS_CHROME = {
    1206: [(170, 60, 320, 135), (810, 60, 1100, 135)],
    2064: [(30, 5, 320, 60), (1820, 5, 2040, 60), (2000, 2690, 2062, 2748)],
}


def strip_ios_chrome(shot):
    """Paints over the iOS chrome boxes by blending, column by column,
    between the background just above and just below each glyph box. The
    backgrounds there are flat colors or gentle gradients, so this is clean."""
    im = shot.convert("RGB")
    px = im.load()
    for x0, y0, x1, y1 in IOS_CHROME.get(im.width, []):
        top, bottom = max(0, y0 - 1), y1 + 1
        for x in range(x0, x1):
            a, b = px[x, top], px[x, bottom]
            for y in range(y0, y1 + 1):
                t = (y - top) / (bottom - top)
                px[x, y] = tuple(round(ca + (cb - ca) * t) for ca, cb in zip(a, b))
    return im


def load(src, strip):
    shot = Image.open(SHOTS / src)
    return strip_ios_chrome(shot) if strip else shot


def font(size, weight="Bold"):
    f = ImageFont.truetype(FONT, size)
    f.set_variation_by_name(weight)
    return f


def gradient(w, h, top, bottom):
    col = Image.new("RGB", (1, h))
    for y in range(h):
        t = y / max(1, h - 1)
        col.putpixel((0, y), tuple(round(a + (b - a) * t) for a, b in zip(top, bottom)))
    return col.resize((w, h))


def hills(img, base_y, amp):
    """Two soft hills along the bottom, like the app's ground."""
    w, h = img.size
    d = ImageDraw.Draw(img)
    for color, y0, phase, a in ((HILL_SHADE, base_y, 0.2, amp), (HILL, base_y + amp * 0.55, 1.4, amp * 0.8)):
        pts = [(x, y0 - a * (0.5 + 0.5 * math.sin(x / w * math.pi * 1.6 + phase))) for x in range(0, w + 8, 8)]
        d.polygon(pts + [(w, h), (0, h)], fill=color)


def seed(d, x, y, s, angle, alpha=255):
    """A drifting dandelion seed: a stalk with a tuft of fine hairs."""
    fill = (255, 255, 255, alpha)
    ca, sa = math.cos(angle), math.sin(angle)
    tip = (x + ca * s, y + sa * s)
    d.line([(x, y), tip], fill=fill, width=max(2, round(s * 0.04)))
    for i in range(9):
        a = angle - 1.0 + i * 0.25
        d.line([tip, (tip[0] + math.cos(a) * s * 0.45, tip[1] + math.sin(a) * s * 0.45)],
               fill=fill, width=max(1, round(s * 0.025)))
    r = s * 0.06
    d.ellipse([x - r, y - r, x + r, y + r], fill=(0xB3, 0x9E, 0x6E, alpha))


def scatter_seeds(img, count, region, size, rng):
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    x0, y0, x1, y1 = region
    for _ in range(count):
        seed(d, rng.uniform(x0, x1), rng.uniform(y0, y1), size * rng.uniform(0.7, 1.2),
             -math.pi / 2 - 0.6 + rng.uniform(-0.4, 0.4), alpha=rng.randint(170, 240))
    img.alpha_composite(layer)


def device(shot, width, radius_ratio, bezel_ratio):
    """The capture inside a plain rounded bezel with a soft drop shadow.
    Returns an RGBA image (padding included for the shadow) and that padding."""
    sw = width
    sh = round(shot.height * sw / shot.width)
    screen = shot.convert("RGB").resize((sw, sh), Image.LANCZOS)
    b = round(sw * bezel_ratio)
    r = round(sw * radius_ratio)
    pad = round(sw * 0.08)
    W, H = sw + 2 * b + 2 * pad, sh + 2 * b + 2 * pad
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))

    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle(
        [pad, pad + b, pad + sw + 2 * b, pad + sh + 3 * b], r + b, fill=(20, 40, 70, 90))
    out.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(pad * 0.45)))

    ImageDraw.Draw(out).rounded_rectangle([pad, pad, pad + sw + 2 * b, pad + sh + 2 * b], r + b, fill=BEZEL)
    mask = Image.new("L", (sw, sh), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, sw - 1, sh - 1], r, fill=255)
    out.paste(screen, (pad + b, pad + b), mask)
    return out, pad


def text_block(img, title, subtitle, cx, top, max_w, title_px, sub_px):
    d = ImageDraw.Draw(img)
    tf = font(title_px, "Heavy")
    lines = title.split("\n")
    y = top
    for ln in lines:
        while d.textlength(ln, font=tf) > max_w and tf.size > 20:
            tf = font(tf.size - 4, "Heavy")
    for ln in lines:
        w = d.textlength(ln, font=tf)
        d.text((cx - w / 2, y), ln, font=tf, fill=INK)
        y += round(tf.size * 1.08)
    if subtitle:
        sf = font(sub_px, "Semibold")
        while d.textlength(subtitle, font=sf) > max_w and sf.size > 20:
            sf = font(sf.size - 2, "Semibold")
        y += round(sub_px * 0.45)
        w = d.textlength(subtitle, font=sf)
        d.text((cx - w / 2, y), subtitle, font=sf, fill=INK_SOFT)
        y += round(sf.size * 1.2)
    return y


def screenshot(src, title, subtitle, size, kind, idx, strip=False):
    W, H = size
    img = gradient(W, H, SKY_BOTTOM, SKY_TOP).convert("RGBA")
    hills(img, H * 0.86, H * 0.05)
    rng = random.Random(idx * 7919 + W)
    scatter_seeds(img, 5, (W * 0.02, H * 0.02, W * 0.98, H * 0.2), W * 0.035, rng)

    if kind == "phone":
        dev_w, radius, bezel, top = 0.74, 0.125, 0.028, 0.065
        title_px, sub_px = round(W * 0.085), round(W * 0.045)
    else:
        dev_w, radius, bezel, top = 0.74, 0.03, 0.018, 0.045
        title_px, sub_px = round(W * 0.062), round(W * 0.032)

    # Captions are one or two lines; leave room for two either way so the
    # device sits at the same height on every image.
    lines = title.count("\n") + 1
    text_top = H * top + (2 - lines) * round(title_px * 1.08) / 2
    text_block(img, title, subtitle, W / 2, text_top, W * 0.86, title_px, sub_px)
    text_bottom = H * top + 2 * round(title_px * 1.08) + round(sub_px * 1.65)
    shot = load(src, strip)
    y = round(text_bottom + H * 0.025)
    dev_px = round(W * dev_w)
    if strip:
        # Play's 9:16 canvas: fit the device in the space under the caption
        # (iPhone captures are taller than 9:16; iPad ones are wider).
        fit_h = H - y - H * 0.035
        dev_px = min(round(W * 0.88), round(fit_h / (shot.height / shot.width + 2 * bezel)))
    dev, pad = device(shot, dev_px, radius, bezel)
    y -= pad
    img.alpha_composite(dev, (round((W - dev.width) / 2), y))
    return img.convert("RGB")


def creative(size, title, subtitle, shots):
    """Wide brand image: one clear idea (blow, and something happens), with
    the focal phones centred so any crop keeps them."""
    W, H = size
    img = gradient(W, H, SKY_TOP, SKY_BOTTOM).convert("RGBA")
    hills(img, H * 0.8, H * 0.07)
    rng = random.Random(W * 31 + H)
    scatter_seeds(img, 26, (W * 0.05, H * 0.05, W * 0.95, H * 0.7), H * 0.05, rng)

    y_text = H * 0.07
    if title:
        y_text = text_block(img, title, subtitle, W / 2, H * 0.07, W * 0.8, round(H * 0.085), round(H * 0.04))
    avail = H - y_text - H * 0.03
    phone_h = avail if not title else avail * 1.12  # let them sink into the hills
    widths = [0.86, 1.0, 0.86]
    gap = H * 0.04
    devs = []
    for src, scale in zip(shots, widths):
        s = Image.open(SHOTS / src)
        w = round(phone_h * scale * s.width / s.height / 1.06)
        devs.append(device(s, w, 0.125, 0.028))
    total = sum(d.width - 2 * p for d, p in devs) + gap * 2
    x = (W - total) / 2
    for i, (d, p) in enumerate(devs):
        inner_h = d.height - 2 * p
        y = y_text + H * 0.02 + (phone_h - inner_h) * (0.5 if i != 1 else 0) - p
        img.alpha_composite(d, (round(x - p), round(y)))
        x += d.width - 2 * p + gap
    return img.convert("RGB")


def feature_graphic():
    """Play's 1024 x 500 banner: the icon and name on the left, two scenes on
    the right, everything clear of the edges Play may crop."""
    W, H = 1024, 500
    img = gradient(W, H, SKY_TOP, SKY_BOTTOM).convert("RGBA")
    hills(img, H * 0.82, H * 0.07)
    scatter_seeds(img, 9, (W * 0.04, H * 0.06, W * 0.55, H * 0.6), H * 0.06, random.Random(1024))

    icon = Image.open(ICON).convert("RGBA").resize((150, 150), Image.LANCZOS)
    mask = Image.new("L", icon.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, 149, 149], 34, fill=255)
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle([80, 92, 230, 242], 34, fill=(20, 40, 70, 70))
    img.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(10)))
    img.paste(icon, (80, 80), mask)

    d = ImageDraw.Draw(img)
    d.text((78, 255), "Whooshy", font=font(84, "Heavy"), fill=INK)
    d.text((82, 355), "Breathe in. Then whoosh!", font=font(34, "Semibold"), fill=INK_SOFT)

    x = 560
    for src, h, y in (("sessions/3-bubbles.png", 400, 70), ("sessions/1-dandelion.png", 440, 40)):
        shot = load(src, True)
        dev, pad = device(shot, round(h * shot.width / shot.height / 1.06), 0.125, 0.028)
        img.alpha_composite(dev, (x - pad, y - pad))
        x += dev.width - 2 * pad + 24
    return img.convert("RGB")


def android():
    sets = {
        "phone": ((1080, 1920), "phone", ANDROID),
        "tablet": ((1440, 2560), "tablet",
                   [("ipad/" + Path(s).name, t, st) for s, t, st in ANDROID
                    if (SHOTS / "ipad" / Path(s).name).exists()]),
    }
    for name, (size, kind, items) in sets.items():
        d = OUT_ANDROID / name
        d.mkdir(parents=True, exist_ok=True)
        for old in d.glob("*.png"):
            old.unlink()
        for i, (src, title, sub) in enumerate(items[:8], 1):
            img = screenshot(src, title, sub, size, kind, i, strip=True)
            img.save(d / f"{i:02d}-{Path(src).stem}.png", optimize=True)
        print(f"android/{name}: {min(8, len(items))} images at {size[0]}x{size[1]}")

    feature_graphic().save(OUT_ANDROID / "feature-graphic.png", optimize=True)
    Image.open(ICON).convert("RGB").resize((512, 512), Image.LANCZOS).save(
        OUT_ANDROID / "icon-512.png", optimize=True)
    print("android: feature graphic 1024x500, icon 512x512")


def main():
    sets = {
        "iphone-6.9": ((1320, 2868), "phone", IPHONE),
        "iphone-6.3": ((1206, 2622), "phone", IPHONE),
    }
    ipad_dir = SHOTS / "ipad"
    if ipad_dir.is_dir():
        sets["ipad-13"] = ((2064, 2752), "tablet",
                           [("ipad/" + Path(s).name, t, st) for s, t, st in IPHONE
                            if (ipad_dir / Path(s).name).exists()])
    for name, (size, kind, items) in sets.items():
        d = OUT / name
        d.mkdir(parents=True, exist_ok=True)
        for old in d.glob("*.png"):
            old.unlink()
        for i, (src, title, sub) in enumerate(items, 1):
            img = screenshot(src, title, sub, size, kind, i)
            img.save(d / f"{i:02d}-{Path(src).stem}.png", optimize=True)
        print(f"{name}: {len(items)} images at {size[0]}x{size[1]}")

    c = OUT / "creative"
    c.mkdir(parents=True, exist_ok=True)
    trio = ["sessions/3-bubbles.png", "sessions/1-dandelion.png", "sessions/5-sailboat.png"]
    creative((3840, 1646), None, None, trio).save(c / "product-page-header-21x9.png", optimize=True)
    creative((3840, 2560), "Calm breathing, made playful", "Breathe in, then blow to make something happen",
             trio).save(c / "search-results-3x2.png", optimize=True)
    print("creative: product page header 3840x1646, search results 3840x2560")

    android()


if __name__ == "__main__":
    main()
