"""Verify transparent export against the original camera, master image and landmarks."""
from pathlib import Path
from PIL import Image, ImageChops
import json
import hashlib

root = Path(__file__).resolve().parents[2]
art = root / 'documentation/navigation-map'
assets = root / 'web3d/public/assets/minimap'
metadata = json.loads((assets / 'city-floating.json').read_text())
reference = json.loads((art / 'reference-render.json').read_text())
render = json.loads((art / 'floating-render.json').read_text())
for key in ('centerX', 'centerZ', 'span', 'cameraPosition', 'cameraUp', 'direction'):
    assert render[key] == reference[key], key
assert hashlib.sha256((assets / metadata['asset']).read_bytes()).hexdigest() == metadata['sha256']
with Image.open(assets / metadata['asset']) as decoded, Image.open(art / 'city-floating-2048.png') as source:
    assert decoded.size == source.size == (2048, 2048)
    alpha = decoded.getchannel('A')
    assert ImageChops.difference(alpha, source.getchannel('A')).getbbox() is None
    assert alpha.getextrema() == (0, 255)
    assert list(alpha.getbbox()) == metadata['alphaBounds']
    assert sum(alpha.histogram()[1:255]) == metadata['antialiasedAlphaPixels'] > 0
    results = []
    for landmark in json.loads((art / 'landmarks.json').read_text()):
        x = round((landmark['world']['x'] + 145.5) / 296 * 2048)
        y = round((landmark['world']['z'] + 143.5) / 296 * 2048)
        coverage = alpha.getpixel((x, y))
        assert coverage > 0, landmark['name']
        results.append({'name': landmark['name'], 'pixel': [x, y], 'alpha': coverage})
report = {'passed': True, 'dimensions': [2048, 2048], 'cameraUnchanged': True,
          'alphaLossless': True, 'antialiasedAlphaPixels': metadata['antialiasedAlphaPixels'],
          'landmarks': results, 'runtimeBytes': (assets / metadata['asset']).stat().st_size}
(art / 'floating-alpha-verification.json').write_text(json.dumps(report, indent=2))
print('Transparent asset: camera unchanged, lossless alpha,', len(results), 'landmarks retained.')
