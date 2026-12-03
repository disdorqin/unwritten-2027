"""Build lightweight loading keyframes from six generated contact sheets.
Run from the repo with Python + Pillow (no GPU needed).
Default: 12 keyframes, two per scene, in an ordered chapter sequence.
--all: all 36 keyframes. Outputs are intentionally 2D assets, not gameplay.
"""
import argparse
import hashlib
import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SCENES = ["town", "crater", "mountain", "crystal", "sky", "space"]

def build(source, output, all_frames=False, dry_run=False):
    sheets = sorted(source.glob("atlas-*.png"))
    if len(sheets) != 6:
        raise RuntimeError(f"Expected six source atlases, got {len(sheets)}")
    selected = list(range(6)) if all_frames else [0, 3]
    frames = []
    # Only generated, uniquely named files go into the runtime directory.
    if not dry_run:
        output.mkdir(parents=True, exist_ok=True)
    import io
    for scene_i, scene in enumerate(SCENES):
        row, col = divmod(scene_i, 2)
        for sheet_i in selected:
            with Image.open(sheets[sheet_i]) as image:
                w, h = image.size
                # Trim the grid separator from every cell. Keep natural panorama.
                box = (round(col*w/2)+5, round(row*h/3)+5,
                       round((col+1)*w/2)-5, round((row+1)*h/3)-5)
                frame = image.convert("RGB").crop(box)
                frame.thumbnail((810, 310), Image.Resampling.LANCZOS)
                stream = io.BytesIO()
                frame.save(stream, "WEBP", quality=72, method=6)
                data = stream.getvalue()
                digest = hashlib.sha256(data).hexdigest()[:12]
                name = f"{scene_i+1:02}-{scene}-{sheet_i+1:02}-{digest}.webp"
                if not dry_run:
                    (output / name).write_bytes(data)
                frames.append({"file": name, "scene": scene, "width": frame.width,
                               "height": frame.height, "bytes": len(data)})
    manifest = {"version": 1, "kind": "illustrated-keyframes-not-motion-frames",
                "totalBytes": sum(x["bytes"] for x in frames), "frames": frames}
    if not dry_run:
        (output / "manifest.json").write_text(json.dumps(manifest, indent=2)+"\n", encoding="utf-8")
    return manifest

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, default=ROOT / "assets-source" / "loading-seq")
    parser.add_argument("--output", type=Path, default=ROOT / "tools" / "voxel-tavern" / "public" / "loading-seq")
    parser.add_argument("--all", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    print(json.dumps(build(args.source, args.output, args.all, args.dry_run), indent=2))
