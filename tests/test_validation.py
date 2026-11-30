"""Validation regressions and palette contrast checks (Python standard library)."""
import importlib.util
import re
import shutil
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def checker():
    spec = importlib.util.spec_from_file_location("ytmlight_check", ROOT / "scripts/check.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class ValidatorTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        shutil.copytree(ROOT / "src", self.root / "src")
        shutil.copyfile(ROOT / "manifest.json", self.root / "manifest.json")
        self.check = checker()
        self.check.ROOT = self.root
        self.check.MANIFEST = self.root / "manifest.json"

    def replace(self, name, old, new):
        path = self.root / name
        path.write_text(path.read_text().replace(old, new))

    def test_current_runtime_passes(self):
        self.check.check_manifest()
        self.check.check_popup()
        self.check.check_css()
        self.check.check_runtime_files()

    def test_permission_expansion_is_rejected(self):
        self.replace("manifest.json", '["storage"]', '["storage", "tabs"]')
        with self.assertRaises(self.check.CheckError):
            self.check.check_manifest()

    def test_external_asset_path_is_rejected(self):
        with self.assertRaises(self.check.CheckError):
            self.check.local_file(self.root, "../outside.js")

    def test_inline_handler_is_rejected(self):
        self.replace("src/popup.html", '<body ', '<body onclick="alert(1)" ')
        with self.assertRaises(self.check.CheckError):
            self.check.check_popup()

    def test_missing_accessible_name_is_rejected(self):
        self.replace("src/popup.html", 'aria-labelledby="enabled-label" disabled', "disabled")
        with self.assertRaises(self.check.CheckError):
            self.check.check_popup()

    def test_network_code_in_js_is_rejected(self):
        with (self.root / "src/content.js").open("a") as file:
            file.write('\nfetch("https://example.com/api");')
        with self.assertRaises(self.check.CheckError):
            self.check.check_runtime_files()

    def test_eval_in_js_is_rejected(self):
        with (self.root / "src/popup.js").open("a") as file:
            file.write('\neval("true");')
        with self.assertRaises(self.check.CheckError):
            self.check.check_runtime_files()

    def test_external_css_image_is_rejected(self):
        with (self.root / "src/popup.css").open("a") as file:
            file.write('\nbody { background: url("https://example.com/image.png"); }')
        with self.assertRaises(self.check.CheckError):
            self.check.check_css()

    def test_unscoped_selector_in_a_list_is_rejected(self):
        with (self.root / "src/css/20-components.css").open("a") as file:
            file.write('\nhtml:not([data-ytmlight="off"]) .ok, body { color: red !important; }')
        with self.assertRaises(self.check.CheckError):
            self.check.check_css()

    def test_missing_important_is_rejected(self):
        self.replace("src/css/00-tokens.css", "color-scheme: light !important", "color-scheme: light")
        with self.assertRaises(self.check.CheckError):
            self.check.check_css()

    def test_undefined_token_is_rejected(self):
        self.replace("src/css/10-theme.css", "var(--ytml-bg)", "var(--ytml-missing)")
        with self.assertRaises(self.check.CheckError):
            self.check.check_css()

    def test_damaged_icon_is_rejected(self):
        (self.root / "src/icons/icon16.png").write_bytes(b"not a PNG")
        with self.assertRaises(self.check.CheckError):
            self.check.check_manifest()

    def test_packaging_includes_runtime_and_excludes_hidden_directories(self):
        spec = importlib.util.spec_from_file_location("ytmlight_build", ROOT / "scripts/build.py")
        build = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(build)
        build.ROOT = self.root
        hidden = self.root / "src/.cache"
        hidden.mkdir()
        (hidden / "local.txt").write_text("not distributable")
        names = {p.relative_to(self.root).as_posix() for p in build.iter_runtime_files()}
        self.assertTrue({"manifest.json", "LICENSE", "NOTICE", "src/settings.js"} <= names)
        self.assertFalse(any(name.startswith(("tests/", "scripts/", "docs/")) for name in names))
        self.assertNotIn("src/.cache/local.txt", names)


def luminance(color):
    values = [int(color[index:index+2], 16) / 255 for index in (1, 3, 5)]
    linear = [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in values]
    return sum(v * weight for v, weight in zip(linear, (0.2126, 0.7152, 0.0722)))


def contrast(first, second):
    high, low = sorted((luminance(first), luminance(second)), reverse=True)
    return (high + 0.05) / (low + 0.05)


class PaletteTests(unittest.TestCase):
    def test_reading_surfaces_and_actions_have_contrast(self):
        css = (ROOT / "src/css/00-tokens.css").read_text()
        css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
        base = {}
        for selector, body in re.findall(r"([^{}]+)\{([^{}]*)\}", css):
            tokens = {**base, **dict(re.findall(r"--ytml-([\w-]+):\s*(#[0-9a-f]{6})", body))}
            if not base:
                base = tokens
            name = "paper" if 'preset=' not in selector else re.search(r'preset="(\w+)"', selector)[1]
            for surface in ("bg", "bg-subtle", "surface", "surface-strong", "nav", "player", "menu", "dialog"):
                for text, target in (("text", 7), ("text-secondary", 4.5)):
                    with self.subTest(preset=name, surface=surface, text=text):
                        self.assertGreaterEqual(contrast(tokens[text], tokens[surface]), target)
            for surface in ("bg", "surface", "accent-soft", "accent-soft-hover"):
                with self.subTest(preset=name, surface=surface, text="accent"):
                    self.assertGreaterEqual(contrast(tokens["accent"], tokens[surface]), 4.5)
            self.assertGreaterEqual(contrast(tokens["on-accent"], tokens["accent"]), 4.5)
            print(f"{name}: primary/bg {contrast(tokens['text'], tokens['bg']):.2f}:1, "
                  f"secondary/surface {contrast(tokens['text-secondary'], tokens['surface']):.2f}:1, "
                  f"accent/tonal {contrast(tokens['accent'], tokens['accent-soft']):.2f}:1")


if __name__ == "__main__":
    unittest.main()
