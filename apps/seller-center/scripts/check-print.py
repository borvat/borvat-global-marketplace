"""Verify Chromium print output using Poppler and an independent Code 39 reader.

Only accepts local sample files from the exercise. Requires Pillow and
zxing-cpp 2.3.0 outside the project. Does not read the label generator.
"""

from pathlib import Path
from subprocess import check_output, run
from tempfile import TemporaryDirectory
import sys

from PIL import Image
import zxingcpp


def verify(folder):
    expected = {
        "labels": ["BV-N-1001"],
        "group": ["BV-N-1002", "BV-N-1003"],
        "invoice": [],
    }
    for kind, ids in expected.items():
        doc = folder / (kind + ".pdf")
        text = check_output(["pdftotext", "-layout", str(doc), "-"]).decode()
        assert "Noord & Co" in text or "Noord Test B.V." in text
        assert not any(w in text for w in ["@", "Testteam", "Werkvoorraad", "Linde", "BV-L-"])
        if not ids:
            assert "TEST-INV-N-14" in text and "BV-N-1001" in text
            assert "Voorbeeld zonder fiscale waarde" in text
            print("One simulated invoice. No adjacent orders or navigation.")
            continue
        assert text.count("Invalid for shipping") == len(ids)
        seen = []
        with TemporaryDirectory(dir=folder) as temp:
            path = Path(temp)
            run(["pdftoppm", "-r", "180", "-gray", str(doc), str(path / "page")], check=True)
            pages = sorted(path.glob("*.pgm"))
            assert len(pages) == len(ids), (kind, len(pages))
            for page in pages:
                with Image.open(page) as img:
                    codes = zxingcpp.read_barcodes(img, formats=zxingcpp.BarcodeFormat.Code39)
                    values = sorted(code.text for code in codes)
                    assert len(values) == 2 and values[1] == "TEST-" + values[0], values
                    seen.append(values[0])
        assert sorted(seen) == ids, seen
        print(kind, len(seen), "pages with two matching Code 39 symbols each")


if __name__ == "__main__":
    verify(Path(sys.argv[1]).resolve(strict=True))
