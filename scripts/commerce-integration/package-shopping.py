"""Build the local shopping plugin from known files and test an extracted copy."""
import json
import os
import subprocess
import tempfile
import zipfile
from hashlib import sha256
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "apps/marketplace/dist"
NAME = "borvat-shopping"
FILES = (
    "plugin.json",
    "mcp.json",
    "skills/borvat-shopping/SKILL.md",
    "README.md",
    "server.mjs",
    "ZOD-LICENSE.txt",
    "BORVAT-Kompas.html",
)


def pack():
    source = DIST / NAME
    if source.is_symlink() or source.resolve().parent != DIST.resolve():
        raise ValueError("Unexpected plugin path")
    target = DIST / "BORVAT-Shopping.zip"
    with tempfile.TemporaryDirectory(prefix="borvat-shopping-", dir=DIST) as stage:
        archive = Path(stage) / target.name
        with zipfile.ZipFile(archive, "x") as output:
            for name in FILES:
                path = source / name
                if path.resolve() != path or not path.is_file():
                    raise ValueError("Missing or linked plugin file")
                data = path.read_bytes()
                if not data or len(data) > 8_000_000:
                    raise ValueError("Unexpected file size")
                entry = zipfile.ZipInfo(NAME + "/" + name, (2026, 12, 15, 0, 0, 0))
                entry.external_attr = 0o100644 << 16
                entry.create_system = 3
                output.writestr(entry, data, compress_type=zipfile.ZIP_DEFLATED)
        with zipfile.ZipFile(archive) as check:
            if check.namelist() != [NAME + "/" + file for file in FILES] or check.testzip():
                raise ValueError("Invalid archive")
            check.extractall(stage)
        plugin = Path(stage) / NAME
        config = json.loads((plugin / "mcp.json").read_text())
        if config["mcpServers"] != {
            NAME: {"type": "stdio", "command": "node", "args": ["${PLUGIN_ROOT}/server.mjs"]}
        }:
            raise ValueError("The distributed plugin must start in offline mode")
        subprocess.run(
            [
                "node", "--import", "./scripts/foundation/no-external-network.mjs",
                "--test", "--test-timeout=30000", "apps/marketplace/scripts/shopping-tools.test.mjs",
            ],
            cwd=ROOT, env={**os.environ, "BORVAT_PLUGIN_FIXTURE": str(plugin)}, check=True,
        )
        archive.replace(target)
    print(json.dumps({
        "name": target.name, "entries": len(FILES), "bytes": target.stat().st_size,
        "sha256": sha256(target.read_bytes()).hexdigest(),
    }))


if __name__ == "__main__":
    pack()
