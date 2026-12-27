#!/usr/bin/env python3
"""FLUXA Network Toolbox 规则集校验工具。

与 FLUXA Core (`Core/src/resources/providers/document.rs` 及 `Core/src/routing/matching/router.rs`)
保持一致的语法与匹配语义校验，零外部依赖，供本地与 CI 共用。
"""

from __future__ import annotations

import argparse
import ipaddress
import re
import subprocess
import sys
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

if __package__:
    from .subscriptions import validate_documents
else:
    from subscriptions import validate_documents

# 与 FLUXA Core `Core/src/routing/matching/router.rs` 中 SUPPORTED_SUFFIXES（304 项，绑定 psl = "=2.1.238"）同步。
SUPPORTED_SUFFIXES: frozenset[str] = frozenset(
    {
        "ac.uk", "academy", "ae", "aero", "agency", "app", "appspot.com", "ar",
        "art", "asia", "at", "au", "auto", "azurewebsites.net", "bank", "bar",
        "basketball", "bd", "be", "beer", "bid", "bike", "biz", "blog",
        "blogspot.com", "br", "bubbleapps.io", "business", "ca", "cafe",
        "camera", "care", "cars", "cat", "cc", "center", "ch", "charity",
        "chat", "church", "city", "cl", "click", "clinic", "cloud",
        "cloudfront.net", "club", "cn", "co", "co.at", "co.id", "co.il",
        "co.in", "co.jp", "co.ke", "co.kr", "co.nz", "co.th", "co.uk",
        "co.za", "coffee", "com", "com.ar", "com.au", "com.bd", "com.br",
        "com.cn", "com.eg", "com.es", "com.hk", "com.mx", "com.my", "com.ng",
        "com.ph", "com.pk", "com.pl", "com.ru", "com.sa", "com.sg", "com.tr",
        "com.tw", "com.ua", "com.vn", "community", "company", "computer",
        "consulting", "coop", "cricket", "csb.app", "cy", "cz", "dating",
        "de", "deno.dev", "design", "dev", "diet", "digital", "directory",
        "dk", "doctor", "download", "duckdns.org", "dyndns.org", "edu",
        "education", "ee", "eg", "email", "es", "estate", "eu", "events",
        "farm", "fi", "finance", "financial", "firebaseapp.com", "fish",
        "fitness", "flights", "fly.dev", "food", "football", "forum",
        "foundation", "fr", "fun", "gallery", "game", "games", "garden",
        "github.io", "gitlab.io", "golf", "gov", "gov.uk", "gr", "graphics",
        "group", "health", "herokuapp.com", "hk", "hockey", "homes",
        "hospital", "host", "house", "hr", "hu", "icu", "id", "ie", "il",
        "in", "info", "institute", "insurance", "int", "io", "is", "it",
        "jobs", "jp", "ke", "kitchen", "kr", "land", "law", "lawyer", "legal",
        "life", "link", "live", "loan", "lt", "lu", "lv", "marketing", "me",
        "media", "menu", "mil", "mobi", "moe", "mt", "museum", "music", "mx",
        "my", "myshopify.com", "name", "ne.jp", "net", "net.au", "net.br",
        "net.cn", "netlify.app", "network", "news", "ng", "ngrok-free.app",
        "ngrok.io", "nl", "no", "notion.site", "now.sh", "nz", "one",
        "online", "onrender.com", "or.at", "or.jp", "org", "org.au", "org.cn",
        "org.uk", "page", "pages.dev", "ph", "photo", "pics", "pizza", "pk",
        "pl", "post", "press", "pro", "properties", "pt", "pub", "r2.dev",
        "racing", "realestate", "recipes", "rentals", "replit.dev",
        "restaurant", "review", "reviews", "ro", "ru", "run",
        "s3.amazonaws.com", "sa", "school", "services", "sg", "shop", "si",
        "site", "sk", "ski", "soccer", "social", "software", "solutions",
        "space", "store", "studio", "surf", "surge.sh", "systems", "taxi",
        "team", "tech", "tel", "tennis", "th", "tickets", "today", "top",
        "tours", "town", "tr", "travel", "trycloudflare.com", "tv", "tw",
        "ua", "uk", "university", "us", "vercel.app", "video", "vip", "vn",
        "web.app", "webflow.io", "website", "wiki", "win", "wine",
        "wixsite.com", "work", "workers.dev", "works", "world", "xxx", "xyz",
        "yoga", "zeabur.app", "zone",
    }
)

KEYWORD_RE = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")
GEOIP_RE = re.compile(r"^[A-Z]{2}$")
ALLOWED_TYPES = frozenset(
    {"domain", "domain-suffix", "domain-keyword", "ip-cidr", "geoip", "port", "protocol"}
)
REJECT_ALLOWED_TYPES = frozenset({"domain", "ip-cidr", "port", "protocol"})
POLICY_TOKENS = frozenset({"direct", "reject", "proxy"})


@dataclass(frozen=True)
class ParsedRule:
    line_no: int
    raw: str
    kind: str
    value: str
    extra: str | None = None


def _strip_comment(line: str) -> str:
    in_single = False
    in_double = False
    for idx, ch in enumerate(line):
        if ch == "'" and not in_double:
            in_single = not in_single
        elif ch == '"' and not in_single:
            in_double = not in_double
        elif ch == "#" and not in_single and not in_double:
            if idx == 0 or line[idx - 1].isspace():
                return line[:idx]
    return line


def _unquote(scalar: str, path: Path, line_no: int) -> str:
    s = scalar.strip()
    if not s:
        raise ValueError(f"{path}:{line_no}: 空值")
    if s[0] in ("'", '"'):
        quote = s[0]
        if len(s) < 2 or s[-1] != quote:
            raise ValueError(f"{path}:{line_no}: 引号未闭合: {scalar!r}")
        inner = s[1:-1]
        if quote == '"' and "\\" in inner:
            raise ValueError(f"{path}:{line_no}: 规则条目不应包含转义符: {scalar!r}")
        return inner
    return s


def parse_ruleset_yaml(text: str, path: Path) -> list[tuple[int, str]]:
    """严格解析远程规则集 YAML：仅允许唯一根键 `rules:` 及其字符串列表。"""
    entries: list[tuple[int, str]] = []
    seen_rules_key = False
    in_rules = False

    for line_no, raw_line in enumerate(text.splitlines(), start=1):
        if "\t" in raw_line:
            raise ValueError(f"{path}:{line_no}: 禁止使用制表符缩进")
        stripped = _strip_comment(raw_line).rstrip()
        if not stripped.strip():
            continue

        indent = len(stripped) - len(stripped.lstrip(" "))
        content = stripped.lstrip(" ")

        if indent == 0:
            if content == "rules:":
                if seen_rules_key:
                    raise ValueError(f"{path}:{line_no}: 重复根字段 rules")
                seen_rules_key = True
                in_rules = True
                continue
            raise ValueError(f"{path}:{line_no}: 仅允许根字段 rules，发现: {content!r}")

        if not in_rules:
            raise ValueError(f"{path}:{line_no}: rules 之外出现缩进内容")

        if not content.startswith("- "):
            raise ValueError(f"{path}:{line_no}: rules 列表项必须以 '- ' 开头: {content!r}")

        value = _unquote(content[2:], path, line_no)
        entries.append((line_no, value))

    if not seen_rules_key:
        raise ValueError(f"{path}: 缺少根字段 rules")
    if not entries:
        raise ValueError(f"{path}: rules 列表为空")
    return entries


def parse_cases_yaml(text: str, path: Path) -> dict[str, object]:
    """解析 rules/<name>/cases.yaml（标量字段 + 列表字段）。"""
    result: dict[str, object] = {}
    current_list_key: str | None = None

    for line_no, raw_line in enumerate(text.splitlines(), start=1):
        if "\t" in raw_line:
            raise ValueError(f"{path}:{line_no}: 禁止使用制表符缩进")
        stripped = _strip_comment(raw_line).rstrip()
        if not stripped.strip():
            continue

        indent = len(stripped) - len(stripped.lstrip(" "))
        content = stripped.lstrip(" ")

        if indent == 0:
            current_list_key = None
            if ":" not in content:
                raise ValueError(f"{path}:{line_no}: 无效键值对: {content!r}")
            key, rest = content.split(":", 1)
            key = key.strip()
            rest = rest.strip()
            if key in result:
                raise ValueError(f"{path}:{line_no}: 重复字段 {key}")
            if rest == "":
                result[key] = []
                current_list_key = key
            else:
                result[key] = _unquote(rest, path, line_no)
        else:
            if current_list_key is None or not content.startswith("- "):
                raise ValueError(f"{path}:{line_no}: 无效列表项: {content!r}")
            lst = result[current_list_key]
            assert isinstance(lst, list)
            lst.append(_unquote(content[2:], path, line_no))

    return result


def is_valid_normalized_domain(value: str) -> bool:
    if not value or len(value) > 253 or value.startswith(".") or value.endswith("."):
        return False
    try:
        ipaddress.ip_address(value)
        return False
    except ValueError:
        pass
    labels = value.split(".")
    for label in labels:
        if not KEYWORD_RE.match(label):
            return False
    return True


def validate_rule(
    line_no: int, raw: str, policy: str, path: Path
) -> tuple[ParsedRule | None, list[str]]:
    errors: list[str] = []
    parts = [p.strip() for p in raw.split(",")]
    if any(p != orig for p, orig in zip(parts, raw.split(","))):
        errors.append(f"{path}:{line_no}: 规则字段包含多余空白: {raw!r}")
    if len(parts) < 2 or len(parts) > 3:
        errors.append(f"{path}:{line_no}: 远程规则仅允许 2 或 3 段（禁止携带策略列）: {raw!r}")
        return None, errors

    kind = parts[0]
    if kind != kind.lower():
        errors.append(f"{path}:{line_no}: 规则类型必须小写: {raw!r}")
    if kind not in ALLOWED_TYPES:
        errors.append(f"{path}:{line_no}: 不支持的规则类型 {kind!r}: {raw!r}")
        return None, errors
    if policy == "reject" and kind not in REJECT_ALLOWED_TYPES:
        errors.append(
            f"{path}:{line_no}: reject 规则集禁止使用 {kind!r}（仅允许 domain/ip-cidr/port/protocol）"
        )
        return None, errors

    if kind == "domain-keyword":
        if len(parts) != 2:
            errors.append(f"{path}:{line_no}: domain-keyword 仅允许 2 段: {raw!r}")
            return None, errors
        if not KEYWORD_RE.match(parts[1]):
            errors.append(
                f"{path}:{line_no}: domain-keyword 必须为 1-63 位小写 ASCII 字母/数字/连字符且首尾非连字符: {parts[1]!r}"
            )
            return None, errors
        return ParsedRule(line_no, raw, kind, parts[1]), errors

    if kind in ("domain", "domain-suffix"):
        if len(parts) != 2:
            errors.append(f"{path}:{line_no}: {kind} 仅允许 2 段: {raw!r}")
            return None, errors
        if not is_valid_normalized_domain(parts[1]):
            errors.append(f"{path}:{line_no}: 无效规范化域名: {parts[1]!r}")
            return None, errors
        return ParsedRule(line_no, raw, kind, parts[1]), errors

    if kind == "ip-cidr":
        if len(parts) != 2:
            errors.append(f"{path}:{line_no}: ip-cidr 仅允许 2 段: {raw!r}")
            return None, errors
        if "/" not in parts[1]:
            errors.append(f"{path}:{line_no}: ip-cidr 必须包含前缀长度: {parts[1]!r}")
            return None, errors
        try:
            net = ipaddress.ip_network(parts[1], strict=True)
        except ValueError as exc:
            errors.append(f"{path}:{line_no}: 无效或非规范 CIDR {parts[1]!r}: {exc}")
            return None, errors
        return ParsedRule(line_no, raw, kind, str(net)), errors

    if kind == "geoip":
        if len(parts) != 2 or not GEOIP_RE.match(parts[1]):
            errors.append(f"{path}:{line_no}: geoip 必须为 2 位大写国家代码: {raw!r}")
            return None, errors
        return ParsedRule(line_no, raw, kind, parts[1]), errors

    if kind == "port":
        if not parts[1].isdigit() or not (1 <= int(parts[1]) <= 65535):
            errors.append(f"{path}:{line_no}: 无效端口: {parts[1]!r}")
            return None, errors
        if len(parts) == 3:
            if parts[2] in POLICY_TOKENS:
                errors.append(f"{path}:{line_no}: 禁止携带策略列: {raw!r}")
                return None, errors
            return ParsedRule(line_no, raw, kind, parts[1], parts[2]), errors
        return ParsedRule(line_no, raw, kind, parts[1]), errors

    if kind == "protocol":
        if parts[1] not in ("tcp", "udp", "quic"):
            errors.append(f"{path}:{line_no}: 不支持的协议: {parts[1]!r}")
            return None, errors
        if len(parts) == 2:
            if policy != "reject":
                errors.append(f"{path}:{line_no}: 全域 protocol 仅允许用于 reject 规则集")
                return None, errors
            return ParsedRule(line_no, raw, kind, parts[1]), errors
        if parts[2] in POLICY_TOKENS:
            errors.append(f"{path}:{line_no}: 禁止携带策略列: {raw!r}")
            return None, errors
        return ParsedRule(line_no, raw, kind, parts[1], parts[2]), errors

    return None, errors


def resolve_supported_keyword(host: str) -> tuple[str, str] | None:
    """按 Core SUPPORTED_SUFFIXES 最长显式后缀规则解析 (registrable_label, suffix)。"""
    host = host.lower().rstrip(".")
    labels = host.split(".")
    if len(labels) < 2:
        return None
    # 从最长的候选后缀开始匹配（例如优先匹配 github.io、com.cn、co.uk，而非 io、cn、uk）。
    for idx in range(1, len(labels)):
        candidate_suffix = ".".join(labels[idx:])
        if candidate_suffix in SUPPORTED_SUFFIXES:
            return labels[idx - 1], candidate_suffix
    return None


def rule_matches_target(rule: ParsedRule, target: str) -> bool:
    """模拟 FLUXA Core 对单个域名或 IP 目标的匹配语义。"""
    try:
        ip_obj = ipaddress.ip_address(target)
    except ValueError:
        ip_obj = None

    if ip_obj is not None:
        if rule.kind != "ip-cidr":
            return False
        return ip_obj in ipaddress.ip_network(rule.value, strict=True)

    host = target.lower().rstrip(".")
    if rule.kind == "domain":
        return host == rule.value
    if rule.kind == "domain-suffix":
        return host == rule.value or host.endswith("." + rule.value)
    if rule.kind == "domain-keyword":
        resolved = resolve_supported_keyword(host)
        return resolved is not None and resolved[0] == rule.value
    return False


def matches_any(rules: Iterable[ParsedRule], target: str) -> ParsedRule | None:
    for rule in rules:
        if rule_matches_target(rule, target):
            return rule
    return None


def validate_ruleset_dir(ruleset_dir: Path) -> tuple[list[ParsedRule], dict[str, object], list[str]]:
    errors: list[str] = []
    name = ruleset_dir.name
    yaml_path = ruleset_dir / f"{name}.yaml"
    readme_path = ruleset_dir / "README.md"
    cases_path = ruleset_dir / "cases.yaml"

    for required in (yaml_path, readme_path, cases_path):
        if not required.is_file():
            errors.append(f"{ruleset_dir}: 缺少必需文件 {required.name}")

    if errors:
        return [], {}, errors

    try:
        cases = parse_cases_yaml(cases_path.read_text(encoding="utf-8"), cases_path)
    except ValueError as exc:
        return [], {}, [str(exc)]

    policy = cases.get("policy")
    if not isinstance(policy, str) or policy not in ("direct", "proxy", "reject", "flexible"):
        errors.append(f"{cases_path}: policy 必须为 direct / proxy / reject / flexible")
        policy = "direct"

    rules_file = cases.get("rules_file")
    if rules_file != yaml_path.name:
        errors.append(f"{cases_path}: rules_file 应为 {yaml_path.name!r}，实际为 {rules_file!r}")

    try:
        raw_entries = parse_ruleset_yaml(yaml_path.read_text(encoding="utf-8"), yaml_path)
    except ValueError as exc:
        return [], cases, [str(exc)]

    parsed_rules: list[ParsedRule] = []
    seen_exact: dict[str, int] = {}
    for line_no, raw in raw_entries:
        if raw in seen_exact:
            errors.append(
                f"{yaml_path}:{line_no}: 重复规则 {raw!r}（首次出现于第 {seen_exact[raw]} 行）"
            )
            continue
        seen_exact[raw] = line_no
        rule, rule_errors = validate_rule(line_no, raw, policy, yaml_path)
        errors.extend(rule_errors)
        if rule is not None:
            parsed_rules.append(rule)

    # 检查冗余的精确 domain（已被同文件内 domain-keyword 或 domain-suffix 覆盖）。
    broad_rules = [r for r in parsed_rules if r.kind in ("domain-keyword", "domain-suffix")]
    for rule in parsed_rules:
        if rule.kind == "domain":
            covered_by = matches_any(broad_rules, rule.value)
            if covered_by is not None:
                errors.append(
                    f"{yaml_path}:{rule.line_no}: 冗余规则 {rule.raw!r} 已被第 {covered_by.line_no} 行 {covered_by.raw!r} 覆盖"
                )

    should_match = cases.get("should_match")
    should_not_match = cases.get("should_not_match")
    if not isinstance(should_match, list) or not should_match:
        errors.append(f"{cases_path}: should_match 不能为空")
    else:
        for sample in should_match:
            if matches_any(parsed_rules, str(sample)) is None:
                errors.append(f"{cases_path}: 应命中样例未命中任何规则: {sample!r}")

    if not isinstance(should_not_match, list) or not should_not_match:
        errors.append(f"{cases_path}: should_not_match 不能为空")
    else:
        for sample in should_not_match:
            hit = matches_any(parsed_rules, str(sample))
            if hit is not None:
                errors.append(
                    f"{cases_path}: 不应命中样例误命中 {hit.raw!r}（第 {hit.line_no} 行）: {sample!r}"
                )

    return parsed_rules, cases, errors


def diff_against_git(repo_root: Path, yaml_path: Path, base_ref: str) -> str:
    rel = yaml_path.relative_to(repo_root).as_posix()
    proc = subprocess.run(
        ["git", "-C", str(repo_root), "show", f"{base_ref}:{rel}"],
        capture_output=True,
        text=True,
        check=False,
    )
    current = [raw for _, raw in parse_ruleset_yaml(yaml_path.read_text(encoding="utf-8"), yaml_path)]
    if proc.returncode != 0:
        return f"  基线对比({base_ref}): 新增规则集，共 {len(current)} 条"
    previous = [raw for _, raw in parse_ruleset_yaml(proc.stdout, yaml_path)]
    prev_set, curr_set = set(previous), set(current)
    added = [r for r in current if r not in prev_set]
    removed = [r for r in previous if r not in curr_set]
    return (
        f"  基线对比({base_ref}): 原 {len(previous)} -> 现 {len(current)} "
        f"(+{len(added)} / -{len(removed)})"
    )


def discover_ruleset_dirs(rules_root: Path) -> list[Path]:
    dirs: list[Path] = []
    if not rules_root.is_dir():
        return dirs
    for yaml_file in sorted(rules_root.rglob("*.yaml")):
        if yaml_file.name == f"{yaml_file.parent.name}.yaml":
            dirs.append(yaml_file.parent)
    return dirs


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="校验 FLUXA Network Toolbox 规则集")
    parser.add_argument(
        "--root",
        type=Path,
        default=Path(__file__).resolve().parent.parent,
        help="仓库根目录路径（默认自动推断）",
    )
    parser.add_argument(
        "--diff-base",
        type=str,
        default=None,
        help="可选：与指定 Git 引用对比增删与总量变化（例如 HEAD 或 origin/main）",
    )
    args = parser.parse_args(argv)

    repo_root: Path = args.root.resolve()
    rules_root = repo_root / "rules"
    ruleset_dirs = discover_ruleset_dirs(rules_root)
    if not ruleset_dirs:
        print(f"未在 {rules_root} 下发现任何规则集", file=sys.stderr)
        return 1

    all_errors = validate_documents(repo_root, "rules", ruleset_dirs)
    loaded: dict[str, tuple[list[ParsedRule], dict[str, object]]] = {}

    for ruleset_dir in ruleset_dirs:
        rel_name = ruleset_dir.relative_to(rules_root).as_posix()
        rules, cases, errors = validate_ruleset_dir(ruleset_dir)
        all_errors.extend(errors)
        loaded[rel_name] = (rules, cases)

        counts = Counter(r.kind for r in rules)
        summary = ", ".join(f"{k}={counts[k]}" for k in sorted(counts))
        print(f"[规则集] {rel_name}: 共 {len(rules)} 条 ({summary})")
        if args.diff_base:
            yaml_path = ruleset_dir / f"{ruleset_dir.name}.yaml"
            print(diff_against_git(repo_root, yaml_path, args.diff_base))

    # 跨集合冲突检查：所有 direct 策略规则集与所有 proxy 策略规则集之间不得包含相同规则，
    # 也不得互命中对方的应命中样例。
    direct_sets = {
        name: pair for name, pair in loaded.items() if pair[1].get("policy") == "direct"
    }
    proxy_sets = {
        name: pair for name, pair in loaded.items() if pair[1].get("policy") == "proxy"
    }
    for d_name, (direct_rules, direct_cases) in sorted(direct_sets.items()):
        direct_raws = {r.raw for r in direct_rules}
        for p_name, (proxy_rules, proxy_cases) in sorted(proxy_sets.items()):
            shared = direct_raws & {r.raw for r in proxy_rules}
            for item in sorted(shared):
                all_errors.append(f"跨集合冲突: {d_name} 与 {p_name} 同时包含规则 {item!r}")
            for sample in direct_cases.get("should_match", []):
                hit = matches_any(proxy_rules, str(sample))
                if hit is not None:
                    all_errors.append(
                        f"跨集合冲突: {d_name} 应命中样例 {sample!r} 同时命中 {p_name} 规则 {hit.raw!r}"
                    )
            for sample in proxy_cases.get("should_match", []):
                hit = matches_any(direct_rules, str(sample))
                if hit is not None:
                    all_errors.append(
                        f"跨集合冲突: {p_name} 应命中样例 {sample!r} 同时命中 {d_name} 规则 {hit.raw!r}"
                    )

    if all_errors:
        print("\n校验失败:", file=sys.stderr)
        for err in all_errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print("\n全部规则集校验通过。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
