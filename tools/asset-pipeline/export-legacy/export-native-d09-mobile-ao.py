"""Deterministic mobile-only visual derivative of original, pinned TLS AO.
Reference generation: Pillow 12.1.1. Never replace the original or change a GLB, collision source or material UV.
Usage: python tools/asset-pipeline/export-legacy/export-native-d09-mobile-ao.py [--check]
"""
from pathlib import Path
from hashlib import sha256
from io import BytesIO
import sys
from PIL import Image

ROOT=Path(__file__).resolve().parents[3]
SRC=ROOT/'public/models/world-v4/space/tls-v1/shared/kit_ao.png'
DST=SRC.with_name('kit_ao-mobile-1024.png')
raw=SRC.read_bytes()
assert len(raw)==719530 and sha256(raw).hexdigest()=='512fcf62bd1266ad55489385b0f7499f1d1d2b0f7940e20b794e31384b6449a8'
im=Image.open(BytesIO(raw))
assert im.size==(4096,4096) and im.mode=='RGB'
out=BytesIO()
im.resize((1024,1024),Image.Resampling.LANCZOS).save(out,format='PNG',compress_level=9,optimize=False)
data=out.getvalue()
if '--check' in sys.argv:
    assert DST.read_bytes()==data, 'mobile AO derivative differs from pinned original transform'
else:
    DST.write_bytes(data)
print(len(data),sha256(data).hexdigest())
