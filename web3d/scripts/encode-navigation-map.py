"""Encode the directly rendered 2048px production map; never resample geography."""
from pathlib import Path
import json
import hashlib
import sys
from PIL import Image
root = Path(__file__).resolve().parents[2]
transparent = '--transparent' in sys.argv
stem = 'city-floating' if transparent else 'city-illustrated'
source = root / f'documentation/navigation-map/{stem}-2048.png'
target = root / f'web3d/public/assets/minimap/{stem}.webp'
with Image.open(source) as image:
    assert image.size == (2048, 2048)
    image.convert('RGBA' if transparent else 'RGB').save(target, 'WEBP', quality=94, method=6)
print(target, target.stat().st_size, 'bytes')

reference = json.loads((root / 'documentation/navigation-map/reference-render.json').read_text())
metadata = {"version": 1, "asset": target.name, "resolution": 2048, "centerX": reference["centerX"], "centerZ": reference["centerZ"], "span": reference["span"], "north": "Three.js -Z / Blender +Y", "projection": "vertical orthographic", "sha256": hashlib.sha256(target.read_bytes()).hexdigest(), "worldToPixel": {"x": "(worldX + 145.5) / 296 * 2048", "y": "(worldZ + 143.5) / 296 * 2048"}}
if transparent:
    with Image.open(target) as image:
        alpha = image.getchannel('A')
        metadata['alphaBounds'] = list(alpha.getbbox())
        metadata['transparent'] = True
        metadata['antialiasedAlphaPixels'] = sum(alpha.histogram()[1:255])
        assert alpha.getextrema() == (0, 255)
        assert metadata['antialiasedAlphaPixels'] > 0
(target.parent / f'{stem}.json').write_text(json.dumps(metadata, indent=2))
