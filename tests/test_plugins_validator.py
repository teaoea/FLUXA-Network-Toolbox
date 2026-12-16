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
            "# icon: ./icon.png\n"
            "# version: 1.0.0\n"
            "\n"
            "mitm:\n"
            "  enabled: true\n"
            "# name: 正文中的注释不应覆盖头部\n"
        )
        meta = vp.parse_plugin_metadata(yaml_text)
        self.assertEqual(meta["name"], "示例插件")
        self.assertEqual(meta["description"], "去除开屏广告")
        self.assertEqual(meta["icon"], "./icon.png")
        self.assertEqual(meta["version"], "1.0.0")

    def test_bang_style_metadata_supported(self) -> None:
        yaml_text = "#!name=测试\n#!desc=描述\n#!icon=./icon.png\nmitm:\n  enabled: true\n"
        meta = vp.parse_plugin_metadata(yaml_text)
        self.assertEqual(meta["name"], "测试")
        self.assertEqual(meta["description"], "描述")
        self.assertEqual(meta["icon"], "./icon.png")

    def test_forbids_unsafe_mitm_flags(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            pdir = Path(tmp) / "BadPlugin"
            pdir.mkdir()
            (pdir / "icon.png").write_bytes(vp.PNG_MAGIC + b"\x00" * 16)
            (pdir / "README.md").write_text(
                "受影响域名 HTTPS 解密 已知限制 停用方式 回归样例", encoding="utf-8"
            )
            (pdir / "cases.yaml").write_text("should_match: []\n", encoding="utf-8")
            (pdir / "BadPlugin.plugin.yaml").write_text(
                "# name: Bad\n"
                "# description: Bad\n"
                "# icon: ./icon.png\n"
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
            (pdir / "icon.png").write_bytes(vp.PNG_MAGIC + b"\x00" * 16)
            (pdir / "README.md").write_text(
                "受影响域名 HTTPS 解密 已知限制 停用方式 回归样例", encoding="utf-8"
            )
            (pdir / "cases.yaml").write_text("should_match: []\n", encoding="utf-8")
            (pdir / "Uncovered.plugin.yaml").write_text(
                "# name: Uncovered\n"
                "# description: Desc\n"
                "# icon: ./icon.png\n"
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

    def test_json_filter_where_and_nested(self) -> None:
        doc = {
            "code": 0,
            "data": {
                "items": [
                    {"id": 1, "is_ad": True},
                    {"id": 2, "title": "normal"},
                    {
                        "id": 3,
                        "card_type": "banner_v8",
                        "card_goto": "banner",
                        "banner_item": [{"type": "ad"}, {"type": "normal"}],
                    },
                    {
                        "id": 4,
                        "card_type": "banner_v8",
                        "card_goto": "banner",
                        "banner_item": [{"type": "ad"}],
                    },
                ]
            },
        }
        ops = [
            {"op": "require-equals", "path": "/code", "equals": 0},
            {"op": "require-array", "path": "/data/items"},
            {
                "op": "filter-where",
                "path": "/data/items",
                "predicate": {"test": "in", "field": "/is_ad", "values": [True, 1, "1"]},
            },
            {
                "op": "filter-nested",
                "path": "/data/items",
                "within": "/banner_item",
                "when": {
                    "test": "all",
                    "conditions": [
                        {"test": "in", "field": "/card_type", "values": ["banner_v8"]},
                        {"test": "in", "field": "/card_goto", "values": ["banner"]},
                    ],
                },
                "predicate": {"test": "in", "field": "/type", "values": ["ad"]},
            },
            {
                "op": "filter-where",
                "path": "/data/items",
                "predicate": {
                    "test": "all",
                    "conditions": [
                        {"test": "in", "field": "/card_type", "values": ["banner_v8"]},
                        {"test": "in", "field": "/card_goto", "values": ["banner"]},
                        {"test": "empty-array", "field": "/banner_item"},
                    ],
                },
            },
        ]
        result = vp.apply_json_ops(doc, ops)
        self.assertEqual([item["id"] for item in result["data"]["items"]], [2, 3])
        self.assertEqual(result["data"]["items"][1]["banner_item"], [{"type": "normal"}])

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
                (pdir / "icon.png").write_bytes(vp.PNG_MAGIC + b"\x00" * 16)
                (pdir / "README.md").write_text(
                    "受影响域名 HTTPS 解密 已知限制 停用方式 回归样例", encoding="utf-8"
                )
                (pdir / "cases.yaml").write_text("should_match: []\n", encoding="utf-8")
                (pdir / "RemovedDsl.plugin.yaml").write_text(
                    "# name: RemovedDsl\n"
                    "# description: Desc\n"
                    "# icon: ./icon.png\n"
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

    def test_repository_plugins_pass(self) -> None:
        self.assertEqual(vp.main(["--root", str(ROOT)]), 0)


if __name__ == "__main__":
    unittest.main()
