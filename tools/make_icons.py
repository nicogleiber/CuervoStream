# Genera los iconos desde brand/logo.svg. Requiere: pip install pillow cairosvg
import io, pathlib
import cairosvg
from PIL import Image, ImageDraw

brand = pathlib.Path(__file__).resolve().parent.parent / 'brand'
logo = Image.open(io.BytesIO(cairosvg.svg2png(url=str(brand / 'logo.svg'), output_height=880))).convert('RGBA')
base = Image.new('RGBA', (1024, 1024))
ImageDraw.Draw(base).rounded_rectangle((16, 16, 1008, 1008), 220, fill='#0c0c16', outline='#3f45c4', width=28)
base.alpha_composite(logo, ((1024 - logo.width) // 2, (1024 - logo.height) // 2))
base = base.resize((512, 512), Image.LANCZOS)
base.save(brand / 'icon.png')
base.save(brand / 'icon.ico', sizes=[(n, n) for n in (16, 24, 32, 48, 64, 128, 256)])
