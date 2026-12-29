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
    def test_versioned_raw_script_is_still_checked_locally(self) -> None:
        plugin = ROOT / "plugin/Bilibili"
        url = vp.REPO_RAW_PREFIX + "plugin/Bilibili/bilibili_response.js?v=2.2.0"
        self.assertEqual(vp._resolve_local_js(url, plugin), plugin / "bilibili_response.js")
        self.assertIsNone(vp._resolve_local_js("https://example.com/test.js?v=2.2.0", plugin))

    def test_bilibili_pcdn_boundaries(self) -> None:
        folder = ROOT / "plugin/Bilibili"
        plugin = folder / "Bilibili.plugin.yaml"
        text = plugin.read_text()
        version = text.split("# version: ")[1].splitlines()[0]
        config = vp.parse_yaml(text, plugin)
        dns = config["dns"]
        errors = []
        controls = vp._validate_fluxa_controls(config["fluxa"], plugin, errors)
        self.assertEqual(dns["switch"], "屏蔽 PCDN")
        self.assertIs(controls["switch"][dns["switch"]], True)
        vp._dns_rejections(dns, plugin, errors, controls)
        self.assertEqual(errors, [])
        for invalid in ("", "不存在", "标题关键词屏蔽", False):
            errors = []
            vp._dns_rejections(dict(dns, switch=invalid), plugin, errors, controls)
            self.assertTrue(any("dns.switch" in e for e in errors))
        self.assertEqual(dns["reject"], ["pcdn.biliapi.net"])
        self.assertEqual(dns["sources"], [{"format": "easylist", "url":
            vp.REPO_RAW_PREFIX + "plugin/Bilibili/pcdn.txt?v=" + version}])
        lines = (folder / "pcdn.txt").read_text().splitlines()
        self.assertEqual(lines[0], "[Adblock Plus 2.0]")
        rules = [line for line in lines[1:] if not line.startswith("!")]
        self.assertEqual(rules, ["||mcdn.bilivideo.cn^", "||mcdn.bilivideo.com^"])
        suffixes = [line[2:-1] for line in rules]
        path = folder / "cases.yaml"
        cases = vp.parse_yaml(path.read_text(), path)
        for field in ("dns_reject", "dns_suffix_reject", "dns_allow"):
            self.assertTrue(cases[field])
            for host in cases[field]:
                blocked = host in dns["reject"] or any(
                    host == suffix or host.endswith("." + suffix) for suffix in suffixes)
                self.assertEqual(blocked, field != "dns_allow", host)

    def test_dns_plugin_matches_source_domains(self) -> None:
        plugin = ROOT / "plugin/DNSAds/DNSAds.plugin.yaml"
        source = ROOT / "rules/Reject-Ads/Reject-Ads.yaml"
        payload = vp.parse_yaml(plugin.read_text(encoding="utf-8"), plugin)
        rules = vp.parse_yaml(source.read_text(encoding="utf-8"), source)["rules"]
        self.assertEqual(set(payload), {"dns", "rewrites"})
        self.assertEqual([s["format"] for s in payload["dns"]["sources"]],
                         ["domains", "allow", "easylist", "easylist"])
        self.assertTrue(payload["dns"]["overrides"])
        self.assertEqual([r["type"] for r in payload["rewrites"]], ["button"])
        errors = []
        domains = vp._dns_rejections(payload["dns"], plugin, errors)
        self.assertEqual(errors, [])
        self.assertEqual(sorted(f"domain,{host}" for host in domains), sorted(rules))

    def test_dns_reject_requires_exact_unique_names_and_cases(self) -> None:
        path = Path("DNS.plugin.yaml")
        for value in (None, {}, {"reject": [], "allow": []}, {"reject": []},
                      {"reject": "ads.example"}, {"reject": ["Ads.Example.", "ads.example"]},
                      *({"reject": [s]} for s in ("", None, "*.example", "127.0.0.1", "::1",
                                                  "https://ads.example", "ad..example", "ads.example:80"))):
            with self.subTest(value=value):
                errors = []
                vp._dns_rejections(value, path, errors)
                self.assertTrue(errors)
        errors = []
        names = vp._dns_rejections({"reject": ["Ads.Example."]}, path, errors)
        vp._dns_cases({"dns_reject": ["ads.example"], "dns_allow": ["sub.ads.example"]}, names, path, errors)
        self.assertEqual(errors, [])
        vp._dns_cases({"dns_reject": ["sub.ads.example"], "dns_allow": ["Ads.Example."]}, names, path, errors)
        self.assertEqual(len(errors), 2)

    def test_dns_sources_are_distinct_https_data_files(self) -> None:
        item = {"format": "easylist", "url": "https://example.com/list.txt"}
        for value in ({"sources": [item, item]}, {"sources": [dict(item, url="http://example.com/")]},
                      {"sources": [dict(item, url="https://127.0.0.1/")]}, {"sources": ["text"]},
                      {"sources": [dict(item, format="script")]}, {"sources": [item], "overrides": "true"}):
            errors = []
            vp._dns_rejections(value, Path("bad"), errors)
            self.assertTrue(errors, value)

    def test_http_and_forward_origins_share_constraints(self) -> None:
        for kind in ("http", "forward"):
            for origins in ([], ["https://api.example.com", "https://api.example.com:8443"]):
                errors = []
                vp._validate_permissions({kind: {"allow-origins": origins}}, Path("test"), errors)
                self.assertEqual(errors, [])
            for origins in ("https://api.example.com", ["https://127.0.0.1"], ["https://192.168.0.1"],
                            ["https://user@api.example.com"], ["https://api.example.com/v1"],
                            ["http://api.example.com"], ["https://api.example.com:65536"],
                            [f"https://api{i}.example.com" for i in range(33)]):
                with self.subTest(kind=kind, origins=origins):
                    errors = []
                    vp._validate_permissions({kind: {"allow-origins": origins}}, Path("test"), errors)
                    self.assertTrue(errors)

    def test_button_matches_only_declared_local_url(self) -> None:
        url = "http://127.0.0.1/fluxa/appleai"
        button = {"action": "script", "type": "button", "url": url}
        rules = [(button, [vp.parse_url_pattern(url, "button")])]
        req = {"method": "GET", "url": url}
        self.assertIs(vp._find_matching_rule(rules, req, "request"), button)
        self.assertIsNone(vp._find_matching_rule(rules, dict(req, url=url + "?q=1"), "request"))

    def test_url_origin_keeps_explicit_port(self) -> None:
        plain = "https://app.bilibili.com/x/v2/search/default"
        explicit = plain.replace(".com/", ".com:443/")
        for pattern, other in [(plain, explicit), (explicit, plain)]:
            for raw in [pattern, "^" + pattern + "$"]:
                parsed = vp.parse_url_pattern(raw, "test")
                self.assertTrue(vp.url_pattern_matches(parsed, pattern + "?q=test"))
                self.assertFalse(vp.url_pattern_matches(parsed, other))

    def test_outbound_is_ignored_without_mutating_options(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            script = Path(directory) / "route.js"
            script.write_text("""input => {
                const options = Object.freeze({url: input.url, outbound: "reject"});
                const a = $fluxa.http.request(options);
                const b = $fluxa.http.post(input.url, {outbound: "direct"});
                return {a: a.status, b: b.status, unchanged: options.outbound === "reject"};
            }""", encoding="utf-8")
            url = "https://example.com/"
            case = {"url": url, "mock_http": {"expect_url": url, "status": 204}}
            result = vp._run_js_script(script, case, "request")
            self.assertEqual(result, {"a": 204, "b": 204, "unchanged": True})

    def test_http_limits_without_domain_list(self) -> None:
        errors: list[str] = []
        file = Path("Example.plugin.yaml")
        vp._validate_permissions({}, file, errors)
        vp._validate_permissions({"http": {"max-requests": 1, "timeout-ms": 30000}}, file, errors)
        self.assertEqual(errors, [])
        for key, value in (
            ("allow-hosts", []), ("allow-local", True), ("allow-local", False),
            ("max-requests", 0), ("timeout-ms", 0),
        ):
            errors.clear()
            vp._validate_permissions({"http": {key: value}}, file, errors)
            self.assertTrue(any(key in entry for entry in errors))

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

    def test_requires_explicit_mitm_enabled_true(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp) / "Example"
            directory.mkdir()
            config = directory / "Example.plugin.yaml"
            for value in (None, "false", "null", '"true"', "0"):
                with self.subTest(value=value):
                    field = "" if value is None else f"  enabled: {value}"
                    config.write_text(
                        f"# name: Example\n# description: Example\nmitm:\n{field}\n"
                        "  hosts:\n    - api.example.com\n", encoding="utf-8"
                    )
                    errors, _ = vp.validate_plugin_dir(directory)
                    self.assertTrue(any("mitm.enabled 必须为 true" in e for e in errors), errors)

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

            # 省略声明的纯 HTTP 插件不能借此覆盖 HTTPS。
            config = pdir / "Uncovered.plugin.yaml"
            body = config.read_text().replace("mitm:\n  enabled: true\n  hosts:\n    - api.example.com\n", "")
            config.write_text(body)
            errs, _ = vp.validate_plugin_dir(pdir)
            self.assertTrue(any("未包含在 mitm.hosts 中" in e for e in errs))
            config.write_text(body.replace("https://", "http://"))
            errs, _ = vp.validate_plugin_dir(pdir)
            self.assertFalse(any("mitm" in e for e in errs), errs)

    def test_enterprise_guard_decisions(self) -> None:
        plugin = ROOT / "plugin" / "EnterpriseGuard"
        url = "http://workspace.example.test/"
        warning = vp._run_js_script(plugin / "submit.js", {
            "url": url + "open", "input_json": '{"target":"https://login-lookalike.example.test/"}',
        }, "request")["response"]
        self.assertEqual(warning["status"], 403)
        self.assertIn("疑似钓鱼", warning["body"])
        for payload in ('{"text":"项目甲"}', 'not-json'):
            decision = vp._run_js_script(plugin / "submit.js", {
                "url": url + "upload", "input_json": payload,
                "controls": {"input": {"机密分类标记": ["项目甲"]}},
            }, "request")["response"]
            self.assertEqual(decision["status"], 403)
            self.assertNotIn("项目甲", decision["body"])
        blocked = vp._run_js_script(plugin / "download.js", {
            "url": url + "download", "input_json": '{"verdict":"malicious","id":"bad"}',
        }, "response")
        self.assertEqual(blocked["status"], 403)
        self.assertNotIn("bad", blocked["body"])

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
            "http://127.0.0.1:8080",
            "https://localhost.",
            "https://[::1]",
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
                {
                    "type": "select",
                    "name": "模型数组",
                    "options": ["deepseek-flash", "gpt-6.3-astra"],
                    "default": "deepseek-flash",
                },
                {
                    "type": "multiselect",
                    "name": "标签数组",
                    "options": ["alpha", "beta"],
                    "default": ["beta"],
                },
            ],
            Path("test.plugin.yaml"),
            valid_errors,
        )
        self.assertEqual(valid_errors, [])
        self.assertEqual(resolved["input"]["API Key"], [])
        self.assertEqual(resolved["select"]["模型协议"], "openai")
        self.assertEqual(resolved["select"]["模型数组"], "deepseek-flash")
        self.assertEqual(resolved["switch"]["启用调试"], True)
        self.assertEqual(resolved["number"]["数量"], 20)
        self.assertEqual(resolved["multiselect"]["隐藏分类"], ["event"])
        self.assertEqual(resolved["multiselect"]["标签数组"], ["beta"])

        bad_errors: list[str] = []
        vp._validate_fluxa_controls(
            [
                {"type": "input", "name": "K", "max": 1, "default": ["a", "b"]},
                {"type": "input", "name": "K", "default": []},
                {"type": "select", "name": "S", "options": {"A": "a"}, "default": "b"},
                {"type": "select", "name": "SDup", "options": ["a", "a"], "default": "a"},
                {"type": "select", "name": "SEmpty", "options": [""], "default": ""},
                {"type": "multiselect", "name": "M", "options": {"A": "a"}, "default": ["x"]},
                {"type": "multiselect", "name": "MDup", "options": ["a", "a"], "default": ["a"]},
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
        self.assertIn("select.options 字符串数组包含重复项", joined)
        self.assertIn("select.options 必须为非空", joined)
        self.assertIn("multiselect.default", joined)
        self.assertIn("multiselect.options 字符串数组包含重复项", joined)
        self.assertIn("不能大于 max", joined)
        self.assertIn("不支持的控件 type", joined)

    def test_rewrite_button_type_and_description(self) -> None:
        for rule, valid in [
            ({"action": "script", "js": "https://example.com/a.js", "type": "button", "description": "按钮",
              "phase": "request", "url": "http://127.0.0.1/fluxa/tabs"}, True),
            ({"action": "script", "js": "https://example.com/a.js", "type": "invalid"}, False),
            ({"action": "script", "js": "https://example.com/a.js", "description": 123}, False),
        ]:
            with self.subTest(rule=rule):
                errors: list[str] = []
                vp._validate_rewrite_fields(rule, "rule", errors)
                self.assertEqual(not errors, valid, errors)

    def test_button_requires_one_local_url(self) -> None:
        button = {"action": "script", "js": "https://example.com/a.js", "type": "button", "phase": "request"}
        for address in ["http://127.0.0.1/fluxa/tabs", "https://localhost:8080/", "http://[::1]/ui"]:
            errors: list[str] = []
            vp._validate_rewrite_fields(dict(button, url=address), "button", errors)
            self.assertEqual(errors, [])
        for address in [None, [], ["http://localhost/"], ["http://127.0.0.1/", "https://localhost/"],
                        "https://app.bilibili.com/fluxa/tabs", "http://localhost.example.org/",
                        "http://192.168.1.2/", "http://127.0.0.1@external.test/", "http://localhost/*"]:
            errors = []
            vp._validate_rewrite_fields(dict(button, url=address), "button", errors)
            self.assertTrue(errors, address)
        for when in [{"method": "POST"}, {"method": "get"}, {"query": {"exists": ["mode"]}}]:
            errors = []
            vp._validate_rewrite_fields(dict(button, url="http://localhost/ui", when=when), "button", errors)
            self.assertTrue(errors, when)

    def test_fluxa_replace_media_api_and_script_cases_validation(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            plugin_dir = Path(tmp) / "plugin" / "MediaPlugin"
            plugin_dir.mkdir(parents=True)
            (plugin_dir / "resp_gif.js").write_text(
                "(input) => $fluxa.replace.image('gif')\n", encoding="utf-8"
            )
            (plugin_dir / "req_local_gif.js").write_text(
                "(input) => ({ response: $fluxa.replace.image('gif') })\n", encoding="utf-8"
            )
            (plugin_dir / "bad_fmt.js").write_text(
                "(input) => ({ media: 'image/avif' })\n", encoding="utf-8"
            )
            (plugin_dir / "bad_conflict.js").write_text(
                "(input) => ({ ...$fluxa.replace.image('gif'), body: 'oops' })\n", encoding="utf-8"
            )
            (plugin_dir / "bad_204.js").write_text(
                "(input) => ({ status: 204, ...$fluxa.replace.image('gif') })\n", encoding="utf-8"
            )
            (plugin_dir / "bad_req_top.js").write_text(
                "(input) => $fluxa.replace.image('gif')\n", encoding="utf-8"
            )
            (plugin_dir / "bad_req_206.js").write_text(
                "(input) => ({ response: { status: 206, ...$fluxa.replace.image('gif') } })\n",
                encoding="utf-8",
            )
            (plugin_dir / "bad_req_199.js").write_text(
                "(input) => ({ response: { status: 199, ...$fluxa.replace.image('gif') } })\n",
                encoding="utf-8",
            )
            (plugin_dir / "resp_206_gif.js").write_text(
                "(input) => ({ status: 206, ...$fluxa.replace.image('gif') })\n",
                encoding="utf-8",
            )
            (plugin_dir / "resp_200_gif.js").write_text(
                "(input) => ({ status: 200, ...$fluxa.replace.image('gif') })\n",
                encoding="utf-8",
            )
            (plugin_dir / "resp_pass.js").write_text(
                "(input) => ({})\n",
                encoding="utf-8",
            )

            def make_rules(js_name: str, phase: str) -> list[tuple[dict, list]]:
                url = "https://example.com/**"
                rule = {
                    "name": js_name,
                    "phase": phase,
                    "action": "script",
                    "url": [url],
                    "js": f"https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/MediaPlugin/{js_name}",
                }
                return [(rule, [vp.parse_url_pattern(url, "test")])]

            # 1. 响应返回 GIF 媒体替换，校验器预期原 JSON 不变时必须报错（不得回退 input_json 误判通过）
            errs: list[str] = []
            vp._run_cases(
                {
                    "script_cases": [
                        {
                            "name": "误判回退防护",
                            "phase": "response",
                            "url": "https://example.com/ad",
                            "input_json": '{"ok":true}',
                            "expected_json": '{"ok":true}',
                        }
                    ]
                },
                plugin_dir / "cases.yaml",
                plugin_dir,
                make_rules("resp_gif.js", "response"),
                errs,
            )
            self.assertTrue(any("媒体替换" in e for e in errs), errs)

            # 2. 响应返回 GIF 且样例使用 expect_media 时通过
            errs = []
            vp._run_cases(
                {
                    "script_cases": [
                        {
                            "name": "响应媒体断言通过",
                            "phase": "response",
                            "url": "https://example.com/ad",
                            "expect_media": "image/gif",
                        }
                    ]
                },
                plugin_dir / "cases.yaml",
                plugin_dir,
                make_rules("resp_gif.js", "response"),
                errs,
            )
            self.assertEqual(errs, [])

            # 3. 请求返回 {response: $fluxa.replace.image("gif")} 时默认 status=200，断言 200 与媒体类型均通过
            errs = []
            vp._run_cases(
                {
                    "script_cases": [
                        {
                            "name": "请求本地媒体默认200",
                            "phase": "request",
                            "url": "https://example.com/ad",
                            "expect_response_status": 200,
                            "expect_response_media": "image/gif",
                        }
                    ]
                },
                plugin_dir / "cases.yaml",
                plugin_dir,
                make_rules("req_local_gif.js", "request"),
                errs,
            )
            self.assertEqual(errs, [])

            # 4. 反例：未知格式、media+body 互斥、204 禁止 media、request 顶层 media 均被拒绝
            for js_name, phase, expected_msg in [
                ("bad_fmt.js", "response", "不支持的媒体类型"),
                ("bad_conflict.js", "response", "互斥"),
                ("bad_204.js", "response", "204"),
                ("bad_req_top.js", "request", "request 阶段顶层禁止"),
            ]:
                errs = []
                vp._run_cases(
                    {
                        "script_cases": [
                            {
                                "name": js_name,
                                "phase": phase,
                                "url": "https://example.com/ad",
                                "expect_media": "image/gif",
                            }
                        ]
                    },
                    plugin_dir / "cases.yaml",
                    plugin_dir,
                    make_rules(js_name, phase),
                    errs,
                )
                self.assertTrue(any(expected_msg in e for e in errs), f"{js_name}: {errs}")

            # 5. 请求返回本地媒体响应但样例只断言原 JSON 不变时必须报错（不得跳过本地响应分支）
            errs = []
            vp._run_cases(
                {
                    "script_cases": [
                        {
                            "name": "请求本地响应防误判",
                            "phase": "request",
                            "url": "https://example.com/ad",
                            "input_json": '{"ok":true}',
                            "expected_json": '{"ok":true}',
                        }
                    ]
                },
                plugin_dir / "cases.yaml",
                plugin_dir,
                make_rules("req_local_gif.js", "request"),
                errs,
            )
            self.assertTrue(any("本地 response" in e for e in errs), errs)

            # 6. 请求返回 206 / 199 等非法本地响应状态码，即使只断言 expect_response_media 也必须拒绝
            for js_name in ("bad_req_206.js", "bad_req_199.js"):
                errs = []
                vp._run_cases(
                    {
                        "script_cases": [
                            {
                                "name": js_name,
                                "phase": "request",
                                "url": "https://example.com/ad",
                                "expect_response_media": "image/gif",
                            }
                        ]
                    },
                    plugin_dir / "cases.yaml",
                    plugin_dir,
                    make_rules(js_name, "request"),
                    errs,
                )
                self.assertTrue(any("status 非法" in e for e in errs), f"{js_name}: {errs}")

            # 7. response 阶段返回嵌套 response 对象必须被拒绝
            errs = []
            vp._run_cases(
                {
                    "script_cases": [
                        {
                            "name": "响应阶段禁止嵌套response",
                            "phase": "response",
                            "url": "https://example.com/ad",
                            "expect_response_status": 200,
                            "expect_response_media": "image/gif",
                        }
                    ]
                },
                plugin_dir / "cases.yaml",
                plugin_dir,
                make_rules("req_local_gif.js", "response"),
                errs,
            )
            self.assertTrue(any("response 阶段禁止返回嵌套 response" in e for e in errs), errs)

            # 8. response 阶段 206 部分响应约束：200->206、206->200、206 媒体替换均拒绝；非媒体 206 透传保留通过
            for js_name, orig_status, expected_msg in [
                ("resp_206_gif.js", 200, "206"),
                ("resp_200_gif.js", 206, "206"),
                ("resp_gif.js", 206, "206"),
            ]:
                errs = []
                vp._run_cases(
                    {
                        "script_cases": [
                            {
                                "name": f"{js_name}_{orig_status}",
                                "phase": "response",
                                "status": orig_status,
                                "url": "https://example.com/ad",
                                "expect_media": "image/gif",
                            }
                        ]
                    },
                    plugin_dir / "cases.yaml",
                    plugin_dir,
                    make_rules(js_name, "response"),
                    errs,
                )
                self.assertTrue(any(expected_msg in e for e in errs), f"{js_name} ({orig_status}): {errs}")

            errs = []
            vp._run_cases(
                {
                    "script_cases": [
                        {
                            "name": "合法206透传",
                            "phase": "response",
                            "status": 206,
                            "url": "https://example.com/ad",
                            "expect_output_empty": True,
                        }
                    ]
                },
                plugin_dir / "cases.yaml",
                plugin_dir,
                make_rules("resp_pass.js", "response"),
                errs,
            )
            self.assertEqual(errs, [])

    def test_strict_typescript_js_typechecking(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tdir = Path(tmp)

            # 1. 合法严格类型脚本通过
            ok_req = tdir / "ok_req.js"
            ok_req.write_text(
                "/** @type {FluxaRequestHandler} */\n"
                "(input) => {\n"
                "  const key = $fluxa.input.name('API Key');\n"
                "  if (!key || !input.url) return {};\n"
                "  return { response: $fluxa.replace.image('gif') };\n"
                "}\n",
                encoding="utf-8",
            )
            ok_resp = tdir / "ok_resp.js"
            ok_resp.write_text(
                "/** @type {FluxaResponseHandler} */\n"
                "(input) => {\n"
                "  if (!input.body) return {};\n"
                "  return { status: 200, body: input.body };\n"
                "}\n",
                encoding="utf-8",
            )
            ok_errs: list[str] = []
            vp.check_js_scripts_with_tsc([(ok_req, "request"), (ok_resp, "response")], ok_errs)
            self.assertEqual(ok_errs, [])

            # 2. 各类严格 TS 违规均应被拒绝并映射回原文件路径与行号
            bad_cases = [
                ("implicit_any.js", "response", "(input) => {\n  const fn = (x) => x;\n  return { body: String(fn(input.status)) };\n}\n", "TS7006"),
                ("bad_status_type.js", "response", "(input) => (input.status > 0 ? { status: '200' } : {})\n", "TS2322"),
                ("req_top_media.js", "request", "(input) => { if (input.url) return $fluxa.replace.image('gif'); return {}; }\n", "TS2322"),
                ("bad_fluxa_api.js", "response", "(input) => { const v = $fluxa.switch.name(123); return v && input.body ? {} : {}; }\n", "TS2345"),
                ("bad_media_fmt.js", "response", "(input) => (input.status ? $fluxa.replace.image('avif') : {})\n", "TS2345"),
                ("node_global.js", "response", "(input) => (input.status && process.env ? {} : {})\n", "TS2591"),
                ("dom_global.js", "response", "(input) => (input.status && window.location ? {} : {})\n", "TS2304"),
                ("unused_local.js", "response", "(input) => { const unused = 1; return input.body ? {} : {}; }\n", "TS6133"),
                (
                    "pb_missing_format.js",
                    "response",
                    "(input) => (input.bodyBase64 ? { bodyBase64: $fluxa.protobuf.editBase64(input.bodyBase64, { 'remove-fields': [1] }) } : {})\n",
                    "TS2345",
                ),
                (
                    "pb_bad_filter.js",
                    "response",
                    "(input) => (input.bodyBase64 ? { bodyBase64: $fluxa.protobuf.editBase64(input.bodyBase64, { format: 'message', 'filter-messages': [{ path: [1], field: 2, equals: 'ad', mode: 'drop' }] }) } : {})\n",
                    "TS2322",
                ),
            ]
            for filename, phase, code, expected_ts_code in bad_cases:
                with self.subTest(case=filename):
                    f = tdir / filename
                    f.write_text(code, encoding="utf-8")
                    errs: list[str] = []
                    vp.check_js_scripts_with_tsc([(f, phase)], errs)
                    joined = "\n".join(errs)
                    self.assertTrue(errs, f"expected TS error for {filename}")
                    self.assertIn(expected_ts_code, joined, joined)
                    self.assertIn(str(f.resolve()), joined, joined)

    def test_protobuf_grpc_unsigned_frame_length_and_unsupported_ops(self) -> None:
        import base64
        import subprocess

        with tempfile.TemporaryDirectory() as tmp:
            js_grpc = Path(tmp) / "grpc_edit.js"
            js_grpc.write_text(
                "(input) => { if (typeof input.body !== 'undefined') throw new Error('unexpected text body'); "
                "return { bodyBase64: $fluxa.protobuf.editBase64(input.bodyBase64, { format: 'grpc', 'remove-fields': [7] }) }; }\n",
                encoding="utf-8",
            )
            valid_frame = b"\x00\x00\x00\x00\x08\x0a\x02ok\x3a\x02ad"
            # 1. 高位为 1 的帧长 (0x80000000)、截断帧、第 2 帧截断的多帧均须立即抛解析错（排除 TimeoutExpired）且不产生部分改写
            for bad_bytes in [
                b"\x00\x80\x00\x00\x00\x0a\x02ok",
                b"\x00\x00\x00\x00\x09short",
                valid_frame + b"\x00\x00\x00\x00\x05ab",
            ]:
                with self.assertRaises(subprocess.CalledProcessError) as ctx:
                    vp._run_js_script(
                        js_grpc,
                        {
                            "url": "https://example.com/grpc",
                            "content-type": "application/grpc",
                            "input_body_base64": base64.b64encode(bad_bytes).decode(),
                        },
                        "response",
                    )
                self.assertIn("truncated grpc", ctx.exception.stderr)

            # 2. 空帧 (00 00 00 00 00) 原样返回不崩溃
            empty_frame_b64 = base64.b64encode(b"\x00\x00\x00\x00\x00").decode()
            out_empty = vp._run_js_script(
                js_grpc,
                {
                    "url": "https://example.com/grpc",
                    "content-type": "application/grpc",
                    "input_body_base64": empty_frame_b64,
                },
                "response",
            )
            self.assertEqual(out_empty["bodyBase64"], empty_frame_b64)

            # 3. 合法多帧编辑：第 1 帧移除字段 7，第 2 帧无字段 7 原样保留
            frame2 = b"\x00\x00\x00\x00\x04\x0a\x02hi"
            multi_in = base64.b64encode(valid_frame + frame2).decode()
            multi_exp = base64.b64encode(b"\x00\x00\x00\x00\x04\x0a\x02ok" + frame2).decode()
            out_multi = vp._run_js_script(
                js_grpc,
                {
                    "url": "https://example.com/grpc",
                    "content-type": "application/grpc",
                    "input_body_base64": multi_in,
                },
                "response",
            )
            self.assertEqual(out_multi["bodyBase64"], multi_exp)

            # 4. 未知/未支持的 protobuf 选项必须显式抛错，不得静默跳过
            js_bad_opt = Path(tmp) / "bad_opt.js"
            js_bad_opt.write_text(
                "(input) => ({ bodyBase64: $fluxa.protobuf.editBase64(input.bodyBase64, { format: 'message', 'unknown-op': [1] }) })\n",
                encoding="utf-8",
            )
            with self.assertRaises(subprocess.CalledProcessError) as ctx:
                vp._run_js_script(
                    js_bad_opt,
                    {
                        "url": "https://example.com/pb",
                        "content-type": "application/x-protobuf",
                        "input_body_base64": "CgJvazoCYWQ=",
                    },
                    "response",
                )
            self.assertIn("Unsupported protobuf option", ctx.exception.stderr)

            # 5. R6 回归：filter-messages 严格按最后同号标量匹配、拒绝 wire 类型冲突、支持 fixed32/fixed64
            # 重复类型字段 [field 1 = 5, field 1 = 1] -> 最后值为 1 != 5，删除类型 5 时必须保留该卡片
            js_last = Path(tmp) / "filter_last.js"
            js_last.write_text(
                "(input) => ({ bodyBase64: $fluxa.protobuf.editBase64(input.bodyBase64, "
                "{ format: 'message', 'filter-messages': [{ path: [1], field: 1, equals: { varint: 5 }, mode: 'remove-matching' }] }) })\n",
                encoding="utf-8",
            )
            last_wins_card = b"\x0a\x04\x08\x05\x08\x01"
            last_wins_b64 = base64.b64encode(last_wins_card).decode()
            out_last = vp._run_js_script(
                js_last,
                {
                    "url": "https://example.com/pb",
                    "content-type": "application/x-protobuf",
                    "input_body_base64": last_wins_b64,
                },
                "response",
            )
            self.assertEqual(out_last["bodyBase64"], last_wins_b64)

            # wire 类型不符（field 1 为 length-delimited 字符串而非 varint）必须抛错
            wire_mismatch_card = b"\x0a\x04\x0a\x02ad"
            with self.assertRaises(subprocess.CalledProcessError) as ctx:
                vp._run_js_script(
                    js_last,
                    {
                        "url": "https://example.com/pb",
                        "content-type": "application/x-protobuf",
                        "input_body_base64": base64.b64encode(wire_mismatch_card).decode(),
                    },
                    "response",
                )
            self.assertIn("wire mismatch", ctx.exception.stderr)

            # fixed32 / fixed64 过滤匹配
            js_fixed = Path(tmp) / "filter_fixed.js"
            js_fixed.write_text(
                "(input) => ({ bodyBase64: $fluxa.protobuf.editBase64(input.bodyBase64, "
                "{ format: 'message', 'filter-messages': ["
                "{ path: [1], field: 1, equals: { fixed32: 42 }, mode: 'remove-matching' },"
                "{ path: [2], field: 1, equals: { fixed64: 99 }, mode: 'remove-matching' }"
                "] }) })\n",
                encoding="utf-8",
            )
            f32_hit = b"\x0a\x05\x0d" + (42).to_bytes(4, "little")
            f32_keep = b"\x0a\x05\x0d" + (7).to_bytes(4, "little")
            f64_hit = b"\x12\x09\x09" + (99).to_bytes(8, "little")
            f64_keep = b"\x12\x09\x09" + (8).to_bytes(8, "little")
            out_fixed = vp._run_js_script(
                js_fixed,
                {
                    "url": "https://example.com/pb",
                    "content-type": "application/x-protobuf",
                    "input_body_base64": base64.b64encode(f32_hit + f32_keep + f64_hit + f64_keep).decode(),
                },
                "response",
            )
            self.assertEqual(out_fixed["bodyBase64"], base64.b64encode(f32_keep + f64_keep).decode())

            # 6. R6 回归：与 Core 精确对齐 gRPC MIME（仅 application/grpc 与 application/grpc+proto 固定 bodyBase64，grpc+json 与 grpc-web 按 UTF-8 提供 body）
            js_ct = Path(tmp) / "check_ct.js"
            js_ct.write_text(
                "(input) => ({ hasBody: typeof input.body === 'string', hasB64: typeof input.bodyBase64 === 'string' })\n",
                encoding="utf-8",
            )
            for ct, expected in [
                ("application/grpc", {"hasBody": False, "hasB64": True}),
                ("application/grpc+proto", {"hasBody": False, "hasB64": True}),
                ("application/grpc+json", {"hasBody": True, "hasB64": False}),
                ("application/grpc-web", {"hasBody": True, "hasB64": False}),
            ]:
                out_ct = vp._run_js_script(
                    js_ct,
                    {
                        "url": "https://example.com/grpc",
                        "content-type": ct,
                        "input_body": "hello",
                    },
                    "response",
                )
                self.assertEqual(out_ct, expected, ct)

    def test_rejects_top_level_rules_and_scripts_and_unknown_mitm_keys(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            pdir = Path(tmp) / "BadTop"
            pdir.mkdir()
            (pdir / "README.md").write_text(
                "使用方式 受影响域名 HTTPS 解密 已知限制 停用方式 回归样例", encoding="utf-8"
            )
            (pdir / "cases.yaml").write_text("should_match: []\n", encoding="utf-8")
            (pdir / "BadTop.plugin.yaml").write_text(
                "# name: BadTop\n"
                "# description: Desc\n"
                "mitm:\n"
                "  enabled: true\n"
                "  exclude-hosts:\n"
                "    - other.example.com\n"
                "  bypass:\n"
                "    - '*'\n"
                "  hosts:\n"
                "    - api.example.com\n"
                "rules:\n"
                "  - DOMAIN,api.example.com,DIRECT\n"
                "scripts:\n"
                "  - name: legacy\n"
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
            self.assertIn("不支持顶层 rules", joined)
            self.assertIn("不支持顶层 scripts", joined)
            self.assertIn("mitm 包含未知字段", joined)
            self.assertIn("mitm.bypass 包含非法域名", joined)

    def test_rejects_protected_headers_and_invalid_body_and_declarative_protobuf(self) -> None:
        for rule, expected_msg in [
            (
                {
                    "action": "modify-request",
                    "request": {"headers": {"set": {"Host": "api.example.com"}, "remove": ["Content-Length"]}},
                },
                "受保护",
            ),
            (
                {
                    "action": "respond",
                    "response": {"status": 200, "body": {"text": "hi", "file": "image"}},
                },
                "互斥",
            ),
            (
                {
                    "action": "modify-response",
                    "response": {"body": {"file": "audio"}},
                },
                "仅允许 'image' 或 'video'",
            ),
        ]:
            with self.subTest(rule=rule):
                errs: list[str] = []
                vp._validate_rewrite_fields(rule, "rule", errs)
                self.assertTrue(any(expected_msg in e for e in errs), errs)

        with tempfile.TemporaryDirectory() as tmp:
            pdir = Path(tmp) / "RemovedPb"
            pdir.mkdir()
            (pdir / "README.md").write_text(
                "使用方式 受影响域名 HTTPS 解密 已知限制 停用方式 回归样例", encoding="utf-8"
            )
            (pdir / "cases.yaml").write_text("should_match: []\n", encoding="utf-8")
            (pdir / "RemovedPb.plugin.yaml").write_text(
                "# name: RemovedPb\n"
                "# description: Desc\n"
                "mitm:\n"
                "  enabled: true\n"
                "  hosts:\n"
                "    - api.example.com\n"
                "rewrites:\n"
                "  - name: pb\n"
                "    url: https://api.example.com/v1\n"
                "    phase: response\n"
                "    action: modify-response\n"
                "    response:\n"
                "      protobuf:\n"
                "        format: message\n"
                "        remove-fields: [1]\n",
                encoding="utf-8",
            )
            errs, _ = vp.validate_plugin_dir(pdir)
            self.assertTrue(any("已移除声明式 response.protobuf" in e for e in errs), errs)

    def test_script_cases_enforce_core_output_and_grpc_constraints(self) -> None:
        import base64

        with tempfile.TemporaryDirectory() as tmp:
            plugin_dir = Path(tmp) / "plugin" / "CoreStrict"
            plugin_dir.mkdir(parents=True)
            bad_frame = base64.b64encode(b"\x00\x00\x00\x00\x09hi").decode()
            scripts = {
                "unknown_key.js": "(input) => ({ bogus: 1 })\n",
                "both_bodies.js": "(input) => ({ body: 'a', bodyBase64: 'YQ==' })\n",
                "resp_method.js": "(input) => ({ method: 'POST' })\n",
                "req_status.js": "(input) => ({ status: 200 })\n",
                "protected_hdr.js": "(input) => ({ headers: [{ name: 'Content-Length', value: '5' }] })\n",
                "grpc_text.js": "(input) => ({ body: 'nope' })\n",
                "grpc_status.js": "(input) => ({ status: 201 })\n",
                "grpc_bad_frame.js": f"(input) => ({{ bodyBase64: '{bad_frame}' }})\n",
            }
            for fname, code in scripts.items():
                (plugin_dir / fname).write_text(code, encoding="utf-8")

            def run_one(fname: str, phase: str, ct: str = "application/json") -> list[str]:
                url = "https://example.com/**"
                rule = {
                    "name": fname,
                    "phase": phase,
                    "action": "script",
                    "url": [url],
                    "js": f"{vp.REPO_RAW_PREFIX}plugin/CoreStrict/{fname}",
                }
                errs: list[str] = []
                vp._run_cases(
                    {
                        "script_cases": [
                            {
                                "name": fname,
                                "phase": phase,
                                "url": "https://example.com/ad",
                                "content-type": ct,
                                "input_json": "{}",
                                "expected_json": "{}",
                            }
                        ]
                    },
                    plugin_dir / "cases.yaml",
                    plugin_dir,
                    [(rule, [vp.parse_url_pattern(url, "test")])],
                    errs,
                )
                return errs

            for fname, phase, ct, expected_msg in [
                ("unknown_key.js", "response", "application/json", "未知字段"),
                ("both_bodies.js", "response", "application/json", "互斥"),
                ("resp_method.js", "response", "application/json", "请求专属字段"),
                ("req_status.js", "request", "application/json", "request 阶段顶层禁止返回"),
                ("protected_hdr.js", "response", "application/json", "受保护"),
                ("grpc_text.js", "response", "application/grpc", "bodyBase64"),
                ("grpc_status.js", "response", "application/grpc+proto", "状态码"),
                ("grpc_bad_frame.js", "response", "application/grpc", "帧长度"),
            ]:
                with self.subTest(case=fname):
                    errs = run_one(fname, phase, ct)
                    self.assertTrue(any(expected_msg in e for e in errs), f"{fname}: {errs}")

    def test_repository_plugins_pass(self) -> None:
        self.assertEqual(vp.main(["--root", str(ROOT)]), 0)


if __name__ == "__main__":
    unittest.main()
