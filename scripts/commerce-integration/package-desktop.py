"""Reproducible, unsigned desktop test extension. No directory submission."""
import json
import os
import subprocess
import tempfile
import zipfile
from hashlib import sha256
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "apps/marketplace/dist"
FILES = ["manifest.json", "server/server.mjs", "icon.png", "ZOD-LICENSE.txt", "README.md"]


def pack():
    source = DIST / "borvat-mcpb"
    if source.is_symlink() or source.resolve().parent != DIST.resolve():
        raise ValueError("Unexpected desktop staging folder")
    target = DIST / "BORVAT-Kompas.mcpb"
    with tempfile.TemporaryDirectory(prefix="desktop test ", dir=DIST) as stage:
        archive = Path(stage) / target.name
        with zipfile.ZipFile(archive, "x") as output:
            for name in FILES:
                path = source / name
                if path.resolve() != path or not path.is_file():
                    raise ValueError("Missing or linked desktop input")
                data = path.read_bytes()
                if not data or len(data) > 4_000_000:
                    raise ValueError("Unexpected desktop input size")
                entry = zipfile.ZipInfo(name, (2026, 12, 15, 0, 0, 0))
                entry.external_attr = 0o100644 << 16
                entry.create_system = 3
                output.writestr(entry, data, compress_type=zipfile.ZIP_DEFLATED)
        fixture = Path(stage) / "extension"
        with zipfile.ZipFile(archive) as check:
            if check.namelist() != FILES or check.testzip():
                raise ValueError("Invalid archive")
            check.extractall(fixture)
        node = os.environ.get("BORVAT_TEST_NODE", "node")
        subprocess.run(
            [
                node, "--import", "./scripts/foundation/no-external-network.mjs",
                "--test", "apps/marketplace/scripts/shopping-desktop.test.mjs",
            ],
            cwd=ROOT, env={**os.environ, "BORVAT_DESKTOP_FIXTURE": str(fixture)}, check=True,
        )
        archive.replace(target)
    print(json.dumps({
        "name": target.name, "entries": len(FILES), "bytes": target.stat().st_size,
        "sha256": sha256(target.read_bytes()).hexdigest(), "signature": "absent",
    }))


if __name__ == "__main__":
    pack()
