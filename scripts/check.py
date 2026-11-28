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
]

LOCAL_REF = re.compile(r"""(?:src|href)=["']([^"']+)["']""")
REMOTE_CODE = re.compile(r"""(?:https?:)?//[^"'\s)]+\.(?:js|mjs)""", re.I)


class CheckError(Exception):
    pass


def fail(message: str) -> None:
    raise CheckError(message)


def require(path: Path) -> None:
    if not path.exists():
        fail(f"missing file: {path.relative_to(ROOT)}")


def check_manifest() -> dict:
    require(MANIFEST)
    try:
        manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    except json.JSONDecodeError as error:
        fail(f"manifest.json is not valid JSON: {error}")

    if manifest.get("manifest_version") != 3:
        fail("manifest_version must be 3")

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
        require(ROOT / ref)

    return manifest


def check_popup() -> None:
    popup = ROOT / "src" / "popup.html"
    require(popup)
    html = popup.read_text(encoding="utf-8")
    for ref in LOCAL_REF.findall(html):
        if ref.startswith(("http://", "https://", "data:", "#")):
            fail(f"popup.html must not reference remote assets: {ref}")
        if not (popup.parent / ref).exists():
            fail(f"popup.html references a missing file: {ref}")


def check_css() -> None:
    for path in sorted((ROOT / "src" / "css").glob("*.css")):
        text = path.read_text(encoding="utf-8")
        if text.count("{") != text.count("}"):
            fail(f"unbalanced braces in {path.relative_to(ROOT)}")
        if REMOTE_CODE.search(text):
            fail(f"remote code reference in {path.relative_to(ROOT)}")


def check_runtime_files() -> None:
    for path in (ROOT / "src").rglob("*"):
        if not path.is_file() or path.suffix not in {".js", ".html", ".css"}:
            continue
        text = path.read_text(encoding="utf-8")
        if path.suffix == ".html" and REMOTE_CODE.search(text):
            fail(f"remote script in {path.relative_to(ROOT)}")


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
