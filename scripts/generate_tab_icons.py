"""生成微信小程序底部导航图标（无第三方素材依赖）。"""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "miniprogram" / "images"
SIZE = 81
SCALE = 4
NORMAL = (150, 158, 170, 255)
ACTIVE = (255, 107, 53, 255)


def rounded_line(draw, points, color, width):
    draw.line(points, fill=color, width=width, joint="curve")
    radius = width // 2
    for x, y in (points[0], points[-1]):
        draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=color)


def draw_home(draw, color):
    width = 20
    rounded_line(draw, [(56, 146), (162, 66), (268, 146)], color, width)
    rounded_line(draw, [(84, 132), (84, 260), (240, 260), (240, 132)], color, width)
    rounded_line(draw, [(142, 260), (142, 190), (182, 190), (182, 260)], color, width)


def draw_orders(draw, color):
    width = 20
    draw.rounded_rectangle((88, 54, 236, 268), radius=28, outline=color, width=width)
    rounded_line(draw, [(134, 42), (190, 42)], color, width)
    draw.rounded_rectangle((116, 33, 208, 63), radius=15, outline=color, width=width)
    rounded_line(draw, [(130, 130), (194, 130)], color, width)
    rounded_line(draw, [(130, 174), (194, 174)], color, width)
    rounded_line(draw, [(130, 218), (172, 218)], color, width)


def draw_profile(draw, color):
    width = 20
    draw.ellipse((110, 42, 214, 146), outline=color, width=width)
    draw.arc((64, 158, 260, 330), start=180, end=360, fill=color, width=width)


def render(name, painter, color):
    canvas = Image.new("RGBA", (SIZE * SCALE, SIZE * SCALE), (0, 0, 0, 0))
    painter(ImageDraw.Draw(canvas), color)
    icon = canvas.resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    icon.save(OUT / f"{name}.png", optimize=True)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    icons = [
        ("tab-home", draw_home),
        ("tab-orders", draw_orders),
        ("tab-profile", draw_profile),
    ]
    for name, painter in icons:
        render(name, painter, NORMAL)
        render(f"{name}-active", painter, ACTIVE)
    print(f"Generated {len(icons) * 2} tab icons in {OUT}")


if __name__ == "__main__":
    main()
