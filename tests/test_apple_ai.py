"""离线检查 Siri 千问会话的事件流。"""

import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from validate_plugins import _run_js_script  # noqa: E402


class AppleAITests(unittest.TestCase):
    def invoke(self, session="", **extra):
        payload = {
            "input": [{"type": "message", "message": {"role": "user", "content": "问题"}}],
            **extra,
        }
        case = {
            "url": f"https://prod-yabuli.qianwen.com/v1/sessions/{session}responses",
            "input_json": json.dumps(payload),
            "controls": {"input": {"API Key": ["test-only"]}},
            "mock_http": {"status": 200, "body": '{"choices":[{"message":{"content":"回答🌙"}}]}'},
        }
        result = _run_js_script(ROOT / "plugin/AppleAI/AppleAI.js", case, "request")
        events = []
        for frame in result["response"]["body"].strip().split("\n\n"):
            name, raw = frame.split("\ndata: ")
            event = json.loads(raw)
            self.assertEqual(name, "event: " + event["type"])
            events.append((event["type"], event[event["type"]]))
        self.assertEqual(events[-1][0], "session.response.done")
        done = events[-1][1]
        text = done["choices"][0]["output"][0]["message"]["content"][0]["text"]["value"]
        self.assertEqual("".join(v["delta"] for k, v in events if k.endswith(".delta")), text)
        return events, json.loads(text)

    def test_first_question(self):
        events, answer = self.invoke()
        self.assertEqual(events[0][0], "session.created")
        self.assertEqual(events[0][1]["id"], events[-1][1]["session_id"])
        self.assertEqual(answer["content"], "回答🌙")
        self.assertEqual(answer["summary"], "问题")

    def test_followup_compose(self):
        events, answer = self.invoke(
            "sess_123/", response_format={"json_schema": {"content_property": "draft"}}
        )
        self.assertEqual(events[0][0], "session.response.created")
        self.assertEqual(events[-1][1]["session_id"], "sess_123")
        self.assertEqual(answer, {"draft": "回答🌙", "refinements": []})

    def test_image_requests_preserve_order_and_privacy(self):
        # 使用独立的模拟 HTTP 闭包检查外发正文，透传时必须零调用。
        subprocess.run(["node", "-e", r"""
const assert = require("node:assert/strict");
const source = require("node:fs").readFileSync("plugin/AppleAI/AppleAI.js","utf8");
let enabled = false, protocol = "OpenAI/DeepSeek";
const calls = [];
const handler = require("node:vm").runInNewContext(source, {$fluxa: {
  input: {name: n => n === "API Key" ? ["test-only"] : []},
  select: {name: n => n === "API 协议" ? protocol : n === "模型名称" && protocol === "Gemini" ? "Gemini 4 Neon" : ""},
  switch: {name: n => n === "图片理解" && enabled},
  http: {post(url, opts) { calls.push(JSON.parse(opts.body)); return {ok:false}; }}
}});
const img = url => ({type:"image_url",image_url:{url}});
const a = img("data:image/png;base64,AQID"), b = img("data:image/jpeg;base64,BAUG");
const txt = {type:"text",text:"比较"};
function invoke(content) {
  handler({method:"POST",url:"https://prod-yabuli.qianwen.com/v1/sessions/sess_1/responses",
    body:JSON.stringify({input:[{type:"message",message:{role:"user",content}}]})});
}
invoke([a,txt]);
enabled = true;
for (const u of ["https://example.org/a", "data:image/png;base64,???=", "data:image/svg+xml;base64,AQID"]) {
  invoke([a,txt,img(u)]);
}
assert.equal(calls.length,0);
invoke([a,txt,b]);
assert.deepEqual(calls.pop().messages,[{role:"user",content:[a,txt,b]}]);
invoke([a]);
assert.deepEqual(calls.pop().messages[0].content,[a]);
protocol = "Gemini";
invoke([a,txt,b]);
assert.deepEqual(calls.pop().contents,[{role:"user",parts:[
  {inlineData:{mimeType:"image/png",data:"AQID"}},{text:"比较"},
  {inlineData:{mimeType:"image/jpeg",data:"BAUG"}}
]}]);
"""], cwd=ROOT, check=True)

    def test_local_diagnostics_and_safe_fallback(self):
        subprocess.run(["node", "-e", r"""
const assert = require("node:assert/strict");
const source = require("node:fs").readFileSync("plugin/AppleAI/AppleAI.js","utf8");
const logs = [], calls = [];
let key = "", result;
const handler = require("node:vm").runInNewContext(source, {$fluxa: {
  input: {name: n => n === "API Key" ? [key] : []},
  select: {name: () => ""}, switch: {name: () => false},
  log: {info: line => logs.push(line)},
  http: {post(url, opts) {
    calls.push(JSON.parse(opts.body));
    if (!result) throw Error("private-error");
    return result;
  }}
}});
const base = "https://prod-yabuli.qianwen.com";
const test = () => handler({method:"GET",url:"http://127.0.0.1/fluxa/appleai"}).response;
for (const old of [base,base+":443"]) assert.equal(handler({method:"GET",url:old+"/fluxa/appleai"}).response,undefined);
const post = input => handler({method:"POST",url:base+"/v1/sessions/private-id/responses",
  headers:[{name:"Authorization",value:"private-token"}],body:JSON.stringify({input})});
const question = [{type:"metadata",data:"private-meta"},
  {role:"user",content:[{type:"text",text:{value:"private-question"}}]}];
assert.match(test().body,/未填写/);
assert.equal(post(question).response,undefined);
assert.match(logs.at(-1),/未填写 API Key/);
key = "private-key";
const page = test();
assert.match(page.body,/已填写/);
assert.doesNotMatch(page.body,/private-|https?:\/\/|<script|<iframe|<form|<img/i);
assert.match(page.body,/外发授权域名/);
assert.match(page.body,/均未验证/);
assert.ok(page.headers.some(h=>h.value.startsWith("text/html")));
assert.equal(calls.length,0);
assert.ok(page.headers.some(h=>h.value==="no-store"));
assert.equal(post([...question,{type:"file"}]).response,undefined);
assert.equal(calls.length,0);
assert.equal(post(question).response,undefined);
assert.match(logs.at(-1),/请求异常/);
assert.deepEqual(calls[0].messages,[{role:"user",content:"private-question"}]);
result = {ok:false,error:"timeout"};
post(question);
assert.match(logs.at(-1),/超时/);
for (const [code, pattern] of [
  ["dns_timeout", /DNS 解析超时/],
  ["dns_nxdomain", /域名不存在/],
  ["tls_failed", /TLS 握手失败/],
  ["connect_failed", /连接模型服务失败/],
  ["rejected", /规则拒绝/],
  ["permission_denied", /外发授权域名/],
  ["resource_limit", /资源限制/],
  ["invalid_request", /参数无效/],
]) {
  result = {ok:false,error:code,errorCode:502};
  assert.equal(post(question).response,undefined);
  assert.match(logs.at(-1),pattern);
}
result = {ok:true,status:401,body:"private-error"};
assert.equal(post(question).response,undefined);
assert.match(logs.at(-2),/HTTP 401/);
result = {ok:true,status:200,body:'{"choices":[{"message":{"content":"private-answer"}}]}'};
assert.equal(post(question).response.status,200);
assert.match(logs.at(-1),/已生成 SSE/);
assert.doesNotMatch(logs.join(" "),/private-/);
"""], cwd=ROOT, check=True)
