"""Generate the demo assets: a SIMULATED fake-notice image and the PWA icons.

Run from the repo root with the backend venv (it has Pillow):
    backend/.venv/Scripts/python scripts/make_demo_assets.py

Outputs (commit them):
    frontend/public/demo/lockdown-lifted-forward.jpg
    frontend/public/icons/icon-192.png, icon-512.png, icon-maskable-512.png
    frontend/public/og.png (1200 x 630 Open Graph preview)

The notice is a demo prop for Check mode. It names no real authority, carries no emblem or
logo, and is covered in a repeated "SIMULATED" watermark so it cannot pass as a real notice.
The icons redraw frontend/public/favicon.svg (32 x 32 viewBox) with Pillow shapes.
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "frontend" / "public"

# Colours from frontend/src/index.css and favicon.svg.
INK = "#14213d"
PAPER = "#f7f3ea"
SHIELD = "#f4efe3"
SEAL = "#e8b04b"
SOS = "#b3261e"

SS = 4  # supersampling factor for smooth edges


def font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    return ImageFont.load_default(size=size)


# ---------------------------------------------------------------- icons


def _cubic(
    p0: tuple[float, float],
    p1: tuple[float, float],
    p2: tuple[float, float],
    p3: tuple[float, float],
    steps: int = 24,
) -> list[tuple[float, float]]:
    pts = []
    for i in range(1, steps + 1):
        t = i / steps
        u = 1 - t
        pts.append(
            (
                u**3 * p0[0]
                + 3 * u * u * t * p1[0]
                + 3 * u * t * t * p2[0]
                + t**3 * p3[0],
                u**3 * p0[1]
                + 3 * u * u * t * p1[1]
                + 3 * u * t * t * p2[1]
                + t**3 * p3[1],
            )
        )
    return pts


def _shield() -> list[tuple[float, float]]:
    """favicon.svg: M16 6 l9 4 v6 c0 5-4 9-9 10 c-5-1-9-5-9-10 v-6 z (absolute coords)."""
    # Start and end mid-edge so the closing join has no notch at the top point.
    pts = [(20.5, 8.0), (25.0, 10.0), (25.0, 16.0)]
    pts += _cubic((25, 16), (25, 21), (21, 25), (16, 26))
    pts += _cubic((16, 26), (11, 25), (7, 21), (7, 16))
    pts += [(7.0, 10.0), (16.0, 6.0), (20.5, 8.0)]
    return pts


def draw_icon(size: int, *, maskable: bool) -> Image.Image:
    big = size * SS
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        # Full-bleed background; the mark sits well inside the 80% safe-zone circle.
        d.rectangle((0, 0, big, big), fill=INK)
        scale = big / 32 * 0.72
    else:
        d.rounded_rectangle((0, 0, big - 1, big - 1), radius=big * 7 / 32, fill=INK)
        scale = big / 32
    off = (big - 32 * scale) / 2

    def tx(p: tuple[float, float]) -> tuple[float, float]:
        return (off + p[0] * scale, off + p[1] * scale)

    d.line(
        [tx(p) for p in _shield()], fill=SHIELD, width=round(2.2 * scale), joint="curve"
    )
    tick = [tx((11.5, 16.2)), tx((14.5, 19.2)), tx((20.5, 12.8))]
    w = round(2.4 * scale)
    d.line(tick, fill=SEAL, width=w, joint="curve")
    for x, y in (tick[0], tick[-1]):  # round caps
        d.ellipse((x - w / 2, y - w / 2, x + w / 2, y + w / 2), fill=SEAL)
    return img.resize((size, size), Image.Resampling.LANCZOS)


# ---------------------------------------------------------------- fake notice


def _wrap(
    d: ImageDraw.ImageDraw,
    text: str,
    f: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    width: int,
) -> list[str]:
    lines: list[str] = []
    for para in text.split("\n"):
        line = ""
        for word in para.split():
            trial = f"{line} {word}".strip()
            if d.textlength(trial, font=f) <= width:
                line = trial
            else:
                lines.append(line)
                line = word
        lines.append(line)
    return lines


def fake_notice() -> Image.Image:
    w, h = 1080, 1350
    img = Image.new("RGB", (w, h), PAPER)
    d = ImageDraw.Draw(img)
    # Plain header: an unknown "authority", no emblem, no logo.
    d.rectangle((0, 0, w, 170), fill="#2e5e4e")
    d.text(
        (w / 2, 62),
        "ZONE B RESIDENTS COUNCIL",
        font=font(54),
        fill="white",
        anchor="mm",
    )
    d.text(
        (w / 2, 122), "Public Notice No. 07", font=font(34), fill="#e6efe9", anchor="mm"
    )
    d.text((w / 2, 290), "NOTICE", font=font(64), fill=INK, anchor="mm")
    d.text((w / 2, 400), "Lockdown lifted", font=font(96), fill=SOS, anchor="mm")
    d.text((w / 2, 505), "in Zone B", font=font(96), fill=SOS, anchor="mm")
    body = (
        "All restrictions in Zone B end from today.\n"
        "Shops, schools and markets can open.\n"
        "Masks are not needed any more.\n"
        "Testing camp is closed.\n\n"
        "Forward to all groups before it is deleted!"
    )
    y = 640
    fb = font(44)
    for line in _wrap(d, body, fb, w - 160):
        d.text((80, y), line, font=fb, fill=INK)
        y += 64
    d.text((80, h - 150), "Signed: Secretary", font=font(40), fill=INK)

    # Repeated diagonal translucent watermark over the whole notice.
    mark = "SIMULATED - DEMO ONLY - NOT A REAL NOTICE"
    fm = font(58)
    tile_w = int(d.textlength(mark, font=fm)) + 120
    layer = Image.new("RGBA", (w * 3, h * 3), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    for row, y0 in enumerate(range(0, h * 3, 190)):
        shift = (row % 2) * tile_w // 2
        for x0 in range(-tile_w, w * 3, tile_w):
            ld.text((x0 + shift, y0), mark, font=fm, fill=(179, 38, 30, 92))
    layer = layer.rotate(32, resample=Image.Resampling.BICUBIC)
    layer = layer.crop((w, h, w * 2, h * 2))
    out = Image.alpha_composite(img.convert("RGBA"), layer)
    # A solid banner too, so a crop of the middle still says what it is.
    bd = ImageDraw.Draw(out)
    bd.rectangle((0, h - 90, w, h), fill=SOS)
    bd.text((w / 2, h - 45), mark, font=font(40), fill="white", anchor="mm")
    return out.convert("RGB")


# ---------------------------------------------------------------- Open Graph preview

OG_SIZE = (1200, 630)
OG_MARGIN = 80


def og_image() -> Image.Image:
    """The 1200 x 630 link preview: icon, wordmark, headline and the Call 112 reminder."""
    w, h = OG_SIZE
    img = Image.new("RGB", OG_SIZE, PAPER)
    d = ImageDraw.Draw(img)
    icon = draw_icon(160, maskable=False)
    img.paste(icon, (OG_MARGIN, OG_MARGIN), icon)
    d.text((OG_MARGIN + 190, OG_MARGIN + 50), "SARTHI-112", font=font(64), fill=INK)
    y = OG_MARGIN + 220
    for line in _wrap(d, "Information goes stale. Actions shouldn't.", font(60), w - 2 * OG_MARGIN):
        d.text((OG_MARGIN, y), line, font=font(60), fill=INK)
        y += 74
    sub = "Verified emergency actions that update, expire and revoke themselves."
    for line in _wrap(d, sub, font(34), w - 2 * OG_MARGIN):
        d.text((OG_MARGIN, y + 16), line, font=font(34), fill=INK)
        y += 44
    d.rectangle((0, h - 70, w, h), fill=SOS)
    d.text((OG_MARGIN, h - 56), "In an emergency, call 112.", font=font(36), fill="#ffffff")
    return img


def main() -> None:
    icons = PUBLIC / "icons"
    demo = PUBLIC / "demo"
    icons.mkdir(parents=True, exist_ok=True)
    demo.mkdir(parents=True, exist_ok=True)
    draw_icon(192, maskable=False).save(icons / "icon-192.png", optimize=True)
    draw_icon(512, maskable=False).save(icons / "icon-512.png", optimize=True)
    draw_icon(512, maskable=True).save(icons / "icon-maskable-512.png", optimize=True)
    fake_notice().save(demo / "lockdown-lifted-forward.jpg", quality=85, optimize=True)
    og_image().save(PUBLIC / "og.png", optimize=True)
    for p in sorted([*icons.iterdir(), *demo.iterdir(), PUBLIC / "og.png"]):
        print(p.relative_to(ROOT).as_posix(), p.stat().st_size)


if __name__ == "__main__":
    main()
