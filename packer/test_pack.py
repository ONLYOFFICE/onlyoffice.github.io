"""Tests of pack.py: python -m unittest discover packer"""

import os
import shutil
import sys
import tempfile
import unittest
import zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pack import PluginPacker  # noqa: E402

V1 = "https://onlyoffice.github.io/sdkjs-plugins/v1/"
V2 = "https://onlyoffice.github.io/sdkjs-plugins/v2/"


def text_or_bytes(data):
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError:
        return data


def write(path, text=""):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write(text)


class PackTest(unittest.TestCase):
    def setUp(self):
        self.cwd = os.getcwd()
        self.repo = tempfile.mkdtemp()
        os.chdir(self.repo)
        for name in ["oo-ui.css", "oo-ui.js", "oo-select.js", "parts/oo-part.js", "README.md",
                     "tests/helpers.mjs", "tests/node_modules/x/index.js"]:
            write(os.path.join("sdkjs-plugins/v2", name), name)

    def tearDown(self):
        os.chdir(self.cwd)
        shutil.rmtree(self.repo, ignore_errors=True)

    def plugin(self, name, files):
        for path, text in files.items():
            write(os.path.join("sdkjs-plugins/content", name, path), text)

    def pack(self, name):
        packer = PluginPacker()
        os.makedirs(packer.artifacts_dir, exist_ok=True)
        ok = packer.pack_plugin_new_mode(os.path.join(packer.content_dir, name), name)
        archive = os.path.join(packer.artifacts_dir, name + ".plugin")
        if not ok:
            self.assertFalse(os.path.exists(archive))
            return None
        with zipfile.ZipFile(archive) as z:
            return {n: text_or_bytes(z.read(n)) for n in z.namelist() if not n.endswith("/")}

    def test_absolute_v2_links_go_to_a_copy_in_the_archive(self):
        self.plugin("a", {
            "index.html": f'<script src="{V1}plugins.js"></script>\n'
                          f'<link rel="stylesheet" href="{V2}oo-ui.css">\n'
                          f'<script src="{V2}oo-ui.js"></script>\n'
                          f"<script src='{V2}parts/oo-part.js'></script>\n"
                          '<script src="scripts/code.js"></script>\n',
            "settings/index.html": f'<script src="{V2}oo-select.js?v=2"></script>',
            "scripts/code.js": "",
        })
        files = self.pack("a")
        self.assertEqual(files["index.html"],
                         '<script src="./../v1/plugins.js"></script>\n'
                         '<link rel="stylesheet" href="./oo-ui-v2/oo-ui.css">\n'
                         '<script src="./oo-ui-v2/oo-ui.js"></script>\n'
                         "<script src='./oo-ui-v2/parts/oo-part.js'></script>\n"
                         '<script src="scripts/code.js"></script>\n')
        self.assertEqual(files["settings/index.html"], '<script src="../oo-ui-v2/oo-select.js?v=2"></script>')
        bundled = sorted(n for n in files if n.startswith("oo-ui-v2/"))
        self.assertEqual(bundled, ["oo-ui-v2/oo-select.js", "oo-ui-v2/oo-ui.css", "oo-ui-v2/oo-ui.js",
                                   "oo-ui-v2/parts/oo-part.js"])

    def test_a_relative_path_into_the_repository_v2_is_bundled_too(self):
        self.plugin("showcase", {
            "index.html": '<link rel="stylesheet" href="../../v2/oo-ui.css">'
                          '<script src="../../v2/oo-ui.js#x"></script>'
                          '<a href="#top"></a><a href="../other/index.html"></a>',
            "other/index.html": "",
        })
        files = self.pack("showcase")
        self.assertEqual(files["index.html"],
                         '<link rel="stylesheet" href="./oo-ui-v2/oo-ui.css">'
                         '<script src="./oo-ui-v2/oo-ui.js#x"></script>'
                         '<a href="#top"></a><a href="../other/index.html"></a>')
        self.assertIn("oo-ui-v2/oo-ui.css", files)

    def test_an_import_map_gets_the_folder_of_the_copy(self):
        importmap = '<script type="importmap">{{ "imports": {{ "oo-ui/": "{}" }} }}</script>'
        self.plugin("mapped", {
            "index.html": importmap.format(V2) + f'<script type="module">import "{V2}oo-ui.js";</script>',
            "settings/index.html": importmap.format(V2 + "parts/"),
        })
        files = self.pack("mapped")
        self.assertEqual(files["index.html"],
                         importmap.format("./oo-ui-v2/") + '<script type="module">import "./oo-ui-v2/oo-ui.js";</script>')
        self.assertEqual(files["settings/index.html"], importmap.format("../oo-ui-v2/parts/"))
        self.assertIn("oo-ui-v2/oo-select.js", files)

    def test_imports_in_the_plugins_modules_go_to_the_copy(self):
        code = (f'import {{ createMessage }} from "{V2}oo-ui.js";\n'
                f"export * from '{V2}oo-select.js?v=2';\n"
                f'import "{V2}parts/oo-part.js";\n'
                f'const later = () => import("{V2}oo-ui.js");\n'
                'import { theme } from "../../../v2/oo-ui.js";\n'
                f'fetch("{V2}oo-ui.css"); Array.from("v2");\n')
        self.plugin("modules", {"index.html": '<script type="module" src="scripts/code.mjs"></script>',
                                "scripts/code.mjs": code})
        files = self.pack("modules")
        self.assertEqual(files["scripts/code.mjs"],
                         'import { createMessage } from "../oo-ui-v2/oo-ui.js";\n'
                         "export * from '../oo-ui-v2/oo-select.js?v=2';\n"
                         'import "../oo-ui-v2/parts/oo-part.js";\n'
                         'const later = () => import("../oo-ui-v2/oo-ui.js");\n'
                         'import { theme } from "../oo-ui-v2/oo-ui.js";\n'
                         f'fetch("{V2}oo-ui.css"); Array.from("v2");\n')
        self.assertEqual(files["index.html"], '<script type="module" src="scripts/code.mjs"></script>')
        self.assertIn("oo-ui-v2/oo-ui.js", files)

    def test_a_script_that_is_not_utf8_is_left_as_it_is(self):
        self.plugin("latin", {"index.html": f'<script src="{V2}oo-ui.js"></script>'})
        with open(os.path.join("sdkjs-plugins/content/latin/vendor.js"), "wb") as f:
            f.write(b'// caf\xe9\nimport "' + V2.encode() + b'oo-ui.js";')
        files = self.pack("latin")
        self.assertEqual(files["vendor.js"], b'// caf\xe9\nimport "' + V2.encode() + b'oo-ui.js";')

    def test_a_folder_that_v2_does_not_have_stops_the_plugin(self):
        self.plugin("nofolder", {"index.html": f'<script type="importmap">{{"imports": {{"x/": "{V2}nothing/"}}}}</script>'})
        self.assertIsNone(self.pack("nofolder"))

    def test_a_plugin_without_v2_is_packed_as_before(self):
        self.plugin("plain", {"index.html": f'<script src="{V1}plugins.js"></script>'})
        files = self.pack("plain")
        self.assertEqual(files, {"index.html": '<script src="./../v1/plugins.js"></script>'})

    def test_a_file_that_v2_does_not_have_stops_the_plugin(self):
        self.plugin("typo", {"index.html": f'<script src="{V2}oo-tooltips.js"></script>'})
        self.assertIsNone(self.pack("typo"))

    def test_a_folder_of_the_plugin_named_like_the_copy_stops_the_plugin(self):
        self.plugin("taken", {"index.html": f'<script src="{V2}oo-ui.js"></script>', "oo-ui-v2/mine.js": ""})
        self.assertIsNone(self.pack("taken"))


if __name__ == "__main__":
    unittest.main()
