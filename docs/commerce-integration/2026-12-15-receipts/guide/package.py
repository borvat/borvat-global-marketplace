"""Pack a private V2 handout from explicitly reviewed local files.

Prepare a new staging directory containing the files named below. The lab
must be the exact verified ZIP. No recursive glob, credentials or runtime
directories are admitted. The destination directory must not already exist.
"""
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
import json

NAME = "BORVAT-Review-V2"
LAB = "BORVAT-Team-Lab.zip"
FILES = sorted([
    "START.html", "START-AR.html", LAB,
    *(f"BORVAT-{demo}{ar}.html" for demo in ("Merchants", "Receipts", "Invoices", "Conversations") for ar in ("", "-AR")),
    *(f"BORVAT-{guide}.pdf" for guide in ("Uitbetalingen", "Auszahlungen", "Versements", "Guide-AR")),
    *(f"BORVAT-Desk-{lang}.pdf" for lang in ("NL", "DE", "FR", "AR")),
    *(f"BORVAT-Invoices-{lang}.pdf" for lang in ("NL", "DE", "FR", "EN", "AR")),
])


def describe(raw):
    return {"bytes": len(raw), "sha256": sha256(raw).hexdigest()}


def assemble(staging, dest, expected):
    bodies = {}
    for name in FILES:
        path = staging / name
        if not path.is_file() or path.is_symlink():
            raise ValueError(f"Missing regular file {name}")
        raw = path.read_bytes()
        if name.endswith(".html"):
            text = raw.decode("utf-8")
            if "/workspace/" in text or not text.lstrip().lower().startswith("<!doctype html"):
                raise ValueError(f"Unexpected HTML for {name}")
        if name.endswith(".pdf") and not raw.startswith(b"%PDF"):
            raise ValueError(f"Unexpected PDF for {name}")
        bodies[name] = raw
    if describe(bodies[LAB])["sha256"] != expected:
        raise ValueError("The reviewed lab has changed")
    with ZipFile(staging / LAB) as inner:
        if inner.testzip() is not None:
            raise ValueError("Broken team archive")
    bodies["SHA256SUMS"] = "".join(
        f"{sha256(bodies[name]).hexdigest()}  {name}\n" for name in FILES
    ).encode()
    dest.mkdir(mode=0o700, parents=True, exist_ok=False)
    archive = dest / (NAME + ".zip")
    with ZipFile(archive, "x") as output:
        for name, raw in bodies.items():
            entry = ZipInfo(f"{NAME}/{name}", (2026, 12, 15, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            output.writestr(entry, raw, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(archive) as check:
        if check.testzip() is not None or check.namelist() != [f"{NAME}/{n}" for n in bodies]:
            raise ValueError("Handout member mismatch")
        for name, raw in bodies.items():
            if raw != check.read(f"{NAME}/{name}"):
                raise ValueError(f"Packaged bytes differ for {name}")
        check.extractall(dest)
    for name, raw in bodies.items():
        if raw != (dest / NAME / name).read_bytes():
            raise ValueError(f"Unpacked bytes differ for {name}")
    return {
        "reviewArchive": {archive.name: describe(archive.read_bytes())},
        "contents": {n: describe(b) for n, b in bodies.items()},
    }


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("staging", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("lab_sha256")
    args = parser.parse_args()
    print(json.dumps(assemble(args.staging, args.output, args.lab_sha256), indent=2))
