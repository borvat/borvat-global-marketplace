"""Build the identity trial ZIP and verify the extracted local web flow."""
from hashlib import sha256
from pathlib import Path
import json
import os
import subprocess
import tempfile
import zipfile


ROOT = Path(__file__).resolve().parents[2]
APP = ROOT / "apps/marketplace"
DIST = APP / "dist"
NAME = "borvat-login"


def pack():
    source = DIST / NAME
    target = DIST / "BORVAT-Login.zip"
    members = ("start.mjs", "identity-store.html", "style.css", "brand.svg", "LICENSES.txt", "START.txt")
    with tempfile.TemporaryDirectory(prefix="borvat-login-", dir=DIST) as stage:
        archive = Path(stage) / target.name
        with zipfile.ZipFile(archive, "x") as output:
            for name in members:
                path = (APP / "scripts/identity-lab" if name == "START.txt" else source) / name
                if path.resolve() != path or not path.is_file():
                    raise ValueError("Missing or linked file")
                entry = zipfile.ZipInfo(NAME + "/" + name, (2026, 12, 15, 0, 0, 0))
                entry.external_attr = 0o100644 << 16
                entry.create_system = 3
                output.writestr(entry, path.read_bytes(), compress_type=zipfile.ZIP_DEFLATED)
        with zipfile.ZipFile(archive) as check:
            if check.namelist() != [NAME + "/" + f for f in members] or check.testzip():
                raise ValueError("Invalid archive")
            check.extractall(stage)
        subprocess.run(
            ["node", "--import", "./scripts/foundation/no-external-network.mjs",
             "scripts/commerce-integration/identity-browser.mjs"],
            cwd=ROOT, env={**os.environ, "BORVAT_LOGIN_FIXTURE": str(Path(stage) / NAME)}, check=True,
        )
        archive.replace(target)
    print(json.dumps({"name": target.name, "entries": len(members), "bytes": target.stat().st_size,
                      "sha256": sha256(target.read_bytes()).hexdigest()}))


if __name__ == "__main__":
    pack()
