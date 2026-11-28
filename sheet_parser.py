"""Zero-dependency Excel (.xlsx), CSV, and Photo ZIP parser using Python stdlib."""

import base64
import csv
import io
import os
import re
import xml.etree.ElementTree as ET
import zipfile


def _col_letters_to_index(ref: str) -> int:
    letters = "".join(ch for ch in ref if ch.isalpha()).upper()
    idx = 0
    for ch in letters:
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return max(0, idx - 1)


def parse_xlsx_bytes(data: bytes) -> list:
    """Parse first worksheet of an .xlsx file into a list of string rows."""
    with zipfile.ZipFile(io.BytesIO(data), "r") as zf:
        shared_strings = []
        if "xl/sharedStrings.xml" in zf.namelist():
            root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in root.iter():
                if si.tag.endswith("}si") or si.tag == "si":
                    parts = []
                    for t in si.iter():
                        if (t.tag.endswith("}t") or t.tag == "t") and t.text:
                            parts.append(t.text)
                    shared_strings.append("".join(parts))

        sheet_names = sorted(
            n for n in zf.namelist() if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", n)
        )
        if not sheet_names:
            return []

        sheet_root = ET.fromstring(zf.read(sheet_names[0]))
        rows = []
        for row_el in sheet_root.iter():
            if not (row_el.tag.endswith("}row") or row_el.tag == "row"):
                continue
            row_map = {}
            max_col = -1
            for cell in row_el:
                if not (cell.tag.endswith("}c") or cell.tag == "c"):
                    continue
                ref = cell.attrib.get("r", "")
                c_idx = _col_letters_to_index(ref) if ref else (max_col + 1)
                c_type = cell.attrib.get("t", "")
                val = ""
                if c_type == "inlineStr":
                    parts = [el.text for el in cell.iter() if (el.tag.endswith("}t") or el.tag == "t") and el.text]
                    val = "".join(parts)
                else:
                    v_el = next((el for el in cell if el.tag.endswith("}v") or el.tag == "v"), None)
                    if v_el is not None and v_el.text is not None:
                        raw = v_el.text
                        if c_type == "s":
                            try:
                                val = shared_strings[int(raw)]
                            except Exception:
                                val = raw
                        else:
                            val = raw
                row_map[c_idx] = str(val).strip()
                if c_idx > max_col:
                    max_col = c_idx
            if max_col >= 0:
                row = [row_map.get(i, "") for i in range(max_col + 1)]
                if any(cell != "" for cell in row):
                    rows.append(row)
        return rows


def parse_csv_bytes(data: bytes) -> list:
    for enc in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            text = data.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    else:
        text = data.decode("utf-8", errors="replace")
    reader = csv.reader(io.StringIO(text))
    return [[cell.strip() for cell in row] for row in reader if any(cell.strip() for cell in row)]


def extract_photos_from_zip(data: bytes) -> list:
    """Return list of {name, stem, data_url} for image files inside a ZIP."""
    out = []
    valid_exts = {".jpg", ".jpeg", ".png", ".webp"}
    with zipfile.ZipFile(io.BytesIO(data), "r") as zf:
        for info in sorted(zf.infolist(), key=lambda x: x.filename):
            if info.is_dir():
                continue
            base = os.path.basename(info.filename)
            if not base or base.startswith(".") or "__MACOSX" in info.filename:
                continue
            ext = os.path.splitext(base)[1].lower()
            if ext not in valid_exts:
                continue
            raw = zf.read(info.filename)
            mime = "image/png" if ext == ".png" else ("image/webp" if ext == ".webp" else "image/jpeg")
            b64 = base64.b64encode(raw).decode("ascii")
            out.append(
                {
                    "name": base,
                    "stem": os.path.splitext(base)[0],
                    "data_url": f"data:{mime};base64,{b64}",
                }
            )
    return out
