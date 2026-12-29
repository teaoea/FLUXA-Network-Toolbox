import hashlib
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from scripts import release
from scripts.subscriptions import CDN_PREFIX


class ReleaseTests(unittest.TestCase):
    base = "https://cdn.example.org"

    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.output = self.root / "public"
        self.history = self.root / "history"
        self.plugin = Path("plugin/A/A.plugin.yaml")
        self.js = Path("plugin/A/main.js")
        self.files = {
            self.plugin: "# name: demo\nrewrites:\n  - action: script\n    js: "
                         + release.REPO_RAW_PREFIX + str(self.js) + "?v=2.0\n",
            self.js: "demo",
            Path("rules/A/A.yaml"): "rules: []",
            Path("rules/A/cases.yaml"): "private test",
            Path("plugin/A/unused.js"): "unused",
            Path("LICENSE"): "license",
            Path("licence/THIRD_PARTY_NOTICES.md"): "notice",
        }
        for path, content in self.files.items():
            (self.root / path).parent.mkdir(parents=True, exist_ok=True)
            (self.root / path).write_text(content)

    def test_assets(self):
        hashes = release.assemble(self.root, self.output, self.files, self.base)
        self.assertEqual(len(hashes), 5)
        self.assertNotIn("rules/A/cases.yaml", hashes)
        self.assertNotIn("plugin/A/unused.js", hashes)
        self.assertIn(self.base + "/plugin/A/main.js?v=2.0", (self.output / self.plugin).read_text())
        self.assertEqual((self.root / self.plugin).read_text(), self.files[self.plugin])
        self.assertEqual(hashes[str(self.js)], hashlib.sha256(b"demo").hexdigest())

    def test_cdn_source_and_third_party_url(self):
        config = self.root / self.plugin
        external = "https://raw.githubusercontent.com/example/lists/main/a.txt"
        content = self.files[self.plugin].replace(release.REPO_RAW_PREFIX, CDN_PREFIX)
        config.write_text(content + f"source: {external}\n")
        release.assemble(self.root, self.output, self.files, self.base)
        rendered = (self.output / self.plugin).read_text()
        self.assertIn(self.base + "/plugin/A/main.js?v=2.0", rendered)
        self.assertIn(external, rendered)
        self.assertNotIn(CDN_PREFIX, rendered)

    def test_plugin_dns_assets(self):
        asset = Path("plugin/A/pcdn.txt")
        (self.root / asset).write_text("[Adblock Plus 2.0]\n||example.org^\n")
        self.files[asset] = "list"
        config = self.root / self.plugin
        for prefix in (release.REPO_RAW_PREFIX, CDN_PREFIX):
            config.write_text(self.files[self.plugin] + "dns:\n  sources:\n"
                              f"    - format: easylist\n      url: {prefix}{asset}?v=1\n"
                              "    - format: domains\n      url: https://example.org/third.txt\n")
            hashes = release.assemble(self.root, self.output, self.files, self.base)
            self.assertIn(str(asset), hashes)
            rendered = (self.output / self.plugin).read_text()
            self.assertIn(self.base + "/plugin/A/pcdn.txt?v=1", rendered)
            self.assertIn("https://example.org/third.txt", rendered)
        with self.assertRaises(ValueError):
            release.assemble(self.root, self.output, set(self.files) - {asset}, self.base)
        config.write_text(config.read_text().replace("plugin/A/pcdn.txt", "plugin/B/pcdn.txt"))
        with self.assertRaises(ValueError):
            release.assemble(self.root, self.output, set(self.files) | {Path("plugin/B/pcdn.txt")}, self.base)

    def test_stale_raw_reference_is_not_published(self):
        config = self.root / self.plugin
        config.write_text(self.files[self.plugin] + f"extra: {release.REPO_RAW_PREFIX}plugin/A/old.js\n")
        with self.assertRaisesRegex(ValueError, "残留"):
            release.assemble(self.root, self.output, self.files, self.base)
        self.assertFalse(self.output.exists())

    def test_untracked_script(self):
        del self.files[self.js]
        with self.assertRaises(ValueError):
            release.assemble(self.root, self.output, self.files, self.base)

    def test_origin(self):
        for value in ["http://cdn.example.org", "https://a@b", "https://a/b", "https://x.workers.dev"]:
            with self.assertRaises(ValueError):
                release.origin(value)

    @patch("scripts.release.HTTPSConnection")
    def test_readback(self, connection):
        client = connection.return_value
        res = client.getresponse.return_value.__enter__.return_value
        res.status = 200
        res.read.return_value = b"a"
        hashes = {"a": hashlib.sha256(b"a").hexdigest()}
        release.verify(self.base, hashes)
        self.assertEqual(client.request.call_args.kwargs["headers"]["User-Agent"], "FLUXA-Network-Toolbox/1.0")
        client.close.assert_called_once()
        res.status = 403
        with self.assertRaisesRegex(ValueError, "403"):
            release.verify(self.base, hashes)
        res.status = 200
        res.read.return_value = b"b"
        with self.assertRaises(ValueError):
            release.verify(self.base, hashes)

    @patch("scripts.release.check_main")
    @patch("scripts.release.subprocess.run")
    @patch("scripts.release.deploy")
    def test_push_failure_stops_deploy(self, deploy, run, check):
        run.side_effect = [None, subprocess.CalledProcessError(1, "git")]
        with self.assertRaises(subprocess.CalledProcessError):
            release.publish(self.root, self.base, "abc", {}, self.history)
        deploy.assert_not_called()

    @patch("scripts.release.check_main")
    @patch("scripts.release.subprocess.run")
    @patch("scripts.release.deploy")
    @patch("scripts.release.verify")
    def test_restore_verified_assets(self, verify, deploy, run, check):
        hashes = release.assemble(self.root, self.output, self.files, self.base)
        release.publish(self.root, self.base, "abc", hashes, self.history)
        verify.side_effect = [ValueError("mismatch"), None]
        with self.assertRaisesRegex(ValueError, "恢复上一版"):
            release.publish(self.root, self.base, "def", {"changed": "test"}, self.history)
        deploy.assert_called_with(self.history / "abc", "restore abc")
        verify.assert_called_with(self.base, hashes)
        self.assertEqual(json.loads((self.history / "verified.json").read_text())["revision"], "abc")
