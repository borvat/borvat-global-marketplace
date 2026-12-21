"""Read the immutable missing-media list and compare names to local history only."""
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import subprocess


ROOT = Path(__file__).resolve().parents[3]
MANIFEST = ROOT / "docs/source-recovery/manifest.json"


def git(*args):
    return subprocess.check_output(
        ["git", "--no-replace-objects", *args],
        cwd=ROOT, env={**os.environ, "GIT_NO_LAZY_FETCH": "1", "GIT_TERMINAL_PROMPT": "0"},
    )


def main():
    raw = MANIFEST.read_bytes()
    data = json.loads(raw)
    names = sorted(r["source"] for r in data["records"] if r["status"] == "BINARY_NOT_RECOVERED")
    if len(set(names)) != len(names) or len(names) != data["binary_missing_count"]:
        raise ValueError("Check missing media inventory")
    # Include the current checkout even where remote tracking refs are filtered.
    heads = git("for-each-ref", "--format=%(objectname) %(symref)", "refs/remotes/origin/").splitlines()
    origins = [row.split()[0].decode("ascii") for row in heads if len(row.split()) == 1]
    current = git("rev-parse", "HEAD").decode("ascii").strip()
    tips = sorted(set([current, *origins]))
    suffixes = sorted({Path(name).suffix.lower() for name in names})
    history = git(
        "log", "--full-history", "-m", "--no-renames", "--format=", "--name-only", "-z",
        *tips, "--", *[":(icase)*" + ext for ext in suffixes],
    )
    paths = {os.fsdecode(p) for p in history.split(b"\0") if p}
    seen = {Path(p).name.casefold() for p in paths}
    result = {
        "scope": "Filename comparison only. Local origin tracking refs plus the current checkout. "
                 "The inventory has no original binary digests. A renamed file can be missed. "
                 "A matching name alone cannot establish identity or rights.",
        "original": data["source_commit"],
        "manifestSHA256": hashlib.sha256(raw).hexdigest(),
        "checkout": current,
        "shallow": git("rev-parse", "--is-shallow-repository").strip() == b"true",
        "trackingRefs": len(origins),
        "tips": tips,
        "distinctHistoricalPathsWithTheseExtensions": len(paths),
        "byFolder": dict(Counter(str(Path(n).parent) for n in names)),
        "byExtension": dict(Counter(Path(n).suffix.lower() for n in names)),
        "missingFromOriginalRecovery": names,
        "presentAtExpectedPath": [n for n in names if (ROOT / "apps/marketplace" / n).is_file()],
        "sameFilenameInHistory": [n for n in names if Path(n).name.casefold() in seen],
    }
    print(json.dumps(result, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
