"""规则集校验工具与跨资源语义测试。"""

from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "scripts"))

from subscriptions import CDN_PREFIX, REPO_RAW_PREFIX
import validate_rules as vr  # noqa: E402


class ValidateRulesTests(unittest.TestCase):
    def test_supported_suffix_count_matches_core(self) -> None:
        self.assertEqual(len(vr.SUPPORTED_SUFFIXES), 304)

    def test_keyword_matching_semantics(self) -> None:
        rule = vr.ParsedRule(1, "domain-keyword,example", "domain-keyword", "example")
        self.assertTrue(vr.rule_matches_target(rule, "example.com"))
        self.assertTrue(vr.rule_matches_target(rule, "api.example.com"))
        self.assertTrue(vr.rule_matches_target(rule, "example.co.uk"))
        self.assertFalse(vr.rule_matches_target(rule, "myexample.com"))
        self.assertFalse(vr.rule_matches_target(rule, "example.other.com"))
        self.assertFalse(vr.rule_matches_target(rule, "example.invalid"))
        self.assertFalse(vr.rule_matches_target(rule, "example.ai"))

    def test_private_suffix_boundary(self) -> None:
        # github.io 在 Core 白名单中属于私有后缀，demo.github.io 的可注册标签是 demo 而非 github。
        kw_github = vr.ParsedRule(1, "domain-keyword,github", "domain-keyword", "github")
        self.assertTrue(vr.rule_matches_target(kw_github, "github.com"))
        self.assertTrue(vr.rule_matches_target(kw_github, "api.github.com"))
        self.assertFalse(vr.rule_matches_target(kw_github, "demo.github.io"))

        suffix_gh_io = vr.ParsedRule(2, "domain-suffix,github.io", "domain-suffix", "github.io")
        self.assertTrue(vr.rule_matches_target(suffix_gh_io, "demo.github.io"))

    def test_reject_policy_forbids_suffix_and_keyword(self) -> None:
        path = Path("reject.yaml")
        _, err_kw = vr.validate_rule(1, "domain-keyword,ads", "reject", path)
        _, err_sf = vr.validate_rule(2, "domain-suffix,ads.example.com", "reject", path)
        _, err_dm = vr.validate_rule(3, "domain,ads.example.com", "reject", path)
        self.assertTrue(err_kw)
        self.assertTrue(err_sf)
        self.assertFalse(err_dm)

    def test_policy_column_rejected(self) -> None:
        path = Path("direct.yaml")
        _, errs = vr.validate_rule(1, "domain-keyword,baidu,direct", "direct", path)
        self.assertTrue(errs)

    def test_redundant_domain_detected(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "demo"
            root.mkdir()
            (root / "README.md").write_text("# demo\n", encoding="utf-8")
            (root / "demo.yaml").write_text(
                'rules:\n  - "domain-keyword,example"\n  - "domain,api.example.com"\n',
                encoding="utf-8",
            )
            (root / "cases.yaml").write_text(
                'policy: direct\nrules_file: demo.yaml\nshould_match:\n  - "example.com"\nshould_not_match:\n  - "other.com"\n',
                encoding="utf-8",
            )
            _, _, errors = vr.validate_ruleset_dir(root)
            self.assertTrue(any("冗余规则" in e for e in errors))

    def test_flexible_policy_allowed_without_cross_policy_conflict(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            rules_root = root / "rules"
            rows = []
            for name, policy, rule, sample in (
                ("Apple", "flexible", "domain-keyword,apple", "apple.news"),
                ("Apple-PROXY", "proxy", "domain-suffix,apple.news", "apple.news"),
                ("Apple-DIRECT", "direct", "domain,time.apple.com", "time.apple.com"),
            ):
                d = rules_root / name
                d.mkdir(parents=True)
                (d / f"{name}.yaml").write_text(f'rules:\n  - "{rule}"\n', encoding="utf-8")
                url = f"{CDN_PREFIX}rules/{name}/{name}.yaml"
                rows.append(f"| [{name}](rules/{name}/README.md) | `{url}` |")
                (d / "README.md").write_text(
                    f"# {name}\n{url}\n{REPO_RAW_PREFIX}rules/{name}/cases.yaml\n", encoding="utf-8"
                )
                (d / "cases.yaml").write_text(
                    f"policy: {policy}\nrules_file: {name}.yaml\nshould_match:\n  - \"{sample}\"\nshould_not_match:\n  - \"example.invalid\"\n",
                    encoding="utf-8",
                )
            (root / "README.md").write_text("\n".join(rows))
            self.assertEqual(vr.main(["--root", str(root)]), 0)

    def test_repository_rulesets_pass(self) -> None:
        self.assertEqual(vr.main(["--root", str(REPO_ROOT)]), 0)


if __name__ == "__main__":
    unittest.main()
