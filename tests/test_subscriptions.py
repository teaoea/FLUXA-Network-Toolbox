"""离线验证两种脚本来源、订阅索引和组合接入示例。"""
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
import unittest

from scripts import validate_plugins
from scripts.subscriptions import CDN_PREFIX, REPO_RAW_PREFIX, validate_documents


class SubscriptionTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.index = self.root / "README.md"
        self.directories = []
        self.rows = []
        for name in ("A", "B"):
            directory = self.root / "rules" / name
            directory.mkdir(parents=True)
            self.directories.append(directory)
            (directory / "cases.yaml").touch()
            (directory / f"{name}.yaml").touch()
            url = f"{CDN_PREFIX}rules/{name}/{name}.yaml"
            self.rows.append(f"| [{name}](rules/{name}/README.md) | `{url}` |")
            (directory / "README.md").write_text(
                f"{url}\n{REPO_RAW_PREFIX}rules/{name}/cases.yaml\n"
            )
        self.index.write_text("\n".join(self.rows))

    def check_rules(self):
        return validate_documents(self.root, "rules", self.directories)

    def test_index_requires_each_correct_pair_once(self):
        self.assertEqual(self.check_rules(), [])
        for rows in (self.rows[:1], self.rows * 2,
                     [self.rows[0].replace("A.yaml", "a.yaml"), self.rows[1]],
                     [self.rows[0].replace("A/A.yaml", "B/B.yaml"), self.rows[1]],
                     [self.rows[0].replace(CDN_PREFIX, REPO_RAW_PREFIX), self.rows[1]]):
            with self.subTest(rows=rows):
                self.index.write_text("\n".join(rows))
                self.assertTrue(self.check_rules())

    def test_examples_allow_pairs_but_not_swapped_urls(self):
        page = self.directories[0] / "README.md"
        content = page.read_text() + "".join(
            f"- name: {name}\n  url: {CDN_PREFIX}rules/{name}/{name}.yaml\n" for name in ("A", "B")
        )
        page.write_text(content)
        self.assertEqual(self.check_rules(), [])
        page.write_text(content.replace("B/B.yaml", "A/A.yaml"))
        self.assertTrue(self.check_rules())

    def test_resource_page_and_file_case(self):
        folder = self.directories[0]
        page = folder / "README.md"
        content = page.read_text()
        for wrong in (content.replace("A.yaml", "a.yaml"), content.replace(REPO_RAW_PREFIX, CDN_PREFIX),
                      content.replace(CDN_PREFIX, REPO_RAW_PREFIX), content.splitlines()[0]):
            page.write_text(wrong)
            self.assertTrue(self.check_rules())
        page.write_text(content)
        (folder / "A.yaml").rename(folder / "a.yaml")
        self.assertTrue(self.check_rules())

    def test_cdn_script_cases_and_documented_version(self):
        source = Path(__file__).resolve().parents[1] / "plugin/Bilibili"
        folder = self.root / "plugin/Bilibili"
        shutil.copytree(source, folder)
        config = folder / "Bilibili.plugin.yaml"
        config.write_text(config.read_text().replace(REPO_RAW_PREFIX, CDN_PREFIX))
        scripts = set()
        errors, _ = validate_plugins.validate_plugin_dir(folder, js_targets=[], documented_scripts=scripts)
        self.assertEqual(errors, [])
        self.assertEqual(len(scripts), 2)
        self.index.write_text(f"| [B](plugin/Bilibili/README.md) | `{CDN_PREFIX}plugin/Bilibili/{config.name}` |")
        self.assertEqual(validate_documents(self.root, "plugin", [folder], {folder: scripts}), [])
        page = folder / "README.md"
        url = next(iter(scripts))
        page.write_text(page.read_text().replace(url, url.partition("?")[0] + "?v=old"))
        self.assertTrue(validate_documents(self.root, "plugin", [folder], {folder: scripts}))

    def test_mapping_preserves_plugin_boundary(self):
        directory = self.root / "plugin/A"
        for prefix in (CDN_PREFIX, REPO_RAW_PREFIX):
            for query in ("", "?v=2.2.0"):
                url = prefix + "plugin/A/main.js" + query
                self.assertEqual(validate_plugins._resolve_local_js(url, directory), directory / "main.js")
            for path in ("plugin/a/main.js", "plugin/B/main.js", "plugin/A/../B/main.js",
                         "plugin/A//main.js", "plugin/A/main.yaml", "plugin/A/main.js#x"):
                self.assertIsNone(validate_plugins._resolve_local_js(prefix + path, directory))
