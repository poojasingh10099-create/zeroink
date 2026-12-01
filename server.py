"""Zero-dependency Threading HTTP Server for ID Card Studio."""

import base64
import json
import mimetypes
import os
import re
import socket
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

import db
import export_zip
import sheet_parser
import validators

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"


class StudioHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format, *args):
        sys.stderr.write("[%s] %s\n" % (self.log_date_time_string(), format % args))

    def _send_cors_headers(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS, HEAD")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")

    def do_OPTIONS(self):
        self.send_response(204)
        self._send_cors_headers()
        self.end_headers()

    def _send_json(self, data, status: int = 200) -> None:
        raw = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._send_cors_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def _send_bytes(self, raw: bytes, content_type: str, status: int = 200, filename: str = None, cache: str = "no-cache") -> None:
        self.send_response(status)
        self._send_cors_headers()
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", cache)
        if filename:
            self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
        self.end_headers()
        self.wfile.write(raw)

    def _read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length <= 0:
            return {}
        if length > 80 * 1024 * 1024:
            raise ValueError("Payload too large")
        body = self.rfile.read(length)
        return json.loads(body.decode("utf-8"))

    def _serve_static(self, rel_path: str) -> None:
        clean = rel_path.lstrip("/")
        target = (STATIC_DIR / clean).resolve()
        if not str(target).startswith(str(STATIC_DIR.resolve())) or not target.is_file():
            self._send_json({"error": "Not found"}, 404)
            return
        mime, _ = mimetypes.guess_type(str(target))
        if target.suffix == ".js":
            mime = "application/javascript; charset=utf-8"
        elif target.suffix == ".css":
            mime = "text/css; charset=utf-8"
        elif target.suffix == ".json":
            mime = "application/manifest+json; charset=utf-8"
        elif target.suffix == ".html":
            mime = "text/html; charset=utf-8"
        elif not mime:
            mime = "application/octet-stream"
        self._send_bytes(target.read_bytes(), mime, 200)

    def do_HEAD(self):
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        qs = parse_qs(parsed.query)

        if path == "/" or path == "/index.html":
            self._serve_static("index.html")
            return
        if path in ("/manifest.json", "/sw.js"):
            self._serve_static(path.lstrip("/"))
            return
        if path.startswith("/static/"):
            self._serve_static(path[len("/static/"):])
            return
        if path.startswith("/form/"):
            self._serve_static("public-form.html")
            return
        if path.startswith("/verify/"):
            self._serve_static("verify.html")
            return
        if path in ("/privacy", "/privacy-policy"):
            self._serve_static("privacy.html")
            return
        if path == "/.well-known/assetlinks.json":
            pkg = os.environ.get("ANDROID_PACKAGE_NAME", "com.zeroink.studio").strip()
            fp = os.environ.get("ANDROID_SHA256_FINGERPRINT", "").strip()
            links = []
            if fp:
                links.append({
                    "relation": ["delegate_permission/common.handle_all_urls"],
                    "target": {
                        "namespace": "android_app",
                        "package_name": pkg,
                        "sha256_cert_fingerprints": [x.strip() for x in fp.split(",") if x.strip()],
                    },
                })
            self._send_json(links)
            return

        if path == "/api/health":
            self._send_json({"ok": True})
            return

        if path.startswith("/api/presets/"):
            cat = path.split("/")[-1]
            self._send_json(db.default_fields_for_category(cat))
            return

        if path == "/api/custom-templates":
            self._send_json({"templates": db.list_custom_templates()})
            return

        if path == "/api/account":
            self._send_json({"account": db.get_account_profile(), "stats": db.get_studio_stats()})
            return

        if path == "/api/account/backup":
            backup = db.export_studio_backup()
            raw = json.dumps(backup, ensure_ascii=False, indent=2).encode("utf-8")
            self._send_bytes(raw, "application/json; charset=utf-8", 200, filename="ZeroInk_Studio_Backup.json")
            return

        if path == "/api/projects":
            self._send_json({"projects": db.list_projects()})
            return

        if path == "/api/cards/search":
            q = qs.get("q", [""])[0]
            self._send_json({"cards": db.search_all_cards(q)})
            return

        m = re.fullmatch(r"/api/public/card/([^/]+)", path)
        if m:
            card = db.get_card(m.group(1))
            if not card:
                self._send_json({"error": "Card not found"}, 404)
                return
            proj = db.get_project(card["project_id"])
            if not proj:
                self._send_json({"error": "Project not found"}, 404)
                return
            pub_proj = {
                "name": proj["name"],
                "org_name": proj["org_name"],
                "org_subtitle": proj["org_subtitle"],
                "org_phone": proj["org_phone"],
                "org_address": proj["org_address"],
                "accent_color": proj["accent_color"],
                "secondary_color": proj["secondary_color"],
                "logo_data": proj["logo_data"],
                "fields": proj["fields"],
                "back_fields": proj["back_fields"],
            }
            self._send_json({"card": card, "project": pub_proj})
            return

        m = re.fullmatch(r"/api/projects/([^/]+)", path)
        if m:
            proj = db.get_project(m.group(1))
            if not proj:
                self._send_json({"error": "Project not found"}, 404)
                return
            self._send_json({"project": proj})
            return

        m = re.fullmatch(r"/api/projects/([^/]+)/cards", path)
        if m:
            proj = db.get_project(m.group(1))
            if not proj:
                self._send_json({"error": "Project not found"}, 404)
                return
            self._send_json({"project": proj, "cards": db.list_cards(m.group(1))})
            return

        m = re.fullmatch(r"/api/projects/([^/]+)/export/corel-zip", path)
        if m:
            proj = db.get_project(m.group(1))
            if not proj:
                self._send_json({"error": "Project not found"}, 404)
                return
            cards = db.list_cards(proj["id"])
            status_filter = qs.get("status", [""])[0]
            if status_filter and status_filter != "all":
                cards = [c for c in cards if c.get("status") == status_filter]
            zip_bytes = export_zip.build_corel_zip(proj, cards)
            safe = re.sub(r"[^A-Za-z0-9_-]+", "_", proj["name"]).strip("_") or "id_cards"
            self._send_bytes(zip_bytes, "application/zip", 200, filename=f"{safe}_PrintPress.zip")
            return

        m = re.fullmatch(r"/api/public/([^/]+)", path)
        if m:
            proj = db.get_project_by_token(m.group(1))
            if not proj:
                self._send_json({"error": "Invalid or expired form link"}, 404)
                return
            public_proj = {
                "id": proj["id"],
                "name": proj["name"],
                "category": proj["category"],
                "org_name": proj["org_name"],
                "org_subtitle": proj["org_subtitle"],
                "accent_color": proj["accent_color"],
                "orientation": proj["orientation"],
                "fields": proj["fields"],
                "back_fields": proj["back_fields"],
                "logo_data": proj["logo_data"],
            }
            self._send_json({"project": public_proj})
            return

        self._send_json({"error": "Route not found"}, 404)

    def do_POST(self):
        path = unquote(urlparse(self.path).path)
        try:
            body = self._read_json()
        except Exception as exc:
            self._send_json({"error": str(exc)}, 400)
            return

        if path == "/api/parse-sheet":
            filename = (body.get("filename") or "").lower()
            raw_b64 = body.get("data_b64") or ""
            if "," in raw_b64:
                raw_b64 = raw_b64.split(",", 1)[1]
            try:
                raw = base64.b64decode(raw_b64)
                if filename.endswith(".xlsx"):
                    matrix = sheet_parser.parse_xlsx_bytes(raw)
                elif filename.endswith(".xls"):
                    self._send_json({"error": "Old .xls format detected. Please save as .xlsx (Excel Workbook) or .csv."}, 400)
                    return
                else:
                    matrix = sheet_parser.parse_csv_bytes(raw)
            except Exception as exc:
                self._send_json({"error": f"Could not read sheet: {exc}"}, 400)
                return
            if len(matrix) < 2:
                self._send_json({"error": "Sheet must have a header row and at least 1 data row."}, 400)
                return
            self._send_json({"headers": matrix[0], "rows": matrix[1:]})
            return

        if path == "/api/extract-photos-zip":
            raw_b64 = body.get("data_b64") or ""
            if "," in raw_b64:
                raw_b64 = raw_b64.split(",", 1)[1]
            try:
                raw = base64.b64decode(raw_b64)
                photos = sheet_parser.extract_photos_from_zip(raw)
            except Exception as exc:
                self._send_json({"error": f"Invalid ZIP file: {exc}"}, 400)
                return
            self._send_json({"photos": photos})
            return

        if path == "/api/projects":
            if not body.get("name"):
                self._send_json({"error": "Project name is required"}, 400)
                return
            proj = db.create_project(body)
            self._send_json({"project": proj}, 201)
            return

        m = re.fullmatch(r"/api/projects/([^/]+)/cards", path)
        if m:
            proj = db.get_project(m.group(1))
            if not proj:
                self._send_json({"error": "Project not found"}, 404)
                return
            errs = validators.validate_card_payload(proj, body, partial=False, enforce_required=False)
            if errs:
                self._send_json({"error": errs[0], "errors": errs}, 400)
                return
            card = db.create_card(proj["id"], body)
            self._send_json({"card": card}, 201)
            return

        m = re.fullmatch(r"/api/projects/([^/]+)/cards/bulk", path)
        if m:
            proj = db.get_project(m.group(1))
            if not proj:
                self._send_json({"error": "Project not found"}, 404)
                return
            rows = body.get("rows", [])
            for idx, r in enumerate(rows, start=1):
                errs = validators.validate_card_payload(proj, r, partial=False, enforce_required=False)
                if errs:
                    self._send_json({"error": f"Row {idx} ({r.get('full_name') or 'Blank'}): {errs[0]}", "errors": errs}, 400)
                    return
            inserted = db.bulk_create_cards(proj["id"], rows, source=body.get("source", "csv"))
            self._send_json({"inserted": inserted}, 201)
            return

        m = re.fullmatch(r"/api/projects/([^/]+)/cards/serial-merge", path)
        if m:
            proj = db.get_project(m.group(1))
            if not proj:
                self._send_json({"error": "Project not found"}, 404)
                return
            rows = body.get("rows", [])
            create_unmatched = bool(body.get("create_unmatched", False))
            for idx, r in enumerate(rows, start=1):
                errs = validators.validate_card_payload(proj, r, partial=False, enforce_required=False)
                if errs:
                    self._send_json({"error": f"Row {idx} ({r.get('full_name') or 'Blank'}): {errs[0]}", "errors": errs}, 400)
                    return
            updated_count = 0
            created_count = 0
            for r in rows:
                match_id = (r.get("match_card_id") or "").strip()
                if match_id:
                    upd = db.update_card(
                        match_id,
                        {
                            "card_code": r.get("card_code", ""),
                            "full_name": r.get("full_name", ""),
                            "fields": r.get("fields", {}),
                            "status": "approved",
                        },
                    )
                    if upd:
                        updated_count += 1
                elif create_unmatched:
                    db.create_card(
                        proj["id"],
                        {
                            "card_code": r.get("card_code", ""),
                            "full_name": r.get("full_name", ""),
                            "fields": r.get("fields", {}),
                            "photo_data": "",
                            "status": "pending",
                            "source": "serial_excel",
                        },
                    )
                    created_count += 1
            self._send_json(
                {
                    "ok": True,
                    "updated": updated_count,
                    "created": created_count,
                    "cards": db.list_cards(proj["id"]),
                }
            )
            return

        m = re.fullmatch(r"/api/projects/([^/]+)/cards/status", path)
        if m:
            card_ids = body.get("card_ids", [])
            status = body.get("status", "approved")
            updated = db.bulk_update_status(card_ids, status)
            self._send_json({"updated": updated})
            return

        if path == "/api/custom-templates":
            if not body.get("name") or not body.get("front_bg"):
                self._send_json({"error": "Template name and front background image are required"}, 400)
                return
            tpl = db.create_custom_template(body)
            self._send_json({"template": tpl}, 201)
            return

        if path == "/api/account/logout":
            acc = db.logout_account_profile()
            self._send_json({"ok": True, "account": acc})
            return

        m = re.fullmatch(r"/api/public/([^/]+)/submit", path)
        if m:
            proj = db.get_project_by_token(m.group(1))
            if not proj:
                self._send_json({"error": "Invalid form link"}, 404)
                return
            errs = validators.validate_card_payload(proj, body, partial=False, enforce_required=True)
            if errs:
                self._send_json({"error": errs[0], "errors": errs}, 400)
                return
            payload = {
                "card_code": body.get("card_code", ""),
                "full_name": body.get("full_name", ""),
                "fields": body.get("fields", {}),
                "photo_data": body.get("photo_data", ""),
                "status": "pending",
                "source": "public_link",
            }
            card = db.create_card(proj["id"], payload)
            self._send_json({"ok": True, "card_id": card["id"]}, 201)
            return

        self._send_json({"error": "Route not found"}, 404)

    def do_PUT(self):
        path = unquote(urlparse(self.path).path)
        try:
            body = self._read_json()
        except Exception as exc:
            self._send_json({"error": str(exc)}, 400)
            return

        m = re.fullmatch(r"/api/projects/([^/]+)", path)
        if m:
            proj = db.update_project(m.group(1), body)
            if not proj:
                self._send_json({"error": "Project not found"}, 404)
                return
            self._send_json({"project": proj})
            return

        m = re.fullmatch(r"/api/cards/([^/]+)", path)
        if m:
            existing = db.get_card(m.group(1))
            if not existing:
                self._send_json({"error": "Card not found"}, 404)
                return
            proj = db.get_project(existing["project_id"])
            if proj:
                errs = validators.validate_card_payload(proj, body, partial=True, enforce_required=False)
                if errs:
                    self._send_json({"error": errs[0], "errors": errs}, 400)
                    return
            card = db.update_card(m.group(1), body)
            self._send_json({"card": card})
            return

        if path == "/api/account":
            acc = db.update_account_profile(body)
            self._send_json({"account": acc, "stats": db.get_studio_stats()})
            return

        self._send_json({"error": "Route not found"}, 404)

    def do_DELETE(self):
        path = unquote(urlparse(self.path).path)
        m = re.fullmatch(r"/api/projects/([^/]+)", path)
        if m:
            ok = db.delete_project(m.group(1))
            self._send_json({"ok": ok}, 200 if ok else 404)
            return

        m = re.fullmatch(r"/api/cards/([^/]+)", path)
        if m:
            ok = db.delete_card(m.group(1))
            self._send_json({"ok": ok}, 200 if ok else 404)
            return

        if path == "/api/account":
            qs = parse_qs(urlparse(self.path).query)
            wipe = qs.get("wipe", ["0"])[0] == "1"
            acc = db.delete_account_profile(wipe_data=wipe)
            self._send_json({"ok": True, "account": acc, "stats": db.get_studio_stats()})
            return
            return

        m = re.fullmatch(r"/api/custom-templates/([^/]+)", path)
        if m:
            ok = db.delete_custom_template(m.group(1))
            self._send_json({"ok": ok}, 200 if ok else 404)
            return

        self._send_json({"error": "Route not found"}, 404)


def _local_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def main():
    db.init_db()
    port = int(os.environ.get("PORT", "8765"))
    server = ThreadingHTTPServer(("0.0.0.0", port), StudioHandler)
    lan_ip = _local_ip()
    print(f"ZeroInk running!")
    print(f"  Local : http://127.0.0.1:{port}")
    print(f"  Phone : http://{lan_ip}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down.")
        server.server_close()


if __name__ == "__main__":
    main()
