"""Positive and negative controls for compare-builds.py, using in-memory examples."""

from io import BytesIO
import json
from pathlib import Path
import runpy
import tempfile
import unittest
import zipfile


CHECKS = runpy.run_path(str(Path(__file__).with_name("compare-builds.py")))


def bundle(prefix, entries):
    data = BytesIO()
    with zipfile.ZipFile(data, "w") as out:
        for name, value in entries.items():
            out.writestr(prefix + "/" + name, value)
    return data.getvalue()


def sample(paths, *, fresh=False, page=b"page", total=35, size=2048, method="handler",
           operator="", asset=b"visual", bad_digest=False, ssr="ssr-renderer.mjs"):
    version = "BBBB0001" if fresh else "AAAA9999"
    suffix = "Snd012" if fresh else "Fst890"
    moment = "2026-12-15T12:00:00.001Z" if fresh else "2026-12-15T11:00:00.001Z"
    meta = {name: {"size": size, "mtime": moment} for name in ("beta", "alpha")}
    name = f"server-{version}"
    tail = (f'var _lazy_{suffix} = defineLazyEventHandler(() => import("./_chunks/{ssr}"));\n'
            f'var route = {{\n{method}: _lazy_{suffix}\n}};\n{operator}')
    entry = "var public_assets_data_default = " + json.dumps(meta, sort_keys=fresh) + ";\n" + tail
    lab = bundle("BORVAT", {
        "server/index.mjs": entry.encode(),
        f"server/_ssr/{name}.mjs": f'export const price={total}'.encode(),
        "server/_ssr/ssr.mjs": f'import "./{name}.mjs"'.encode(),
        f"server/_tanstack-start-manifest_v-{version}.mjs": b"manifest",
        "public/default.jpg": asset,
    })
    members = {"BORVAT-Team-Lab.zip": lab, **{f"page-{n}": page for n in range(19)}}
    lines = [CHECKS["sha"](v) + "  " + k for k, v in members.items()]
    if bad_digest:
        lines[0] = lines[1]
    members["SHA256SUMS"] = "\n".join(lines).encode()
    file = Path(paths) / ("b.zip" if fresh else "a.zip")
    file.write_bytes(bundle("BORVAT-Review-V3.1", members))
    return file


class Comparison(unittest.TestCase):
    def test_only_generated_metadata_and_identifiers(self):
        with tempfile.TemporaryDirectory() as work:
            a = sample(work)
            self.assertEqual(CHECKS["compare"](a, a)["identicalLabMembers"], 5)
            b = sample(work, fresh=True)
            result = CHECKS["compare"](a, b)
            self.assertEqual(result["generatedNamePairs"], 2)
            self.assertEqual(result["assetMetadataExcludingMtime"], 2)
            self.assertTrue(result["ssrHandlerNamesCompared"])

    def test_changes_in_repacked_build_are_rejected(self):
        with tempfile.TemporaryDirectory() as work:
            a = sample(work)
            for option in ({"total": 36}, {"size": 2000}, {"method": "other"},
                           {"operator": "different()"}, {"asset": b"changed"}, {"page": b"other"},
                           {"bad_digest": True}, {"ssr": "another.mjs"}):
                with self.subTest(field=next(iter(option))), self.assertRaises(ValueError):
                    CHECKS["compare"](a, sample(work, fresh=True, **option))


if __name__ == "__main__":
    unittest.main()
