"""Check local fictitious examples with a pinned, offline UCP schema set."""
import argparse
import copy
import hashlib
import json
from collections import Counter
from importlib.metadata import version
from pathlib import Path
import subprocess

from jsonschema import Draft202012Validator, FormatChecker
from referencing import Registry, Resource
from referencing.jsonschema import DRAFT202012

ROOT = Path(__file__).resolve().parents[2]
MANIFEST = ROOT / "integrations/borvat-shopping/catalog/2026-08-25.json"
VERSION = "2026-08-25"
BASE = "https://ucp.dev/" + VERSION + "/"
BINDING = "services/shopping/mcp.openrpc.json"


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def check(folder):
    pins = json.loads(MANIFEST.read_bytes())
    require(pins["base"] == BASE, "Wrong registry")
    folder = folder.resolve(strict=True)
    # No resolver callback. Unpinned references cannot trigger network I/O.
    registry = Registry()
    methods = {}
    for key, digest in pins["sha256"].items():
        path = (folder / key).resolve(strict=True)
        require(path.is_relative_to(folder), "Invalid path")
        body = path.read_bytes()
        require(hashlib.sha256(body).hexdigest() == digest, "Changed schema " + key)
        doc = json.loads(body)
        if key == BINDING:
            methods = {r["name"]: r for r in doc["methods"]}
            meta = doc["components"]["schemas"]["meta"]
            registry = registry.with_resource(BASE + key, Resource(doc, DRAFT202012))
        else:
            require(doc.get("$id") == BASE + key, "Registry mismatch")
            registry = registry.with_resource(BASE + key, Resource.from_contents(doc))
    require(methods, "No binding")
    counts = Counter()

    def valid(spec, value, must_pass=True):
        validator = Draft202012Validator(spec, registry=registry, format_checker=FormatChecker())
        problem = next(validator.iter_errors(value), None)
        if must_pass and problem:
            raise ValueError(f"{problem.validator} at {problem.json_path}")
        require(must_pass or problem, "Invalid control unexpectedly passed")
        counts["validated" if must_pass else "rejected"] += 1

    output = subprocess.check_output(
        [
            "node", "--import", "../../scripts/foundation/no-external-network.mjs",
            "--import", "tsx", "scripts/catalog-check/examples.ts", "--print-catalog-examples",
        ],
        cwd=ROOT / "apps/marketplace",
    )
    views = json.loads(output)
    require(len(views) == 5, "Launch views incomplete")
    for view in views:
        controls = view["controls"]
        require(controls["reviewOnly"] and not controls["submissionEnabled"]
                and controls["exported"] == 0, "Review must stay local")
        for record in view["items"]:
            name = record["name"]
            require(name in ("search_catalog", "lookup_catalog", "get_product"), "Scope")
            method = methods[name]
            params = {p["name"]: p for p in method["params"]}
            require(set(record["args"]) == set(params) == {"meta", "catalog"}, "Argument names")
            valid(meta, record["args"]["meta"])
            valid(params["catalog"]["schema"], record["args"]["catalog"])
            response = record["response"]
            require(response["ucp"]["version"] == VERSION, "Version mismatch")
            schema = method["result"]["schema"]
            # The get_product result is a union inside the OpenRPC file.
            if schema.get("$ref", "").startswith("#"):
                schema = {"$ref": BASE + BINDING + schema["$ref"]}
            valid(schema, response)
            if response["ucp"].get("status") == "error":
                counts["not_found"] += 1
            else:
                if name == "get_product":
                    bad = copy.deepcopy(response)
                    bad["product"]["variants"][0]["price"]["amount"] = 0.1
                    valid(schema, bad, must_pass=False)
                if name == "lookup_catalog" and response["products"]:
                    bad = copy.deepcopy(response)
                    del bad["products"][0]["variants"][0]["inputs"]
                    valid(schema, bad, must_pass=False)
            counts[name] += 1
    require(counts == {"validated": 285, "rejected": 60, "not_found": 5,
                       "search_catalog": 25, "lookup_catalog": 15, "get_product": 55},
            "Unexpected sample coverage")
    print(json.dumps({
        "ucp": VERSION, "checked_documents": len(pins["sha256"]),
        "jsonschema": version("jsonschema"), "referencing": version("referencing"),
        "examples_sha256": hashlib.sha256(output).hexdigest(), **counts,
        "public_profile": False, "exports": 0,
    }))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="Local copy of pinned documents")
    check(parser.parse_args().folder)
