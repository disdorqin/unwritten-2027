"""Extract selected CC0 Kenney Space Station Kit 1.0 meshes without remeshing.
Input: official ZIP in .evidence/goal-assets/goal-a/kenney-space-station.
Produces original glTF binary buffer + original texture pixels encoded as RLE.
No download or scene modification is performed by this extractor.
"""
import base64, hashlib, io, json, struct, zipfile
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / ".evidence/goal-assets/goal-a/kenney-space-station/kenney_space-station-kit.zip"
OUT = ROOT / "assets-source/goal-world/alien-world/kenney-space-station"
MODELS = ("computer-screen", "computer-wide", "computer-system", "container")
OUT.mkdir(parents=True, exist_ok=True)
b64 = lambda b: base64.b64encode(b).decode("ascii")
def save(name, data):
    (OUT / name).write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8")

with zipfile.ZipFile(SOURCE) as archive:
    license_bytes = archive.read("License.txt")
    assert b"CC0" in license_bytes
    # Preserve license text; normalize only trailing whitespace for git.
    (OUT / "License.txt").write_text("\n".join(line.rstrip() for line in license_bytes.decode("utf-8").splitlines()) + "\n", encoding="utf-8")
    manifest = {"source":"https://kenney.nl/assets/space-station-kit","version":"1.0","license":"CC0","archiveSHA256":hashlib.sha256(SOURCE.read_bytes()).hexdigest(),"models":{}}
    prefix = "Models/GLB format/"
    for model in MODELS:
        data = archive.read(prefix + model + ".glb")
        magic,version,total = struct.unpack_from("<4sII",data)
        assert magic == b"glTF" and version == 2 and total == len(data)
        n,tag = struct.unpack_from("<I4s",data,12)
        assert tag == b"JSON"
        doc=json.loads(data[20:20+n])
        m,tag=struct.unpack_from("<I4s",data,20+n)
        assert tag == b"BIN\x00"
        payload=data[28+n:28+n+m]
        assert len(doc["nodes"]) == 1 and len(doc["meshes"]) == 1 and len(doc["meshes"][0]["primitives"]) == 1
        assert not any(x in doc["nodes"][0] for x in ("matrix","rotation","translation","scale"))
        assert doc["images"][0]["uri"]=="Textures/colormap.png"
        save(model+".json",{"accessors":doc["accessors"],"bufferViews":doc["bufferViews"],"primitive":doc["meshes"][0]["primitives"][0],"bin":b64(payload)})
        manifest["models"][model]={"originalGLBSHA256":hashlib.sha256(data).hexdigest(),"vertices":doc["accessors"][0]["count"],"indices":doc["accessors"][doc["meshes"][0]["primitives"][0]["indices"]]["count"]}
    tex=archive.read(prefix+"Textures/colormap.png")
    im=Image.open(io.BytesIO(tex)).convert("RGBA")
    assert im.size==(512,512)
    pixels=im.tobytes()
    rle=bytearray()
    current=pixels[:4];count=0
    for i in range(0,len(pixels),4):
        p=pixels[i:i+4]
        if p!=current or count==65535:
            rle.extend(struct.pack("<H",count)+current);current=p;count=0
        count+=1
    rle.extend(struct.pack("<H",count)+current)
    save("atlas.json",{"size":512,"format":"uint16 little-endian run then RGBA","rle":b64(rle)})
    manifest["atlas"]={"originalPNGSHA256":hashlib.sha256(tex).hexdigest(),"width":512,"height":512,"sampling":"nearest, original RGBA pixels"}
    save("manifest.json",manifest)
print("extracted",len(MODELS),"unaltered original mesh buffers and atlas",OUT)
