"""Serial formal C/D browser diagnostics. Run from window-s via managed_temp."""
import os
import re
import shutil
import stat
import subprocess
import sys
from pathlib import Path

case, = sys.argv[1:]
assert case in {"C", "D", "tavern"}
here = Path.cwd()
scratch = Path(os.environ["DEVSPACE_MANAGED_TEMP"])
source = here
if case == "C":
    source = scratch / "trunk"
    source.mkdir()
    with subprocess.Popen(
        ["git", "archive", "25e29a990212db49a75430cbadde85664c4876ee"],
        stdout=subprocess.PIPE,
    ) as git:
        tar = subprocess.run(["tar", "-xf", "-", "-C", str(source)], stdin=git.stdout)
        git.stdout.close()
        assert git.wait() == tar.returncode == 0
    # Reuse installed bytes without an external junction or install.
    installed = here / "node_modules"
    def reparse(path):
        return getattr(path.lstat(), "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
    for current, dirs, files in os.walk(installed):
        current = Path(current)
        dirs[:] = [n for n in dirs if n not in {".cache", ".vite", ".vite-temp"} and not reparse(current/n)]
        target = source / "node_modules" / current.relative_to(installed)
        target.mkdir(parents=True, exist_ok=True)
        for name in files:
            path = current/name
            if stat.S_ISREG(path.lstat().st_mode) and not reparse(path):
                os.link(path, target/name)
    fixture = "tests/browser/p0-independent-birth.spec.ts"
    shutil.copyfile(here / fixture, source / fixture)

# Change the disposable harness only. Build and authority source stay pinned.
runner = scratch / "p0-independent-isolated.mjs"
text = (source / "tests/browser/d-a01-run-isolated.mjs").read_text(encoding="utf-8")
for old, path in (
    ("vite", "node_modules/vite/dist/node/index.js"),
    ("../../tools/verify-v4-package.mjs", "tools/verify-v4-package.mjs"),
):
    text = text.replace(f"from '{old}'", f"from '{(source/path).as_uri()}'")
text = text.replace("resolve('../window-b/node_modules/playcanvas')", "resolve('node_modules/playcanvas')")
tavern_test = "'tests/browser/p0-independent-tavern.spec.ts',"
text, n = re.subn(
    r"\.\.\.\(.*?\),'--output'",
    (tavern_test if case == "tavern" else "'tests/browser/p0-independent-birth.spec.ts',")
    + ("'tests/browser/a-p0-lighthouse-shard.spec.ts','tests/browser/p0-independent-front-ridge.spec.ts'," if case == "D" else "")
    + "'--output'",
    text,
)
assert n == 1, n
runner.write_text(text, encoding="utf-8")
sys.exit(subprocess.call(["node", str(runner), "--lighting-day",
                          *(["--verify-package"] if case != "C" else [])], cwd=source))
