"""Renders page 1 of each synced certificate PDF (web/public/content/certificates/<no>.pdf) for the 3D desk:

- web/public/desk/certs/<no>.webp: small picture in the frame on the wall (long side 640 px)
- web/public/desk/certs/<no>-large.webp: the picture in the certificate's window, loaded when it opens (1600 px)
- web/src/lib/desk/certDetails.json: issuer, date, number of hours and course list, as printed on the certificate. What a
  certificate does not say is left out.

Run after `npm run sync` when the Certifications repo changes:  python web/scripts/render-cert-thumbs.py
Needs PyMuPDF and Pillow (local only; the outputs are committed, the build does not run this).
"""
import datetime
import io
import json
import pathlib
import re
import sys

import pymupdf
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "public" / "content" / "certificates"
OUT = ROOT / "public" / "desk" / "certs"
DETAILS = ROOT / "src" / "lib" / "desk" / "certDetails.json"
SIZES = (("", 640, 80), ("-large", 1600, 84))


def details(page) -> dict:
    """What the certificate itself says. Its two designs are Coursera's and DataCamp's."""
    blocks = [" ".join(b[4].replace("\ufb01", "fi").replace("\ufb03", "ffi").replace("\ufb00", "ff").split()) for b in page.get_text("blocks")]
    text = " ".join(blocks)
    out: dict = {}
    if "coursera.org" in text:
        org = next((o for o in ("Google", "IBM", "Microsoft") if any(o in b for b in blocks if "Professional Certificate" in b)), None)
        out["issuer"] = f"{org} (Coursera)" if org else "Coursera"
    elif "DataCamp" in text:
        out["issuer"] = "DataCamp"
    if m := re.search(r"\b([A-Za-z]{3})[a-z]* (\d{1,2}), (\d{4})\b", text):
        out["date"] = datetime.datetime.strptime(f"{m[1].title()} {m[2]} {m[3]}", "%b %d %Y").date().isoformat()
    if m := re.search(r"\b(\d+) (?:HOURS|HR)\b", text):
        out["hours"] = int(m[1])
    if m := re.search(r"\bDAA\d+\b", text):
        out["id"] = m[0]
    count = next((int(m[1]) for b in blocks if (m := re.fullmatch(r"(\d+) Courses", b))), 0)
    if count:
        # The course names stand in one column under that line, one text block each.
        raw = page.get_text("blocks")
        head = next(b for b in raw if b[4].strip() == f"{count} Courses")
        column = [" ".join(b[4].split()) for b in raw if abs((b[0] + b[2]) / 2 - (head[0] + head[2]) / 2) < 25 and b[1] > head[1]]
        names = [n for n in column if not re.search(r"Courses$|Director|Officer|O\ufb03cer|verify|Vo Duy|\d{4}$", n)]
        if len(names) != count:
            raise SystemExit(f"expected {count} courses, found {len(names)}: {names}")
        out["courses"] = names
    return out


def main() -> int:
    pdfs = sorted(SRC.glob("*.pdf"), key=lambda p: int(p.stem))
    if not pdfs:
        print(f"no certificate PDFs in {SRC}; run npm run sync first", file=sys.stderr)
        return 1
    OUT.mkdir(parents=True, exist_ok=True)
    facts = {}
    for pdf in pdfs:
        page = pymupdf.open(pdf)[0]
        facts[pdf.stem] = details(page)
        for tail, long_side, quality in SIZES:
            zoom = long_side / max(page.rect.width, page.rect.height)
            pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
            img = Image.open(io.BytesIO(pix.tobytes("png"))).convert("RGB")
            target = OUT / f"{pdf.stem}{tail}.webp"
            img.save(target, "WEBP", quality=quality, method=6)
            print(f"{pdf.name} -> {target.relative_to(ROOT)} {img.size[0]}x{img.size[1]} {target.stat().st_size // 1024} KB")
    DETAILS.write_text(json.dumps(facts, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
