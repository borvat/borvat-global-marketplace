# UCP Catalog format check

This directory contains a digest manifest for [UCP 2026-08-25](https://ucp.dev/2026-08-25/). The check is an offline engineering exercise. No user agent, store profile, Merchant Center registration, feed, search ranking, checkout, payment or online endpoint is created. The extension and website do not expose these experimental methods.

## Scope

- [Shopping MCP binding](https://ucp.dev/2026-08-25/services/shopping/mcp.openrpc.json) for `search_catalog`, `lookup_catalog` and `get_product`, including the last method's error union. Separate validation of agent metadata, catalogue arguments and results against the binding and referenced schemas.
- Fixed fictitious agent URL, exact locale and EUR currency. One destination per call. Price filters use integer cents for the displayed item price. BORVAT additionally communicates shipping and the delivered total. This distinction matters for comparisons.
- Reviewed offers only. The unmodified pilot catalogue qualifies zero offers. Positive controls are isolated fabricated examples on reserved domains. They must never be treated as merchant evidence.
- The adapter intentionally implements a small subset. It does not retrieve agent profiles, negotiate capabilities with another service, or establish platform eligibility. Valid examples do not certify a complete UCP implementation.

## Repeat locally

With the repository's isolated Node environment and marketplace dependencies, run `npm run commerce:test:catalog-format`. This does not need the remote schemas.

For the additional binding check use Python 3.11+ with `jsonschema[format]` 4.26.0 and `referencing` 0.37.0. Supply a directory containing the exact bytes listed in `2026-08-25.json` under their original relative names, including `schemas/` and `services/`. Each URL is the listed base followed by its relative name. If no approved mirror exists, the following optional one-time step from the repository root downloads **only public specification documents** to a new private directory. It does not send anything from the store.

```sh
schemas=$(mktemp -d)
python3 - "$schemas" <<'PY'
import hashlib, json, pathlib, re, subprocess, sys
out = pathlib.Path(sys.argv[1]).resolve(strict=True)
pins = json.loads(pathlib.Path("integrations/borvat-shopping/catalog/2026-08-25.json").read_bytes())
base = "https://ucp.dev/2026-08-25/"
if pins["base"] != base or any(out.iterdir()):
    raise SystemExit("Check the origin and use an empty folder")
for name, digest in pins["sha256"].items():
    if not re.fullmatch(r"(?:schemas|services)/[A-Za-z0-9_./-]+\.json", name) or ".." in name:
        raise SystemExit("Invalid name")
    data = subprocess.check_output(["curl", "-qfsS", "--max-time", "25", "--proto", "=https", base + name])
    if hashlib.sha256(data).hexdigest() != digest:
        raise SystemExit("Review changed document " + name)
    path = out / name
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("xb") as file:
        file.write(data)
PY
npm run commerce:check:catalog-format -- "$schemas"
```

The verifier rechecks the digest of every input, registers only local schema resources and fails on missing references. It rejects modified records with fractional cents or missing variant inputs. A change to the specification requires review before replacing any pin.
