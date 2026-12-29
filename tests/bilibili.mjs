import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Script } from "node:vm";

const origin = "https://app.bilibili.com";
const url = "http://127.0.0.1/fluxa/tabs";
const read = name => readFileSync(new URL("../plugin/Bilibili/" + name, import.meta.url), "utf8");
const load = name => new Script("(" + read("bilibili_" + name + ".js") + ")");
test("管理页和过滤规则只引用与插件版本一致的脚本", () => {
  const source = read("Bilibili.plugin.yaml");
  const version = source.match(/^# version: (\S+)$/m)?.[1];
  assert.ok(version);
  const permissions = source.split("\npermissions:\n")[1].split("\nrewrites:\n")[0];
  assert.deepEqual(permissions.match(/https?:\/\/[^\s]+/g), ["https://app.bilibili.com"]);
  assert.match(permissions, /allow-origins:\s+- https:\/\/app\.bilibili\.com\s+max-requests: 2/);
  const scripts = [...source.matchAll(/^    js: (\S+)$/gm)].map(match => new URL(match[1]));
  assert.equal(scripts.length, 3);
  assert.equal(new Set(scripts.map(url => url.href)).size, 2);
  for (const script of scripts) {
    assert.equal(script.searchParams.get("v"), version);
    assert.match(script.pathname, /\/Bilibili\/bilibili_(?:request|response)\.js$/);
  }
});

const endpoint = load("response");
const request = load("request");
const current = [
  { tab_id: "live", name: "直播", pos: 1, default_selected: 1, uri: "bilibili://live/home?access_key=PRIVATE" },
  { tab_id: "rec", name: "推荐", pos: 2, opaque: { key: 123 } },
  { id: 777, name: "热门", pos: 3 },
];

function harness(http = {}) {
  let value = null, writes = 0, writable = true, message;
  const storage = {
    read(key) { assert.equal(key.type, "string"); return value; },
    write(data, key) {
      assert.equal(key.value, "bilibili.tabs.v1");
      if (!writable) return false;
      writes++;
      value = data;
      return true;
    },
  };
  const invoke = input => endpoint.runInNewContext({
    $fluxa: { storage, http, switch: {name() {}}, input: {name() { return []; }} },
  })(input);
  function post(action, details = {}, expected = 200) {
    const result = invoke({
      url, method: "POST", body: JSON.stringify({ action, ...details }),
      headers: [
        {name: "Content-Type", value: "application/json"},
        {name: "X-Fluxa-Page", value: action === "refresh" ? "refresh" : "local"},
      ],
    });
    assert.equal(result.response.status, expected, result.response.body);
    const reply = JSON.parse(result.response.body);
    message = reply.message;
    return reply.state;
  }
  function home(tab = current) {
    const body = JSON.stringify({ code: 0, data: { tab, top: [{name:"消息"}] } });
    const patch = invoke({
      request: {url: origin + "/x/resource/show/tab/v2?access_key=PRIVATE", method: "GET"},
      headers: [], status: 200, body,
    });
    return {changed: !!patch.body, ...JSON.parse(patch.body || body).data};
  }
  return {post, home, get message() { return message; }, get raw() { return value; }, get writes() { return writes; },
    readonly() { writable = false; }};
}

test("导航按需学习，重复响应不写入，不保存账号链接", () => {
  const h = harness();
  assert.equal(h.home().changed, false);
  assert.equal(h.home().changed, false);
  assert.equal(h.writes, 1);
  assert.equal(h.raw.includes("PRIVATE"), false);
  const s = h.post("read");
  assert.deepEqual(s.current, ["tab:live", "tab:rec", "id:777"]);
  assert.equal(s.selected, null);
  h.post("save", {selected: ["id:777", "tab:rec"]});
  const {tab, top} = h.home();
  assert.deepEqual(tab, [
    {id:777, name:"热门", pos:1, default_selected:1},
    {tab_id:"rec", name:"推荐", pos:2, default_selected:0, opaque:{key:123}},
  ]);
  assert.deepEqual(top, [{name:"消息"}]);
  assert.equal(h.writes, 2);
  assert.equal(h.home([current[0]]).changed, false);
  assert.equal(h.home(current).tab[0].name, "热门");
  h.post("reset");
  assert.equal(h.home().changed, false);
});

test("排序只作用于已知标签，保留默认选择和服务端新增字段", () => {
  const h = harness();
  const unknown = {newType:"future"};
  const tabs = [current[0], unknown, current[1], current[2]];
  h.home(tabs);
  h.post("save", {selected: ["tab:rec", "tab:live"]});
  const result = h.home(tabs).tab;
  assert.equal(result[0].name, "推荐");
  assert.deepEqual(result[1], unknown);
  assert.equal(result[2].default_selected, 1);
  assert.equal(result[2].uri, current[0].uri);
  assert.ok(!h.raw.includes("PRIVATE"));
});

test("自定义标签只在保存后插入，恢复默认保留目录，删除最后一项时恢复原导航", () => {
  const h = harness();
  h.home();
  const custom = {name: "动画 <b>", uri: "bilibili://main/regionv2/detail/1"};
  const state = h.post("add", custom);
  const added = state.catalog.at(-1);
  assert.equal(added.custom, true);
  assert.equal(h.home().changed, false);
  h.post("add", custom, 409);
  h.post("save", {selected:[added.key, "tab:rec"]});
  assert.equal(h.home().tab[0].uri, custom.uri);
  assert.equal(h.home().tab[0].name, custom.name);
  assert.ok(h.post("reset").catalog.some(t => t.key === added.key));
  assert.equal(h.home().changed, false);
  h.post("save", {selected: [added.key]});
  assert.equal(h.home().tab.length, 1);
  assert.equal(h.post("delete", {key:added.key}).selected, null);
  assert.equal(h.home().changed, false);
});

test("拒绝不安全链接、空选、重复和删除客户端标签，存储失败不冒充成功", () => {
  const h = harness();
  h.home();
  const before = h.raw;
  for (const uri of ["javascript:alert(1)", "file:///x", "https://u:p@test.example",
    "https://test.example/?%74oken=PRIVATE", "https://test.example/?url=javascript%3Aalert(1)",
    "bilibili://pgc/home?title=%0D%0A", "data:text/plain,bad", "https://test.example/%XX"]) {
    h.post("add", {name:"错误", uri}, 400);
  }
  for (const selected of [[], ["unknown"], ["tab:live","tab:live"]]) h.post("save", {selected}, 400);
  h.post("delete", {key:"tab:rec"}, 400);
  h.readonly();
  h.post("save", {selected:["tab:rec"]}, 503);
  assert.equal(h.raw, before);
  assert.equal(h.writes, 1);
});

function regions() {
  const vi = n => n < 128 ? [n] : [128 | (n & 127), ...vi(n >>> 7)];
  const field = (id, data) => [...vi(id * 8 + 2), ...vi(data.length), ...data];
  const tab = (id, name, uri) => field(2, [
    ...field(2, Buffer.from(name)), ...field(3, Buffer.from(uri)), 32, ...vi(id),
  ]);
  const data = Buffer.from(field(1, [
    ...tab(13, "番剧", "bilibili://pgc/partition_page?page_id=13&access_key=PRIVATE"),
    ...tab(13, "重复", "bilibili://pgc/home"),
    ...tab(65549, "音乐", "bilibili://main/regionv2/detail/65549"),
    ...tab(15, "外部", "https://other.example/?token=PRIVATE"),
    ...tab(16, "破损", "bilibili://pgc/home?title=%XX"),
  ]));
  const header = Buffer.alloc(5);
  header.writeUInt32BE(data.length, 1);
  return Buffer.concat([header,data]).toString("base64");
}

test("仅手动刷新向两个固定公开接口发出无凭据请求，分区去重并保留已有选择", () => {
  const calls = [];
  const h = harness({
    post(url, args) {
      calls.push({url, args});
      return {status:200, headers:[], bodyBase64:regions()};
    },
    get(url, args) {
      calls.push({url, args});
      const tab = [{id:21, tab_id:"basic", name:"基础", uri:"bilibili://pegasus/promo?sign=PRIVATE"}];
      return {status:200, body:JSON.stringify({code:0, data:{tab}})};
    },
  });
  h.home();
  h.post("save", {selected:["tab:rec"]});
  h.post("read");
  assert.equal(calls.length, 0);
  const state = h.post("refresh");
  assert.deepEqual(state.selected, ["tab:rec"]);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, origin + "/bilibili.app.show.v1.Mixture/RegionList");
  assert.equal(calls[0].args.bodyBase64, "AAAAAAA=");
  assert.equal(calls[1].url, origin + "/x/resource/show/tab/v2?mobi_app=iphone&platform=ios&build=80000100");
  assert.doesNotMatch(JSON.stringify(calls), /PRIVATE|cookie|authorization/i);
  assert.doesNotMatch(h.raw, /PRIVATE|access_key|sign=/i);
  assert.equal(state.catalog.length, 6);
  h.post("save", {selected:["tab:13", "tab:basic", "tab:65549"]});
  assert.deepEqual(h.home().tab.map(t=>t.name), ["番剧","基础","音乐"]);
  assert.equal(h.home().tab[0].uri, "bilibili://pgc/partition_page?page_id=13");
});

test("首次刷新遇到离线或权限限制时仍可选择并保存内置分区，联网后可更新", () => {
  for (const failure of [{status:0, error:"permission_denied"}, {status:503}]) {
    let online = false;
    const h = harness({
      post:()=>online ? {status:200, headers:[], bodyBase64:regions()} : failure,
      get:()=>failure,
    });
    assert.equal(h.post("read").catalog.length, 0);
    assert.equal(h.writes, 0);
    const state = h.post("refresh");
    assert.match(h.message, /在线获取失败.*51 个内置标签/);
    assert.equal(state.catalog.length, 51);
    assert.equal(new Set(state.catalog.map(t=>t.key)).size, 51);
    assert.equal(state.selected, null);
    assert.deepEqual(state.current, []);
    assert.doesNotMatch(h.raw, /cookie|PRIVATE|access_key|sign=/i);
    const selected = ["tab:推荐tab", "tab:1005", "tab:13"];
    h.post("save", {selected});
    assert.deepEqual(h.post("read").selected, selected);
    const actual = {tab_id:"推荐tab", name:"推荐", pos:1, token:"PRIVATE"};
    const tab = h.home([actual]).tab;
    assert.deepEqual(tab.map(t=>t.name), ["推荐","动画","番剧"]);
    assert.equal(tab[0].token, actual.token);
    assert.equal(tab[1].uri, "bilibili://main/regionv2/detail/1005");
    assert.doesNotMatch(h.raw, /PRIVATE/);
    online = true;
    const next = h.post("refresh");
    assert.deepEqual(next.selected, selected);
    assert.equal(next.catalog.find(t=>t.key==="tab:13").uri,"bilibili://pgc/partition_page?page_id=13");
  }
});

test("请求受限时补充内置分区，保持现有标签和自定义选择", () => {
  const deny = () => ({status:0, error:"permission_denied"});
  const h = harness({post:deny,get:deny});
  h.home([{tab_id:"推荐tab",name:"我的推荐"}]);
  const custom = h.post("add",{name:"手动",uri:"bilibili://main/regionv2/detail/1"}).catalog[1];
  const saved = h.post("save", {selected:[custom.key,"tab:推荐tab"]});
  const next = h.post("refresh");
  assert.deepEqual(next.catalog.slice(0,2), saved.catalog);
  assert.equal(next.catalog.length, 52);
  assert.deepEqual(next.selected, saved.selected);
  assert.deepEqual(next.current, saved.current);
});

test("分区数据损坏、服务失败均不覆盖原设置", () => {
  for (const response of [{status:503}, {status:200, headers:[], bodyBase64:"AAAAAAgA"},
    {status:200, headers:[{name:"grpc-status", value:"13"}], bodyBase64:regions()}]) {
    const h = harness({post:()=>response, get:()=>({status:503})});
    h.home();
    const before = h.raw;
    h.post("refresh", {}, 502);
    assert.equal(h.raw, before);
  }
});

test("同一条首页标签规则读写旧数据，底栏显示实际生效的开关且不重复写入", () => {
  const rules = read("Bilibili.plugin.yaml").split("\nrewrites:\n")[1].split("\n  - name: ")
    .filter(rule => rule.includes("/fluxa/tabs"));
  assert.equal(rules.length, 1);
  assert.match(rules[0], /type: button/);
  assert.deepEqual(rules[0].match(/^    url:.*$/gm), ["    url: " + url]);
  assert.doesNotMatch(rules[0], /app\.bilibili\.com/);
  assert.match(rules[0], /bilibili_response\.js/);
  const previous = {catalog:[{key:"tab:rec", name:"推荐"}], current:["tab:rec"], selected:["tab:rec"]};
  let reads = 0;
  const storage = {
    read(key) {
      assert.equal(key.value, "bilibili.tabs.v1");
      reads++;
      return JSON.stringify(previous);
    },
    write() { throw Error("只读操作不应写入"); },
  };
  for (const publish of [true, false]) for (const shop of [true, false]) {
    const flags = {"隐藏发布入口":publish,"隐藏会员购入口":shop};
    const invoke = endpoint.runInNewContext({$fluxa:{storage, switch:{name:key => flags[key]}}});
    const start = reads;
    const page = invoke({url, method:"GET", headers:[]});
    assert.equal(page.response.status, 200);
    assert.equal(reads, start);
    const {response} = invoke({url, method:"POST", body:JSON.stringify({action:"read"}), headers:[
      {name:"Content-Type", value:"application/json"}, {name:"X-Fluxa-Page", value:"local"},
    ]});
    assert.deepEqual(JSON.parse(response.body), {message:"", state:previous, bottom:{publish,shop}});
    assert.equal(reads, start + 1);
  }
});

test("管理页的脚本和样式与 CSP 哈希一致，渲染文本不执行标签内容", () => {
  const {response} = endpoint.runInNewContext({$fluxa: {switch: {name() {}}}})({url, method:"GET", headers:[]});
  const policy = response.headers.find(h=>h.name==="Content-Security-Policy").value;
  for (const type of ["script","style"]) {
    const text = response.body.split("<"+type+">")[1].split("</"+type+">")[0];
    const hash = createHash("sha256").update(text).digest("base64");
    assert.ok(policy.includes(type+"-src 'sha256-"+hash+"'"));
    if (type==="script") new Script(text);
  }
  assert.doesNotMatch(response.body, /innerHTML|document\.write|localStorage|<script src/i);
  assert.match(response.body, /credentials:"omit"/);
  assert.match(response.body, /fetch\(location\.pathname,/);
  assert.doesNotMatch(response.body, /https?:\/\/app\.bilibili\.com/);
  for (const other of [origin + "/fluxa/tabs", "https://app.bilibili.com:443/fluxa/tabs", url + "/extra"]) {
    const result = endpoint.runInNewContext({$fluxa: {switch: {name() {}}}})({url:other, method:"GET", headers:[]});
    assert.equal(result.response, undefined);
  }
  assert.doesNotMatch(policy, /unsafe-inline/);
  assert.ok(response.body.includes('<meta http-equiv="Content-Security-Policy" content="' + policy.split(" frame-ancestors")[0] + '">'));
  assert.doesNotMatch(response.body, /\bconfirm\s*\(/);
});

test("协商推荐响应编码时只调整 grpc-accept-encoding", () => {
  const exec = enabled => request.runInNewContext({
    $fluxa:{switch:{name: () => enabled},input:{name: () => []}},
  });
  const headers = [
    {name:"Content-Type", value:"application/grpc+proto"},
    {name:"Grpc-Accept-Encoding",value:"gzip, identity"},
    {name:"grpc-encoding",value:"gzip"}, {name:"other",value:"keep"},
  ];
  const input = {url:origin+"/bilibili.app.view.v1.View/View", method:"POST", headers, bodyBase64:"AAAAAAA="};
  assert.deepEqual(JSON.parse(JSON.stringify(exec(true)(input))), {
    headers:[headers[0], {...headers[1],value:"identity"}, headers[2], headers[3]],
  });
  assert.deepEqual(Object.keys(exec(false)(input)), []);
  assert.deepEqual(Object.keys(exec(true)({...input, method:"GET"})), []);
  for (const path of ["bilibili.app.view.v1.View/ViewProgress", "bilibili.app.viewunite.v1.View/ViewProgress",
    "bilibili.community.service.dm.v1.DM/DmView"]) {
    const call = enabled => request.runInNewContext({
      $fluxa:{switch:{name: k => k==="移除三连与关注浮层" ? enabled : !enabled},input:{name:()=>[]}},
    })({...input,url:origin + "/" + path + "?foo=1"});
    assert.deepEqual(JSON.parse(JSON.stringify(call(true))), {
      headers:[headers[0], {...headers[1],value:"identity"}, headers[2], headers[3]],
    });
    assert.deepEqual(Object.keys(call(false)), []);
  }
});

test("开屏视频分段预加载随去广告开关生效，普通视频与查询参数不触发", () => {
  const base = "http://upos-sz-static.bilivideo.com";
  const asset = "/ssaxcode/89/jl/0123456789abcdefghijklmnopqrstuv-1-SPLASH.mp4";
  const headers = [{name: "Range", value: "bytes=0-1"}];
  for (const enabled of [false, true]) {
    const run = request.runInNewContext({
      $fluxa: {switch: {name: key => key === "去广告" ? enabled : !enabled}},
    });
    for (const port of ["", ":80"]) {
      const download = base + port + asset;
      const result = run({url: download + "?source=preload", method: "GET", headers});
      assert.deepEqual(JSON.parse(JSON.stringify(result)), enabled ? {
        response: {status: 204, headers: [{name: "Cache-Control", value: "no-store"}]},
      } : {});
      for (const url of [download.replace("-1-SPLASH", "") + "?hint=-1-SPLASH.mp4",
                         download.replace(".com", ".com.example.org")]) {
        assert.deepEqual(Object.keys(run({url, method: "GET", headers})), []);
      }
    }
  }
});
