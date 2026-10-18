# Composite transparent Cycles renders onto a soft studio gradient and add labels.
import json, os
from PIL import Image, ImageDraw, ImageFont
ROOT = os.path.expanduser('~/mnt/Monster_Munch_City/characters/items/')
RAW = ROOT + 'renders/_raw/'
meta = {i['id']: i for i in json.load(open(ROOT + 'metadata/items.json'))['items']}
F = '/usr/share/fonts/truetype/lato/Lato-Semibold.ttf'
B = '/usr/share/fonts/truetype/lato/Lato-Bold.ttf'
def font(p, s):
    try: return ImageFont.truetype(p, s)
    except Exception: return ImageFont.load_default()
def bg(w, h):
    top, bot = (248, 243, 234), (225, 233, 231)
    g = Image.new('RGB', (1, h))
    for y in range(h):
        t = y / max(1, h - 1); g.putpixel((0, y), tuple(int(top[i] * (1 - t) + bot[i] * t) for i in range(3)))
    return g.resize((w, h))
def comp(path):
    fg = Image.open(path).convert('RGBA'); b = bg(*fg.size).convert('RGBA'); b.alpha_composite(fg); return b.convert('RGB')
def pill(d, xy, text, f, fill=(60, 52, 48), bgc=(255, 255, 255), anchor='mm', pad=8, chip=None):
    x0, y0, x1, y1 = d.textbbox(xy, text, font=f, anchor=anchor)
    d.rounded_rectangle((x0 - pad - (14 if chip else 0), y0 - pad // 2 - 2, x1 + pad, y1 + pad // 2 + 2), radius=(y1 - y0) // 2 + pad // 2, fill=bgc)
    if chip:
        cy = (y0 + y1) / 2; d.ellipse((x0 - pad - 8, cy - 5, x0 - pad + 2, cy + 5), fill=chip)
    d.text(xy, text, font=f, fill=fill, anchor=anchor)
FOOD, NF = (88, 170, 92), (226, 120, 70)
def chip(iid): return FOOD if meta[iid]['isFood'] else NF
def title(im, text, sub=None):
    d = ImageDraw.Draw(im); w = im.width
    d.text((40, 30), text, font=font(B, max(28, w // 45)), fill=(60, 52, 48))
    if sub: d.text((42, 30 + max(28, w // 45) + 10), sub, font=font(F, max(16, w // 90)), fill=(120, 110, 100))
os.makedirs(ROOT + 'renders/food', exist_ok=True); os.makedirs(ROOT + 'renders/non_food', exist_ok=True); os.makedirs(ROOT + 'renders/comparisons', exist_ok=True)
# single item renders
for iid, m in meta.items():
    im = comp(RAW + iid + '.png'); d = ImageDraw.Draw(im)
    pill(d, (im.width // 2, im.height - 50), m['displayName'], font(F, 30), chip=chip(iid))
    im.save(ROOT + f"renders/{m['category']}/{iid}.png")
# overviews
for name, ttl, out in (('overview_food', 'Food items (18)', 'food/_overview_food.png'),
                       ('overview_non_food', 'Non-food items (15)', 'non_food/_overview_non_food.png'),
                       ('overview_all', 'Monster Munch item collection (33)', 'comparisons/overview_all_33.png')):
    im = comp(RAW + name + '.png'); lab = json.load(open(RAW + name + '.json')); d = ImageDraw.Draw(im)
    fs = max(15, im.width // 110)
    for iid, (x, y) in lab.items():
        pill(d, (x * im.width, y * im.height + fs * 1.4), meta[iid]['displayName'], font(F, fs), pad=6, chip=chip(iid))
    title(im, ttl, 'green dot = food   ·   orange dot = non-food')
    im.save(ROOT + 'renders/' + out)
# pairs
PAIRS = [('pair_apple', 'apple', 'plastic_apple'), ('pair_burger', 'cheeseburger', 'toy_cheeseburger'),
         ('pair_ice_cream', 'vanilla_ice_cream', 'vanilla_ice_cream_candle'), ('pair_chocolate', 'chocolate_bar', 'chocolate_soap'),
         ('pair_cupcake', 'strawberry_cupcake', 'cupcake_bath_bomb'), ('pair_watermelon', 'watermelon_slice', 'watermelon_sponge'),
         ('pair_candy', 'wrapped_candy', 'candy_eraser'), ('pair_lemon', 'lemon', 'lemon_soap'), ('pair_butter', 'butter', 'butter_candle'),
         ('pair_potato_rock', 'potato', 'gray_rock'), ('pair_cookie_candle', 'chocolate_chip_cookie', 'cookies_cream_candle'),
         ('pair_strawberry_slime', 'strawberry', 'strawberry_slime'), ('pair_carrot_pencil', 'carrot', 'pencil')]
for n, a, b in PAIRS:
    im = comp(RAW + n + '.png'); d = ImageDraw.Draw(im); W, H = im.size
    pill(d, (W * 0.3, H - 45), meta[a]['displayName'] + '  (food)', font(F, 28), chip=FOOD)
    pill(d, (W * 0.7, H - 45), meta[b]['displayName'] + '  (non-food)', font(F, 28), chip=NF)
    title(im, f"{meta[a]['displayName']}  vs  {meta[b]['displayName']}")
    im.save(ROOT + 'renders/comparisons/' + n + '.png')
for iid in ('cookies_cream_candle', 'vanilla_ice_cream_candle', 'cheeseburger', 'strawberry_cupcake'):
    im = comp(RAW + 'closeup_' + iid + '.png'); d = ImageDraw.Draw(im)
    pill(d, (im.width // 2, im.height - 55), meta[iid]['displayName'] + ' — close-up', font(F, 34), chip=chip(iid))
    im.save(ROOT + f"renders/{meta[iid]['category']}/closeup_{iid}.png")
print('done')
