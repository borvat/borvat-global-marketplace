"""Assemble the explicit, offline buyer and merchant review set. No upload."""
from base64 import b64encode
from hashlib import sha256
from html import escape
import json
from pathlib import Path
from string import Template
from tempfile import TemporaryDirectory
from urllib.parse import urlencode
import zipfile


HERE = Path(__file__).resolve().parent
REVIEW = HERE / "review"
APP = HERE.parents[1] / "apps/marketplace"
DIST = APP / "dist"
PUBLIC = APP / "public"
NAME = "BORVAT-Review-V3.1"
PREVIEWS = ("Chat-Demo", "Kompas", "Conversations", "Merchants", "Receipts")
BUNDLES = ("BORVAT-Login.zip", "BORVAT-Kompas.mcpb", "BORVAT-Shopping.zip", "BORVAT-Team-Lab.zip")
ASSETS = {
    "latin": "fonts/borvat/manrope.woff2",
    "arabic": "fonts/borvat/noto-sans-arabic.woff2",
    "table": "demo/v6/p01-tafel.jpg",
    "sheet": "demo/signature/assortment.webp",
}


def read(root, name):
    path = root / name
    if path != path.resolve(strict=True) or not path.is_file() or not path.is_relative_to(root):
        raise ValueError(f"Expected a regular local file for {name}")
    return path.read_bytes()


def encode(data):
    return b64encode(data).decode("ascii")


def product(destination, language, number, offer):
    product_id = f"prd_{number:03}"
    query = urlencode({
        "country": destination, "lang": language, "sku": "sku-" + product_id,
        "offer": "demo-offer-" + offer, "price": "delivered",
    })
    return "BORVAT-Kompas.html#/product/" + product_id + "?" + query


def start_pages():
    css = Template(read(REVIEW, "start.css").decode()).substitute(
        {name: encode(read(PUBLIC, path)) for name, path in ASSETS.items()}
    )
    source = read(REVIEW, "start.html").decode()
    template = Template(source)
    style = source.split("<style>", 1)[1].split("</style>", 1)[0].replace("$css", css)
    strings = json.loads(read(REVIEW, "text.json"))
    if set(strings) != {"nl", "ar"} or strings["nl"].keys() != strings["ar"].keys():
        raise ValueError("Check guide translations")
    for lang in ("nl", "ar"):
        arabic = lang == "ar"
        suffix = "-AR" if arabic else ""
        content = dict(
            **strings[lang], lang=lang, dir="rtl" if arabic else "ltr", suffix=suffix,
            other="nl" if arabic else "ar", language="Nederlands" if arabic else "العربية",
            arrow="←" if arabic else "→", alternate="START.html" if arabic else "START-AR.html",
            offer_a=product("NL", lang, 15, "15"),
            offer_b=product("NL", lang, 15, "headphones-b"),
            bottle_nl=product("BE", "nl", 25, "25"),
            bottle_fr=product("BE", "fr", 25, "25"),
            table_de=product("DE", "de", 1, "alternative"),
            table_fr=product("FR", "fr", 1, "alternative"),
        )
        html = template.substitute(
            {key: escape(value) for key, value in content.items()},
            css=css, css_hash=encode(sha256(style.encode()).digest()),
        )
        yield "START" + suffix + ".html", html.encode()


def inventory():
    yield from start_pages()
    yield "START.txt", (
        "BORVAT Kompas 3.1 | interne proef | تجربة داخلية\n\n"
        "Pak alles uit. Begin met START.html. Gebruik alleen testgegevens.\n"
        "فكّ الضغط أولاً. افتح START-AR.html. استخدم البيانات التجريبية فقط.\n"
        "Extract everything. Open START.html or START-AR.html. Use test data only.\n"
        "Use an approved local browser with JavaScript for the demos. See SHA256SUMS.\n"
        "Read the supplied instructions before trying the optional software.\n"
        "The desktop test package is unsigned. No publishing or live connections.\n"
    ).encode()
    for name in ("manrope", "noto-sans-arabic"):
        license_name = name + ".LICENSE.txt"
        yield license_name, read(PUBLIC, "fonts/borvat/" + license_name)
    for name in PREVIEWS:
        for locale in ("", "-AR"):
            file = "BORVAT-" + name + locale + ".html"
            yield file, read(DIST, file)
    for name in ("BORVAT-Discovery-AR.html", *BUNDLES):
        yield name, read(DIST, name)


def pack():
    hashes = {}
    with TemporaryDirectory(prefix="shopping-review-", dir=DIST) as stage:
        path = Path(stage) / (NAME + ".zip")
        with zipfile.ZipFile(path, "x") as archive:
            def write(name, body):
                if not body or Path(name).name != name or name in hashes:
                    raise ValueError("Check the fixed review inventory")
                entry = zipfile.ZipInfo(NAME + "/" + name, (2026, 12, 15, 0, 0, 0))
                entry.external_attr = 0o100644 << 16
                entry.create_system = 3
                method = zipfile.ZIP_STORED if name in BUNDLES else zipfile.ZIP_DEFLATED
                archive.writestr(entry, body, compress_type=method)
                hashes[name] = sha256(body).hexdigest()

            for file, data in inventory():
                write(file, data)
            write("SHA256SUMS", "".join(f"{h}  {n}\n" for n, h in hashes.items()).encode())

        with zipfile.ZipFile(path) as check:
            if check.namelist() != [NAME + "/" + n for n in hashes] or check.testzip():
                raise ValueError("Check the review archive")
            for name, expected in hashes.items():
                if sha256(check.read(NAME + "/" + name)).hexdigest() != expected:
                    raise ValueError("Content mismatch in " + name)
        checksum = sha256(path.read_bytes()).hexdigest()
        target = path.replace(DIST / path.name)
        print(json.dumps({"name": target.name, "entries": len(hashes), "bytes": target.stat().st_size,
                          "sha256": checksum, "contents": hashes}))


if __name__ == "__main__":
    pack()
