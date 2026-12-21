"""Create and boot-test the loopback storefront for internal, offline review."""
from hashlib import sha256
from pathlib import Path
import argparse
import os
import subprocess
import tempfile
import zipfile


HERE = Path(__file__).resolve().parent
APP = HERE.parents[1] / "apps/marketplace"
OUTPUT = APP / ".output"
ROOT = HERE.parents[1]
HELP = """BORVAT · Europese testwinkel · Testshop · Boutique de test

NL · Pak de volledige map uit. Start vanuit de map BORVAT met Node.js 24.
Open de link voor je land. Gebruik de testgegevens bij het afrekenen.
De testwinkel bewaart je winkelmandje in deze browser. Stop met Ctrl+C.

DE · Entpacke die Datei. Starte im Ordner BORVAT mit Node.js 24.
Öffne den Link für Deutschland. Verwende an der Kasse die Testdaten.
Der Warenkorb bleibt in diesem Browser. Beende die Sitzung mit Strg+C.

FR · Décompressez le fichier. Utilisez Node.js 24 depuis le dossier BORVAT.
Ouvrez le lien de votre pays. Utilisez les données de test à la caisse.
Le panier est enregistré dans ce navigateur. Arrêtez avec Ctrl+C.

Extract the folder first. Run with Node.js 24. No package install is needed.
Windows: Start-Windows.cmd
macOS / Linux / Windows terminal: node start.mjs
Open http://127.0.0.1:4173/ in your browser and keep the terminal open.
Ctrl+C stops the local server. No network service or account is required.

Nederland       http://127.0.0.1:4173/
Deutschland     http://127.0.0.1:4173/?country=DE
België          http://127.0.0.1:4173/?country=BE
Belgique        http://127.0.0.1:4173/?country=BE&lang=fr
France          http://127.0.0.1:4173/?country=FR
Seller / admin  http://127.0.0.1:4173/workbench

Only use the example form details. Data is stored in this browser.
These roles are demonstrations. No purchases, payments, shipments or external writes.
Use the workbench to reset the test store. A private window starts a separate session.
This archive is for private review only. Do not host it publicly.

فكّ الضغط أولاً. تحتاج إلى Node.js 24 فقط.
على ويندوز شغّل Start-Windows.cmd أو نفّذ الأمر التالي من داخل المجلد على أي نظام.
node start.mjs
افتح أول رابط بالأعلى واترك النافذة شغالة خلال التجربة. لإيقافها اضغط Ctrl+C.
جرّب البحث عن gsm أو koptelefoon ثم أضف منتجاً للسلة.
عند إتمام الطلب استخدم زر تعبئة البيانات التجريبية. لا تدخل معلومات حقيقية.
تعمل التجربة على جهازك وتحتفظ بالبيانات في المتصفح. جميع الطلبات والأدوار تجريبية.
"""


def notices():
    # Keep notices for the entire installed dependency set, including build tools.
    root = APP / "node_modules"
    result = ["BORVAT review build. Installed dependency notices including build tools.\n"]
    for path in sorted(root.rglob("*")):
        name = path.name.lower().split(".")[0]
        if name not in ("license", "licence", "notice", "copyright"):
            continue
        if not path.is_file() or path.is_symlink() or not (path.parent / "package.json").is_file():
            continue
        result.extend([str(path.relative_to(root)), path.read_text(encoding="utf-8", errors="replace")])
    return "\n\n".join(result)


def add_lab(archive):
    """Package a disposable order server, with separate simulation fixtures and no native bindings."""
    cli = APP / "node_modules/tsx/dist/cli.mjs"
    catalog = subprocess.check_output(
        ["node", "--import", "./scripts/foundation/no-external-network.mjs", str(cli),
         "scripts/commerce-integration/lab/catalog.ts"], cwd=ROOT, timeout=30,
        env={k: os.environ[k] for k in ("PATH","HOME","TMPDIR","TEMP","SYSTEMROOT") if k in os.environ})
    archive.writestr("BORVAT/catalog.json", catalog)
    archive.writestr("BORVAT/start.mjs", 'import "./scripts/commerce-integration/lab/start.mjs";\n')
    archive.write(HERE / "lab/START.txt", "BORVAT/START.txt")
    archive.writestr("BORVAT/start-merchants.mjs", 'process.argv.push("--merchants");\nawait import("./start.mjs");\n')
    archive.write(HERE / "lab/MERCHANTS.txt", "BORVAT/MERCHANTS.txt")
    lab = ["scripts/commerce-integration/lab/" + name for name in
           ("setup.mjs", "carrier.mjs", "merchants.mjs", "merchant-stock.mjs", "billing.mjs", "stock-cards.mjs", "warehouse.mjs", "bank.mjs", "interrupted.mjs", "partial.mjs", "day-books.mjs", "day-journal.mjs", "lab-sale.mjs", "test-balances.mjs", "shortfall.mjs", "expired.mjs", "year-check.mjs", "day-seed.mjs", "day-review.mjs", "start.mjs")]
    lab += ["scripts/foundation/no-external-network.mjs",
            "packages/integration-contracts/command-journal.mjs"]
    lab += ["packages/markets/" + name + ".mjs" for name in
            ("index", "settlement", "statement-pages", "invoice-tiers", "invoice-usage", "delivery", "delivery-rates", "delivery-calendar", "demo-product", "reviews", "support", "private-contact", "gtin", "test-credit")]
    # Include the pure proof validator imported by test-invoicing. The HTTP
    # receiver and the two-site installer stay outside this offline archive.
    lab += ["packages/commerce-server/" + name + ".mjs" for name in
            ("store", "order-inventory", "http", "catalog", "command-review", "lookup-only", "catalog-match", "price-sheets", "delivery-review", "seller-applications", "seller-statement", "seller-report", "seller-settlement", "statement-inputs", "statement-pages", "test-invoicing", "test-native-documents", "invoice-pages", "test-return-scans", "annual-goods", "commerce-errors", "order-feed", "product-reviews", "support",
             "buyer-contact", "merchant-support", "questions", "payment-provider", "expired-payment", "provider-events", "payment-review", "product-safety", "refunds", "return-series", "test-shipments", "test-carrier", "test-carrier-transport", "test-return-carrier", "carrier-evidence", "dispatch", "withdrawal", "withdrawal-mail", "reconciliation")]
    for item in lab:
        archive.write(ROOT / item, "BORVAT/" + item)


def package(lab=False):
    target = APP / "dist" / ("BORVAT-Team-Lab.zip" if lab else "BORVAT-Local-Shop.zip")
    if not (OUTPUT / "server/index.mjs").exists():
        raise SystemExit("Build the requested storefront profile first")
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="BORVAT review ", dir=target.parent) as tmp:
        folder = Path(tmp)
        packed = folder / target.name
        with zipfile.ZipFile(packed, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=8) as archive:
            for part in ["server", "public"]:
                for path in sorted((OUTPUT / part).rglob("*")):
                    if path.is_symlink() or path.name.startswith(".") or path.suffix in (".map", ".log", ".db", ".sqlite"):
                        raise SystemExit("Unexpected file in test build: " + path.name)
                    if path.is_file():
                        body = path.read_bytes()
                        if path.name.startswith("_tanstack-start-manifest_"):
                            # Drop build-machine prefixes from server-only route metadata.
                            body = body.replace((APP.as_posix()+"/").encode(), b"")
                        archive.writestr("BORVAT/" + path.relative_to(OUTPUT).as_posix(), body)
            if lab:
                add_lab(archive)
            else:
                archive.write(HERE / "start-local.mjs", "BORVAT/start.mjs")
                archive.writestr("BORVAT/Start-Windows.cmd", '@echo off\r\ncd /d "%~dp0"\r\nnode start.mjs\r\npause\r\n')
                archive.writestr("BORVAT/START.txt", HELP)
            archive.write(HERE.parent / "foundation/no-external-network.mjs", "BORVAT/no-external-network.mjs")
            archive.writestr("BORVAT/NOTICES.txt", notices())
        with zipfile.ZipFile(packed) as check:
            if lab and any(Path(name).name in {
                "native-receiver.mjs", "native-merchant.mjs", "native-installer.py"
            } for name in check.namelist()):
                raise RuntimeError("The offline lab cannot include native connections")
            if check.testzip() is not None:
                raise RuntimeError("Archive verification failed")
            check.extractall(folder)
        for entry in (["start.mjs", "start-merchants.mjs"] if lab else ["start.mjs"]):
            subprocess.run(["node", "--import", "./no-external-network.mjs", entry, "--verify"],
                           cwd=folder / "BORVAT", timeout=60 if entry == "start-merchants.mjs" else 40, check=True,
                           env={k: os.environ[k] for k in ("PATH","HOME","TMPDIR","TEMP","SYSTEMROOT") if k in os.environ})
        packed.replace(target)
        print(target.name, target.stat().st_size, sha256(target.read_bytes()).hexdigest())


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--lab", action="store_true")
    package(args.parse_args().lab)
