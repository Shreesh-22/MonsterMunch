"""Encode the directly rendered 2048px production map; never resample geography."""
from pathlib import Path
import json
import hashlib
from PIL import Image
root = Path(__file__).resolve().parents[2]
source = root / 'documentation/navigation-map/city-illustrated-2048.png'
target = root / 'web3d/public/assets/minimap/city-illustrated.webp'
with Image.open(source) as image:
    assert image.size == (2048, 2048)
    image.convert('RGB').save(target, 'WEBP', quality=94, method=6)
print(target, target.stat().st_size, 'bytes')

reference = json.loads((root / 'documentation/navigation-map/reference-render.json').read_text())
metadata = {"version": 1, "asset": target.name, "resolution": 2048, "centerX": reference["centerX"], "centerZ": reference["centerZ"], "span": reference["span"], "north": "Three.js -Z / Blender +Y", "projection": "vertical orthographic", "sha256": hashlib.sha256(target.read_bytes()).hexdigest(), "worldToPixel": {"x": "(worldX + 145.5) / 296 * 2048", "y": "(worldZ + 143.5) / 296 * 2048"}}
(target.parent / 'city-illustrated.json').write_text(json.dumps(metadata, indent=2))
