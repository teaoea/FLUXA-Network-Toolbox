// 离线验证 QuickJS 消息契约。只输入合成数据。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const logs = [];
const context = {$fluxa: {log: {warn: line => logs.push(JSON.parse(line))}, input: {name: () => []}}};
const load = name => runInNewContext(readFileSync(new URL("../plugin/EnterpriseGuard/" + name + ".js", import.meta.url), "utf8"), context);
const submit = load("submit");
const download = load("download");
const origin = "http://workspace.example.test/";
const check = (path, payload, reason) => {
  logs.length = 0;
  const url = origin + path + "?ticket=synthetic-secret";
  const body = JSON.stringify(payload);
  const headers = [{name: "Cookie", value: "synthetic-secret"}];
  const result = path === "download"
    ? download({request: {url, method: "GET"}, status: 200, headers, body})
    : submit({url, method: "POST", headers, body}).response;
  if (!reason) {
    assert.equal(result, undefined);
    assert.equal(logs.length, 0);
    return;
  }
  assert.equal(result.status, 403);
  assert.equal(logs.length, 1);
  const [entry] = logs;
  assert.ok(entry.time && entry.event);
  assert.equal(entry.event, result.headers.find(h => h.name === "X-Policy-Event").value);
  assert.equal(entry.path, "/" + path);
  assert.equal(entry.reason, reason);
  assert.equal(entry.status, 403);
  assert.ok(!JSON.stringify(entry).includes("synthetic-secret"));
  return entry.evidence;
};
check("upload", {text:"ordinary"});
check("upload", {text:"企业机密 synthetic-secret"}, "classified");
check("download", {verdict:"malicious", id:"synthetic-secret"}, "download-denied");
check("open", {target:"https://login-lookalike.example.test/"}, "phishing");
check("ai", {text:"synthetic-secret@example.test"}, "sensitive-ai");
check("open", {target:"https://other.example.test/"}, "site-policy");
check("api", {operation:"list", limit:100});
const evidence = check("api", {operation:"list", limit:101}, "api-limit");
assert.equal(evidence.limit, 101);
assert.equal(evidence.expected.limit, "integer 1..100");
check("api", {operation:"list", limit:1, password:"synthetic-secret"}, "api-unexpected-fields");
check("api", {operation:"synthetic-secret", limit:1}, "api-operation");
console.log("EnterpriseGuard: 10 decisions verified");
