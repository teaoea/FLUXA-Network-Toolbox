#!/usr/bin/env python3
"""FLUXA Network Toolbox 插件校验与离线回归测试工具。

与 FLUXA Core (`Core/src/configuration/models/plugins.rs`、`Core/src/configuration/rewrites/mod.rs`、
`Core/src/traffic/rewrite/json_actions.rs`) 及 Apple App (`KernelPluginProvider.Metadata`)
保持一致的语法、元数据、安全边界与声明式 JSON 复写语义校验，零外部依赖，供本地与 CI 共用。
"""

from __future__ import annotations

import argparse
import copy
import json
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
REPO_RAW_PREFIX = "https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/"


def _resolve_local_js(js_ref: str, plugin_dir: Path) -> Path | None:
    if js_ref.startswith(REPO_RAW_PREFIX):
        rel = js_ref[len(REPO_RAW_PREFIX) :]
        return (plugin_dir.parent.parent / rel).resolve()
    if not js_ref.startswith(("http://", "https://")):
        return (plugin_dir / js_ref).resolve()
    return None


def _run_js_script(
    js_path: Path,
    case: dict[str, Any],
    phase: str,
    plugin_args: dict[str, Any] | None = None,
) -> dict[str, Any]:
    source = js_path.read_text(encoding="utf-8")
    input_body = str(case.get("input_json", case.get("input_body", "")))
    req_headers = [{"name": "Content-Type", "value": str(case.get("content-type", "application/json"))}]
    if phase == "request":
        payload: dict[str, Any] = {
            "method": str(case.get("method", "POST")),
            "url": str(case["url"]),
            "headers": req_headers,
            "body": input_body,
        }
    else:
        payload = {
            "status": int(case.get("status", 200)),
            "headers": req_headers,
            "body": input_body,
            "request": {
                "method": str(case.get("method", "GET")),
                "url": str(case["url"]),
                "headers": [],
                "body": "",
            },
        }
    merged_args = dict(plugin_args or {})
    if isinstance(case.get("args"), dict):
        merged_args.update(case["args"])
    mock_http = case.get("mock_http")
    payload_js = json.dumps(payload, ensure_ascii=False)
    args_js = json.dumps(merged_args, ensure_ascii=False)
    mock_js = json.dumps(mock_http, ensure_ascii=False) if mock_http is not None else "null"
    preamble = (
        f"const __args = Object.freeze({args_js});"
        "globalThis.args = __args; globalThis.$argument = __args;"
        f"const __mock = {mock_js};"
        "const __req = (opts) => {"
        "  if (!__mock) return Object.freeze({ok:false,status:0,headers:[],body:'',error:'permission_denied'});"
        "  const url = (opts && opts.url) || '';"
        "  if (__mock.expect_url && url !== __mock.expect_url) return Object.freeze({ok:false,status:0,headers:[],body:'',error:'unexpected_url'});"
        "  return Object.freeze({ok:true,status:Number(__mock.status||200),headers:__mock.headers||[],body:String(__mock.body||''),error:null});"
        "};"
        "const __short = (m) => (u, o) => __req(typeof u === 'string' ? Object.assign({}, o||{}, {url:u, method:m}) : Object.assign({}, u||{}, {method:m}));"
        "globalThis.http = Object.freeze({request:__req,get:__short('GET'),post:__short('POST'),put:__short('PUT'),delete:__short('DELETE'),patch:__short('PATCH')});"
    )
    if shutil.which("node"):
        runner = f"{preamble} const fn = ({source}); const out = fn({payload_js}); process.stdout.write(JSON.stringify(out));"
        proc = subprocess.run(["node", "-e", runner], capture_output=True, text=True, check=True)
        return json.loads(proc.stdout)
    if shutil.which("osascript"):
        runner = f"{preamble} var fn = ({source}); var out = fn({payload_js}); JSON.stringify(out);"
        proc = subprocess.run(["osascript", "-l", "JavaScript", "-e", runner], capture_output=True, text=True, check=True)
        return json.loads(proc.stdout.strip())
    raise RuntimeError("未找到 node 或 osascript JavaScript 运行时，无法执行 script_cases")
REQUIRED_METADATA_KEYS = ("name", "description", "icon")
METADATA_ALIASES = {
    "name": "name",
    "description": "description",
    "desc": "description",
    "icon": "icon",
    "author": "author",
    "version": "version",
    "homepage": "homepage",
    "home": "homepage",
    "repo": "homepage",
    "date": "date",
    "updated": "date",
    "license": "license",
}

ALLOWED_TOP_KEYS = frozenset({"mitm", "permissions", "arguments", "rewrites"})
ALLOWED_ACTIONS = frozenset(
    {"respond", "reject", "abort", "modify-request", "modify-response", "redirect", "pass", "script"}
)
REQUEST_ONLY_ACTIONS = frozenset({"respond", "reject", "abort", "modify-request", "redirect"})
RESPONSE_ONLY_ACTIONS = frozenset({"modify-response"})
ALLOWED_JSON_OPS = frozenset(
    {
        "require-equals",
        "require-array",
        "remove",
        "set",
        "filter",
        "filter-where",
        "filter-nested",
        "keep-where",
        "apply-where",
        "copy",
        "move",
        "default",
        "deduplicate",
        "take",
        "append-if-missing",
        "filter-script",
        "transform-script",
    }
)
ALLOWED_PREDICATES = frozenset(
    {"all", "any", "not", "in", "non-empty-object", "empty-array", "exists", "type", "number"}
)
HOST_LABEL_RE = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")


# ---------------------------------------------------------------------------
# 零依赖严格 YAML 子集解析器（支持块/流映射与序列、引号字符串、禁止 Tab/重复键/标签别名）
# ---------------------------------------------------------------------------

def _strip_comment(line: str) -> str:
    in_single = False
    in_double = False
    escaped = False
    for idx, ch in enumerate(line):
        if in_double:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == '"':
                in_double = False
        elif in_single:
            if ch == "'":
                in_single = False
        else:
            if ch == '"':
                in_double = True
            elif ch == "'":
                in_single = True
            elif ch == "#" and (idx == 0 or line[idx - 1].isspace()):
                return line[:idx]
    return line


def _split_flow_items(text: str, path: Path, line_no: int) -> list[str]:
    items: list[str] = []
    buf: list[str] = []
    depth_sq = 0
    depth_cu = 0
    in_single = False
    in_double = False
    escaped = False
    for ch in text:
        if in_double:
            buf.append(ch)
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == '"':
                in_double = False
            continue
        if in_single:
            buf.append(ch)
            if ch == "'":
                in_single = False
            continue
        if ch == '"':
            in_double = True
            buf.append(ch)
        elif ch == "'":
            in_single = True
            buf.append(ch)
        elif ch == "[":
            depth_sq += 1
            buf.append(ch)
        elif ch == "]":
            depth_sq -= 1
            buf.append(ch)
        elif ch == "{":
            depth_cu += 1
            buf.append(ch)
        elif ch == "}":
            depth_cu -= 1
            buf.append(ch)
        elif ch == "," and depth_sq == 0 and depth_cu == 0:
            items.append("".join(buf).strip())
            buf = []
        else:
            buf.append(ch)
    if depth_sq != 0 or depth_cu != 0 or in_single or in_double:
        raise ValueError(f"{path}:{line_no}: 流式集合或引号未闭合: {text!r}")
    tail = "".join(buf).strip()
    if tail:
        items.append(tail)
    return items


def _find_key_colon(text: str) -> int:
    in_single = False
    in_double = False
    escaped = False
    depth_sq = 0
    depth_cu = 0
    for idx, ch in enumerate(text):
        if in_double:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == '"':
                in_double = False
            continue
        if in_single:
            if ch == "'":
                in_single = False
            continue
        if ch == '"':
            in_double = True
        elif ch == "'":
            in_single = True
        elif ch == "[":
            depth_sq += 1
        elif ch == "]":
            depth_sq -= 1
        elif ch == "{":
            depth_cu += 1
        elif ch == "}":
            depth_cu -= 1
        elif ch == ":" and depth_sq == 0 and depth_cu == 0:
            if idx + 1 == len(text) or text[idx + 1].isspace():
                return idx
    return -1


def _parse_scalar_or_flow(raw: str, path: Path, line_no: int) -> Any:
    s = raw.strip()
    if not s:
        return None
    if s[0] in ("&", "*", "!"):
        raise ValueError(f"{path}:{line_no}: 禁止使用 YAML 锚点、别名或标签: {s!r}")
    if s[0] == "[" and s[-1] == "]":
        inner = s[1:-1].strip()
        if not inner:
            return []
        return [_parse_scalar_or_flow(item, path, line_no) for item in _split_flow_items(inner, path, line_no)]
    if s[0] == "{" and s[-1] == "}":
        inner = s[1:-1].strip()
        if not inner:
            return {}
        mapping: dict[str, Any] = {}
        for item in _split_flow_items(inner, path, line_no):
            colon = _find_key_colon(item)
            if colon < 0:
                raise ValueError(f"{path}:{line_no}: 流式映射项缺少冒号: {item!r}")
            k = _parse_scalar_or_flow(item[:colon], path, line_no)
            if not isinstance(k, str):
                k = str(k)
            if k in mapping:
                raise ValueError(f"{path}:{line_no}: 重复键 {k!r}")
            mapping[k] = _parse_scalar_or_flow(item[colon + 1 :], path, line_no)
        return mapping
    if s[0] == "'" and len(s) >= 2 and s[-1] == "'":
        return s[1:-1].replace("''", "'")
    if s[0] == '"' and len(s) >= 2 and s[-1] == '"':
        return json.loads(s)
    if s in ("true", "True", "TRUE"):
        return True
    if s in ("false", "False", "FALSE"):
        return False
    if s in ("null", "Null", "NULL", "~"):
        return None
    if re.fullmatch(r"-?[0-9]+", s):
        return int(s)
    if re.fullmatch(r"-?[0-9]+\.[0-9]+", s):
        return float(s)
    return s


def parse_yaml(text: str, path: Path) -> Any:
    """严格解析插件与测试样例使用的 YAML 1.2 子集。"""
    tokens: list[tuple[int, int, str]] = []
    for line_no, raw_line in enumerate(text.splitlines(), start=1):
        if "\t" in raw_line:
            raise ValueError(f"{path}:{line_no}: 禁止使用制表符缩进")
        stripped = _strip_comment(raw_line).rstrip()
        if not stripped.strip():
            continue
        indent = len(stripped) - len(stripped.lstrip(" "))
        content = stripped[indent:]
        if content in ("---", "..."):
            continue
        tokens.append((line_no, indent, content))

    if not tokens:
        return {}

    def parse_block(idx: int, min_indent: int) -> tuple[Any, int]:
        line_no, indent, content = tokens[idx]
        if content.startswith("- ") or content == "-":
            return parse_seq(idx, indent)
        if _find_key_colon(content) >= 0:
            return parse_map(idx, indent)
        return _parse_scalar_or_flow(content, path, line_no), idx + 1

    def parse_seq(idx: int, seq_indent: int) -> tuple[list[Any], int]:
        result: list[Any] = []
        while idx < len(tokens):
            line_no, indent, content = tokens[idx]
            if indent < seq_indent:
                break
            if indent > seq_indent:
                raise ValueError(f"{path}:{line_no}: 序列缩进异常: {content!r}")
            if not (content.startswith("- ") or content == "-"):
                break
            rest = content[2:].lstrip(" ") if content.startswith("- ") else ""
            item_indent = indent + 2
            idx += 1
            if not rest:
                if idx < len(tokens) and tokens[idx][1] > seq_indent:
                    val, idx = parse_block(idx, tokens[idx][1])
                    result.append(val)
                else:
                    result.append(None)
                continue
            colon = _find_key_colon(rest)
            if colon >= 0 and not rest.startswith(("{", "[", "'", '"')):
                # 内联映射起始行，如 `- name: foo`
                mapping: dict[str, Any] = {}
                key = str(_parse_scalar_or_flow(rest[:colon], path, line_no))
                val_str = rest[colon + 1 :].strip()
                if val_str:
                    mapping[key] = _parse_scalar_or_flow(val_str, path, line_no)
                elif idx < len(tokens) and tokens[idx][1] > item_indent:
                    mapping[key], idx = parse_block(idx, tokens[idx][1])
                else:
                    mapping[key] = None
                while idx < len(tokens) and tokens[idx][1] == item_indent:
                    lno2, _, cont2 = tokens[idx]
                    if cont2.startswith("- ") or cont2 == "-":
                        break
                    c2 = _find_key_colon(cont2)
                    if c2 < 0:
                        raise ValueError(f"{path}:{lno2}: 映射项缺少冒号: {cont2!r}")
                    k2 = str(_parse_scalar_or_flow(cont2[:c2], path, lno2))
                    if k2 in mapping:
                        raise ValueError(f"{path}:{lno2}: 重复键 {k2!r}")
                    v2_str = cont2[c2 + 1 :].strip()
                    idx += 1
                    if v2_str:
                        mapping[k2] = _parse_scalar_or_flow(v2_str, path, lno2)
                    elif idx < len(tokens) and tokens[idx][1] > item_indent:
                        mapping[k2], idx = parse_block(idx, tokens[idx][1])
                    else:
                        mapping[k2] = None
                result.append(mapping)
            else:
                result.append(_parse_scalar_or_flow(rest, path, line_no))
        return result, idx

    def parse_map(idx: int, map_indent: int) -> tuple[dict[str, Any], int]:
        mapping: dict[str, Any] = {}
        while idx < len(tokens):
            line_no, indent, content = tokens[idx]
            if indent < map_indent:
                break
            if indent > map_indent:
                raise ValueError(f"{path}:{line_no}: 映射缩进异常: {content!r}")
            if content.startswith("- ") or content == "-":
                break
            colon = _find_key_colon(content)
            if colon < 0:
                raise ValueError(f"{path}:{line_no}: 映射项缺少冒号: {content!r}")
            key = str(_parse_scalar_or_flow(content[:colon], path, line_no))
            if key in mapping:
                raise ValueError(f"{path}:{line_no}: 重复键 {key!r}")
            val_str = content[colon + 1 :].strip()
            idx += 1
            if val_str:
                mapping[key] = _parse_scalar_or_flow(val_str, path, line_no)
            elif idx < len(tokens) and tokens[idx][1] > map_indent:
                mapping[key], idx = parse_block(idx, tokens[idx][1])
            elif idx < len(tokens) and tokens[idx][1] == map_indent and (
                tokens[idx][2].startswith("- ") or tokens[idx][2] == "-"
            ):
                mapping[key], idx = parse_seq(idx, map_indent)
            else:
                mapping[key] = None
        return mapping, idx

    root, next_idx = parse_block(0, tokens[0][1])
    if next_idx != len(tokens):
        lno, _, cont = tokens[next_idx]
        raise ValueError(f"{path}:{lno}: 根文档存在多余内容: {cont!r}")
    return root


# ---------------------------------------------------------------------------
# 元数据解析（严格对齐 Apple `KernelPluginProvider.Metadata`）
# ---------------------------------------------------------------------------

def parse_plugin_metadata(text: str) -> dict[str, str]:
    values: dict[str, str] = {}
    if text.startswith("\ufeff"):
        text = text[1:]
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if not line.startswith("#"):
            break
        body = line[1:]
        is_bang = body.startswith("!")
        if is_bang:
            body = body[1:]
        sep = ":"
        if is_bang:
            eq_idx = body.find("=")
            colon_idx = body.find(":")
            if eq_idx != -1 and (colon_idx == -1 or eq_idx < colon_idx):
                sep = "="
        if sep not in body:
            continue
        raw_key, raw_val = body.split(sep, 1)
        norm_key = METADATA_ALIASES.get(raw_key.strip().lower())
        if not norm_key:
            continue
        val = raw_val.strip()
        if val and norm_key not in values:
            values[norm_key] = val
    return values


# ---------------------------------------------------------------------------
# Host / URL / JSON Pointer / 声明式 JSON 复写引擎（供离线回归验证）
# ---------------------------------------------------------------------------

def is_valid_mitm_host(pattern: str) -> bool:
    if not pattern or pattern != pattern.strip() or pattern != pattern.lower():
        return False
    if pattern in ("*", "*.*"):
        return False
    host = pattern[2:] if pattern.startswith("*.") else pattern
    labels = host.split(".")
    if len(labels) < 2:
        return False
    return all(bool(HOST_LABEL_RE.fullmatch(label)) for label in labels)


def mitm_host_matches(patterns: list[str], host: str) -> bool:
    h = host.lower().rstrip(".")
    for pat in patterns:
        p = pat.lower().rstrip(".")
        if p.startswith("*."):
            suffix = p[2:]
            if h == suffix or h.endswith("." + suffix):
                return True
        elif h == p:
            return True
    return False


@dataclass(frozen=True)
class ParsedUrlPattern:
    raw: str
    is_regex: bool
    scheme: str
    host: str
    port: int
    path_pattern: str
    compiled_regex: re.Pattern[str] | None


def parse_url_pattern(raw: str, ctx: str) -> ParsedUrlPattern:
    if not isinstance(raw, str) or not raw:
        raise ValueError(f"{ctx}: url 必须为非空字符串")
    is_regex = raw.startswith("^")
    body = raw[1:] if is_regex else raw
    if not (body.startswith("http://") or body.startswith("https://")):
        raise ValueError(f"{ctx}: url 必须以 http://、https://、^http:// 或 ^https:// 开头: {raw!r}")
    scheme, rest = body.split("://", 1)
    slash_idx = rest.find("/")
    if slash_idx == -1:
        authority, path_pat = rest, "/"
    else:
        authority, path_pat = rest[:slash_idx], rest[slash_idx:]
    if not authority or "*" in authority or "?" in authority or "@" in authority:
        raise ValueError(f"{ctx}: url 主机必须为精确域名且不含通配符或凭据: {raw!r}")
    if ":" in authority:
        host, port_s = authority.rsplit(":", 1)
        if not port_s.isdigit() or not (1 <= int(port_s) <= 65535):
            raise ValueError(f"{ctx}: url 端口非法: {raw!r}")
        port = int(port_s)
    else:
        host = authority
        port = 443 if scheme == "https" else 80
    if not is_valid_mitm_host(host.lower()):
        raise ValueError(f"{ctx}: url 主机域名非法: {host!r}")
    if not is_regex and "?" in path_pat:
        raise ValueError(f"{ctx}: 非正则 url 不应包含查询串，请改用 when.query: {raw!r}")
    compiled = None
    if is_regex:
        try:
            compiled = re.compile("^" + path_pat)
        except re.error as exc:
            raise ValueError(f"{ctx}: url 路径正则编译失败 ({exc}): {raw!r}") from exc
    return ParsedUrlPattern(
        raw=raw,
        is_regex=is_regex,
        scheme=scheme,
        host=host.lower(),
        port=port,
        path_pattern=path_pat,
        compiled_regex=compiled,
    )


def _wildcard_path_matches(pattern: str, path: str) -> bool:
    if "*" not in pattern:
        return pattern == path
    pat_segs = pattern.lstrip("/").split("/")
    path_segs = path.lstrip("/").split("/")

    def rec(pi: int, si: int) -> bool:
        if pi == len(pat_segs) and si == len(path_segs):
            return True
        if pi == len(pat_segs):
            return False
        if pat_segs[pi] == "**":
            return rec(pi + 1, si) or (si < len(path_segs) and rec(pi, si + 1))
        if si == len(path_segs):
            return False
        if pat_segs[pi] == "*":
            return bool(path_segs[si]) and rec(pi + 1, si + 1)
        return pat_segs[pi] == path_segs[si] and rec(pi + 1, si + 1)

    return rec(0, 0)


def url_pattern_matches(pat: ParsedUrlPattern, url: str) -> bool:
    parsed = urlsplit(url)
    scheme = parsed.scheme.lower()
    host = (parsed.hostname or "").lower()
    port = parsed.port or (443 if scheme == "https" else 80)
    path = parsed.path or "/"
    if scheme != pat.scheme or host != pat.host or port != pat.port:
        return False
    if pat.is_regex:
        assert pat.compiled_regex is not None
        return pat.compiled_regex.search(path) is not None
    return _wildcard_path_matches(pat.path_pattern, path)


def _decode_pointer(pointer: str) -> list[str]:
    if pointer == "":
        return []
    if not pointer.startswith("/"):
        raise ValueError(f"非法 JSON Pointer: {pointer!r}")
    return [seg.replace("~1", "/").replace("~0", "~") for seg in pointer[1:].split("/")]


_MISSING = object()


def _json_get(doc: Any, pointer: str) -> Any:
    cur = doc
    for seg in _decode_pointer(pointer):
        if isinstance(cur, dict) and seg in cur:
            cur = cur[seg]
        elif isinstance(cur, list) and seg.isdigit():
            idx = int(seg)
            if 0 <= idx < len(cur):
                cur = cur[idx]
            else:
                return _MISSING
        else:
            return _MISSING
    return cur


def _json_remove(doc: Any, pointer: str) -> bool:
    segs = _decode_pointer(pointer)
    if not segs:
        return False
    cur = doc
    for seg in segs[:-1]:
        if isinstance(cur, dict) and seg in cur:
            cur = cur[seg]
        elif isinstance(cur, list) and seg.isdigit() and 0 <= int(seg) < len(cur):
            cur = cur[int(seg)]
        else:
            return False
    last = segs[-1]
    if isinstance(cur, dict) and last in cur:
        del cur[last]
        return True
    if isinstance(cur, list) and last.isdigit() and 0 <= int(last) < len(cur):
        cur.pop(int(last))
        return True
    return False


def _json_set(doc: Any, pointer: str, value: Any) -> bool:
    segs = _decode_pointer(pointer)
    if not segs:
        return False
    cur = doc
    for seg in segs[:-1]:
        if isinstance(cur, dict) and seg in cur:
            cur = cur[seg]
        elif isinstance(cur, list) and seg.isdigit() and 0 <= int(seg) < len(cur):
            cur = cur[int(seg)]
        else:
            return False
    last = segs[-1]
    if isinstance(cur, dict):
        cur[last] = copy.deepcopy(value)
        return True
    if isinstance(cur, list) and last.isdigit() and 0 <= int(last) < len(cur):
        cur[int(last)] = copy.deepcopy(value)
        return True
    return False


def _strict_scalar_eq(a: Any, b: Any) -> bool:
    if type(a) is bool or type(b) is bool:
        return type(a) is type(b) and a == b
    return a == b


def eval_predicate(pred: dict[str, Any], item: Any) -> bool:
    test = pred.get("test")
    if test == "all":
        return all(eval_predicate(c, item) for c in pred["conditions"])
    if test == "any":
        return any(eval_predicate(c, item) for c in pred["conditions"])
    if test == "not":
        return not eval_predicate(pred["condition"], item)
    field = pred.get("field", "")
    val = _json_get(item, field)
    if test == "exists":
        return val is not _MISSING
    if val is _MISSING:
        return False
    if test == "in":
        return any(_strict_scalar_eq(val, v) for v in pred["values"])
    if test == "non-empty-object":
        return isinstance(val, dict) and len(val) > 0
    if test == "empty-array":
        return isinstance(val, list) and len(val) == 0
    if test == "type":
        expected = pred["kind"]
        type_map = {
            "null": val is None,
            "boolean": isinstance(val, bool),
            "number": isinstance(val, (int, float)) and not isinstance(val, bool),
            "string": isinstance(val, str),
            "array": isinstance(val, list),
            "object": isinstance(val, dict),
        }
        return type_map.get(expected, False)
    raise ValueError(f"不支持的谓词类型: {test!r}")


def apply_json_ops(doc: Any, ops: list[dict[str, Any]]) -> Any:
    draft = copy.deepcopy(doc)
    for action in ops:
        op = action["op"]
        if op == "require-equals":
            val = _json_get(draft, action["path"])
            if val is _MISSING or not _strict_scalar_eq(val, action["equals"]):
                return copy.deepcopy(doc)
        elif op == "require-array":
            val = _json_get(draft, action["path"])
            if not isinstance(val, list):
                return copy.deepcopy(doc)
        elif op == "remove":
            _json_remove(draft, action["path"])
        elif op == "set":
            _json_set(draft, action["path"], action["value"])
        elif op == "filter":
            arr = _json_get(draft, action["path"])
            if arr is _MISSING:
                continue
            if not isinstance(arr, list):
                return copy.deepcopy(doc)
            field = action.get("field", "")
            target = action["equals"]
            kept = [
                item
                for item in arr
                if not (
                    (v := _json_get(item, field)) is not _MISSING
                    and _strict_scalar_eq(v, target)
                )
            ]
            _json_set(draft, action["path"], kept)
        elif op == "filter-where":
            arr = _json_get(draft, action["path"])
            if arr is _MISSING:
                continue
            if not isinstance(arr, list):
                return copy.deepcopy(doc)
            pred = action["predicate"]
            kept = [item for item in arr if not eval_predicate(pred, item)]
            _json_set(draft, action["path"], kept)
        elif op == "keep-where":
            arr = _json_get(draft, action["path"])
            if arr is _MISSING:
                continue
            if not isinstance(arr, list):
                return copy.deepcopy(doc)
            pred = action["predicate"]
            kept = [item for item in arr if eval_predicate(pred, item)]
            _json_set(draft, action["path"], kept)
        elif op == "filter-nested":
            arr = _json_get(draft, action["path"])
            if arr is _MISSING:
                continue
            if not isinstance(arr, list):
                return copy.deepcopy(doc)
            when_pred = action.get("when")
            within = action["within"]
            pred = action["predicate"]
            for parent in arr:
                if when_pred and not eval_predicate(when_pred, parent):
                    continue
                sub = _json_get(parent, within)
                if isinstance(sub, list):
                    kept = [child for child in sub if not eval_predicate(pred, child)]
                    _json_set(parent, within, kept)
        else:
            raise ValueError(f"离线执行暂未覆盖的 JSON 动作: {op!r}")
    return draft


def match_when(when: dict[str, Any] | None, req: dict[str, Any], phase: str) -> bool:
    if not when:
        return True
    if "method" in when:
        if req.get("method", "GET").upper() != str(when["method"]).upper():
            return False
    if phase == "response":
        if "status" in when and int(req.get("status", 200)) != int(when["status"]):
            return False
        if "content-type" in when:
            ct = str(req.get("content-type", "application/json")).lower()
            if str(when["content-type"]).lower() not in ct:
                return False
    if "query" in when and isinstance(when["query"], dict):
        parsed_q = parse_qs(urlsplit(req["url"]).query, keep_blank_values=True)
        for k, v in (when["query"].get("equals") or {}).items():
            if str(v) not in parsed_q.get(k, []):
                return False
        for k in when["query"].get("exists") or []:
            if k not in parsed_q:
                return False
    if "all" in when:
        if not all(match_when(sub, req, phase) for sub in when["all"]):
            return False
    if "any" in when:
        if not any(match_when(sub, req, phase) for sub in when["any"]):
            return False
    if "not" in when:
        if match_when(when["not"], req, phase):
            return False
    return True


# ---------------------------------------------------------------------------
# 规则与插件校验
# ---------------------------------------------------------------------------

def _is_loopback_host(host: str) -> bool:
    import ipaddress
    h = host.strip("[]").lower()
    if h == "localhost" or h.endswith(".localhost"):
        return True
    try:
        ip = ipaddress.ip_address(h)
        if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
            return ip.ipv4_mapped.is_loopback
        return ip.is_loopback
    except ValueError:
        return False


def _is_non_public_host(host: str) -> bool:
    import ipaddress
    h = host.strip("[]").lower()
    if h == "localhost" or h.endswith(".localhost") or h.endswith(".local") or h == "metadata.google.internal":
        return True
    try:
        ip = ipaddress.ip_address(h)
        if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
            ip = ip.ipv4_mapped
        return ip.is_loopback or ip.is_private or ip.is_link_local or ip.is_unspecified or ip.is_multicast
    except ValueError:
        return False


def _validate_permissions(perms: Any, plugin_file: Path, errors: list[str]) -> None:
    if not isinstance(perms, dict):
        errors.append(f"{plugin_file}: permissions 必须为映射")
        return
    unknown = set(perms.keys()) - {"http", "forward"}
    if unknown:
        errors.append(f"{plugin_file}: permissions 包含未知键 {sorted(unknown)}")
    if "http" in perms:
        http = perms["http"]
        if not isinstance(http, dict):
            errors.append(f"{plugin_file}: permissions.http 必须为映射")
        else:
            unk_h = set(http.keys()) - {"allow-hosts", "allow-local", "max-requests", "timeout-ms"}
            if unk_h:
                errors.append(f"{plugin_file}: permissions.http 包含未知键 {sorted(unk_h)}")
            hosts = http.get("allow-hosts", [])
            if not isinstance(hosts, list):
                errors.append(f"{plugin_file}: permissions.http.allow-hosts 必须为列表")
            else:
                for h in hosts:
                    if not isinstance(h, str) or not is_valid_mitm_host(h):
                        errors.append(f"{plugin_file}: permissions.http.allow-hosts 包含非法或过宽域名: {h!r}")
            if "allow-local" in http and not isinstance(http["allow-local"], bool):
                errors.append(f"{plugin_file}: permissions.http.allow-local 必须为布尔值")
            if "max-requests" in http:
                mr = http["max-requests"]
                if not isinstance(mr, int) or isinstance(mr, bool) or not (1 <= mr <= 8):
                    errors.append(f"{plugin_file}: permissions.http.max-requests 必须为 1..8")
            if "timeout-ms" in http:
                tm = http["timeout-ms"]
                if not isinstance(tm, int) or isinstance(tm, bool) or not (500 <= tm <= 60000):
                    errors.append(f"{plugin_file}: permissions.http.timeout-ms 必须为 500..60000")
    if "forward" in perms:
        fwd = perms["forward"]
        if not isinstance(fwd, dict):
            errors.append(f"{plugin_file}: permissions.forward 必须为映射")
        else:
            unk_f = set(fwd.keys()) - {"allow-origins"}
            if unk_f:
                errors.append(f"{plugin_file}: permissions.forward 包含未知键 {sorted(unk_f)}")
            origins = fwd.get("allow-origins", [])
            if not isinstance(origins, list):
                errors.append(f"{plugin_file}: permissions.forward.allow-origins 必须为列表")
            else:
                if len(origins) > 32:
                    errors.append(f"{plugin_file}: permissions.forward.allow-origins 最多 32 项")
                for oidx, origin in enumerate(origins):
                    octx = f"{plugin_file}:permissions.forward.allow-origins[{oidx}]"
                    if not isinstance(origin, str) or not origin or any(ch.isspace() for ch in origin):
                        errors.append(f"{octx}: origin 必须为非空无空白字符串: {origin!r}")
                        continue
                    try:
                        sp = urlsplit(origin)
                        port = sp.port
                    except ValueError as exc:
                        errors.append(f"{octx}: origin 解析或端口无效 ({exc}): {origin!r}")
                        continue
                    if (
                        sp.scheme not in ("https", "http")
                        or not sp.hostname
                        or (port is not None and (port < 1 or port > 65535))
                        or sp.username is not None
                        or sp.password is not None
                        or sp.query
                        or sp.fragment
                        or sp.path not in ("", "/")
                    ):
                        errors.append(f"{octx}: 包含非法 origin: {origin!r}")
                        continue
                    if sp.scheme == "http" and not _is_loopback_host(sp.hostname):
                        errors.append(f"{octx}: 明文 HTTP 仅允许本机回环: {origin!r}")
                    if sp.scheme == "https" and not _is_loopback_host(sp.hostname) and _is_non_public_host(sp.hostname):
                        errors.append(f"{octx}: 禁止非回环内网地址: {origin!r}")


def _validate_arguments(args: Any, plugin_file: Path, errors: list[str]) -> dict[str, Any]:
    defaults: dict[str, Any] = {}
    if not isinstance(args, list):
        errors.append(f"{plugin_file}: arguments 必须为列表")
        return defaults
    if len(args) > 64:
        errors.append(f"{plugin_file}: arguments 最多 64 项")
    seen_keys: set[str] = set()
    for idx, item in enumerate(args):
        actx = f"{plugin_file}:arguments[{idx}]"
        if not isinstance(item, dict):
            errors.append(f"{actx}: 必须为映射")
            continue
        unk = set(item.keys()) - {"key", "name", "description", "type", "default", "options"}
        if unk:
            errors.append(f"{actx}: 包含未知键 {sorted(unk)}")
        key = item.get("key")
        if not isinstance(key, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", key):
            errors.append(f"{actx}: key 格式无效: {key!r}")
            continue
        if key in seen_keys:
            errors.append(f"{actx}: 重复的参数 key: {key!r}")
            continue
        seen_keys.add(key)
        kind = item.get("type")
        if kind not in ("string", "secret", "bool", "select"):
            errors.append(f"{actx}: 不支持的参数 type: {kind!r}")
            continue
        has_default = "default" in item and item["default"] is not None
        default_val = item.get("default")
        if "options" in item:
            options = item["options"]
            if not isinstance(options, list):
                errors.append(f"{actx}.options: 必须为字符串列表，实际为 {options!r}")
                continue
            bad_option = False
            for oidx, opt in enumerate(options):
                if not isinstance(opt, str):
                    errors.append(f"{actx}.options[{oidx}]: 选项必须为字符串，实际为 {opt!r}")
                    bad_option = True
            if bad_option:
                continue
        else:
            options = []
        if kind in ("string", "secret"):
            if has_default and not isinstance(default_val, str):
                errors.append(f"{actx}: {kind} 类型参数的 default 必须为字符串")
            else:
                defaults[key] = default_val if has_default else ""
        elif kind == "bool":
            if has_default and not isinstance(default_val, bool):
                errors.append(f"{actx}: bool 类型参数的 default 必须为布尔值")
            else:
                defaults[key] = default_val if has_default else False
        elif kind == "select":
            if has_default:
                if not isinstance(default_val, str):
                    errors.append(f"{actx}: select 类型参数的 default 必须为字符串")
                elif options and default_val not in options:
                    errors.append(f"{actx}: select 参数 default {default_val!r} 不在 options {options!r} 中")
                else:
                    defaults[key] = default_val
            else:
                defaults[key] = options[0] if options else ""
    return defaults


def _validate_predicate(pred: Any, ctx: str, errors: list[str]) -> None:
    if not isinstance(pred, dict):
        errors.append(f"{ctx}: predicate 必须为映射")
        return
    test = pred.get("test")
    if test not in ALLOWED_PREDICATES:
        errors.append(f"{ctx}: 不支持的 predicate.test: {test!r}")
        return
    if test in ("all", "any"):
        conds = pred.get("conditions")
        if not isinstance(conds, list) or not conds:
            errors.append(f"{ctx}: {test} 必须提供非空 conditions 列表")
        else:
            for idx, c in enumerate(conds):
                _validate_predicate(c, f"{ctx}.{test}[{idx}]", errors)
    elif test == "not":
        _validate_predicate(pred.get("condition"), f"{ctx}.not", errors)
    elif test == "in":
        if "field" not in pred or not isinstance(pred.get("values"), list) or not pred["values"]:
            errors.append(f"{ctx}: in 谓词必须包含 field 与非空 values 列表")
    elif test in ("non-empty-object", "empty-array", "exists"):
        if "field" not in pred:
            errors.append(f"{ctx}: {test} 谓词必须包含 field")


ALLOWED_PROTOBUF_FORMATS = frozenset({"message", "grpc", "grpc-stream"})
ALLOWED_PROTOBUF_KEYS = frozenset(
    {"format", "remove-fields", "remove-paths", "set-fields", "filter-messages"}
)
ALLOWED_PROTOBUF_VALUE_KEYS = frozenset({"varint", "fixed32", "fixed64", "text"})


def _is_valid_proto_field(num: Any) -> bool:
    return (
        isinstance(num, int)
        and not isinstance(num, bool)
        and 1 <= num <= 536_870_911
        and not (19000 <= num <= 19999)
    )


def _validate_protobuf_ops(pb: Any, ctx: str, errors: list[str]) -> None:
    if not isinstance(pb, dict):
        errors.append(f"{ctx}.protobuf: 必须为映射")
        return
    unknown = set(pb.keys()) - ALLOWED_PROTOBUF_KEYS
    if unknown:
        errors.append(f"{ctx}.protobuf: 包含未知字段 {sorted(unknown)}")
    fmt = pb.get("format")
    if fmt not in ALLOWED_PROTOBUF_FORMATS:
        errors.append(f"{ctx}.protobuf: format 必须为 {sorted(ALLOWED_PROTOBUF_FORMATS)} 之一，当前为 {fmt!r}")
    has_action = False
    if "remove-fields" in pb:
        rf = pb["remove-fields"]
        if not isinstance(rf, list) or not all(_is_valid_proto_field(n) for n in rf):
            errors.append(f"{ctx}.protobuf.remove-fields: 必须为合法 Protobuf 字段号列表")
        elif rf:
            has_action = True
    if "remove-paths" in pb:
        rp = pb["remove-paths"]
        if not isinstance(rp, list) or not all(
            isinstance(p, list) and p and all(_is_valid_proto_field(n) for n in p) for p in rp
        ):
            errors.append(f"{ctx}.protobuf.remove-paths: 必须为非空字段号路径列表")
        elif rp:
            has_action = True
    if "set-fields" in pb:
        sf = pb["set-fields"]
        if not isinstance(sf, list):
            errors.append(f"{ctx}.protobuf.set-fields: 必须为列表")
        else:
            for idx, item in enumerate(sf):
                sctx = f"{ctx}.protobuf.set-fields[{idx}]"
                if not isinstance(item, dict):
                    errors.append(f"{sctx}: 必须为映射")
                    continue
                path = item.get("path")
                if not isinstance(path, list) or not path or not all(_is_valid_proto_field(n) for n in path):
                    errors.append(f"{sctx}.path: 必须为非空合法字段号列表")
                val = item.get("value")
                if not isinstance(val, dict) or len(val) != 1 or not set(val.keys()).issubset(ALLOWED_PROTOBUF_VALUE_KEYS):
                    errors.append(f"{sctx}.value: 必须且仅能指定 varint/fixed32/fixed64/text 之一")
                else:
                    k, v = next(iter(val.items()))
                    if k == "text" and not isinstance(v, str):
                        errors.append(f"{sctx}.value.text: 必须为字符串")
                    elif k != "text" and (not isinstance(v, int) or isinstance(v, bool) or v < 0):
                        errors.append(f"{sctx}.value.{k}: 必须为非负整数")
            if sf:
                has_action = True
    if "filter-messages" in pb:
        fm = pb["filter-messages"]
        if not isinstance(fm, list):
            errors.append(f"{ctx}.protobuf.filter-messages: 必须为列表")
        elif fm:
            has_action = True
    if not has_action:
        errors.append(f"{ctx}.protobuf: 至少需声明一项 remove-fields/remove-paths/set-fields/filter-messages 动作")


def _validate_json_ops(ops: Any, ctx: str, errors: list[str]) -> None:
    if not isinstance(ops, list) or not ops:
        errors.append(f"{ctx}: response.json 必须为非空动作列表")
        return
    seen_edit = False
    for idx, item in enumerate(ops):
        act_ctx = f"{ctx}.json[{idx}]"
        if not isinstance(item, dict):
            errors.append(f"{act_ctx}: 动作必须为映射")
            continue
        op = item.get("op")
        if op not in ALLOWED_JSON_OPS:
            errors.append(f"{act_ctx}: 不支持的 JSON 动作 {op!r}")
            continue
        if op in ("require-equals", "require-array"):
            if seen_edit:
                errors.append(f"{act_ctx}: 前置条件 {op} 必须位于所有编辑动作之前")
        else:
            seen_edit = True
        path = item.get("path")
        if not isinstance(path, str) or (path != "" and not path.startswith("/")):
            errors.append(f"{act_ctx}: path 必须为合法 JSON Pointer: {path!r}")
        if op in ("filter-where", "keep-where"):
            _validate_predicate(item.get("predicate"), act_ctx, errors)
        elif op == "filter-nested":
            if not isinstance(item.get("within"), str) or not str(item.get("within")).startswith("/"):
                errors.append(f"{act_ctx}: filter-nested 必须提供合法 within JSON Pointer")
            if "when" in item:
                _validate_predicate(item["when"], f"{act_ctx}.when", errors)
            _validate_predicate(item.get("predicate"), f"{act_ctx}.predicate", errors)


def validate_plugin_dir(plugin_dir: Path) -> tuple[list[str], str]:
    errors: list[str] = []
    name = plugin_dir.name
    plugin_file = plugin_dir / f"{name}.plugin.yaml"
    readme_file = plugin_dir / "README.md"
    cases_file = plugin_dir / "cases.yaml"

    if not plugin_file.is_file():
        return [f"{plugin_dir}: 缺少主插件文件 {plugin_file.name}"], ""
    if not readme_file.is_file():
        errors.append(f"{plugin_dir}: 缺少说明文档 README.md")
    if not cases_file.is_file():
        errors.append(f"{plugin_dir}: 缺少回归样例 cases.yaml")

    raw_text = plugin_file.read_text(encoding="utf-8")
    metadata = parse_plugin_metadata(raw_text)
    for req_key in REQUIRED_METADATA_KEYS:
        if not metadata.get(req_key):
            errors.append(f"{plugin_file}: 注释头缺少必填字段 '# {req_key}: ...'")

    # 校验 icon 引用与 PNG 文件头
    icon_ref = metadata.get("icon", "")
    if icon_ref:
        if icon_ref.startswith(("http://", "https://")):
            errors.append(f"{plugin_file}: 图标应随插件存放并使用相对路径（如 ./icon.png），当前为 {icon_ref!r}")
        else:
            icon_path = (plugin_dir / icon_ref).resolve()
            if not str(icon_path).startswith(str(plugin_dir.resolve())):
                errors.append(f"{plugin_file}: 图标路径越出插件目录: {icon_ref!r}")
            elif not icon_path.is_file():
                errors.append(f"{plugin_file}: 引用的图标文件不存在: {icon_ref!r}")
            else:
                header = icon_path.read_bytes()[:8]
                if header != PNG_MAGIC:
                    errors.append(f"{icon_path}: 图标文件不是有效的 PNG")

    # 解析正文 YAML
    try:
        doc = parse_yaml(raw_text, plugin_file)
    except ValueError as exc:
        return errors + [str(exc)], ""

    if not isinstance(doc, dict):
        return errors + [f"{plugin_file}: 根节点必须为 YAML 映射"], ""

    unknown_top = set(doc.keys()) - ALLOWED_TOP_KEYS
    if unknown_top:
        errors.append(f"{plugin_file}: 插件正文仅允许 mitm 与 rewrites，发现多余顶层字段: {sorted(unknown_top)}")

    mitm = doc.get("mitm")
    mitm_hosts: list[str] = []
    if not isinstance(mitm, dict):
        errors.append(f"{plugin_file}: 缺少 mitm 段")
    else:
        if mitm.get("skip-server-cert-verify") is True:
            errors.append(f"{plugin_file}: 插件禁止设置 mitm.skip-server-cert-verify: true")
        if mitm.get("capture-body") is True:
            errors.append(f"{plugin_file}: 插件禁止设置 mitm.capture-body: true")
        if mitm.get("enabled") is not True:
            errors.append(f"{plugin_file}: mitm.enabled 必须为 true")
        hosts = mitm.get("hosts")
        if not isinstance(hosts, list) or not hosts:
            errors.append(f"{plugin_file}: mitm.hosts 必须为非空域名列表")
        else:
            seen_hosts: set[str] = set()
            for h in hosts:
                if not isinstance(h, str) or not is_valid_mitm_host(h):
                    errors.append(f"{plugin_file}: mitm.hosts 包含非法或过宽域名: {h!r}")
                    continue
                if h in seen_hosts:
                    errors.append(f"{plugin_file}: mitm.hosts 存在重复域名: {h!r}")
                seen_hosts.add(h)
                mitm_hosts.append(h)

    plugin_args: dict[str, Any] = {}
    if "permissions" in doc:
        _validate_permissions(doc["permissions"], plugin_file, errors)
    if "arguments" in doc:
        plugin_args = _validate_arguments(doc["arguments"], plugin_file, errors)

    rewrites = doc.get("rewrites")
    compiled_rules: list[tuple[dict[str, Any], list[ParsedUrlPattern]]] = []
    if not isinstance(rewrites, list) or not rewrites:
        errors.append(f"{plugin_file}: rewrites 必须为非空规则列表")
    else:
        seen_names: set[str] = set()
        for idx, rule in enumerate(rewrites):
            rctx = f"{plugin_file}:rewrites[{idx}]"
            if not isinstance(rule, dict):
                errors.append(f"{rctx}: 规则必须为映射")
                continue
            rname = rule.get("name")
            if not isinstance(rname, str) or not rname.strip():
                errors.append(f"{rctx}: 每条规则应声明非空 name 以便 App 聚合统计和开关控制")
            elif rname in seen_names:
                errors.append(f"{rctx}: 重复的规则名称 {rname!r}")
            else:
                seen_names.add(rname)

            if "enable" in rule and not isinstance(rule["enable"], bool):
                errors.append(f"{rctx}: enable 必须为布尔值")

            raw_urls = rule.get("url")
            url_list = [raw_urls] if isinstance(raw_urls, str) else raw_urls
            parsed_urls: list[ParsedUrlPattern] = []
            if not isinstance(url_list, list) or not url_list:
                errors.append(f"{rctx}: url 必须为非空字符串或字符串列表")
            else:
                for u in url_list:
                    try:
                        pu = parse_url_pattern(u, rctx)
                        parsed_urls.append(pu)
                        if pu.scheme == "https" and mitm_hosts and not mitm_host_matches(mitm_hosts, pu.host):
                            errors.append(f"{rctx}: HTTPS 规则域名 {pu.host!r} 未包含在 mitm.hosts 中")
                    except ValueError as exc:
                        errors.append(str(exc))

            action = rule.get("action")
            phase = rule.get("phase")
            if action not in ALLOWED_ACTIONS:
                errors.append(f"{rctx}: 不支持的 action: {action!r}")
            else:
                if action in REQUEST_ONLY_ACTIONS and phase not in (None, "request"):
                    errors.append(f"{rctx}: action={action} 只能用于 phase: request")
                if action in RESPONSE_ONLY_ACTIONS and phase not in (None, "response"):
                    errors.append(f"{rctx}: action={action} 只能用于 phase: response")
                if action in ("pass", "script") and phase not in ("request", "response"):
                    errors.append(f"{rctx}: action={action} 必须显式声明 phase: request 或 response")

            if action == "reject":
                status = rule.get("status")
                if not isinstance(status, int) or not (200 <= status <= 599) or status == 206:
                    errors.append(f"{rctx}: reject 的 status 必须为 200..599 且不为 206")
            elif action == "respond":
                resp = rule.get("response")
                if not isinstance(resp, dict) or not isinstance(resp.get("status"), int):
                    errors.append(f"{rctx}: respond 必须声明 response.status")
                else:
                    body = resp.get("body")
                    if isinstance(body, dict) and isinstance(body.get("text"), str):
                        ct = ((resp.get("headers") or {}).get("set") or {}).get("Content-Type", "")
                        if "json" in str(ct).lower():
                            try:
                                json.loads(body["text"])
                            except json.JSONDecodeError as exc:
                                errors.append(f"{rctx}: respond 的 JSON 响应体非法: {exc}")
            elif action == "modify-request":
                req_cfg = rule.get("request")
                if isinstance(req_cfg, dict) and "json" in req_cfg:
                    errors.append(f"{rctx}: Core 已移除声明式 request.json，请改用 action: script")
            elif action == "modify-response":
                resp = rule.get("response")
                if not isinstance(resp, dict):
                    errors.append(f"{rctx}: modify-response 必须声明 response")
                else:
                    if "json" in resp or "text" in resp:
                        errors.append(f"{rctx}: Core 已移除声明式 response.json / response.text，请改用 action: script")
                    body_modes = [k for k in ("body", "protobuf") if k in resp]
                    if len(body_modes) > 1:
                        errors.append(f"{rctx}: response.{body_modes} 互斥，单条规则只能选择一种正文复写方式")
                    if "protobuf" in resp:
                        _validate_protobuf_ops(resp["protobuf"], rctx, errors)
            elif action == "script":
                js_ref = rule.get("js")
                if not isinstance(js_ref, str) or not js_ref.strip():
                    errors.append(f"{rctx}: action=script 必须提供 js 路径")
                else:
                    if not js_ref.startswith("https://"):
                        errors.append(f"{rctx}: 插件脚本 js 必须使用 HTTPS 订阅地址以便 App 下载绑定: {js_ref!r}")
                    js_path = _resolve_local_js(js_ref, plugin_dir)
                    if js_path is not None:
                        if not js_path.is_file():
                            errors.append(f"{rctx}: 引用的仓库内脚本文件不存在: {js_path}")
                        elif js_path.stat().st_size > 256 * 1024:
                            errors.append(f"{rctx}: 脚本超过 256 KiB 限制: {js_path}")

            compiled_rules.append((rule, parsed_urls))

    # 校验 README 必要章节
    if readme_file.is_file():
        readme_text = readme_file.read_text(encoding="utf-8")
        for required_topic in ("受影响域名", "HTTPS 解密", "已知限制", "停用方式", "回归样例"):
            if required_topic not in readme_text:
                errors.append(f"{readme_file}: 文档缺少规范要求的章节或说明: {required_topic!r}")

    # 执行 cases.yaml 离线回归验证
    if cases_file.is_file() and not errors:
        try:
            cases = parse_yaml(cases_file.read_text(encoding="utf-8"), cases_file)
        except ValueError as exc:
            errors.append(str(exc))
            cases = None

        if isinstance(cases, dict):
            _run_cases(cases, cases_file, plugin_dir, compiled_rules, errors, plugin_args)

    summary = (
        f"[插件] {name} ({metadata.get('name', '?')} v{metadata.get('version', '?')}): "
        f"mitm_hosts={len(mitm_hosts)}, rewrites={len(compiled_rules)}"
    )
    return errors, summary


def _find_matching_rule(
    compiled_rules: list[tuple[dict[str, Any], list[ParsedUrlPattern]]],
    req: dict[str, Any],
    phase: str,
    include_disabled: bool = False,
) -> dict[str, Any] | None:
    for rule, patterns in compiled_rules:
        if not include_disabled and rule.get("enable") is False:
            continue
        r_phase = rule.get("phase")
        if r_phase is None:
            r_phase = "response" if rule.get("action") == "modify-response" else "request"
        if r_phase != phase:
            continue
        if any(url_pattern_matches(p, req["url"]) for p in patterns):
            if match_when(rule.get("when"), req, phase):
                return rule
    return None


def _run_cases(
    cases: dict[str, Any],
    cases_file: Path,
    plugin_dir: Path,
    compiled_rules: list[tuple[dict[str, Any], list[ParsedUrlPattern]]],
    errors: list[str],
    plugin_args: dict[str, Any] | None = None,
) -> None:
    for idx, case in enumerate(cases.get("should_match") or []):
        phase = case.get("phase", "request")
        matched = _find_matching_rule(
            compiled_rules, case, phase, include_disabled=bool(case.get("include_disabled", False))
        )
        if matched is None:
            errors.append(f"{cases_file}:should_match[{idx}]: 预期命中但未命中 ({case.get('url')})")
            continue
        expected_rule = case.get("rule")
        if expected_rule and matched.get("name") != expected_rule:
            errors.append(
                f"{cases_file}:should_match[{idx}]: 预期命中规则 {expected_rule!r}，实际命中 {matched.get('name')!r}"
            )
        expected_action = case.get("action")
        if expected_action and matched.get("action") != expected_action:
            errors.append(
                f"{cases_file}:should_match[{idx}]: 预期动作 {expected_action!r}，实际动作 {matched.get('action')!r}"
            )

    for idx, case in enumerate(cases.get("should_not_match") or []):
        phase = case.get("phase", "request")
        matched = _find_matching_rule(compiled_rules, case, phase, include_disabled=False)
        if matched is not None:
            errors.append(
                f"{cases_file}:should_not_match[{idx}]: 预期不命中但命中了规则 {matched.get('name')!r} ({case.get('url')})"
            )

    for idx, case in enumerate(cases.get("json_cases") or []):
        matched = _find_matching_rule(
            compiled_rules,
            case,
            "response",
            include_disabled=bool(case.get("include_disabled", False)),
        )
        if matched is None:
            errors.append(f"{cases_file}:json_cases[{idx}]: 未命中任何响应复写规则 ({case.get('url')})")
            continue
        ops = (matched.get("response") or {}).get("json")
        if not ops:
            errors.append(f"{cases_file}:json_cases[{idx}]: 命中的规则 {matched.get('name')!r} 不包含 response.json")
            continue
        inp = json.loads(case["input_json"])
        expected = json.loads(case["expected_json"])
        actual = apply_json_ops(inp, ops)
        if actual != expected:
            errors.append(
                f"{cases_file}:json_cases[{idx}] ({case.get('name', matched.get('name'))}): "
                f"JSON 变换结果不符。\n  预期: {json.dumps(expected, ensure_ascii=False)}\n  实际: {json.dumps(actual, ensure_ascii=False)}"
            )

    for idx, case in enumerate(cases.get("script_cases") or []):
        phase = case.get("phase", "response")
        matched = _find_matching_rule(
            compiled_rules,
            case,
            phase,
            include_disabled=bool(case.get("include_disabled", False)),
        )
        if matched is None:
            errors.append(f"{cases_file}:script_cases[{idx}]: 未命中任何 {phase} 脚本规则 ({case.get('url')})")
            continue
        if matched.get("action") != "script" or not matched.get("js"):
            errors.append(f"{cases_file}:script_cases[{idx}]: 命中的规则 {matched.get('name')!r} 不是 script 动作")
            continue
        js_path = _resolve_local_js(str(matched["js"]), plugin_dir)
        if js_path is None or not js_path.is_file():
            errors.append(f"{cases_file}:script_cases[{idx}]: 无法定位本地脚本文件 {matched.get('js')!r}")
            continue
        try:
            out = _run_js_script(js_path, case, phase, plugin_args)
        except Exception as exc:  # noqa: BLE001
            errors.append(f"{cases_file}:script_cases[{idx}]: JS 执行失败: {exc}")
            continue
        if case.get("expect_output_empty"):
            if out != {}:
                errors.append(
                    f"{cases_file}:script_cases[{idx}] ({case.get('name', matched.get('name'))}): "
                    f"预期返回空对象 {{}}，实际: {json.dumps(out, ensure_ascii=False)}"
                )
            continue
        if "expect_response_status" in case or "expect_response_json" in case:
            resp = out.get("response") if isinstance(out, dict) else None
            if not isinstance(resp, dict):
                errors.append(
                    f"{cases_file}:script_cases[{idx}] ({case.get('name', matched.get('name'))}): "
                    f"预期返回本地 response 对象，实际: {json.dumps(out, ensure_ascii=False)}"
                )
                continue
            if "expect_response_status" in case and resp.get("status") != case["expect_response_status"]:
                errors.append(
                    f"{cases_file}:script_cases[{idx}]: response.status 预期 {case['expect_response_status']}，实际 {resp.get('status')}"
                )
            if "expect_response_json" in case:
                actual = json.loads(resp.get("body", ""))
                expected = json.loads(case["expect_response_json"])
                if actual != expected:
                    errors.append(
                        f"{cases_file}:script_cases[{idx}]: response.body JSON 不符。\n  预期: {json.dumps(expected, ensure_ascii=False)}\n  实际: {json.dumps(actual, ensure_ascii=False)}"
                    )
            continue
        actual_body = out.get("body", case["input_json"])
        actual = json.loads(actual_body)
        expected = json.loads(case["expected_json"])
        if actual != expected:
            errors.append(
                f"{cases_file}:script_cases[{idx}] ({case.get('name', matched.get('name'))}): "
                f"JS 变换结果不符。\n  预期: {json.dumps(expected, ensure_ascii=False)}\n  实际: {json.dumps(actual, ensure_ascii=False)}"
            )


def discover_plugin_dirs(root: Path) -> list[Path]:
    plugin_root = root / "plugin"
    if not plugin_root.is_dir():
        return []
    return sorted(p for p in plugin_root.iterdir() if p.is_dir() and not p.name.startswith("."))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="校验 FLUXA Network Toolbox 插件与离线回归样例")
    parser.add_argument(
        "--root",
        type=Path,
        default=Path(__file__).resolve().parent.parent,
        help="仓库根目录（默认自动定位）",
    )
    args = parser.parse_args(argv)

    plugin_dirs = discover_plugin_dirs(args.root)
    if not plugin_dirs:
        print("未发现任何插件目录。", file=sys.stderr)
        return 1

    all_errors: list[str] = []
    for pdir in plugin_dirs:
        errs, summary = validate_plugin_dir(pdir)
        if summary:
            print(summary)
        all_errors.extend(errs)

    if all_errors:
        print("\n校验失败：", file=sys.stderr)
        for err in all_errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print("\n全部插件校验与离线回归测试通过。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
