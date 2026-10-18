"""Builds small transparent item thumbnails for the KNN thought bubble.

Source: the unlabeled Cycles renders in characters/items/renders/_raw/<id>.png (transparent background,
no food/non-food labels). Output: web3d/public/assets/items/thumbs/<id>.webp — a flat folder whose
URLs never encode the answer. Run from web3d:  python3 scripts/build-item-thumbnails.py [raw_dir]
"""
import json, sys
from pathlib import Path
from PIL import Image

web3d = Path(__file__).resolve().parent.parent
raw = Path(sys.argv[1]) if len(sys.argv) > 1 else web3d.parent / 'characters/items/renders/_raw'
out = web3d / 'public/assets/items/thumbs'
out.mkdir(parents=True, exist_ok=True)
ids = [i['id'] for i in json.loads((web3d / 'public/assets/items/catalog.json').read_text())['items']]
SIZE, PAD = 160, 10
total = 0
for iid in ids:
    im = Image.open(raw / f'{iid}.png').convert('RGBA')
    # drop the shadow-catcher pass: Cycles writes the floor shadow as pure black with partial alpha
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if a and max(r, g, b) <= 8: px[x, y] = (0, 0, 0, 0)
    # crop to the object itself: ignore the faint shadow-catcher pixels (alpha < 40%)
    mask = im.getchannel('A').point(lambda a: 255 if a > 100 else 0)
    box = mask.getbbox()
    im = im.crop(box)
    w, h = im.size; s = (SIZE - 2 * PAD) / max(w, h)
    im = im.resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS)
    canvas = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
    canvas.paste(im, ((SIZE - im.width) // 2, (SIZE - im.height) // 2), im)
    p = out / f'{iid}.webp'; canvas.save(p, 'WEBP', quality=86, method=6); total += p.stat().st_size
print(f'{len(ids)} thumbnails, {total / 1024:.0f} KB -> {out}')
