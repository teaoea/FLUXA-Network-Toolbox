"""从干净的 main 发布静态资源。凭据交给本机 cf 管理。"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from urllib.parse import quote, urlsplit
from contextlib import closing
from http.client import HTTPSConnection, HTTPException

if __package__:
    from .subscriptions import CDN_PREFIX, REPO_RAW_PREFIX, WORKER, plugin_asset_reference
    from .validate_plugins import parse_yaml
else:
    from subscriptions import CDN_PREFIX, REPO_RAW_PREFIX, WORKER, plugin_asset_reference
    from validate_plugins import parse_yaml

ROOT = Path(__file__).resolve().parents[1]
CF = str(ROOT / "node_modules/.bin/cf")


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()


def origin(value):
    url = urlsplit(value)
    if not url.hostname or url.scheme != "https" or value.rstrip("/") != "https://" + url.hostname:
        raise ValueError("请使用不含路径、端口和凭据的 HTTPS 域名")
    if url.hostname.endswith(".workers.dev") and not url.hostname.startswith(WORKER + "."):
        raise ValueError(f"请填写完整地址 https://{WORKER}.<账户子域>.workers.dev")
    return value.rstrip("/")


def assemble(source, output, tracked, base):
    files = {}
    assets = set()
    for path in sorted(tracked):
        if not path.parts or path.parts[0] not in ("rules", "plugin"):
            continue
        plugin = path.parts[0] == "plugin"
        if path.name != path.parent.name + (".plugin.yaml" if plugin else ".yaml"):
            continue
        data = (source / path).read_bytes()
        if plugin:
            text = data.decode()
            replacements = {}
            expected = []
            doc = parse_yaml(text, path)
            refs = [(rule["js"], ".js") for rule in doc.get("rewrites", [])
                    if rule.get("action") == "script"]
            # 第三方 DNS 订阅沿用原地址，仅收录插件显式引用的同目录文本列表。
            refs.extend((item["url"], ".txt") for item in doc.get("dns", {}).get("sources", [])
                        if item["url"].startswith((REPO_RAW_PREFIX, CDN_PREFIX)))
            for url, suffix in refs:
                ref = plugin_asset_reference(url, path.parent, suffix)
                if not ref or Path(ref.partition("?")[0]) not in tracked:
                    raise ValueError(f"{path} 的资源未收录或路径大小写不匹配 {url}")
                assets.add(Path(ref.partition("?")[0]))
                replacements[url] = base + "/" + ref
                if suffix == ".js":
                    expected.append(replacements[url])
            rendered = text
            for url in sorted(replacements, key=len, reverse=True):
                rendered = rendered.replace(url, replacements[url])
            actual = [r["js"] for r in parse_yaml(rendered, path).get("rewrites", [])
                      if r.get("action") == "script"]
            if actual != expected or REPO_RAW_PREFIX + "plugin/" in rendered:
                raise ValueError(f"{path} 的发布脚本地址不完整或残留 GitHub Raw 引用")
            data = rendered.encode()
        files[path] = data
    for folder in ("rules", "plugin"):
        if not any(p.parts[0] == folder for p in files):
            raise ValueError(f"缺少 {folder} 订阅")
    for path in assets | {Path("LICENSE"), Path("licence/THIRD_PARTY_NOTICES.md")}:
        files[path] = (source / path).read_bytes()
    for path, data in files.items():
        target = output / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    (output / "_headers").write_text("/*\n  Cache-Control: public, max-age=0, must-revalidate\n")
    return {str(p): hashlib.sha256(data).hexdigest() for p, data in sorted(files.items())}


def verify(base, hashes):
    # workers.dev 会拒绝默认的 urllib 标识。标明真实客户端并复用已验证的 HTTPS 连接。
    headers = {"Cache-Control": "no-cache", "User-Agent": "FLUXA-Network-Toolbox/1.0"}
    with closing(HTTPSConnection(urlsplit(base).hostname, timeout=20)) as client:
        for name, digest in hashes.items():
            path = "/" + quote(name, safe="/?=&")
            client.request("GET", path, headers=headers)
            with client.getresponse() as res:
                if res.status != 200:
                    raise ValueError(f"HTTP {res.status} {base}{path}")
                if hashlib.sha256(res.read()).hexdigest() != digest:
                    raise ValueError(f"线上内容不匹配 {base}{path}")



def deploy(directory, revision, dry_run=False):
    config = {"worker": {"name": WORKER, "compatibilityDate": "2026-01-01"}}
    (directory / "cloudflare.config.ts").write_text("export default " + json.dumps(config))
    command = [CF, "deploy", "public", "--message", revision]
    if dry_run:
        command.append("--dry-run")
    subprocess.run(command, cwd=directory, check=True)


def check_main(revision):
    if git("branch", "--show-current") != "main" or git("rev-parse", "HEAD") != revision:
        raise ValueError("仅发布当前 main，请检查分支和提交")
    if git("status", "--porcelain", "--untracked-files=all"):
        raise ValueError("请先审查并提交改动，发布不会自动提交")


def publish(directory, base, revision, hashes, history):
    history.mkdir(parents=True, exist_ok=True)
    last = history / "verified.json"
    previous = json.loads(last.read_text()) if last.exists() else None
    subprocess.run([CF, "auth", "whoami"], cwd=directory, check=True, stdout=subprocess.DEVNULL)
    check_main(revision)
    subprocess.run(["git", "push", "origin", f"{revision}:refs/heads/main"], cwd=ROOT, check=True)
    print("GitHub main 已推送，开始部署 Cloudflare。后续失败不会改写 Git 历史。", flush=True)
    deploy(directory, revision)
    try:
        verify(base, hashes)
    except Exception as error:
        print(f"部署已完成，回读失败 {error}", file=sys.stderr)
        if previous and previous["base"] == base and previous["hashes"] != hashes:
            backup = history / previous["revision"]
            print(f"尝试恢复上次验证过的静态文件 {backup.name}", file=sys.stderr)
            try:
                deploy(backup, "restore " + backup.name)
                verify(base, previous["hashes"])
            except Exception as restore_error:
                raise ValueError(f"恢复未确认，请检查 Cloudflare 部署记录 {restore_error}") from restore_error
            raise ValueError("已回读确认恢复上一版，GitHub main 仍为新提交") from error
        raise ValueError("未恢复，线上状态未确认，请检查 Cloudflare 部署记录") from error

    save_verified(directory, base, revision, hashes, history)


def save_verified(directory, base, revision, hashes, history):
    last = history / "verified.json"
    record = {"revision": revision, "base": base, "hashes": hashes}
    backup = history / revision
    if not backup.exists():
        with tempfile.TemporaryDirectory(dir=history) as tmp:
            shutil.copytree(directory / "public", Path(tmp) / "public")
            (Path(tmp) / "release.json").write_text(json.dumps(record, indent=2))
            Path(tmp).rename(backup)
    temp = history / "verified.tmp"
    temp.write_text(json.dumps(record, indent=2))
    temp.replace(last)
    print(f"已验证 {len(hashes)} 个文件，记录见 {last}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="本地试构建，不推送、不部署")
    parser.add_argument("--base", help="公开下载站点的 HTTPS 根地址")
    args = parser.parse_args()
    configured = git("config", "--local", "--default", "", "--get", "toolbox.baseUrl")
    value = args.base or configured or ("https://preview.invalid" if args.dry_run else "")
    if not value:
        raise ValueError("请先设置 git config --local toolbox.baseUrl https://fluxa-network-toolbox.<账户子域>.workers.dev")
    base = origin(value)
    revision = git("rev-parse", "HEAD")
    if not args.dry_run:
        check_main(revision)
    if not Path(CF).exists():
        raise ValueError("请先运行 npm ci")
    tracked = set()
    for entry in git("ls-files", "-s", "-z", "--", "rules", "plugin", "LICENSE", "licence").split("\0"):
        if not entry:
            continue
        mode, name = entry.split("\t", 1)
        path = Path(name)
        if not mode.startswith("100") or (ROOT / path).resolve() != ROOT / path:
            raise ValueError(f"不发布链接或子模块 {name}")
        tracked.add(path)
    for script in ("validate_rules", "validate_plugins"):
        flags = ["--static-only"] if script == "validate_plugins" else []
        subprocess.run([sys.executable, "-B", f"scripts/{script}.py", *flags], cwd=ROOT, check=True)
    with tempfile.TemporaryDirectory() as tmp:
        directory = Path(tmp)
        hashes = assemble(ROOT, directory / "public", tracked, base)
        print(f"{revision} → {base}，共 {len(hashes)} 个文件", flush=True)
        deploy(directory, revision, dry_run=True)
        if not args.dry_run:
            history = Path(git("rev-parse", "--absolute-git-dir")) / "toolbox-releases" / urlsplit(base).hostname
            publish(directory, base, revision, hashes, history)


if __name__ == "__main__":
    try:
        main()
    except (OSError, HTTPException, ValueError, subprocess.CalledProcessError) as exc:
        sys.exit(f"发布未完成，原因为 {exc}")
