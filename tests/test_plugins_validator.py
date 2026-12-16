"""FLUXA Network Toolbox 插件校验器单元测试。"""

from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import validate_plugins as vp  # noqa: E402


class ValidatePluginsTests(unittest.TestCase):
    def test_metadata_parsing_matches_apple_contract(self) -> None:
        yaml_text = (
            "# name: 示例插件\n"
            "# description: 去除开屏广告\n"
            "# version: 1.0.0\n"
            "\n"
            "mitm:\n"
            "  enabled: true\n"
            "# name: 正文中的注释不应覆盖头部\n"
        )
        meta = vp.parse_plugin_metadata(yaml_text)
        self.assertEqual(meta["name"], "示例插件")
        self.assertEqual(meta["description"], "去除开屏广告")
        self.assertEqual(meta["version"], "1.0.0")

    def test_bang_style_metadata_supported(self) -> None:
        yaml_text = "#!name=测试\n#!desc=描述\nmitm:\n  enabled: true\n"
        meta = vp.parse_plugin_metadata(yaml_text)
        self.assertEqual(meta["name"], "测试")
        self.assertEqual(meta["description"], "描述")

    def test_forbids_unsafe_mitm_flags(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            pdir = Path(tmp) / "BadPlugin"
            pdir.mkdir()
            (pdir / "README.md").write_text(
                "使用方式 受影响域名 HTTPS 解密 已知限制 停用方式 回归样例", encoding="utf-8"
            )
            (pdir / "cases.yaml").write_text("should_match: []\n", encoding="utf-8")
            (pdir / "BadPlugin.plugin.yaml").write_text(
                "# name: Bad\n"
                "# description: Bad\n"
                "mitm:\n"
                "  enabled: true\n"
                "  skip-server-cert-verify: true\n"
                "  capture-body: true\n"
                "  hosts:\n"
                "    - api.example.com\n"
                "rewrites:\n"
                "  - name: test\n"
                "    url: https://api.example.com/ad\n"
                "    phase: request\n"
                "    action: reject\n"
                "    status: 204\n",
                encoding="utf-8",
            )
            errs, _ = vp.validate_plugin_dir(pdir)
            joined = "\n".join(errs)
            self.assertIn("skip-server-cert-verify", joined)
            self.assertIn("capture-body", joined)

    def test_https_rule_requires_mitm_host_coverage(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            pdir = Path(tmp) / "Uncovered"
            pdir.mkdir()
            (pdir / "README.md").write_text(
                "使用方式 受影响域名 HTTPS 解密 已知限制 停用方式 回归样例", encoding="utf-8"
            )
            (pdir / "cases.yaml").write_text("should_match: []\n", encoding="utf-8")
            (pdir / "Uncovered.plugin.yaml").write_text(
                "# name: Uncovered\n"
                "# description: Desc\n"
                "mitm:\n"
                "  enabled: true\n"
                "  hosts:\n"
                "    - api.example.com\n"
                "rewrites:\n"
                "  - name: uncovered\n"
                "    url: https://other.example.com/ad\n"
                "    phase: request\n"
                "    action: reject\n"
                "    status: 204\n",
                encoding="utf-8",
            )
            errs, _ = vp.validate_plugin_dir(pdir)
            self.assertTrue(any("未包含在 mitm.hosts 中" in e for e in errs))

    def test_rewrite_fields_are_action_specific(self) -> None:
        for rule, valid in [
            ({"action": "respond", "response": {"body": {"text": "ok"}}}, True),
            ({"action": "proxy", "when": {"method": "GET"}}, True),
            ({"action": "script", "js": "script.js", "js-ttl": 60}, False),
            ({"action": "proxy", "enable": False, "typo": 1}, False),
            ({"action": "proxy", "when": {"all": []}}, False),
            ({"action": "proxy", "when": {"request-body": {}}}, False),
            ({"action": "modify-request", "request": {"path-regex": "x"}}, False),
            ({"action": "modify-request", "request": {"method": "PUT"}}, False),
            ({"action": "modify-response", "response": {"body": {"text": "x"}}}, False),
        ]:
            with self.subTest(rule=rule):
                errors: list[str] = []
                vp._validate_rewrite_fields(rule, "rule", errors)
                self.assertEqual(not errors, valid, errors)

    def test_protobuf_validation_rejects_invalid_field_number(self) -> None:
        errors: list[str] = []
        vp._validate_protobuf_ops(
            {
                "format": "message",
                "remove-fields": [19000],
                "set-fields": [{"path": [2, 11], "value": {"varint": 1}}],
            },
            "test",
            errors,
        )
        self.assertTrue(any("remove-fields" in e for e in errors))

    def test_rejects_removed_declarative_json_and_text_fields(self) -> None:
        for body_snippet in (
            "    phase: response\n    action: modify-response\n    response:\n      json:\n        - op: remove\n          path: /ad\n",
            "    phase: response\n    action: modify-response\n    response:\n      text:\n        - op: replace\n          find: a\n          value: b\n",
            "    phase: request\n    action: modify-request\n    request:\n      json:\n        - op: set\n          path: /a\n          value: 1\n",
        ):
            with tempfile.TemporaryDirectory() as tmp:
                pdir = Path(tmp) / "RemovedDsl"
                pdir.mkdir()
                (pdir / "README.md").write_text(
                    "使用方式 受影响域名 HTTPS 解密 已知限制 停用方式 回归样例", encoding="utf-8"
                )
                (pdir / "cases.yaml").write_text("should_match: []\n", encoding="utf-8")
                (pdir / "RemovedDsl.plugin.yaml").write_text(
                    "# name: RemovedDsl\n"
                    "# description: Desc\n"
                    "mitm:\n"
                    "  enabled: true\n"
                    "  hosts:\n"
                    "    - api.example.com\n"
                    "rewrites:\n"
                    "  - name: test\n"
                    "    url: https://api.example.com/v1\n"
                    + body_snippet,
                    encoding="utf-8",
                )
                errs, _ = vp.validate_plugin_dir(pdir)
                self.assertTrue(
                    any("已移除" in e for e in errs),
                    f"expected removal error for {body_snippet!r}, got {errs}",
                )

    def test_rejects_invalid_forward_allow_origins(self) -> None:
        for origin in (
            "http://api.example.com",
            "https://10.0.0.1",
            "https://api.example.com/v1",
            "https://api.example.com:99999",
            "https://api.example.com:abc",
            "https://api.example.com:0",
        ):
            errors: list[str] = []
            vp._validate_permissions(
                {"forward": {"allow-origins": [origin]}},
                Path("test.plugin.yaml"),
                errors,
            )
            self.assertTrue(errors, f"expected error for invalid origin {origin!r}")
            self.assertIn("allow-origins[0]", errors[0])

        valid_errors: list[str] = []
        vp._validate_permissions(
            {
                "forward": {
                    "allow-origins": [
                        "https://api.openai.com",
                        "https://api.openai.com:8443",
                        "http://127.0.0.1:8080",
                    ]
                }
            },
            Path("test.plugin.yaml"),
            valid_errors,
        )
        self.assertEqual(valid_errors, [])

    def test_rejects_invalid_arguments_defaults_and_select_options(self) -> None:
        errors: list[str] = []
        vp._validate_arguments(
            [
                {"key": "flag", "type": "bool", "default": "yes"},
                {"key": "mode", "type": "select", "options": ["a", "b"], "default": "c"},
                {"key": "bad_null_opts", "type": "select", "options": None},
                {"key": "bad_elem_opts", "type": "select", "options": ["a", 123, None]},
            ],
            Path("test.plugin.yaml"),
            errors,
        )
        joined = "\n".join(errors)
        self.assertIn("bool", joined)
        self.assertIn("options", joined)
        self.assertIn("arguments[2].options", joined)
        self.assertIn("arguments[3].options[1]", joined)
        self.assertIn("arguments[3].options[2]", joined)

        valid_errors: list[str] = []
        defaults = vp._validate_arguments(
            [{"key": "provider", "type": "select", "options": ["openai", "anthropic"], "default": "openai"}],
            Path("test.plugin.yaml"),
            valid_errors,
        )
        self.assertEqual(valid_errors, [])
        self.assertEqual(defaults, {"provider": "openai"})

    def test_fluxa_controls_validation(self) -> None:
        valid_errors: list[str] = []
        resolved = vp._validate_fluxa_controls(
            [
                {
                    "type": "input",
                    "name": "API Key",
                    "description": "密钥",
                    "placeholder": "sk-...",
                    "max": 1,
                    "secret": True,
                    "default": [],
                },
                {
                    "type": "select",
                    "name": "模型协议",
                    "options": {"OpenAI": "openai", "Claude": "anthropic"},
                    "default": "openai",
                },
                {"type": "switch", "name": "启用调试", "default": True},
                {"type": "number", "name": "数量", "min": 1, "max": 100, "step": 1, "default": 20},
                {
                    "type": "multiselect",
                    "name": "隐藏分类",
                    "options": {"公告": "notice", "活动": "event"},
                    "default": ["event"],
                },
            ],
            Path("test.plugin.yaml"),
            valid_errors,
        )
        self.assertEqual(valid_errors, [])
        self.assertEqual(resolved["input"]["API Key"], [])
        self.assertEqual(resolved["select"]["模型协议"], "openai")
        self.assertEqual(resolved["switch"]["启用调试"], True)
        self.assertEqual(resolved["number"]["数量"], 20)
        self.assertEqual(resolved["multiselect"]["隐藏分类"], ["event"])

        bad_errors: list[str] = []
        vp._validate_fluxa_controls(
            [
                {"type": "input", "name": "K", "max": 1, "default": ["a", "b"]},
                {"type": "input", "name": "K", "default": []},
                {"type": "select", "name": "S", "options": {"A": "a"}, "default": "b"},
                {"type": "multiselect", "name": "M", "options": {"A": "a"}, "default": ["x"]},
                {"type": "number", "name": "N", "min": 10, "max": 5},
                {"type": "unknown", "name": "U"},
            ],
            Path("test.plugin.yaml"),
            bad_errors,
        )
        joined = "\n".join(bad_errors)
        self.assertIn("超过 max=1", joined)
        self.assertIn("控件名重复", joined)
        self.assertIn("select.default", joined)
        self.assertIn("multiselect.default", joined)
        self.assertIn("不能大于 max", joined)
        self.assertIn("不支持的控件 type", joined)

    def test_rewrite_button_type_and_description(self) -> None:
        for rule, valid in [
            ({"action": "script", "js": "https://example.com/a.js", "type": "button", "description": "按钮"}, True),
            ({"action": "script", "js": "https://example.com/a.js", "type": "invalid"}, False),
            ({"action": "script", "js": "https://example.com/a.js", "description": 123}, False),
        ]:
            with self.subTest(rule=rule):
                errors: list[str] = []
                vp._validate_rewrite_fields(rule, "rule", errors)
                self.assertEqual(not errors, valid, errors)

    def test_repository_plugins_pass(self) -> None:
        self.assertEqual(vp.main(["--root", str(ROOT)]), 0)


if __name__ == "__main__":
    unittest.main()
