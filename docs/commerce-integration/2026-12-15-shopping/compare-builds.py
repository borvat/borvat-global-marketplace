"""Compare the V3.1 review copy to a rebuild. Use only locally generated copies."""

import hashlib
from io import BytesIO
import json
from pathlib import Path
import re
import sys
import zipfile


def check(value, name):
    if not value:
        raise ValueError(f"Different or invalid {name}")


def sha(data):
    return hashlib.sha256(data).hexdigest()


def read_archive(content, prefix):
    with zipfile.ZipFile(BytesIO(content)) as book:
        files = book.infolist()
        check(len(files) <= 500 and len({f.filename for f in files}) == len(files), "member count")
        check(sum(f.file_size for f in files) <= 150_000_000, "total size")
        check(all(f.filename.startswith(prefix) for f in files), "folder")
        return {f.filename[len(prefix):]: book.read(f) for f in files}


def kit(path):
    check(path.stat().st_size <= 55_000_000, "kit size")
    data = path.read_bytes()
    content = read_archive(data, "BORVAT-Review-V3.1/")
    sums = content.pop("SHA256SUMS").decode().splitlines()
    check(len(content) == len(sums) == 20, "member list")
    check(set(sums) == {sha(b) + "  " + f for f, b in content.items()}, "member digests")
    return sha(data), content


def nitro(text):
    marker = "var public_assets_data_default = "
    before, found, after = text.partition(marker)
    check(found and marker not in after, "Nitro manifest")
    assets, end = json.JSONDecoder().raw_decode(after)
    for row in assets.values():
        check(re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z", row.pop("mtime")), "mtime")
    tail = after[end:]
    ids = re.findall(r"(_lazy_[a-zA-Z0-9_$]{6})\b", tail)
    check(len(ids) == 2 and ids[0] == ids[1] and tail.count("_lazy_") == 2, "handler references")
    name = ids[0]
    declaration = f'var {name} = defineLazyEventHandler(() => import("./_chunks/ssr-renderer.mjs"));'
    check(declaration in tail and f"handler: {name}\n" in tail, "same SSR handler")
    return before, assets, tail.replace(name, "_lazy_SSR")


def compare(review, rebuild):
    a, left = kit(review)
    b, right = kit(rebuild)
    lab = "BORVAT-Team-Lab.zip"
    first, second = left.pop(lab), right.pop(lab)
    check(left == right, "standalone materials")
    old, new = read_archive(first, "BORVAT/"), read_archive(second, "BORVAT/")
    check(len(old) == len(new), "lab member count")
    mapping = {}
    for stem in ("server/_ssr/server-", "server/_tanstack-start-manifest_v-"):
        pattern = re.compile(re.escape(stem) + r"([a-zA-Z0-9_-]{8})\.mjs")
        names = [[f for f in items if pattern.fullmatch(f)] for items in (old, new)]
        check(all(len(seq) == 1 for seq in names), "generated names")
        k, v = (s[0] for s in names)
        if k != v:
            mapping[k.split("/")[-1][:-4]] = v.split("/")[-1][:-4]
    names = set()
    changed = []
    assets = 0
    for name, value in old.items():
        updated = name
        for k, v in mapping.items():
            updated = updated.replace(k, v)
        check(updated in new and updated not in names, name)
        names.add(updated)
        if name == updated and value == new[updated]:
            continue
        changed.append(name)
        check(name.startswith("server/") and name.endswith(".mjs"), name)
        left_text, right_text = value.decode(), new[updated].decode()
        for k, v in mapping.items():
            left_text = left_text.replace(k, v)
        if name == "server/index.mjs":
            expected = nitro(left_text)
            actual = nitro(right_text)
            assets = len(expected[1])
            check(expected == actual, "entry or asset metadata outside mtime and key order")
        else:
            check(left_text == right_text, name)
    check(names == set(new), "lab files")
    return {
        "review": a, "rebuild": b, "identicalStandalone": len(left),
        "reviewLab": sha(first), "rebuildLab": sha(second), "members": len(old),
        "identicalLabMembers": len(old) - len(changed), "comparedGeneratedFiles": changed,
        "generatedNamePairs": len(mapping), "assetMetadataExcludingMtime": assets,
        "ssrHandlerNamesCompared": bool(assets),
    }


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("Pass the reviewed and rebuilt V3.1 ZIP files")
    print(json.dumps(compare(Path(sys.argv[1]), Path(sys.argv[2]))))
