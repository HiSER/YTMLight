#!/usr/bin/env python3
"""Build a Chrome Web Store ZIP.

The archive contains manifest.json, LICENSE, NOTICE and src/; docs, scripts
and tests are excluded. The manifest stays at the archive root.

Usage:
    python3 scripts/build.py           # validate + build dist/ytmlight-<version>.zip
    python3 scripts/build.py --no-check
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"


def run_check() -> None:
    result = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "check.py")],
        cwd=ROOT,
        check=False,
    )
    if result.returncode != 0:
        raise SystemExit("build aborted: check failed")


def iter_runtime_files() -> list[Path]:
    # LICENSE travels with the package: AGPL requires the license text to
    # accompany every distributed copy. NOTICE carries the attribution.
    files = [ROOT / "manifest.json", ROOT / "LICENSE", ROOT / "NOTICE"]
    for path in sorted((ROOT / "src").rglob("*")):
        if path.is_file() and not any(part.startswith(".") for part in path.relative_to(ROOT).parts):
            files.append(path)
    return files


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--no-check", action="store_true", help="skip validation")
    args = parser.parse_args()

    if not args.no_check:
        run_check()

    manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    version = manifest["version"]

    DIST.mkdir(exist_ok=True)
    target = DIST / f"ytmlight-{version}.zip"
    if target.exists():
        target.unlink()

    with zipfile.ZipFile(target, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for path in iter_runtime_files():
            archive.write(path, path.relative_to(ROOT).as_posix())

    size_kb = target.stat().st_size / 1024
    print(f"built {target.relative_to(ROOT)} ({size_kb:.1f} KiB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
