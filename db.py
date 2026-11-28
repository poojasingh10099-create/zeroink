"""SQLite database layer for ID Card Studio."""

import base64
import csv
import io
import json
import os
import secrets
import sqlite3
import struct
import zlib
from datetime import datetime
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = Path(os.environ.get("ZEROINK_DATA_DIR") or os.environ.get("DATA_DIR") or (BASE_DIR / "data"))
DB_PATH = DATA_DIR / "idstudio.db"


def get_conn() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS projects (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT 'school',
                org_name TEXT NOT NULL DEFAULT '',
                org_subtitle TEXT NOT NULL DEFAULT '',
                org_phone TEXT NOT NULL DEFAULT '',
                org_address TEXT NOT NULL DEFAULT '',
                orientation TEXT NOT NULL DEFAULT 'portrait',
                template_style TEXT NOT NULL DEFAULT 'modern_header',
                accent_color TEXT NOT NULL DEFAULT '#1d4ed8',
                secondary_color TEXT NOT NULL DEFAULT '#0f172a',
                fields_json TEXT NOT NULL DEFAULT '[]',
                back_fields_json TEXT NOT NULL DEFAULT '[]',
                back_terms TEXT NOT NULL DEFAULT '',
                show_qr INTEGER NOT NULL DEFAULT 1,
                logo_data TEXT NOT NULL DEFAULT '',
                sign_data TEXT NOT NULL DEFAULT '',
                photo_shape TEXT NOT NULL DEFAULT 'rounded',
                bg_pattern TEXT NOT NULL DEFAULT 'none',
                show_lanyard_hole INTEGER NOT NULL DEFAULT 0,
                font_family TEXT NOT NULL DEFAULT 'sans',
                font_scale REAL NOT NULL DEFAULT 1.0,
                card_bg_color TEXT NOT NULL DEFAULT '#ffffff',
                text_color TEXT NOT NULL DEFAULT '#0f172a',
                badge_text TEXT NOT NULL DEFAULT '',
                use_custom_bg INTEGER NOT NULL DEFAULT 0,
                custom_front_bg TEXT NOT NULL DEFAULT '',
                custom_back_bg TEXT NOT NULL DEFAULT '',
                custom_layout_json TEXT NOT NULL DEFAULT '{}',
                share_token TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS custom_templates (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT 'school',
                orientation TEXT NOT NULL DEFAULT 'portrait',
                front_bg TEXT NOT NULL DEFAULT '',
                back_bg TEXT NOT NULL DEFAULT '',
                layout_json TEXT NOT NULL DEFAULT '{}',
                photo_shape TEXT NOT NULL DEFAULT 'rounded',
                font_family TEXT NOT NULL DEFAULT 'sans',
                text_color TEXT NOT NULL DEFAULT '#0f172a',
                accent_color TEXT NOT NULL DEFAULT '#1d4ed8',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS cards (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL,
                card_code TEXT NOT NULL DEFAULT '',
                full_name TEXT NOT NULL DEFAULT '',
                fields_json TEXT NOT NULL DEFAULT '{}',
                photo_data TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'approved',
                source TEXT NOT NULL DEFAULT 'vendor',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_cards_project ON cards(project_id);

            CREATE TABLE IF NOT EXISTS account_profile (
                id TEXT PRIMARY KEY,
                display_name TEXT NOT NULL DEFAULT 'ZeroInk Studio',
                business_name TEXT NOT NULL DEFAULT 'Smart ID & Print Studio',
                email TEXT NOT NULL DEFAULT '',
                phone TEXT NOT NULL DEFAULT '',
                avatar_data TEXT NOT NULL DEFAULT '',
                provider TEXT NOT NULL DEFAULT 'local',
                signed_in INTEGER NOT NULL DEFAULT 1,
                language TEXT NOT NULL DEFAULT 'en',
                prefs_json TEXT NOT NULL DEFAULT '{}',
                updated_at TEXT NOT NULL
            );
            """
        )
        # Safe migrations for existing databases
        cols = {r["name"] for r in conn.execute("PRAGMA table_info(projects)").fetchall()}
        if "photo_shape" not in cols:
            conn.execute("ALTER TABLE projects ADD COLUMN photo_shape TEXT NOT NULL DEFAULT 'rounded'")
        if "bg_pattern" not in cols:
            conn.execute("ALTER TABLE projects ADD COLUMN bg_pattern TEXT NOT NULL DEFAULT 'none'")
        if "show_lanyard_hole" not in cols:
            conn.execute("ALTER TABLE projects ADD COLUMN show_lanyard_hole INTEGER NOT NULL DEFAULT 0")
        if "font_family" not in cols:
            conn.execute("ALTER TABLE projects ADD COLUMN font_family TEXT NOT NULL DEFAULT 'sans'")
        if "font_scale" not in cols:
            conn.execute("ALTER TABLE projects ADD COLUMN font_scale REAL NOT NULL DEFAULT 1.0")
        if "card_bg_color" not in cols:
            conn.execute("ALTER TABLE projects ADD COLUMN card_bg_color TEXT NOT NULL DEFAULT '#ffffff'")
        if "text_color" not in cols:
            conn.execute("ALTER TABLE projects ADD COLUMN text_color TEXT NOT NULL DEFAULT '#0f172a'")
        if "badge_text" not in cols:
            conn.execute("ALTER TABLE projects ADD COLUMN badge_text TEXT NOT NULL DEFAULT ''")
        if "use_custom_bg" not in cols:
            conn.execute("ALTER TABLE projects ADD COLUMN use_custom_bg INTEGER NOT NULL DEFAULT 0")
        if "custom_front_bg" not in cols:
            conn.execute("ALTER TABLE projects ADD COLUMN custom_front_bg TEXT NOT NULL DEFAULT ''")
        if "custom_back_bg" not in cols:
            conn.execute("ALTER TABLE projects ADD COLUMN custom_back_bg TEXT NOT NULL DEFAULT ''")
        if "custom_layout_json" not in cols:
            conn.execute("ALTER TABLE projects ADD COLUMN custom_layout_json TEXT NOT NULL DEFAULT '{}'")
        conn.commit()
        count = conn.execute("SELECT COUNT(*) FROM projects").fetchone()[0]
        if count == 0:
            _seed_demo_data(conn)


def _make_avatar_png(bg_rgb, fg_rgb) -> str:
    """Generate a tiny crisp silhouette PNG data URL using pure stdlib."""
    w, h = 160, 200
    rows = []
    cx, head_cy, head_r = w // 2, 68, 30
    body_cy, body_rx, body_ry = 178, 56, 62
    for y in range(h):
        row = bytearray([0])
        for x in range(w):
            in_head = (x - cx) ** 2 + (y - head_cy) ** 2 <= head_r ** 2
            in_body = ((x - cx) / body_rx) ** 2 + ((y - body_cy) / body_ry) ** 2 <= 1.0 and y >= 106
            r, g, b = fg_rgb if (in_head or in_body) else bg_rgb
            row.extend((r, g, b))
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b"")
    return "data:image/png;base64," + base64.b64encode(png).decode("ascii")


def _make_logo_png(rgb) -> str:
    """Generate a crisp geometric emblem PNG data URL."""
    w, h = 120, 120
    rows = []
    cx, cy = 60, 60
    for y in range(h):
        row = bytearray([0])
        for x in range(w):
            dx, dy = abs(x - cx), abs(y - cy)
            dist = (dx * dx + dy * dy) ** 0.5
            if 44 <= dist <= 54 or (dx + dy <= 28 and (dx + dy) >= 16) or (dx <= 6 and dy <= 34):
                r, g, b = rgb
            else:
                r, g, b = (255, 255, 255)
            row.extend((r, g, b))
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b"")
    return "data:image/png;base64," + base64.b64encode(png).decode("ascii")


def default_fields_for_category(category: str):
    presets = {
        "school": {
            "front": [
                {"key": "class_sec", "label": "Class / Sec", "required": True},
                {"key": "roll_no", "label": "Roll No", "required": True},
                {"key": "father_name", "label": "Father Name", "required": True},
                {"key": "dob", "label": "D.O.B", "required": False},
                {"key": "blood_group", "label": "Blood Group", "required": False},
                {"key": "mobile", "label": "Mobile", "required": True},
            ],
            "back": [
                {"key": "address", "label": "Address"},
                {"key": "bus_route", "label": "Bus Route"},
                {"key": "emergency_no", "label": "Emergency No"},
            ],
            "terms": "If found, please return this card to the School Office immediately. Non-transferable.",
            "accent": "#1d4ed8",
            "secondary": "#0f172a",
            "orientation": "portrait",
            "style": "modern_header",
        },
        "college": {
            "front": [
                {"key": "course", "label": "Course / Branch", "required": True},
                {"key": "year_sem", "label": "Year / Sem", "required": True},
                {"key": "enroll_no", "label": "Enrollment No", "required": True},
                {"key": "validity", "label": "Valid Upto", "required": True},
                {"key": "blood_group", "label": "Blood Group", "required": False},
                {"key": "mobile", "label": "Mobile", "required": True},
            ],
            "back": [
                {"key": "father_name", "label": "Guardian Name"},
                {"key": "address", "label": "Permanent Address"},
                {"key": "emergency_no", "label": "Emergency Contact"},
            ],
            "terms": "Carry this ID inside campus at all times. Loss must be reported to Registrar Office.",
            "accent": "#7c3aed",
            "secondary": "#1e1b4b",
            "orientation": "portrait",
            "style": "classic_crest",
        },
        "company": {
            "front": [
                {"key": "designation", "label": "Designation", "required": True},
                {"key": "department", "label": "Department", "required": True},
                {"key": "emp_id", "label": "Employee ID", "required": True},
                {"key": "blood_group", "label": "Blood Group", "required": False},
                {"key": "joining_date", "label": "DOJ", "required": False},
                {"key": "mobile", "label": "Phone", "required": True},
            ],
            "back": [
                {"key": "emergency_no", "label": "Emergency No"},
                {"key": "address", "label": "Office / Site"},
                {"key": "aadhar_last4", "label": "Ref ID"},
            ],
            "terms": "Property of organization. Must be worn during work hours and returned upon exit.",
            "accent": "#0f766e",
            "secondary": "#134e4a",
            "orientation": "landscape",
            "style": "corporate_stripe",
        },
        "event": {
            "front": [
                {"key": "role", "label": "Role / Pass Type", "required": True},
                {"key": "org", "label": "Organization", "required": False},
                {"key": "zone", "label": "Access Zone", "required": True},
                {"key": "mobile", "label": "Mobile", "required": False},
            ],
            "back": [
                {"key": "validity", "label": "Event Dates"},
                {"key": "emergency_no", "label": "Helpdesk"},
            ],
            "terms": "Valid only for authorized event dates and designated access zones.",
            "accent": "#dc2626",
            "secondary": "#450a0a",
            "orientation": "portrait",
            "style": "minimal_clean",
        },
    }
    return presets.get(category, presets["school"])


def _seed_demo_data(conn: sqlite3.Connection) -> None:
    now = datetime.utcnow().isoformat() + "Z"
    school_id = "proj_demo_school"
    comp_id = "proj_demo_company"

    school_preset = default_fields_for_category("school")
    comp_preset = default_fields_for_category("company")

    conn.execute(
        """
        INSERT INTO projects (
            id, name, category, org_name, org_subtitle, org_phone, org_address,
            orientation, template_style, accent_color, secondary_color,
            fields_json, back_fields_json, back_terms, show_qr,
            logo_data, sign_data, share_token, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            school_id,
            "Sunrise Public School 2026-27",
            "school",
            "SUNRISE PUBLIC SCHOOL",
            "Affiliated to CBSE • Session 2026-27",
            "+91 98765 43210",
            "Sector 14, Main Road, Jaipur",
            "portrait",
            "modern_header",
            school_preset["accent"],
            school_preset["secondary"],
            json.dumps(school_preset["front"]),
            json.dumps(school_preset["back"]),
            school_preset["terms"],
            1,
            _make_logo_png((29, 78, 216)),
            "",
            "sunrise-2026",
            now,
            now,
        ),
    )

    conn.execute(
        """
        INSERT INTO projects (
            id, name, category, org_name, org_subtitle, org_phone, org_address,
            orientation, template_style, accent_color, secondary_color,
            fields_json, back_fields_json, back_terms, show_qr,
            logo_data, sign_data, share_token, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            comp_id,
            "Apex Tech Solutions Staff",
            "company",
            "APEX TECH SOLUTIONS",
            "Corporate Employee Identity Card",
            "+91 98111 22334",
            "Plot 42, Industrial Area Phase II",
            "landscape",
            "corporate_stripe",
            comp_preset["accent"],
            comp_preset["secondary"],
            json.dumps(comp_preset["front"]),
            json.dumps(comp_preset["back"]),
            comp_preset["terms"],
            1,
            _make_logo_png((15, 118, 110)),
            "",
            "apextech-staff",
            now,
            now,
        ),
    )

    sample_students = [
        ("SPS-101", "Aarav Sharma", {"class_sec": "8 - A", "roll_no": "01", "father_name": "Rajesh Sharma", "dob": "14/05/2013", "blood_group": "B+", "mobile": "9876501101", "address": "12 Shastri Nagar", "bus_route": "Route 03", "emergency_no": "9876501101"}, "approved", (219, 234, 254), (30, 64, 175)),
        ("SPS-102", "Ananya Verma", {"class_sec": "8 - A", "roll_no": "02", "father_name": "Suresh Verma", "dob": "22/08/2013", "blood_group": "O+", "mobile": "9876501102", "address": "45 Vaishali Nagar", "bus_route": "Route 01", "emergency_no": "9876501102"}, "approved", (252, 231, 243), (157, 23, 77)),
        ("SPS-103", "Rohan Gupta", {"class_sec": "8 - B", "roll_no": "03", "father_name": "Mahesh Gupta", "dob": "03/11/2013", "blood_group": "A+", "mobile": "9876501103", "address": "89 Mansarovar", "bus_route": "Route 02", "emergency_no": "9876501103"}, "approved", (220, 252, 231), (22, 101, 52)),
        ("SPS-104", "Priya Singh", {"class_sec": "9 - A", "roll_no": "04", "father_name": "Vikram Singh", "dob": "19/01/2012", "blood_group": "AB+", "mobile": "9876501104", "address": "22 Malviya Nagar", "bus_route": "Self", "emergency_no": "9876501104"}, "pending", (254, 243, 199), (180, 83, 9)),
    ]

    for idx, (code, name, flds, status, bg, fg) in enumerate(sample_students, start=1):
        conn.execute(
            """
            INSERT INTO cards (id, project_id, card_code, full_name, fields_json, photo_data, status, source, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                f"card_demo_s{idx}",
                school_id,
                code,
                name,
                json.dumps(flds),
                _make_avatar_png(bg, fg),
                status,
                "vendor" if status == "approved" else "public_link",
                now,
                now,
            ),
        )

    sample_staff = [
        ("EMP-041", "Deepak Kumar", {"designation": "Senior Technician", "department": "Production", "emp_id": "EMP-041", "blood_group": "O+", "joining_date": "10/02/2023", "mobile": "9829011223", "emergency_no": "9829011200", "address": "Unit 2, Jaipur"}, "approved", (204, 251, 241), (17, 94, 89)),
        ("EMP-042", "Neha Joshi", {"designation": "HR Coordinator", "department": "Human Resources", "emp_id": "EMP-042", "blood_group": "A+", "joining_date": "05/07/2024", "mobile": "9829011224", "emergency_no": "9829011201", "address": "HQ, Jaipur"}, "approved", (224, 231, 255), (55, 48, 163)),
    ]

    for idx, (code, name, flds, status, bg, fg) in enumerate(sample_staff, start=1):
        conn.execute(
            """
            INSERT INTO cards (id, project_id, card_code, full_name, fields_json, photo_data, status, source, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                f"card_demo_c{idx}",
                comp_id,
                code,
                name,
                json.dumps(flds),
                _make_avatar_png(bg, fg),
                status,
                "vendor",
                now,
                now,
            ),
        )
    conn.commit()


def _row_to_project(row: sqlite3.Row, include_stats: bool = True) -> dict:
    d = dict(row)
    d["fields"] = json.loads(d.pop("fields_json") or "[]")
    d["back_fields"] = json.loads(d.pop("back_fields_json") or "[]")
    d["show_qr"] = bool(d["show_qr"])
    d["show_lanyard_hole"] = bool(d.get("show_lanyard_hole", 0))
    d.setdefault("photo_shape", "rounded")
    d.setdefault("bg_pattern", "none")
    d.setdefault("font_family", "sans")
    d.setdefault("font_scale", 1.0)
    d.setdefault("card_bg_color", "#ffffff")
    d.setdefault("text_color", "#0f172a")
    d.setdefault("badge_text", "")
    d["use_custom_bg"] = bool(d.get("use_custom_bg", 0))
    d.setdefault("custom_front_bg", "")
    d.setdefault("custom_back_bg", "")
    d["custom_layout"] = json.loads(d.pop("custom_layout_json", "{}") or "{}")
    if include_stats and "total_cards" not in d:
        d["total_cards"] = 0
    return d


def _row_to_card(row: sqlite3.Row) -> dict:
    d = dict(row)
    d["fields"] = json.loads(d.pop("fields_json") or "{}")
    return d


def list_projects() -> list:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT p.*,
                COUNT(c.id) AS total_cards,
                SUM(CASE WHEN c.status = 'pending' THEN 1 ELSE 0 END) AS pending_cards,
                SUM(CASE WHEN c.status = 'approved' THEN 1 ELSE 0 END) AS approved_cards,
                SUM(CASE WHEN c.status = 'printed' THEN 1 ELSE 0 END) AS printed_cards
            FROM projects p
            LEFT JOIN cards c ON c.project_id = p.id
            GROUP BY p.id
            ORDER BY p.updated_at DESC
            """
        ).fetchall()
        return [_row_to_project(r, include_stats=True) for r in rows]


def get_project(project_id: str):
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
        return _row_to_project(row, include_stats=False) if row else None


def get_project_by_token(token: str):
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM projects WHERE share_token = ?", (token,)).fetchone()
        return _row_to_project(row, include_stats=False) if row else None


def create_project(payload: dict) -> dict:
    now = datetime.utcnow().isoformat() + "Z"
    pid = "proj_" + secrets.token_hex(5)
    category = payload.get("category", "school")
    preset = default_fields_for_category(category)

    slug = "".join(ch.lower() if ch.isalnum() else "-" for ch in payload.get("name", "id"))
    slug = "-".join(part for part in slug.split("-") if part)[:18] or "project"
    token = f"{slug}-{secrets.token_hex(3)}"

    fields = payload.get("fields") or preset["front"]
    back_fields = payload.get("back_fields") or preset["back"]

    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO projects (
                id, name, category, org_name, org_subtitle, org_phone, org_address,
                orientation, template_style, accent_color, secondary_color,
                fields_json, back_fields_json, back_terms, show_qr,
                logo_data, sign_data, photo_shape, bg_pattern, show_lanyard_hole,
                font_family, font_scale, card_bg_color, text_color, badge_text,
                use_custom_bg, custom_front_bg, custom_back_bg, custom_layout_json,
                share_token, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                pid,
                payload.get("name", "Untitled Project").strip(),
                category,
                payload.get("org_name", "").strip(),
                payload.get("org_subtitle", "").strip(),
                payload.get("org_phone", "").strip(),
                payload.get("org_address", "").strip(),
                payload.get("orientation", preset["orientation"]),
                payload.get("template_style", preset["style"]),
                payload.get("accent_color", preset["accent"]),
                payload.get("secondary_color", preset["secondary"]),
                json.dumps(fields),
                json.dumps(back_fields),
                payload.get("back_terms", preset["terms"]),
                1 if payload.get("show_qr", True) else 0,
                payload.get("logo_data", ""),
                payload.get("sign_data", ""),
                payload.get("photo_shape", "rounded"),
                payload.get("bg_pattern", "none"),
                1 if payload.get("show_lanyard_hole", False) else 0,
                payload.get("font_family", "sans"),
                float(payload.get("font_scale", 1.0) or 1.0),
                payload.get("card_bg_color", "#ffffff"),
                payload.get("text_color", "#0f172a"),
                payload.get("badge_text", ""),
                1 if payload.get("use_custom_bg", False) else 0,
                payload.get("custom_front_bg", ""),
                payload.get("custom_back_bg", ""),
                json.dumps(payload.get("custom_layout", {})),
                token,
                now,
                now,
            ),
        )
        conn.commit()
    return get_project(pid)


def update_project(project_id: str, payload: dict):
    existing = get_project(project_id)
    if not existing:
        return None
    now = datetime.utcnow().isoformat() + "Z"
    with get_conn() as conn:
        conn.execute(
            """
            UPDATE projects SET
                name = ?, category = ?, org_name = ?, org_subtitle = ?,
                org_phone = ?, org_address = ?, orientation = ?, template_style = ?,
                accent_color = ?, secondary_color = ?, fields_json = ?, back_fields_json = ?,
                back_terms = ?, show_qr = ?, logo_data = ?, sign_data = ?,
                photo_shape = ?, bg_pattern = ?, show_lanyard_hole = ?,
                font_family = ?, font_scale = ?, card_bg_color = ?, text_color = ?, badge_text = ?,
                use_custom_bg = ?, custom_front_bg = ?, custom_back_bg = ?, custom_layout_json = ?,
                updated_at = ?
            WHERE id = ?
            """,
            (
                payload.get("name", existing["name"]),
                payload.get("category", existing["category"]),
                payload.get("org_name", existing["org_name"]),
                payload.get("org_subtitle", existing["org_subtitle"]),
                payload.get("org_phone", existing["org_phone"]),
                payload.get("org_address", existing["org_address"]),
                payload.get("orientation", existing["orientation"]),
                payload.get("template_style", existing["template_style"]),
                payload.get("accent_color", existing["accent_color"]),
                payload.get("secondary_color", existing["secondary_color"]),
                json.dumps(payload.get("fields", existing["fields"])),
                json.dumps(payload.get("back_fields", existing["back_fields"])),
                payload.get("back_terms", existing["back_terms"]),
                1 if payload.get("show_qr", existing["show_qr"]) else 0,
                payload.get("logo_data", existing["logo_data"]),
                payload.get("sign_data", existing["sign_data"]),
                payload.get("photo_shape", existing.get("photo_shape", "rounded")),
                payload.get("bg_pattern", existing.get("bg_pattern", "none")),
                1 if payload.get("show_lanyard_hole", existing.get("show_lanyard_hole", False)) else 0,
                payload.get("font_family", existing.get("font_family", "sans")),
                float(payload.get("font_scale", existing.get("font_scale", 1.0)) or 1.0),
                payload.get("card_bg_color", existing.get("card_bg_color", "#ffffff")),
                payload.get("text_color", existing.get("text_color", "#0f172a")),
                payload.get("badge_text", existing.get("badge_text", "")),
                1 if payload.get("use_custom_bg", existing.get("use_custom_bg", False)) else 0,
                payload.get("custom_front_bg", existing.get("custom_front_bg", "")),
                payload.get("custom_back_bg", existing.get("custom_back_bg", "")),
                json.dumps(payload.get("custom_layout", existing.get("custom_layout", {}))),
                now,
                project_id,
            ),
        )
        conn.commit()
    return get_project(project_id)


def delete_project(project_id: str) -> bool:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM projects WHERE id = ?", (project_id,))
        conn.commit()
        return cur.rowcount > 0


def list_cards(project_id: str) -> list:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM cards WHERE project_id = ? ORDER BY created_at DESC",
            (project_id,),
        ).fetchall()
        return [_row_to_card(r) for r in rows]


def search_all_cards(query: str) -> list:
    q = f"%{query.strip()}%"
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT c.*, p.name AS project_name, p.org_name AS org_name
            FROM cards c
            JOIN projects p ON p.id = c.project_id
            WHERE c.full_name LIKE ? OR c.card_code LIKE ? OR c.fields_json LIKE ?
            ORDER BY c.updated_at DESC
            LIMIT 60
            """,
            (q, q, q),
        ).fetchall()
        out = []
        for r in rows:
            item = _row_to_card(r)
            out.append(item)
        return out


def create_card(project_id: str, payload: dict) -> dict:
    now = datetime.utcnow().isoformat() + "Z"
    cid = "card_" + secrets.token_hex(6)
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO cards (id, project_id, card_code, full_name, fields_json, photo_data, status, source, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                cid,
                project_id,
                str(payload.get("card_code", "")).strip(),
                str(payload.get("full_name", "")).strip(),
                json.dumps(payload.get("fields", {})),
                payload.get("photo_data", ""),
                payload.get("status", "approved"),
                payload.get("source", "vendor"),
                now,
                now,
            ),
        )
        conn.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now, project_id))
        conn.commit()
        row = conn.execute("SELECT * FROM cards WHERE id = ?", (cid,)).fetchone()
        return _row_to_card(row)


def get_card(card_id: str):
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM cards WHERE id = ?", (card_id,)).fetchone()
        return _row_to_card(row) if row else None


def update_card(card_id: str, payload: dict):
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM cards WHERE id = ?", (card_id,)).fetchone()
        if not row:
            return None
        existing = _row_to_card(row)
        now = datetime.utcnow().isoformat() + "Z"
        conn.execute(
            """
            UPDATE cards SET
                card_code = ?, full_name = ?, fields_json = ?, photo_data = ?, status = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                str(payload.get("card_code", existing["card_code"])).strip(),
                str(payload.get("full_name", existing["full_name"])).strip(),
                json.dumps(payload.get("fields", existing["fields"])),
                payload.get("photo_data", existing["photo_data"]),
                payload.get("status", existing["status"]),
                now,
                card_id,
            ),
        )
        conn.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now, existing["project_id"]))
        conn.commit()
        updated = conn.execute("SELECT * FROM cards WHERE id = ?", (card_id,)).fetchone()
        return _row_to_card(updated)


def delete_card(card_id: str) -> bool:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM cards WHERE id = ?", (card_id,))
        conn.commit()
        return cur.rowcount > 0


def bulk_create_cards(project_id: str, rows_data: list, source: str = "csv") -> int:
    now = datetime.utcnow().isoformat() + "Z"
    inserted = 0
    with get_conn() as conn:
        for item in rows_data:
            full_name = str(item.get("full_name", "")).strip()
            if not full_name:
                continue
            cid = "card_" + secrets.token_hex(6)
            conn.execute(
                """
                INSERT INTO cards (id, project_id, card_code, full_name, fields_json, photo_data, status, source, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    cid,
                    project_id,
                    str(item.get("card_code", "")).strip(),
                    full_name,
                    json.dumps(item.get("fields", {})),
                    item.get("photo_data", ""),
                    item.get("status", "approved"),
                    source,
                    now,
                    now,
                ),
            )
            inserted += 1
        conn.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now, project_id))
        conn.commit()
    return inserted


def bulk_update_status(card_ids: list, status: str) -> int:
    if not card_ids:
        return 0
    now = datetime.utcnow().isoformat() + "Z"
    placeholders = ",".join("?" for _ in card_ids)
    with get_conn() as conn:
        cur = conn.execute(
            f"UPDATE cards SET status = ?, updated_at = ? WHERE id IN ({placeholders})",
            [status, now, *card_ids],
        )
        conn.commit()
        return cur.rowcount


def list_custom_templates() -> list:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM custom_templates ORDER BY created_at DESC").fetchall()
        out = []
        for r in rows:
            d = dict(r)
            d["layout"] = json.loads(d.pop("layout_json", "{}") or "{}")
            out.append(d)
        return out


def create_custom_template(payload: dict) -> dict:
    now = datetime.utcnow().isoformat() + "Z"
    tid = "ctpl_" + secrets.token_hex(5)
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO custom_templates (
                id, name, category, orientation, front_bg, back_bg, layout_json,
                photo_shape, font_family, text_color, accent_color, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                tid,
                str(payload.get("name", "Custom Template")).strip(),
                payload.get("category", "school"),
                payload.get("orientation", "portrait"),
                payload.get("front_bg", ""),
                payload.get("back_bg", ""),
                json.dumps(payload.get("layout", {})),
                payload.get("photo_shape", "rounded"),
                payload.get("font_family", "sans"),
                payload.get("text_color", "#0f172a"),
                payload.get("accent_color", "#1d4ed8"),
                now,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM custom_templates WHERE id = ?", (tid,)).fetchone()
        d = dict(row)
        d["layout"] = json.loads(d.pop("layout_json", "{}") or "{}")
        return d


def delete_custom_template(template_id: str) -> bool:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM custom_templates WHERE id = ?", (template_id,))
        conn.commit()
        return cur.rowcount > 0


DEFAULT_PREFS = {
    "auto_neat_crop": True,
    "auto_date_folder": True,
    "strict_validation": True,
    "default_print_layout": "a4_10",
}


def _ensure_account_row(conn: sqlite3.Connection) -> sqlite3.Row:
    row = conn.execute("SELECT * FROM account_profile WHERE id = 'default'").fetchone()
    if not row:
        now = datetime.utcnow().isoformat() + "Z"
        conn.execute(
            """
            INSERT INTO account_profile (
                id, display_name, business_name, email, phone, avatar_data,
                provider, signed_in, language, prefs_json, updated_at
            ) VALUES ('default', ?, ?, '', '', '', 'local', 1, 'en', ?, ?)
            """,
            ("ZeroInk Studio", "Smart ID & Print Studio", json.dumps(DEFAULT_PREFS), now),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM account_profile WHERE id = 'default'").fetchone()
    return row


def _row_to_account(row: sqlite3.Row) -> dict:
    d = dict(row)
    d["signed_in"] = bool(d.get("signed_in", 1))
    prefs = dict(DEFAULT_PREFS)
    try:
        prefs.update(json.loads(d.pop("prefs_json", "{}") or "{}"))
    except Exception:
        d.pop("prefs_json", None)
    d["prefs"] = prefs
    return d


def get_account_profile() -> dict:
    with get_conn() as conn:
        return _row_to_account(_ensure_account_row(conn))


def update_account_profile(payload: dict) -> dict:
    with get_conn() as conn:
        cur_acc = _row_to_account(_ensure_account_row(conn))
        now = datetime.utcnow().isoformat() + "Z"
        prefs = dict(cur_acc["prefs"])
        if isinstance(payload.get("prefs"), dict):
            prefs.update(payload["prefs"])
        signed_in = int(bool(payload["signed_in"])) if "signed_in" in payload else int(cur_acc["signed_in"])
        conn.execute(
            """
            UPDATE account_profile SET
                display_name = ?, business_name = ?, email = ?, phone = ?,
                avatar_data = ?, provider = ?, signed_in = ?, language = ?,
                prefs_json = ?, updated_at = ?
            WHERE id = 'default'
            """,
            (
                str(payload.get("display_name", cur_acc["display_name"])).strip() or "ZeroInk Studio",
                str(payload.get("business_name", cur_acc["business_name"])).strip() or "Smart ID & Print Studio",
                str(payload.get("email", cur_acc["email"])).strip(),
                str(payload.get("phone", cur_acc["phone"])).strip(),
                payload.get("avatar_data", cur_acc["avatar_data"]),
                str(payload.get("provider", cur_acc["provider"])).strip() or "local",
                signed_in,
                str(payload.get("language", cur_acc["language"])).strip() or "en",
                json.dumps(prefs),
                now,
            ),
        )
        conn.commit()
        return _row_to_account(_ensure_account_row(conn))


def logout_account_profile() -> dict:
    return update_account_profile({"signed_in": False})


def delete_account_profile(wipe_data: bool = False) -> dict:
    now = datetime.utcnow().isoformat() + "Z"
    with get_conn() as conn:
        if wipe_data:
            conn.execute("DELETE FROM cards")
            conn.execute("DELETE FROM projects")
            conn.execute("DELETE FROM custom_templates")
        conn.execute("DELETE FROM account_profile")
        conn.execute(
            """
            INSERT INTO account_profile (
                id, display_name, business_name, email, phone, avatar_data,
                provider, signed_in, language, prefs_json, updated_at
            ) VALUES ('default', 'Guest Vendor', 'ZeroInk Studio', '', '', '', 'local', 0, 'en', ?, ?)
            """,
            (json.dumps(DEFAULT_PREFS), now),
        )
        conn.commit()
        return _row_to_account(_ensure_account_row(conn))


def get_studio_stats() -> dict:
    with get_conn() as conn:
        p_cnt = conn.execute("SELECT COUNT(*) FROM projects").fetchone()[0]
        c_cnt = conn.execute("SELECT COUNT(*) FROM cards").fetchone()[0]
        t_cnt = conn.execute("SELECT COUNT(*) FROM custom_templates").fetchone()[0]
        ph_cnt = conn.execute("SELECT COUNT(*) FROM cards WHERE LENGTH(photo_data) > 10").fetchone()[0]
        return {
            "projects": p_cnt,
            "cards": c_cnt,
            "custom_templates": t_cnt,
            "photos": ph_cnt,
        }


def export_studio_backup() -> dict:
    return {
        "app": "ZeroInk",
        "exported_at": datetime.utcnow().isoformat() + "Z",
        "account": get_account_profile(),
        "projects": [get_project(p["id"]) for p in list_projects()],
        "cards_by_project": {p["id"]: list_cards(p["id"]) for p in list_projects()},
        "custom_templates": list_custom_templates(),
    }
