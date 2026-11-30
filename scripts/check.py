#!/usr/bin/env python3
"""Validate the unpacked extension before loading or packing it.

Checks performed:
  * manifest.json parses and is Manifest V3;
  * every file referenced by the manifest exists;
  * popup.html exists and its local asset references resolve;
  * stylesheets have balanced braces;
  * required documentation files exist;
  * no obvious remote-code references in runtime files.

Usage:
    python3 scripts/check.py
"""

from __future__ import annotations

import json
import re
import sys
import struct
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "manifest.json"
REQUIRED_DOCS = [
    "AGENTS.md",
    "README.md",
    "CHANGELOG.md",
    "LICENSE",
    "NOTICE",
    "docs/architecture.md",
    "docs/theming.md",
    "docs/development.md",
    "docs/testing.md",
    "docs/publishing.md",
    "docs/privacy.md",
]

LOCAL_REF = re.compile(r"""(?:src|href)=["']([^"']+)["']""")
REMOTE_CODE = re.compile(r"""(?:https?:)?//[^"'\s)]+\.(?:js|mjs)""", re.I)


class CheckError(Exception):
    pass


def fail(message: str) -> None:
    raise CheckError(message)


def require(path: Path) -> None:
    if not path.is_file():
        fail(f"missing file: {path.relative_to(ROOT)}")


def local_file(base: Path, ref: str) -> Path:
    path = (base / ref).resolve()
    if not path.is_relative_to(ROOT.resolve()) or ":" in ref or ref.startswith(("/", "\\\\")):
        fail(f"asset must be inside the extension: {ref}")
    require(path)
    return path


def check_manifest() -> dict:
    require(MANIFEST)
    try:
        manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    except json.JSONDecodeError as error:
        fail(f"manifest.json is not valid JSON: {error}")

    if manifest.get("manifest_version") != 3:
        fail("manifest_version must be 3")

    if manifest.get("permissions") != ["storage"] or manifest.get("host_permissions"):
        fail("only the storage permission is allowed")
    if manifest.get("background") or manifest.get("web_accessible_resources"):
        fail("unexpected background or web-accessible resources")
    scripts = manifest.get("content_scripts", [])
    if len(scripts) != 1:
        fail("exactly one content script entry is required")
    script = scripts[0]
    if script.get("matches") != ["https://music.youtube.com/*"]:
        fail("content scripts must be limited to YouTube Music")
    if script.get("run_at") != "document_start" or script.get("all_frames") is not False:
        fail("content script must run at document_start in the main frame")
    if script.get("world", "ISOLATED") != "ISOLATED":
        fail("content scripts must use the isolated world")
    if script.get("js") != ["src/settings.js", "src/content.js"]:
        fail("shared settings must load before the content script")
    if script.get("css", [])[:3] != [
        "src/css/00-tokens.css", "src/css/10-theme.css", "src/css/20-components.css"
    ]:
        fail("theme CSS layer order must be 00, 10, 20")

    for key in ("name", "version", "description"):
        if not manifest.get(key):
            fail(f"manifest.json is missing '{key}'")

    if len(manifest.get("name", "")) > 75:
        fail("extension name is longer than 75 characters (store limit)")

    if len(manifest.get("description", "")) > 132:
        fail("description is longer than 132 characters (store limit)")

    refs: list[str] = []

    for value in manifest.get("icons", {}).values():
        refs.append(value)

    action = manifest.get("action", {})
    if action.get("default_popup"):
        refs.append(action["default_popup"])
    for value in action.get("default_icon", {}).values():
        refs.append(value)

    for script in manifest.get("content_scripts", []):
        refs.extend(script.get("css", []))
        refs.extend(script.get("js", []))

    for ref in refs:
        local_file(ROOT, ref)

    for size, ref in manifest.get("icons", {}).items():
        data = local_file(ROOT, ref).read_bytes()
        if data[:8] != b"\x89PNG\r\n\x1a\n" or len(data) < 24:
            fail(f"invalid PNG icon: {ref}")
        if struct.unpack(">II", data[16:24]) != (int(size), int(size)):
            fail(f"incorrect icon dimensions: {ref}")

    return manifest


class PopupParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.scripts = []
        self.switch_named = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        for name in ("src", "href"):
            if name in attrs:
                local_file(ROOT / "src", attrs[name])
        if tag == "script":
            if "src" not in attrs:
                fail("inline popup scripts are not allowed")
            self.scripts.append(attrs["src"])
        if any(name.startswith("on") for name in attrs):
            fail("inline event handlers are not allowed")
        if attrs.get("id") == "enabled":
            self.switch_named = attrs.get("aria-labelledby") == "enabled-label"


def check_popup() -> None:
    popup = ROOT / "src" / "popup.html"
    require(popup)
    html = popup.read_text(encoding="utf-8")
    parser = PopupParser()
    parser.feed(html)
    if parser.scripts != ["settings.js", "popup.js"]:
        fail("popup must load shared settings before its controller")
    if not parser.switch_named:
        fail("theme switch must have an accessible name")


def check_css() -> None:
    declared, referenced = set(), set()
    for path in sorted((ROOT / "src").rglob("*.css")):
        text = path.read_text(encoding="utf-8")
        clean = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
        if clean.count("{") != clean.count("}"):
            fail(f"unbalanced braces in {path.relative_to(ROOT)}")
        declared.update(re.findall(r"(--ytml-[\w-]+)\s*:", clean))
        referenced.update(re.findall(r"var\(\s*(--ytml-[\w-]+)", clean))
        if path.parent.name == "css":
            for selector, body in re.findall(r"([^{}]+)\{([^{}]*)\}", clean):
                if not selector.strip().startswith("html"):
                    fail(f"unscoped theme rule in {path.name}: {selector.strip()}")
                # Split selector lists only outside :is()/:has() arguments.
                depth = 0
                start = 0
                parts = []
                for index, char in enumerate(selector):
                    depth += (char == "(") - (char == ")")
                    if char == "," and depth == 0:
                        parts.append(selector[start:index])
                        start = index + 1
                parts.append(selector[start:])
                if any(':not([data-ytmlight="off"])' not in part for part in parts):
                    fail(f"theme selector does not support disabling in {path.name}")
                for declaration in body.split(";"):
                    if declaration.strip() and "!important" not in declaration:
                        fail(f"missing !important in {path.name}: {declaration.strip()}")
        if REMOTE_CODE.search(text):
            fail(f"remote code reference in {path.relative_to(ROOT)}")
        if re.search(r"@import\b|url\(\s*['\"]?(?:https?:|//|data:)", clean, re.I):
            fail(f"external CSS resource in {path.relative_to(ROOT)}")
    if referenced - declared:
        fail(f"undefined palette tokens: {', '.join(sorted(referenced - declared))}")


def check_runtime_files() -> None:
    for path in (ROOT / "src").rglob("*"):
        if not path.is_file() or path.suffix not in {".js", ".html", ".css"}:
            continue
        text = path.read_text(encoding="utf-8")
        if REMOTE_CODE.search(text):
            fail(f"remote script in {path.relative_to(ROOT)}")
        if path.suffix == ".js":
            code = re.sub(r"/\*.*?\*/|//[^\n]*", "", text, flags=re.S)
            if re.search(r"\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|importScripts|eval|Function)\s*\(", code):
                fail(f"network or dynamic-code API in {path.relative_to(ROOT)}")


def check_docs() -> None:
    for ref in REQUIRED_DOCS:
        require(ROOT / ref)


def main() -> int:
    try:
        manifest = check_manifest()
        check_popup()
        check_css()
        check_runtime_files()
        check_docs()
    except CheckError as error:
        print(f"check failed: {error}", file=sys.stderr)
        return 1

    print(
        "check ok: "
        f"{manifest['name']} v{manifest['version']} — "
        f"{len(manifest.get('content_scripts', []))} content script(s)"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
