#!/usr/bin/env python3
"""FLUXA Network Toolbox 插件校验与离线回归测试工具。

与 FLUXA Core 的 fluxa-configuration、fluxa-resources、fluxa-mitm、fluxa-script 和 fluxa-dns
及 Apple App 的 KernelPluginProvider.Metadata
保持一致的语法、元数据、安全边界、复写声明与 `$fluxa` 脚本/控件运行时语义校验，零外部依赖，供本地与 CI 共用。
"""

from __future__ import annotations

import argparse
import base64
import struct
import json
import re
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

if __package__:
    from .subscriptions import CDN_PREFIX, REPO_RAW_PREFIX, script_reference, validate_documents
    from .validate_rules import is_valid_normalized_domain
else:
    from subscriptions import CDN_PREFIX, REPO_RAW_PREFIX, script_reference, validate_documents
    from validate_rules import is_valid_normalized_domain

SCRIPT_DIR = Path(__file__).resolve().parent
FLUXA_DTS_PATH = SCRIPT_DIR / "fluxa-plugin.d.ts"
TSC_DIAG_RE = re.compile(r"^(.+?)\((\d+),(\d+)\):\s+(error|warning)\s+(TS\d+):\s+(.*)$")


def _find_tsc_binary(repo_root: Path | None = None) -> str | None:
    candidates: list[Path] = []
    if repo_root is not None:
        candidates.append(repo_root / "node_modules" / ".bin" / "tsc")
    candidates.append(SCRIPT_DIR.parent / "node_modules" / ".bin" / "tsc")
    for cand in candidates:
        if cand.is_file():
            return str(cand)
    return shutil.which("tsc")


def check_js_scripts_with_tsc(
    scripts: list[tuple[Path, str]],
    errors: list[str],
    repo_root: Path | None = None,
) -> None:
    """按 TypeScript strict + checkJs 标准静态校验插件 JS 脚本与阶段签名。"""
    unique: list[tuple[Path, str]] = []
    seen: set[tuple[Path, str]] = set()
    for path, phase in scripts:
        resolved = path.resolve()
        key = (resolved, phase)
        if key not in seen and resolved.is_file():
            seen.add(key)
            unique.append(key)
    if not unique:
        return

    tsc_bin = _find_tsc_binary(repo_root)
    if not tsc_bin:
        errors.append("未找到 TypeScript 编译器 (tsc)，请先在仓库根目录运行 `npm install` 后重试")
        return
    if not FLUXA_DTS_PATH.is_file():
        errors.append(f"缺少 TypeScript 类型声明文件: {FLUXA_DTS_PATH}")
        return

    with tempfile.TemporaryDirectory(prefix="fluxa_tsc_") as tmp_str:
        tmp_dir = Path(tmp_str)
        wrapper_map: dict[Path, tuple[Path, str, int]] = {}
        files: list[str] = [str(FLUXA_DTS_PATH)]

        for idx, (js_path, phase) in enumerate(unique):
            handler_type = "FluxaRequestHandler" if phase == "request" else "FluxaResponseHandler"
            source = js_path.read_text(encoding="utf-8")
            wrapper_path = tmp_dir / f"script_{idx}_{js_path.name}"
            wrapped = (
                f"/** @type {{{handler_type}}} */\n"
                f"const __fluxa_handler_{idx} =\n"
                f"{source}\n"
                f";\n"
                f"void __fluxa_handler_{idx};\n"
            )
            wrapper_path.write_text(wrapped, encoding="utf-8")
            wrapper_map[wrapper_path.resolve()] = (js_path, phase, 2)
            files.append(str(wrapper_path))

        tsconfig = {
            "compilerOptions": {
                "target": "ES2023",
                "lib": ["ES2023"],
                "types": [],
                "module": "ESNext",
                "moduleResolution": "bundler",
                "allowJs": True,
                "checkJs": True,
                "noEmit": True,
                "strict": True,
                "noUnusedLocals": True,
                "noUnusedParameters": True,
                "noImplicitReturns": True,
                "noFallthroughCasesInSwitch": True,
                "skipLibCheck": False,
            },
            "files": files,
        }
        tsconfig_path = tmp_dir / "tsconfig.json"
        tsconfig_path.write_text(json.dumps(tsconfig, indent=2), encoding="utf-8")

        proc = subprocess.run(
            [tsc_bin, "-p", str(tsconfig_path), "--pretty", "false"],
            capture_output=True,
            text=True,
            check=False,
        )
        if proc.returncode == 0:
            return

        output = (proc.stdout + "\n" + proc.stderr).strip()
        matched_any = False
        for raw_line in output.splitlines():
            line = raw_line.strip()
            if not line:
                continue
            m = TSC_DIAG_RE.match(line)
            if not m:
                if not matched_any:
                    errors.append(f"TypeScript 校验失败: {line}")
                continue
            matched_any = True
            diag_file = Path(m.group(1)).resolve()
            line_no = int(m.group(2))
            col_no = int(m.group(3))
            ts_code = m.group(5)
            msg = m.group(6)
            if diag_file in wrapper_map:
                orig_path, phase, offset = wrapper_map[diag_file]
                mapped_line = max(1, line_no - offset)
                errors.append(f"{orig_path}:{mapped_line}:{col_no} [{phase}] {ts_code}: {msg}")
            else:
                errors.append(f"{diag_file}:{line_no}:{col_no} {ts_code}: {msg}")
        if not matched_any:
            errors.append(f"TypeScript 校验异常退出 (code={proc.returncode})")


def _resolve_local_js(js_ref: str, plugin_dir: Path) -> Path | None:
    ref = script_reference(js_ref, Path("plugin") / plugin_dir.name)
    if ref is None:
        return None
    return plugin_dir.parent.parent / ref.partition("?")[0]


def _run_js_script(
    js_path: Path,
    case: dict[str, Any],
    phase: str,
    plugin_args: dict[str, Any] | None = None,
    plugin_controls: dict[str, dict[str, Any]] | None = None,
) -> dict[str, Any]:
    source = js_path.read_text(encoding="utf-8")
    input_body = str(case.get("input_json", case.get("input_body", "")))
    ct_raw = str(case.get("content-type", "application/json"))
    ct_base = ct_raw.split(";", 1)[0].strip().lower()
    is_binary_ct = ct_base in (
        "application/x-protobuf",
        "application/protobuf",
        "application/grpc",
        "application/grpc+proto",
    )
    req_headers = [{"name": "Content-Type", "value": ct_raw}]
    for name, value in (case.get(phase + "-headers") or {}).items():
        req_headers.append({"name": name, "value": str(value)})
    if phase == "request":
        payload: dict[str, Any] = {
            "method": str(case.get("method", "POST")),
            "url": str(case["url"]),
            "headers": req_headers,
        }
    else:
        payload = {
            "status": int(case.get("status", 200)),
            "headers": req_headers,
            "request": {
                "method": str(case.get("method", "GET")),
                "url": str(case["url"]),
                "headers": [],
                "body": "",
            },
        }
    if "input_body_base64" in case:
        payload["bodyBase64"] = str(case["input_body_base64"])
    elif is_binary_ct:
        import base64 as _b64

        payload["bodyBase64"] = _b64.b64encode(input_body.encode("utf-8")).decode("ascii")
    else:
        payload["body"] = input_body
    merged_args = dict(plugin_args or {})
    if isinstance(case.get("args"), dict):
        merged_args.update(case["args"])
    merged_controls: dict[str, dict[str, Any]] = {
        kind: dict(group) for kind, group in (plugin_controls or {}).items()
    }
    if isinstance(case.get("controls"), dict):
        for kind, group in case["controls"].items():
            if isinstance(group, dict):
                merged_controls.setdefault(kind, {}).update(group)
    mock_http = case.get("mock_http")
    payload_js = json.dumps(payload, ensure_ascii=False)
    args_js = json.dumps(merged_args, ensure_ascii=False)
    controls_js = json.dumps(merged_controls, ensure_ascii=False)
    mock_js = json.dumps(mock_http, ensure_ascii=False) if mock_http is not None else "null"
    preamble = (
        f"const __args = Object.freeze({args_js});"
        f"const __controls = {controls_js};"
        f"const __mock = {mock_js};"
        "const __req = (opts) => {"
        # 临时兼容性改动（2026-12-17）：必须在两周内（最晚 2026-12-31）移除 outbound 告警与忽略逻辑，恢复未知字段校验，仍由主配置裁决出口。
        "  if (opts && Object.prototype.hasOwnProperty.call(opts, 'outbound')) {"
        "    __log.warn('已忽略 outbound，按主配置路由。此临时兼容处理最晚于 2026-12-31 移除，届时请求将报 invalid_request，请删除该参数。');"
        "    const {outbound, ...rest} = opts; opts = rest;"
        "  }"
        "  if (!__mock) return Object.freeze({ok:false,status:0,headers:[],body:'',error:'permission_denied'});"
        "  const url = (opts && opts.url) || '';"
        "  if (__mock.expect_url && url !== __mock.expect_url) return Object.freeze({ok:false,status:0,headers:[],body:'',error:'unexpected_url'});"
        "  return Object.freeze({ok:true,status:Number(__mock.status||200),headers:__mock.headers||[],body:String(__mock.body||''),error:null});"
        "};"
        "const __short = (m) => (u, o) => __req(typeof u === 'string' ? Object.assign({}, o||{}, {url:u, method:m}) : Object.assign({}, u||{}, {method:m}));"
        "const __http = Object.freeze({request:__req,get:__short('GET'),post:__short('POST'),put:__short('PUT'),delete:__short('DELETE'),patch:__short('PATCH')});"
        "const __noop = () => {};"
        "const __log = Object.freeze({log:__noop,debug:__noop,info:__noop,warn:__noop,error:__noop});"
        "const __tables = new Map();"
        "const __makeTable = (tname) => {"
        "  if (!__tables.has(tname)) __tables.set(tname, new Map());"
        "  const __m = __tables.get(tname);"
        "  const __k = (key) => JSON.stringify(key);"
        "  const __rm = (key) => __m.delete(__k(key));"
        "  return Object.freeze({"
        "    read(key){const s = __k(key); return __m.has(s) ? __m.get(s) : null;},"
        "    write(val, key){__m.set(__k(key), String(val)); return true;},"
        "    remove:__rm,"
        "    delete:__rm,"
        "    clear(){const had = __m.size > 0; __m.clear(); return had;},"
        "  });"
        "};"
        "const __defaultStore = __makeTable('default');"
        "const __storage = Object.freeze({"
        "  read:__defaultStore.read, write:__defaultStore.write,"
        "  remove:__defaultStore.remove, delete:__defaultStore.delete,"
        "  clear:__defaultStore.clear, table:(n) => __makeTable(String(n||'default')),"
        "});"
        "const __imgFmts = {png:'image/png','image/png':'image/png',jpg:'image/jpeg',jpeg:'image/jpeg','image/jpeg':'image/jpeg','image/jpg':'image/jpeg',gif:'image/gif','image/gif':'image/gif',webp:'image/webp','image/webp':'image/webp',svg:'image/svg+xml','image/svg+xml':'image/svg+xml',bmp:'image/bmp','image/bmp':'image/bmp','image/x-ms-bmp':'image/bmp',ico:'image/x-icon','image/x-icon':'image/x-icon','image/vnd.microsoft.icon':'image/x-icon'};"
        "const __vidFmts = {mp4:'video/mp4','video/mp4':'video/mp4',mov:'video/quicktime','video/quicktime':'video/quicktime',webm:'video/webm','video/webm':'video/webm',m3u8:'application/vnd.apple.mpegurl','application/vnd.apple.mpegurl':'application/vnd.apple.mpegurl','application/x-mpegurl':'application/vnd.apple.mpegurl','audio/mpegurl':'application/vnd.apple.mpegurl'};"
        "const __resolveMedia = (kind, table, fmt) => {"
        "  if (fmt === undefined || fmt === null || fmt === '') return {media: kind};"
        "  if (typeof fmt !== 'string') throw new TypeError('Expected media format string');"
        "  const k = fmt.trim().toLowerCase();"
        "  if (!k) return {media: kind};"
        "  if (!Object.prototype.hasOwnProperty.call(table, k)) throw new RangeError('Unsupported ' + kind + ' format: ' + fmt);"
        "  return {media: table[k]};"
        "};"
        "const __replace = Object.freeze({image:(f)=>__resolveMedia('image',__imgFmts,f),video:(f)=>__resolveMedia('video',__vidFmts,f)});"
        "const __pbReadVarint = (buf, pos) => {"
        "  let val = 0n, shift = 0n;"
        "  while (pos < buf.length) {"
        "    const b = buf[pos++];"
        "    val |= BigInt(b & 0x7f) << shift;"
        "    if ((b & 0x80) === 0) return [val, pos];"
        "    shift += 7n;"
        "  }"
        "  throw new Error('truncated varint');"
        "};"
        "const __pbEncodeVarint = (n) => {"
        "  let v = BigInt(n); const out = [];"
        "  while (v >= 0x80n) { out.push(Number((v & 0x7fn) | 0x80n)); v >>= 7n; }"
        "  out.push(Number(v)); return Uint8Array.from(out);"
        "};"
        "const __pbConcat = (parts) => {"
        "  const total = parts.reduce((s, p) => s + p.length, 0);"
        "  const out = new Uint8Array(total); let off = 0;"
        "  for (const p of parts) { out.set(p, off); off += p.length; }"
        "  return out;"
        "};"
        "const __pbParse = (buf) => {"
        "  const recs = []; let pos = 0;"
        "  while (pos < buf.length) {"
        "    const start = pos;"
        "    const [key, p1] = __pbReadVarint(buf, pos); pos = p1;"
        "    const field = Number(key >> 3n), wire = Number(key & 7n);"
        "    if (field <= 0) throw new Error('bad field');"
        "    let val;"
        "    if (wire === 0) { const [v, p2] = __pbReadVarint(buf, pos); pos = p2; val = v; }"
        "    else if (wire === 1) { if (pos + 8 > buf.length) throw new Error('eof'); val = buf.slice(pos, pos + 8); pos += 8; }"
        "    else if (wire === 2) { const [ln, p2] = __pbReadVarint(buf, pos); pos = p2; const n = Number(ln); if (pos + n > buf.length) throw new Error('eof'); val = buf.slice(pos, pos + n); pos += n; }"
        "    else if (wire === 5) { if (pos + 4 > buf.length) throw new Error('eof'); val = buf.slice(pos, pos + 4); pos += 4; }"
        "    else throw new Error('unsupported wire');"
        "    recs.push({ field, wire, val, raw: buf.slice(start, pos) });"
        "  }"
        "  return recs;"
        "};"
        "const __pbScalarWire = (eq) => {"
        "  if ('varint' in eq) return 0;"
        "  if ('fixed64' in eq) return 1;"
        "  if ('text' in eq) return 2;"
        "  if ('fixed32' in eq) return 5;"
        "  throw new Error('unsupported scalar');"
        "};"
        "const __pbMatchScalar = (rec, eq) => {"
        "  if ('varint' in eq) return rec.wire === 0 && rec.val === BigInt(eq.varint);"
        "  if ('fixed32' in eq) return rec.wire === 5 && Buffer.from(rec.val).readUInt32LE(0) === (Number(eq.fixed32) >>> 0);"
        "  if ('fixed64' in eq) return rec.wire === 1 && Buffer.from(rec.val).readBigUInt64LE(0) === BigInt(eq.fixed64);"
        "  if ('text' in eq) return rec.wire === 2 && Buffer.from(rec.val).toString('utf8') === String(eq.text);"
        "  throw new Error('unsupported scalar');"
        "};"
        "const __pbEncodeScalar = (field, scalar) => {"
        "  if ('varint' in scalar) return [0, __pbConcat([__pbEncodeVarint((BigInt(field) << 3n) | 0n), __pbEncodeVarint(scalar.varint)])];"
        "  if ('fixed32' in scalar) { const b = Buffer.alloc(4); b.writeUInt32LE(Number(scalar.fixed32) >>> 0, 0); return [5, __pbConcat([__pbEncodeVarint((BigInt(field) << 3n) | 5n), new Uint8Array(b)])]; }"
        "  if ('fixed64' in scalar) { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(scalar.fixed64), 0); return [1, __pbConcat([__pbEncodeVarint((BigInt(field) << 3n) | 1n), new Uint8Array(b)])]; }"
        "  if ('text' in scalar) { const tb = new Uint8Array(Buffer.from(String(scalar.text), 'utf8')); return [2, __pbConcat([__pbEncodeVarint((BigInt(field) << 3n) | 2n), __pbEncodeVarint(tb.length), tb])]; }"
        "  throw new Error('unsupported scalar');"
        "};"
        "const __pbPatchPath = (buf, path, createMissing, fn) => {"
        "  if (path.length === 0) return fn(buf);"
        "  const [head, ...rest] = path;"
        "  const recs = __pbParse(buf); let changed = false, seen = false; const out = [];"
        "  for (const r of recs) {"
        "    if (r.field === head) {"
        "      seen = true;"
        "      if (r.wire !== 2) throw new Error('non-bytes container');"
        "      const next = __pbPatchPath(r.val, rest, createMissing, fn);"
        "      if (next !== null) { changed = true; out.push(__pbEncodeVarint((BigInt(head) << 3n) | 2n), __pbEncodeVarint(next.length), next); continue; }"
        "    }"
        "    out.push(r.raw);"
        "  }"
        "  if (!seen && createMissing) {"
        "    const child = __pbPatchPath(new Uint8Array(0), rest, true, fn);"
        "    if (child === null) throw new Error('createMissing failed');"
        "    out.push(__pbEncodeVarint((BigInt(head) << 3n) | 2n), __pbEncodeVarint(child.length), child);"
        "    return __pbConcat(out);"
        "  }"
        "  return changed ? __pbConcat(out) : null;"
        "};"
        "const __pbAllowedKeys = new Set(['format','encoding','remove-fields','remove-paths','set-fields','filter-messages']);"
        "const __pbEditMsg = (bytes, opts) => {"
        "  for (const k of Object.keys(opts)) { if (!__pbAllowedKeys.has(k)) throw new TypeError('Unsupported protobuf option: ' + k); }"
        "  let cur = bytes, anyChanged = false;"
        "  if (Array.isArray(opts['remove-fields']) && opts['remove-fields'].length) {"
        "    const rm = new Set(opts['remove-fields']);"
        "    const recs = __pbParse(cur); const kept = []; let ch = false;"
        "    for (const r of recs) { if (rm.has(r.field)) ch = true; else kept.push(r.raw); }"
        "    if (ch) { cur = __pbConcat(kept); anyChanged = true; }"
        "  }"
        "  if (Array.isArray(opts['remove-paths'])) {"
        "    for (const p of opts['remove-paths']) {"
        "      const parents = p.slice(0, -1), target = p[p.length - 1];"
        "      const next = __pbPatchPath(cur, parents, false, (sub) => {"
        "        const recs = __pbParse(sub); const kept = []; let ch = false;"
        "        for (const r of recs) { if (r.field === target) ch = true; else kept.push(r.raw); }"
        "        return ch ? __pbConcat(kept) : null;"
        "      });"
        "      if (next !== null) { cur = next; anyChanged = true; }"
        "    }"
        "  }"
        "  if (Array.isArray(opts['set-fields'])) {"
        "    for (const s of opts['set-fields']) {"
        "      const parents = s.path.slice(0, -1), target = s.path[s.path.length - 1];"
        "      const [wantWire, encoded] = __pbEncodeScalar(target, s.value);"
        "      const next = __pbPatchPath(cur, parents, true, (sub) => {"
        "        const recs = __pbParse(sub); let lastIdx = -1;"
        "        for (let i = 0; i < recs.length; i++) {"
        "          if (recs[i].field === target) {"
        "            if (recs[i].wire !== wantWire) throw new Error('wire mismatch');"
        "            lastIdx = i;"
        "          }"
        "        }"
        "        if (lastIdx >= 0 && Buffer.from(recs[lastIdx].raw).equals(Buffer.from(encoded))) return null;"
        "        const parts = [];"
        "        for (let i = 0; i < recs.length; i++) { parts.push(i === lastIdx ? encoded : recs[i].raw); }"
        "        if (lastIdx < 0) parts.push(encoded);"
        "        return __pbConcat(parts);"
        "      });"
        "      if (next !== null) { cur = next; anyChanged = true; }"
        "    }"
        "  }"
        "  if (Array.isArray(opts['filter-messages'])) {"
        "    for (const f of opts['filter-messages']) {"
        "      const wantWire = __pbScalarWire(f.equals);"
        "      const parents = f.path.slice(0, -1), target = f.path[f.path.length - 1];"
        "      const next = __pbPatchPath(cur, parents, false, (sub) => {"
        "        const recs = __pbParse(sub); const kept = []; let ch = false;"
        "        for (const r of recs) {"
        "          if (r.field === target) {"
        "            if (r.wire !== 2) throw new Error('non-msg filter');"
        "            let last = null;"
        "            for (const sr of __pbParse(r.val)) {"
        "              if (sr.field === f.field) {"
        "                if (sr.wire !== wantWire) throw new Error('wire mismatch');"
        "                last = sr;"
        "              }"
        "            }"
        "            const hit = last !== null && __pbMatchScalar(last, f.equals);"
        "            const remove = f.mode === 'remove-matching' ? hit : !hit;"
        "            if (remove) { ch = true; continue; }"
        "          }"
        "          kept.push(r.raw);"
        "        }"
        "        return ch ? __pbConcat(kept) : null;"
        "      });"
        "      if (next !== null) { cur = next; anyChanged = true; }"
        "    }"
        "  }"
        "  return anyChanged ? cur : null;"
        "};"
        "const __pbEditBytes = (bytes, opts) => {"
        "  if (!opts || typeof opts !== 'object') throw new TypeError('Invalid protobuf edit');"
        "  const fmt = opts.format;"
        "  if (fmt === 'message') return __pbEditMsg(bytes, opts) || bytes;"
        "  if (fmt === 'grpc' || fmt === 'grpc-stream') {"
        "    const rawBuf = Buffer.from(bytes);"
        "    const out = []; let pos = 0, anyChanged = false;"
        "    while (pos < bytes.length) {"
        "      if (bytes.length - pos < 5) throw new Error('truncated grpc');"
        "      const flag = bytes[pos];"
        "      const len = rawBuf.readUInt32BE(pos + 1);"
        "      if (len > bytes.length - pos - 5) throw new Error('truncated grpc frame');"
        "      let payload = bytes.slice(pos + 5, pos + 5 + len);"
        "      if (flag === 1) {"
        "        if (String(opts.encoding || '').toLowerCase() !== 'gzip') throw new Error('unsupported grpc encoding');"
        "        if (payload.length === 0) throw new Error('empty compressed grpc frame');"
        "        payload = new Uint8Array(require('zlib').gunzipSync(Buffer.from(payload)));"
        "      } else if (flag !== 0) throw new Error('bad grpc flag');"
        "      const edited = __pbEditMsg(payload, opts);"
        "      if (edited !== null) {"
        "        anyChanged = true;"
        "        const hdr = new Uint8Array(5); hdr[0] = 0;"
        "        hdr[1] = (edited.length >>> 24) & 0xff; hdr[2] = (edited.length >>> 16) & 0xff;"
        "        hdr[3] = (edited.length >>> 8) & 0xff; hdr[4] = edited.length & 0xff;"
        "        out.push(hdr, edited);"
        "      } else { out.push(bytes.slice(pos, pos + 5 + len)); }"
        "      pos += 5 + len;"
        "    }"
        "    return anyChanged ? __pbConcat(out) : bytes;"
        "  }"
        "  throw new TypeError('Invalid protobuf format');"
        "};"
        "const __protobuf = Object.freeze({"
        "  edit(bytes, opts) { return __pbEditBytes(bytes, opts); },"
        "  editBase64(b64, opts) { const raw = new Uint8Array(Buffer.from(b64, 'base64')); const res = __pbEditBytes(raw, opts); return res === raw ? b64 : Buffer.from(res).toString('base64'); },"
        "});"
        "const __fluxa = {args:__args,http:__http,log:__log,storage:__storage,replace:__replace,protobuf:__protobuf};"
        "for (const __k of ['input','select','switch','number','multiselect']) {"
        "  const __g = (__controls && typeof __controls[__k] === 'object' && __controls[__k]) || {};"
        "  __fluxa[__k] = Object.freeze({name(n){if (typeof n !== 'string' || !Object.prototype.hasOwnProperty.call(__g, n)) return undefined; const v = __g[n]; return Array.isArray(v) ? Object.freeze(v.slice()) : v;}});"
        "}"
        "Object.defineProperty(globalThis,'$fluxa',{value:Object.freeze(__fluxa)});"
    )
    if shutil.which("node"):
        runner = f"{preamble} const fn = ({source}); const out = fn({payload_js}); process.stdout.write(JSON.stringify(out));"
        proc = subprocess.run(["node", "-e", runner], capture_output=True, text=True, check=True, timeout=15)
        return json.loads(proc.stdout)
    if shutil.which("osascript"):
        runner = f"{preamble} var fn = ({source}); var out = fn({payload_js}); JSON.stringify(out);"
        proc = subprocess.run(["osascript", "-l", "JavaScript", "-e", runner], capture_output=True, text=True, check=True, timeout=15)
        return json.loads(proc.stdout.strip())
    raise RuntimeError("未找到 node 或 osascript JavaScript 运行时，无法执行 script_cases")
REQUIRED_METADATA_KEYS = ("name", "description")
METADATA_ALIASES = {
    "name": "name",
    "description": "description",
    "desc": "description",
    "author": "author",
    "version": "version",
    "homepage": "homepage",
    "home": "homepage",
    "repo": "homepage",
    "date": "date",
    "updated": "date",
    "license": "license",
}

ALLOWED_TOP_KEYS = frozenset({"mitm", "permissions", "arguments", "fluxa", "rewrites", "dns"})
ALLOWED_MITM_KEYS = frozenset({"enabled", "hosts", "bypass"})
FORBIDDEN_MITM_KEYS = frozenset({"skip-server-cert-verify", "capture-body", "http2", "http3", "quic-fallback"})
PROTECTED_HEADERS = frozenset(
    {
        "host",
        "content-length",
        "transfer-encoding",
        "connection",
        "content-encoding",
        "proxy-authorization",
        "proxy-authenticate",
        "proxy-connection",
        "keep-alive",
        "upgrade",
        "trailer",
        "expect",
    }
)
ALLOWED_SCRIPT_OUTPUT_KEYS = frozenset(
    {"method", "url", "status", "headers", "body", "bodyBase64", "media", "request", "response"}
)
ALLOWED_LOCAL_RESPONSE_KEYS = frozenset({"status", "headers", "body", "bodyBase64", "media"})
ALLOWED_ACTIONS = frozenset(
    {"direct", "proxy", "respond", "reject", "abort", "modify-request", "modify-response", "redirect", "pass", "script"}
)
REQUEST_ONLY_ACTIONS = frozenset({"direct", "proxy", "respond", "reject", "abort", "modify-request", "redirect"})
RESPONSE_ONLY_ACTIONS = frozenset({"modify-response"})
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
    authority: str
    path_pattern: str
    compiled_regex: re.Pattern[str] | None
    query: str | None = None


def local_button_url(raw: object, ctx: str) -> ParsedUrlPattern:
    if not isinstance(raw, str) or not re.fullmatch(
        r"https?://(?:127\.0\.0\.1|localhost|\[::1\])(?::[0-9]+)?(?:[/?][^\s\\*#{}\x00-\x1f\x7f]*)?", raw
    ):
        raise ValueError(f"{ctx}: 网页按钮的 url 必须是单个本机回环地址字符串")
    parts = urlsplit(raw)
    if parts.port == 0:
        raise ValueError(f"{ctx}: 本机地址端口不合法")
    return ParsedUrlPattern(raw, False, parts.scheme, parts.hostname or "", parts.netloc,
                            parts.path or "/", None, parts.query if "?" in raw else None)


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
    else:
        host = authority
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
        authority=authority,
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
    # Core 按原始 origin 精确匹配，显式 :443 与省略端口是两条不同的规则。
    path = parsed.path or "/"
    if url.partition("://")[0] != pat.scheme or parsed.netloc != pat.authority:
        return False
    if pat.query is not None and ("?" not in url or parsed.query != pat.query):
        return False
    if pat.is_regex:
        assert pat.compiled_regex is not None
        return pat.compiled_regex.search(path) is not None
    return _wildcard_path_matches(pat.path_pattern, path)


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
    for field in ("request-headers", "response-headers"):
        if field not in when:
            continue
        headers = {name.lower(): val for name, val in req.get(field, {}).items()}
        if any(name.lower() not in headers for name in when[field].get("exists", [])):
            return False
        if any(headers.get(k.lower()) != v for k, v in when[field].get("equals", {}).items()):
            return False
    return True


# ---------------------------------------------------------------------------
# 规则与插件校验
# ---------------------------------------------------------------------------

def _is_non_public_host(host: str) -> bool:
    import ipaddress
    h = host.strip("[]").rstrip(".").lower()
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
            unk_h = set(http.keys()) - {"max-requests", "timeout-ms", "allow-origins"}
            if unk_h:
                errors.append(f"{plugin_file}: permissions.http 包含未知键 {sorted(unk_h)}")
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
    # 两类权限复用 Core 的同一条 HTTPS Origin 校验规则，不相互授予权限。
    for kind in ("http", "forward"):
        item = perms.get(kind)
        if not isinstance(item, dict):
            continue
        origins = item.get("allow-origins", [])
        if not isinstance(origins, list):
            errors.append(f"{plugin_file}: permissions.{kind}.allow-origins 必须为列表")
        else:
            if len(origins) > 32:
                errors.append(f"{plugin_file}: permissions.{kind}.allow-origins 最多 32 项")
            for oidx, origin in enumerate(origins):
                octx = f"{plugin_file}:permissions.{kind}.allow-origins[{oidx}]"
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
                    sp.scheme != "https"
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
                if _is_non_public_host(sp.hostname):
                    errors.append(f"{octx}: 禁止本机和局域网地址: {origin!r}")


def _dns_domain(raw: object) -> str:
    if not isinstance(raw, str) or not raw.isascii():
        return ""
    name = raw.removesuffix(".").lower()
    return name if is_valid_normalized_domain(name) else ""


def _dns_rejections(value: object, path: Path, errors: list[str],
                    controls: dict[str, dict[str, Any]] | None = None) -> set[str]:
    if not isinstance(value, dict) or set(value) - {"reject", "sources", "overrides", "switch"}:
        errors.append(f"{path}: 非法 dns 声明")
        return set()
    switch = value.get("switch")
    if switch is not None and (not isinstance(switch, str)
                               or switch not in (controls or {}).get("switch", {})):
        errors.append(f"{path}: dns.switch 必须引用本插件的 switch 控件")
    if not isinstance(value.get("overrides", False), bool):
        errors.append(f"{path}: dns.overrides 必须为布尔值")
    sources = value.get("sources", [])
    urls: set[str] = set()
    if not isinstance(sources, list):
        errors.append(f"{path}: dns.sources 必须为列表")
        return set()
    for i, item in enumerate(sources):
        if (not isinstance(item, dict) or set(item) != {"format", "url"}
                or item["format"] not in ("domains", "allow", "easylist")):
            errors.append(f"{path}: dns.sources[{i}] 格式无效")
            continue
        url = item["url"]
        try:
            parts = urlsplit(url if isinstance(url, str) else "")
            if (parts.scheme != "https" or not parts.hostname or _is_non_public_host(parts.hostname)
                    or parts.username is not None or parts.password is not None or parts.fragment
                    or parts.port == 0 or any(ch.isspace() for ch in url) or url in urls):
                raise ValueError
            urls.add(url)
        except ValueError:
            errors.append(f"{path}: dns.sources[{i}] 需要唯一的公网 HTTPS 地址")
    names = value.get("reject", [])
    if not isinstance(names, list) or (not names and not sources):
        errors.append(f"{path}: dns 需要精确域名列表或订阅源")
        return set()
    seen = set()
    for index, raw in enumerate(names):
        name = _dns_domain(raw)
        if not name or name in seen:
            errors.append(f"{path}: dns.reject[{index}] 域名非法或重复 {raw!r}")
        else:
            seen.add(name)
    return seen


def _dns_cases(cases: dict[str, Any], domains: set[str], path: Path, errors: list[str]) -> None:
    for field, expected in (("dns_reject", True), ("dns_allow", False)):
        items = cases.get(field)
        if not domains and items is None:
            continue
        if not isinstance(items, list) or not items:
            errors.append(f"{path}: 需要 {field} 非空样例")
            continue
        for raw in items:
            name = _dns_domain(raw)
            if not name or (name in domains) != expected:
                errors.append(f"{path}: {field} 与精确域名清单不符 {raw!r}")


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


def _validate_fluxa_controls(
    controls: Any, plugin_file: Path, errors: list[str]
) -> dict[str, dict[str, Any]]:
    resolved: dict[str, dict[str, Any]] = {}
    if not isinstance(controls, list):
        errors.append(f"{plugin_file}: fluxa 必须为控件列表")
        return resolved
    if len(controls) > 64:
        errors.append(f"{plugin_file}: fluxa 最多声明 64 个控件")
    allowed_keys = {
        "type", "name", "description", "placeholder", "secret",
        "options", "min", "max", "step", "default",
    }
    seen_controls: set[tuple[str, str]] = set()
    for idx, item in enumerate(controls):
        cctx = f"{plugin_file}:fluxa[{idx}]"
        if not isinstance(item, dict):
            errors.append(f"{cctx}: 必须为映射")
            continue
        unk = set(item.keys()) - allowed_keys
        if unk:
            errors.append(f"{cctx}: 包含未知键 {sorted(unk)}")
        kind = item.get("type")
        if kind not in ("input", "select", "switch", "number", "multiselect"):
            errors.append(f"{cctx}: 不支持的控件 type: {kind!r}")
            continue
        name = item.get("name")
        if not isinstance(name, str) or not name.strip() or len(name.strip()) > 128:
            errors.append(f"{cctx}: name 必须为 1..128 字符的非空字符串: {name!r}")
            continue
        trimmed = name.strip()
        if (kind, trimmed) in seen_controls:
            errors.append(f"{cctx}: 同一插件内 ({kind}, {trimmed!r}) 控件名重复")
            continue
        seen_controls.add((kind, trimmed))
        bucket = resolved.setdefault(kind, {})
        if "description" in item and not isinstance(item["description"], str):
            errors.append(f"{cctx}.description: 必须为字符串")
        if "placeholder" in item and not isinstance(item["placeholder"], (str, int, float)):
            errors.append(f"{cctx}.placeholder: 必须为字符串或数字")
        if "secret" in item and not isinstance(item["secret"], bool):
            errors.append(f"{cctx}.secret: 必须为布尔值")
        if kind == "input":
            max_items = item.get("max")
            if max_items is not None:
                if isinstance(max_items, bool) or not isinstance(max_items, int) or max_items < 1:
                    errors.append(f"{cctx}.max: input.max 必须为正整数: {max_items!r}")
                    max_items = None
            raw_def = item.get("default", [])
            if not isinstance(raw_def, list) or not all(isinstance(v, str) for v in raw_def):
                errors.append(f"{cctx}.default: input.default 必须为字符串数组")
                continue
            if max_items is not None and len(raw_def) > max_items:
                errors.append(f"{cctx}.default: 默认数组长度 {len(raw_def)} 超过 max={max_items}")
                continue
            bucket[trimmed] = list(raw_def)
        elif kind == "select":
            opts = item.get("options")
            valid_vals: list[str] | None = None
            if isinstance(opts, dict) and opts and all(
                isinstance(k, str) and k.strip() and isinstance(v, str) and v.strip()
                for k, v in opts.items()
            ):
                valid_vals = list(opts.values())
            elif isinstance(opts, list) and opts and all(isinstance(v, str) and v.strip() for v in opts):
                if len(set(opts)) != len(opts):
                    errors.append(f"{cctx}.options: select.options 字符串数组包含重复项: {opts!r}")
                    continue
                valid_vals = list(opts)
            else:
                errors.append(
                    f"{cctx}.options: select.options 必须为非空「显示名: 值」字符串映射或非空字符串数组"
                )
                continue
            raw_def = item.get("default")
            if raw_def is None:
                bucket[trimmed] = valid_vals[0]
            elif not isinstance(raw_def, str) or raw_def not in valid_vals:
                errors.append(f"{cctx}.default: select.default {raw_def!r} 不在 options 值 {valid_vals!r} 中")
            else:
                bucket[trimmed] = raw_def
        elif kind == "switch":
            raw_def = item.get("default", False)
            if not isinstance(raw_def, bool):
                errors.append(f"{cctx}.default: switch.default 必须为布尔值")
            else:
                bucket[trimmed] = raw_def
        elif kind == "number":
            min_v = item.get("min")
            max_v = item.get("max")
            step_v = item.get("step")
            if min_v is not None and (isinstance(min_v, bool) or not isinstance(min_v, (int, float))):
                errors.append(f"{cctx}.min: 必须为数字")
                min_v = None
            if max_v is not None and (isinstance(max_v, bool) or not isinstance(max_v, (int, float))):
                errors.append(f"{cctx}.max: 必须为数字")
                max_v = None
            if min_v is not None and max_v is not None and min_v > max_v:
                errors.append(f"{cctx}: min ({min_v}) 不能大于 max ({max_v})")
            if step_v is not None and (isinstance(step_v, bool) or not isinstance(step_v, (int, float)) or step_v <= 0):
                errors.append(f"{cctx}.step: 必须为正数")
            raw_def = item.get("default", min_v if min_v is not None else 0)
            if isinstance(raw_def, bool) or not isinstance(raw_def, (int, float)):
                errors.append(f"{cctx}.default: number.default 必须为数字")
            else:
                bucket[trimmed] = raw_def
        elif kind == "multiselect":
            opts = item.get("options")
            valid_set: set[str] | None = None
            if isinstance(opts, dict) and opts and all(
                isinstance(k, str) and k.strip() and isinstance(v, str) and v.strip()
                for k, v in opts.items()
            ):
                valid_set = set(opts.values())
            elif isinstance(opts, list) and opts and all(isinstance(v, str) and v.strip() for v in opts):
                if len(set(opts)) != len(opts):
                    errors.append(f"{cctx}.options: multiselect.options 字符串数组包含重复项: {opts!r}")
                    continue
                valid_set = set(opts)
            else:
                errors.append(
                    f"{cctx}.options: multiselect.options 必须为非空「显示名: 值」字符串映射或非空字符串数组"
                )
                continue
            raw_def = item.get("default", [])
            if not isinstance(raw_def, list) or not all(isinstance(v, str) for v in raw_def):
                errors.append(f"{cctx}.default: multiselect.default 必须为字符串数组")
            elif any(v not in valid_set for v in raw_def):
                errors.append(f"{cctx}.default: multiselect.default 包含不在 options 中的值: {raw_def!r}")
            else:
                bucket[trimmed] = list(raw_def)
    return resolved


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
                if item.keys() - {"path", "value"}:
                    errors.append(f"{sctx}: 包含不支持的字段")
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
            for index, entry in enumerate(fm):
                if not isinstance(entry, dict) or set(entry) != {"path", "field", "equals", "mode"}:
                    errors.append(f"{ctx}.protobuf.filter-messages[{index}]: 字段不完整或含未知字段")
            has_action = True
    if not has_action:
        errors.append(f"{ctx}.protobuf: 至少需声明一项 remove-fields/remove-paths/set-fields/filter-messages 动作")


def _validate_rewrite_fields(rule: dict[str, Any], ctx: str, errors: list[str]) -> None:
    def fields(value: Any, path: str, allowed: set[str]) -> dict[str, Any]:
        if not isinstance(value, dict) or not value:
            errors.append(f"{path}: 应为非空映射")
            return {}
        for key in value.keys() - allowed:
            errors.append(f"{path}.{key}: 不支持的字段")
        return value

    action = rule.get("action")
    extra = {"script": {"js"}, "reject": {"status"}, "redirect": {"status", "location"},
             "modify-request": {"request"}, "modify-response": {"response"}, "respond": {"response"}}
    fields(rule, ctx, {"url", "phase", "name", "description", "type", "enable", "when", "action"} | extra.get(action, set()))
    if "type" in rule and rule["type"] != "button":
        errors.append(f"{ctx}.type: 不支持的复写类型 {rule['type']!r}（仅允许 'button'）")
    if rule.get("type") == "button":
        if rule.get("phase") != "request" or action not in ("script", "respond"):
            errors.append(f"{ctx}: 网页按钮需由本机请求阶段返回页面")
        try:
            page = local_button_url(rule.get("url"), ctx)
            when = rule.get("when") or {}
            if (not isinstance(when, dict) or when.get("method", "GET") != "GET"
                    or "request-headers" in when or "content-type" in when
                    or not match_when(when, {"url": page.raw, "method": "GET"}, "request")):
                errors.append(f"{ctx}: 网页按钮地址不满足 GET 条件")
        except (ValueError, TypeError, AttributeError) as exc:
            errors.append(f"{ctx}: {exc}")
    if "description" in rule and not isinstance(rule["description"], str):
        errors.append(f"{ctx}.description: 必须为字符串")
    if "when" in rule:
        allowed = {"method", "query", "content-type", "request-headers"}
        if rule.get("phase") == "response" or action == "modify-response":
            allowed |= {"status", "response-headers"}
        when = fields(rule["when"], ctx + ".when", allowed)
        for key in ("request-headers", "response-headers", "query"):
            if key in when:
                fields(when[key], f"{ctx}.when.{key}", {"exists", "equals"})
    for side in ("request", "response"):
        if side not in rule:
            continue
        allowed = {"headers", "path", "query"} if side == "request" else {"headers", "status", "body"}
        config = fields(rule[side], f"{ctx}.{side}", allowed)
        for key in ("headers", "query"):
            if key in config:
                sub = fields(config[key], f"{ctx}.{side}.{key}", {"set", "remove"})
                if key == "headers":
                    hdr_set = sub.get("set")
                    if isinstance(hdr_set, dict):
                        for hname in hdr_set:
                            if isinstance(hname, str) and hname.strip().lower() in PROTECTED_HEADERS:
                                errors.append(f"{ctx}.{side}.headers.set: 禁止修改受保护请求/响应头 {hname!r}")
                    hdr_rm = sub.get("remove")
                    if isinstance(hdr_rm, list):
                        for hname in hdr_rm:
                            if isinstance(hname, str) and hname.strip().lower() in PROTECTED_HEADERS:
                                errors.append(f"{ctx}.{side}.headers.remove: 禁止移除受保护请求/响应头 {hname!r}")
        if "body" in config:
            body_cfg = fields(config["body"], f"{ctx}.{side}.body", {"text", "file"} if action == "respond" else {"file"})
            if body_cfg:
                has_text = "text" in body_cfg
                has_file = "file" in body_cfg
                if has_text and has_file:
                    errors.append(f"{ctx}.{side}.body: text 与 file 互斥，不能同时声明")
                if has_file and body_cfg.get("file") not in ("image", "video"):
                    errors.append(f"{ctx}.{side}.body.file: 仅允许 'image' 或 'video'，当前为 {body_cfg.get('file')!r}")
                if has_text:
                    text_val = body_cfg.get("text")
                    if not isinstance(text_val, str):
                        errors.append(f"{ctx}.{side}.body.text: 必须为字符串")
                    elif len(text_val.encode("utf-8")) > 1024 * 1024:
                        errors.append(f"{ctx}.{side}.body.text: 正文超过 1 MiB 限制")


def validate_plugin_dir(
    plugin_dir: Path,
    js_targets: list[tuple[Path, str]] | None = None,
    *, static_only: bool = False,
    documented_scripts: set[str] | None = None,
) -> tuple[list[str], str]:
    errors: list[str] = []
    local_js_targets: list[tuple[Path, str]] = []
    script_names = {p.name for p in plugin_dir.glob("*.js") if not p.is_symlink()}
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

    # 解析正文 YAML
    try:
        doc = parse_yaml(raw_text, plugin_file)
    except ValueError as exc:
        return errors + [str(exc)], ""

    if not isinstance(doc, dict):
        return errors + [f"{plugin_file}: 根节点必须为 YAML 映射"], ""

    if "rules" in doc:
        errors.append(f"{plugin_file}: Core 插件不支持顶层 rules，请在主配置或规则集订阅中声明路由规则")
    if "scripts" in doc:
        errors.append(f"{plugin_file}: Core 插件不支持顶层 scripts，请在复写动作中直接引用脚本")
    unknown_top = set(doc.keys()) - ALLOWED_TOP_KEYS - {"rules", "scripts"}
    if unknown_top:
        errors.append(f"{plugin_file}: 插件正文仅允许 {sorted(ALLOWED_TOP_KEYS)}，发现多余顶层字段: {sorted(unknown_top)}")

    mitm = doc.get("mitm")
    mitm_hosts: list[str] = []
    if "mitm" not in doc:
        pass  # 纯 HTTP 插件无需申请解密范围。下方逐条核对 HTTPS。
    elif not isinstance(mitm, dict):
        errors.append(f"{plugin_file}: 非法 mitm 段")
    else:
        if mitm.get("skip-server-cert-verify") is True:
            errors.append(f"{plugin_file}: 插件禁止设置 mitm.skip-server-cert-verify: true")
        if mitm.get("capture-body") is True:
            errors.append(f"{plugin_file}: 插件禁止设置 mitm.capture-body: true")
        for forbidden_key in ("http2", "http3", "quic-fallback"):
            if forbidden_key in mitm:
                errors.append(f"{plugin_file}: 插件禁止设置 mitm.{forbidden_key}")
        unknown_mitm = set(mitm.keys()) - ALLOWED_MITM_KEYS - FORBIDDEN_MITM_KEYS
        if unknown_mitm:
            errors.append(f"{plugin_file}: mitm 包含未知字段 {sorted(unknown_mitm)}")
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
        if "bypass" in mitm:
            bypass = mitm["bypass"]
            if not isinstance(bypass, list):
                errors.append(f"{plugin_file}: mitm.bypass 必须为域名列表")
            else:
                seen_bypass: set[str] = set()
                for bh in bypass:
                    if not isinstance(bh, str) or not is_valid_mitm_host(bh):
                        errors.append(f"{plugin_file}: mitm.bypass 包含非法域名: {bh!r}")
                        continue
                    if bh in seen_bypass:
                        errors.append(f"{plugin_file}: mitm.bypass 存在重复域名: {bh!r}")
                    seen_bypass.add(bh)

    plugin_args: dict[str, Any] = {}
    plugin_controls: dict[str, dict[str, Any]] = {}
    if "permissions" in doc:
        _validate_permissions(doc["permissions"], plugin_file, errors)
    if "arguments" in doc:
        plugin_args = _validate_arguments(doc["arguments"], plugin_file, errors)
    if "fluxa" in doc:
        plugin_controls = _validate_fluxa_controls(doc["fluxa"], plugin_file, errors)

    domains = _dns_rejections(doc["dns"], plugin_file, errors, plugin_controls) if "dns" in doc else set()
    rewrites = doc.get("rewrites", [])
    compiled_rules: list[tuple[dict[str, Any], list[ParsedUrlPattern]]] = []
    if not isinstance(rewrites, list) or (not rewrites and "dns" not in doc):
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
                        button = rule.get("type") == "button"
                        pu = local_button_url(u, rctx) if button else parse_url_pattern(u, rctx)
                        parsed_urls.append(pu)
                        if not button and pu.scheme == "https" and not mitm_host_matches(mitm_hosts, pu.host):
                            errors.append(f"{rctx}: HTTPS 规则域名 {pu.host!r} 未包含在 mitm.hosts 中")
                    except ValueError as exc:
                        errors.append(str(exc))

            action = rule.get("action")
            phase = rule.get("phase")
            if not isinstance(action, str):
                errors.append(f"{rctx}: action 必须为字符串")
                continue
            _validate_rewrite_fields(rule, rctx, errors)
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
                if not isinstance(status, int) or isinstance(status, bool) or not (200 <= status <= 599) or status == 206:
                    errors.append(f"{rctx}: reject 的 status 必须为 200..599 且不为 206")
            elif action == "redirect":
                status = rule.get("status")
                if isinstance(status, bool) or status not in (301, 302, 303, 307, 308):
                    errors.append(f"{rctx}: redirect 的 status 必须为 301/302/303/307/308")
                location = rule.get("location")
                if not isinstance(location, str) or not location.strip():
                    errors.append(f"{rctx}: redirect 必须声明非空 location")
            elif action == "respond":
                resp = rule.get("response")
                if not isinstance(resp, dict) or not isinstance(resp.get("status"), int) or isinstance(resp.get("status"), bool):
                    errors.append(f"{rctx}: respond 必须声明 response.status")
                else:
                    rstatus = resp["status"]
                    if not (200 <= rstatus <= 599) or rstatus == 206:
                        errors.append(f"{rctx}: respond 的 response.status 必须为 200..599 且不为 206")
                    if rstatus in (204, 205, 304) and "body" in resp:
                        errors.append(f"{rctx}: status={rstatus} 不允许声明 response.body")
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
                    if "protobuf" in resp:
                        errors.append(f"{rctx}: Core 已移除声明式 response.protobuf，请改用 action: script 配合 $fluxa.protobuf")
                    rstatus = resp.get("status")
                    if rstatus is not None and (isinstance(rstatus, bool) or not isinstance(rstatus, int) or not (200 <= rstatus <= 599)):
                        errors.append(f"{rctx}: modify-response 的 response.status 必须为 200..599")
                    if rstatus in (204, 205, 304) and "body" in resp:
                        errors.append(f"{rctx}: status={rstatus} 不允许声明 response.body")
            elif action == "script":
                js_ref = rule.get("js")
                if not isinstance(js_ref, str) or not js_ref.strip():
                    errors.append(f"{rctx}: action=script 必须提供 js 路径")
                else:
                    if not js_ref.startswith("https://"):
                        errors.append(f"{rctx}: 插件脚本 js 必须使用 HTTPS 订阅地址以便 App 下载绑定: {js_ref!r}")
                    js_path = _resolve_local_js(js_ref, plugin_dir)
                    if js_path is None:
                        errors.append(f"{rctx}: 脚本必须使用本插件的 GitHub Raw 或 Cloudflare 地址 {js_ref}")
                    else:
                        if documented_scripts is not None:
                            ref = js_ref.removeprefix(REPO_RAW_PREFIX).removeprefix(CDN_PREFIX)
                            documented_scripts.add(CDN_PREFIX + ref)
                        if not js_path.is_file() or js_path.name not in script_names:
                            errors.append(f"{rctx}: 引用的仓库内脚本文件不存在: {js_path}")
                        elif js_path.stat().st_size > 256 * 1024:
                            errors.append(f"{rctx}: 脚本超过 256 KiB 限制: {js_path}")
                        elif phase in ("request", "response"):
                            local_js_targets.append((js_path, phase))

            compiled_rules.append((rule, parsed_urls))

    # 校验 README 必要章节
    if readme_file.is_file():
        readme_text = readme_file.read_text(encoding="utf-8")
        for required_topic in ("使用方式", "受影响域名", "HTTPS 解密", "已知限制", "停用方式", "回归样例"):
            if required_topic not in readme_text:
                errors.append(f"{readme_file}: 文档缺少规范要求的章节或说明: {required_topic!r}")

    if js_targets is not None:
        js_targets.extend(local_js_targets)
    elif local_js_targets:
        check_js_scripts_with_tsc(local_js_targets, errors)

    # 执行 cases.yaml 离线回归验证
    if cases_file.is_file() and not errors:
        try:
            cases = parse_yaml(cases_file.read_text(encoding="utf-8"), cases_file)
        except ValueError as exc:
            errors.append(str(exc))
            cases = None

        if isinstance(cases, dict):
            _dns_cases(cases, domains, cases_file, errors)
            # 发布进程能访问本机授权，只做静态检查，不执行插件脚本。
            if static_only:
                cases.pop("script_cases", None)
            _run_cases(cases, cases_file, plugin_dir, compiled_rules, errors, plugin_args, plugin_controls)
        elif not errors:
            errors.append(f"{cases_file}: 样例必须是映射")

    summary = (
        f"[插件] {name} ({metadata.get('name', '?')} v{metadata.get('version', '?')}): "
        f"mitm_hosts={len(mitm_hosts)}, rewrites={len(compiled_rules)}, dns_reject={len(domains)}"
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
        if rule.get("type") == "button" and rule.get("url") != req["url"]:
            continue
        if any(url_pattern_matches(p, req["url"]) for p in patterns):
            if match_when(rule.get("when"), req, phase):
                return rule
    return None


VALID_MEDIA_SPECS = frozenset(
    {
        "image",
        "video",
        "image/png",
        "image/jpeg",
        "image/jpg",
        "image/gif",
        "image/webp",
        "image/svg+xml",
        "image/bmp",
        "image/x-ms-bmp",
        "image/x-icon",
        "image/vnd.microsoft.icon",
        "video/mp4",
        "video/quicktime",
        "video/webm",
        "application/vnd.apple.mpegurl",
        "application/x-mpegurl",
        "audio/mpegurl",
    }
)


def _validate_media_payload(
    obj: dict[str, Any],
    ctx: str,
    effective_status: Any,
    errors: list[str],
) -> bool:
    """校验 media 字段的格式、正文互斥与状态码边界；存在非法项时返回 False。"""
    if "media" not in obj:
        return True
    ok = True
    spec = obj.get("media")
    if not isinstance(spec, str) or spec.strip().lower() not in VALID_MEDIA_SPECS:
        errors.append(f"{ctx}: 不支持的媒体类型 media={spec!r}")
        ok = False
    if "body" in obj or "bodyBase64" in obj:
        errors.append(f"{ctx}: media 与 body/bodyBase64 互斥")
        ok = False
    if effective_status in (204, 205, 304):
        errors.append(f"{ctx}: 状态码 {effective_status} 禁止返回 media")
        ok = False
    return ok


def _validate_script_headers(headers: Any, ctx: str, errors: list[str]) -> bool:
    if not isinstance(headers, list):
        errors.append(f"{ctx}.headers: 必须为 [{ '{name, value}' }] 数组")
        return False
    ok = True
    for idx, entry in enumerate(headers):
        if not isinstance(entry, dict) or not isinstance(entry.get("name"), str) or not isinstance(entry.get("value"), str):
            errors.append(f"{ctx}.headers[{idx}]: 每项必须包含字符串 name 和 value")
            ok = False
            continue
        if entry["name"].strip().lower() in PROTECTED_HEADERS:
            errors.append(f"{ctx}.headers[{idx}]: 禁止修改受保护请求/响应头 {entry['name']!r}")
            ok = False
    return ok


def _validate_grpc_frames(body_b64: Any, ctx: str, errors: list[str]) -> bool:
    if not isinstance(body_b64, str):
        errors.append(f"{ctx}: gRPC 响应 bodyBase64 必须为字符串")
        return False
    try:
        raw = base64.b64decode(body_b64, validate=True)
    except Exception as exc:  # noqa: BLE001
        errors.append(f"{ctx}: gRPC 响应 bodyBase64 解码失败: {exc}")
        return False
    pos = 0
    while pos < len(raw):
        if len(raw) - pos < 5:
            errors.append(f"{ctx}: gRPC 响应帧头不完整 (剩余 {len(raw) - pos} 字节)")
            return False
        flag = raw[pos]
        if flag not in (0, 1):
            errors.append(f"{ctx}: gRPC 响应帧压缩标志非法: {flag}")
            return False
        frame_len = struct.unpack(">I", raw[pos + 1 : pos + 5])[0]
        if frame_len > len(raw) - pos - 5:
            errors.append(f"{ctx}: gRPC 响应帧长度 {frame_len} 超过剩余字节 {len(raw) - pos - 5}")
            return False
        pos += 5 + frame_len
    return True


def _run_cases(
    cases: dict[str, Any],
    cases_file: Path,
    plugin_dir: Path,
    compiled_rules: list[tuple[dict[str, Any], list[ParsedUrlPattern]]],
    errors: list[str],
    plugin_args: dict[str, Any] | None = None,
    plugin_controls: dict[str, dict[str, Any]] | None = None,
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
            out = _run_js_script(js_path, case, phase, plugin_args, plugin_controls)
        except Exception as exc:  # noqa: BLE001
            errors.append(f"{cases_file}:script_cases[{idx}]: JS 执行失败: {exc}")
            continue
        ctx = f"{cases_file}:script_cases[{idx}] ({case.get('name', matched.get('name'))})"
        if not isinstance(out, dict):
            errors.append(f"{ctx}: 脚本返回值必须为对象，实际: {json.dumps(out, ensure_ascii=False)}")
            continue
        # 1. 先按阶段与实际输出做协议语义校验（对齐 Core traffic/script/message.rs & outbound/script/native.rs），再匹配用例断言。
        unknown_out_keys = set(out.keys()) - ALLOWED_SCRIPT_OUTPUT_KEYS
        if unknown_out_keys:
            errors.append(f"{ctx}: 脚本返回未知字段 {sorted(unknown_out_keys)}")
            continue
        if "body" in out and "bodyBase64" in out:
            errors.append(f"{ctx}: body 与 bodyBase64 互斥")
            continue
        if phase == "response":
            if "response" in out:
                errors.append(f"{ctx}: response 阶段禁止返回嵌套 response 对象")
                continue
            for req_only_key in ("method", "url"):
                if req_only_key in out:
                    errors.append(f"{ctx}: response 阶段禁止返回请求专属字段 {req_only_key!r}")
                    break
            else:
                req_only_key = None
            if req_only_key is not None:
                continue
        if phase == "request":
            if "media" in out:
                errors.append(f"{ctx}: request 阶段顶层禁止直接返回 media，须置于 response 字段内")
                continue
            for resp_only_key in ("status", "request"):
                if resp_only_key in out:
                    errors.append(f"{ctx}: request 阶段顶层禁止返回 {resp_only_key!r}")
                    break
            else:
                resp_only_key = None
            if resp_only_key is not None:
                continue
        if "headers" in out and not _validate_script_headers(out["headers"], ctx, errors):
            continue

        expects_local_resp = any(
            k in case for k in ("expect_response_status", "expect_response_json", "expect_response_media")
        )
        if "response" in out:
            resp = out.get("response")
            if not isinstance(resp, dict):
                errors.append(f"{ctx}: response 字段必须为对象，实际: {json.dumps(resp, ensure_ascii=False)}")
                continue
            unknown_resp_keys = set(resp.keys()) - ALLOWED_LOCAL_RESPONSE_KEYS
            if unknown_resp_keys:
                errors.append(f"{ctx}.response: 包含未知字段 {sorted(unknown_resp_keys)}")
                continue
            if "body" in resp and "bodyBase64" in resp:
                errors.append(f"{ctx}.response: body 与 bodyBase64 互斥")
                continue
            if "headers" in resp and not _validate_script_headers(resp["headers"], f"{ctx}.response", errors):
                continue
            extra_keys = [k for k in out.keys() if k != "response"]
            if extra_keys:
                errors.append(f"{ctx}: 返回本地 response 时禁止同时修改顶层字段 {extra_keys!r}")
                continue
            raw_status = resp.get("status")
            effective_status = 200 if (raw_status is None and "media" in resp) else raw_status
            if (
                isinstance(effective_status, bool)
                or not isinstance(effective_status, int)
                or not (200 <= effective_status <= 599)
                or effective_status == 206
            ):
                errors.append(
                    f"{ctx}.response: status 非法 ({effective_status!r})，仅允许 200–599 且不支持 206"
                )
                continue
            if not _validate_media_payload(resp, f"{ctx}.response", effective_status, errors):
                continue
            if not expects_local_resp:
                errors.append(
                    f"{ctx}: 实际返回了本地 response，与预期断言不符（不能回退按原输入正文校验）"
                )
                continue
            if "expect_response_status" in case and effective_status != case["expect_response_status"]:
                errors.append(
                    f"{ctx}: response.status 预期 {case['expect_response_status']}，实际 {effective_status}"
                )
            if "expect_response_media" in case and resp.get("media") != case["expect_response_media"]:
                errors.append(
                    f"{ctx}: response.media 预期 {case['expect_response_media']!r}，实际 {resp.get('media')!r}"
                )
            if "expect_response_json" in case:
                if "media" in resp:
                    errors.append(f"{ctx}: response 返回了媒体替换 media={resp.get('media')!r}，不能按 JSON 校验")
                    continue
                actual = json.loads(resp.get("body", ""))
                expected = json.loads(case["expect_response_json"])
                if actual != expected:
                    errors.append(
                        f"{ctx}: response.body JSON 不符。\n  预期: {json.dumps(expected, ensure_ascii=False)}\n  实际: {json.dumps(actual, ensure_ascii=False)}"
                    )
            continue

        if expects_local_resp:
            errors.append(f"{ctx}: 预期返回本地 response 对象，实际: {json.dumps(out, ensure_ascii=False)}")
            continue
        orig_status = int(case.get("status", 200))
        if "status" in out:
            st = out.get("status")
            if isinstance(st, bool) or not isinstance(st, int) or not (200 <= st <= 599):
                errors.append(f"{ctx}: status 非法 ({st!r})，仅允许 200–599")
                continue
        effective_status = out.get("status", orig_status)
        if phase == "response" and (orig_status == 206 or effective_status == 206):
            if effective_status != orig_status:
                errors.append(
                    f"{ctx}: 涉及 206 部分响应时不允许修改状态码 ({orig_status} -> {effective_status})"
                )
                continue
            if "media" in out:
                errors.append(f"{ctx}: 状态码 206 部分响应不允许执行媒体替换")
                continue
        ct_base = str(case.get("content-type", "application/json")).split(";", 1)[0].strip().lower()
        if phase == "response" and ct_base in ("application/grpc", "application/grpc+proto"):
            if "media" in out:
                errors.append(f"{ctx}: gRPC 响应不允许执行媒体替换")
                continue
            if "status" in out and out["status"] != orig_status:
                errors.append(f"{ctx}: gRPC 响应不允许修改状态码 ({orig_status} -> {out['status']})")
                continue
            if "body" in out:
                errors.append(f"{ctx}: gRPC 响应必须通过 bodyBase64 返回二进制帧，禁止返回文本 body")
                continue
            if "bodyBase64" in out and not _validate_grpc_frames(out["bodyBase64"], ctx, errors):
                continue
        if not _validate_media_payload(out, ctx, effective_status, errors):
            continue
        if case.get("expect_output_empty"):
            if out != {}:
                errors.append(f"{ctx}: 预期返回空对象 {{}}，实际: {json.dumps(out, ensure_ascii=False)}")
            continue
        if "expect_media" in case:
            if out.get("media") != case["expect_media"]:
                errors.append(f"{ctx}: media 预期 {case['expect_media']!r}，实际 {out.get('media')!r}")
            continue
        if "media" in out:
            errors.append(
                f"{ctx}: 实际返回了媒体替换 media={out.get('media')!r}，不能回退到 input_json 按原 JSON 校验"
            )
            continue
        if "expect_body_base64" in case:
            if out.get("bodyBase64") != case["expect_body_base64"]:
                errors.append(
                    f"{ctx}: bodyBase64 预期 {case['expect_body_base64']!r}，实际 {out.get('bodyBase64')!r}"
                )
            continue
        actual_body = out.get("body", case["input_json"])
        actual = json.loads(actual_body)
        expected = json.loads(case["expected_json"])
        if actual != expected:
            errors.append(
                f"{ctx}: JS 变换结果不符。\n  预期: {json.dumps(expected, ensure_ascii=False)}\n  实际: {json.dumps(actual, ensure_ascii=False)}"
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
    parser.add_argument("--static-only", action="store_true", help="跳过 JS 运行，仅供发布前静态检查")
    args = parser.parse_args(argv)

    plugin_dirs = discover_plugin_dirs(args.root)
    if not plugin_dirs:
        print("未发现任何插件目录。", file=sys.stderr)
        return 1

    all_errors: list[str] = []
    js_targets: list[tuple[Path, str]] = []
    scripts = {pdir: set() for pdir in plugin_dirs}
    for pdir in plugin_dirs:
        errs, summary = validate_plugin_dir(
            pdir, js_targets=js_targets, static_only=args.static_only, documented_scripts=scripts[pdir]
        )
        if summary:
            print(summary)
        all_errors.extend(errs)

    all_errors.extend(validate_documents(args.root, "plugin", plugin_dirs, scripts))
    check_js_scripts_with_tsc(js_targets, all_errors, repo_root=args.root)

    if all_errors:
        print("\n校验失败：", file=sys.stderr)
        for err in all_errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print("插件静态检查通过（未执行 JS）。" if args.static_only else "\n全部插件校验与离线回归测试通过。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
