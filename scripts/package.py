"""Build a clean extension ZIP using only Python's standard library."""
from pathlib import Path
import json
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
DIST.mkdir(exist_ok=True)
version = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))["version"]
output = DIST / f"bulk-form-autofill-{version}.zip"
required = [
    "manifest.json", "content.js", "popup.html", "popup.css", "popup.js",
    "workspace.html", "workspace.css", "workspace.js", "PRIVACY.md", "demo/customers.csv",
]
files = [ROOT / name for name in required]
for directory in ("src", "icons"):
    files.extend(path for path in (ROOT / directory).rglob("*") if path.is_file())
missing = [str(path.relative_to(ROOT)) for path in files if not path.is_file()]
if missing:
    raise SystemExit(f"Missing production files: {missing}")
with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
    for path in sorted(files):
        archive.write(path, path.relative_to(ROOT).as_posix())
print(f"Created {output.relative_to(ROOT)} ({output.stat().st_size:,} bytes, {len(files)} files)")
