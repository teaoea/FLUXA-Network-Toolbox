"""仓库订阅地址和文档共用的离线检查。"""
from __future__ import annotations

import re
from pathlib import Path

REPO_RAW_PREFIX = "https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/"
WORKER = "fluxa-network-toolbox"
CDN_PREFIX = f"https://{WORKER}.kkxtggrx.workers.dev/"


def script_reference(url: str, directory: Path) -> str | None:
    return plugin_asset_reference(url, directory, ".js")


def plugin_asset_reference(url: str, directory: Path, suffix: str) -> str | None:
    """只接受本插件目录的指定类型资源。发布保留查询串，定位文件时才去掉。"""
    for prefix in (REPO_RAW_PREFIX, CDN_PREFIX):
        if url.startswith(prefix):
            ref = url[len(prefix):]
            name = ref.partition("?")[0]
            if ("#" not in ref and name == (directory / Path(name).name).as_posix()
                    and Path(name).suffix == suffix and "\\" not in name):
                return ref
    return None


def check_examples(page: Path, lines: list[str], urls: set[str]) -> list[str]:
    # 同一示例可以同时接入直连、代理等多个规则集。
    errors = []
    name = ""
    for number, line in enumerate(lines, 1):
        value = line.strip()
        if value.startswith("- name:"):
            name = value[7:].strip().strip("\"'")
        elif value.startswith("url:"):
            url = value[4:].strip().strip("\"'")
            if url not in urls or Path(url).stem != name:
                errors.append(f"{page}:{number}: 规则集示例名称和地址不匹配 {name} {url}")
    return errors


def validate_documents(root: Path, kind: str, directories: list[Path],
                       scripts: dict[Path, set[str]] | None = None) -> list[str]:
    errors = []
    index = root / "README.md"
    suffix = ".plugin.yaml" if kind == "plugin" else ".yaml"
    expected = {}
    for directory in directories:
        rel = directory.relative_to(root)
        primary = rel / (directory.name + suffix)
        expected[(rel / "README.md").as_posix()] = CDN_PREFIX + primary.as_posix()

    rule_urls = set(expected.values()) if kind == "rules" else set()
    for directory in directories:
        rel = directory.relative_to(root)
        subscription = expected[(rel / "README.md").as_posix()]
        page = directory / "README.md"
        if not page.is_file():
            errors.append(f"{page}: 缺少说明页")
            continue
        # macOS 文件系统可能忽略大小写，按目录中真实的文件名检查。
        names = {p.name for p in directory.iterdir() if p.is_file()}
        for name in (directory.name + suffix, "cases.yaml", "README.md"):
            if name not in names:
                errors.append(f"{page}: 文件缺失或大小写不符 {name}")
        required = {subscription, REPO_RAW_PREFIX + (rel / "cases.yaml").as_posix()}
        if scripts:
            required.update(scripts.get(directory, ()))
        found = set()
        lines = page.read_text(encoding="utf-8").splitlines()
        if kind == "rules":
            errors.extend(check_examples(page, lines, rule_urls))
        for number, line in enumerate(lines, 1):
            value = line.strip()
            if value.startswith(("https://", "http://")) and (
                    value.startswith((CDN_PREFIX, REPO_RAW_PREFIX)) or "/plugin/" in value or "/rules/" in value):
                if value not in required:
                    errors.append(f"{page}:{number}: 地址与本资源不符 {value}")
                found.add(value)
        for missing in sorted(required - found):
            errors.append(f"{page}: 缺少独立直链 {missing}")

    if not index.is_file():
        return errors + [f"{index}: 缺少首页"]
    seen = set()
    lines = index.read_text(encoding="utf-8").splitlines()
    if kind == "rules":
        errors.extend(check_examples(index, lines, rule_urls))
    for number, line in enumerate(lines, 1):
        if not line.startswith("|") or f"{kind}/" not in line:
            continue
        match = re.search(r"\]\(([^)]+)\)", line)
        page_name = match[1] if match else ""
        cells = line.strip().strip("|").split("|")
        url = cells[-1].strip().strip("`")
        if page_name not in expected or expected[page_name] != url:
            errors.append(f"{index}:{number}: 索引说明页和订阅地址不匹配 {page_name} {url}")
        if page_name in seen:
            errors.append(f"{index}:{number}: 重复索引 {page_name}")
        seen.add(page_name)
    for missing in sorted(expected.keys() - seen):
        errors.append(f"{index}: 未收录 {missing}")
    return errors
