import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Script } from "node:vm";
import test from "node:test";

const url = "http://127.0.0.1/fluxa/dns";
const program = new Script(readFileSync(new URL("../plugin/DNSAds/dns.js", import.meta.url), "utf8"));
function setup(initial = null) {
  let saved = initial, writes = 0;
  const storage = {
    read(key) {
      assert.equal(key.type, "string");
      assert.equal(key.value, "dns.overrides.v1");
      return saved;
    },
    write(value, key) {
      assert.equal(key.value, "dns.overrides.v1");
      writes++;
      saved = value;
      return true;
    },
  };
  const handler = program.runInNewContext({ $fluxa: { storage } });
  function post(op, domain, match = "none", editable = "true", intent = "local") {
    const headers = [
      {name: "X-Fluxa-Page", value: intent}, {name: "X-Fluxa-DNS-Count", value: "123456"},
      {name: "X-Fluxa-DNS-Editable", value: editable}, {name: "X-Fluxa-DNS-Match", value: match},
    ];
    const {status,body} = handler({method: "POST", url, headers, body: JSON.stringify({op,domain})}).response;
    return {status, ...JSON.parse(body)};
  }
  return {handler, post, writes: () => writes, saved: () => saved};
}

test("DNS 页面只绑定一个本机地址，查询无写入", () => {
  const {handler,post,writes} = setup();
  for (const wrong of [url+"?q=1","https://example.com/fluxa/dns"]) {
    assert.equal(handler({method:"GET", url:wrong, headers:[]}).response, undefined);
  }
  const page = handler({method:"GET",url,headers:[]}).response;
  assert.equal(page.status,200);
  assert.match(page.body,/EasyList China/);
  assert.doesNotMatch(page.body,/https?:\/\/|innerHTML/);
  const result = post("check","Ad.Example.Org.","reject 4 ad.example.org");
  assert.equal(result.domain,"ad.example.org");
  assert.equal(result.count,123456);
  assert.equal(result.match,"reject 4 ad.example.org");
  assert.equal(writes(),0);
});

test("放行与拦截互斥，保留其他域名，重新进入后可移除", () => {
  const first = setup();
  assert.equal(first.post("allow","Ad.Example.Org.").changed,true);
  first.post("allow","ok.example.org");
  first.post("reject","ad.example.org");
  const next = setup(first.saved());
  const list = next.post("list","");
  assert.deepEqual(list.allow,["ok.example.org"]);
  assert.deepEqual(list.reject,["ad.example.org"]);
  next.post("reset","ad.example.org");
  assert.deepEqual(JSON.parse(next.saved()),{allow:["ok.example.org"],reject:[]});
});

test("无法验证、无写权限或存储损坏时不覆盖现有名单", () => {
  const {post,writes} = setup();
  assert.equal(post("reject","bad:80","invalid").status,400);
  assert.equal(post("allow","ok.example.org","").status,400);
  assert.equal(post("allow","ok.example.org","none","false").status,403);
  assert.equal(post("reject","ad.example.org","none","true","refresh").status,403);
  assert.equal(writes(),0);
  const bad = setup('{"allow":5}');
  assert.equal(bad.post("allow","ok.example.org").status,409);
  assert.equal(bad.writes(),0);
});
