#!/usr/bin/env python3
"""Serve the CSS fixture and the real popup with a session-only storage model.

Run explicitly: python3 tests/browser_preview.py
Open /tests/theme-preview.html or /tests/popup-preview.
The actual extension and Google account storage are never accessed.
"""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]


class PreviewHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):
        if urlsplit(self.path).path != "/tests/popup-preview":
            return super().do_GET()
        html = (ROOT / "src/popup.html").read_text()
        html = html.replace("<head>", '<head><base href="/src/">', 1)
        html = html.replace(
            '<script src="settings.js"></script>',
            '<script src="/tests/storage-fixture.js"></script>\n'
            '    <script src="settings.js"></script>',
            1,
        )
        payload = html.encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", 8765), PreviewHandler)
    print("Local test preview: http://127.0.0.1:8765/tests/popup-preview", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
