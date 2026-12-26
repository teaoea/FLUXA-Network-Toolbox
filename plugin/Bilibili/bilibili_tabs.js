/** @type {FluxaRequestHandler} */
() => ({
  response: {
    status: 200,
    headers: [
      {name: "Content-Type", value: "text/html; charset=utf-8"},
      {name: "Cache-Control", value: "no-store"},
      {name: "X-Content-Type-Options", value: "nosniff"},
      {name: "Referrer-Policy", value: "same-origin"},
      {name: "Content-Security-Policy", value: "default-src 'none'; style-src 'sha256-oVfcpMzgnEWKifB5MkE681YSFbSMaGS51QvtXKcAXME='; script-src 'sha256-rWbtJtytEELEpZvXwOEXAgeCJfexUi0qxXQ+d+FEDFw='; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"},
    ],
    body: `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>首页标签 · 哔哩哔哩</title>
<style>
:root{color-scheme:light dark;--bg:#f5f6fa;--card:#fff;--ink:#191a24;--sub:#656978;--line:#e6e7ef;--pink:#c62463;--tint:#fff0f6;--btn:#d82c6c}
@media(prefers-color-scheme:dark){:root{--bg:#111116;--card:#1e1f26;--ink:#faf9fc;--sub:#b8bac8;--line:#34353d;--pink:#ff8aba;--tint:#412035;--btn:#cb245e}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif}
main{max-width:680px;padding:24px 16px 0;margin:auto}
header,.line,.row,.actions{display:flex;align-items:center;justify-content:space-between;gap:8px}
h1{font-size:26px;letter-spacing:.02em;margin:4px 0}h2,summary{font-size:16px;font-weight:650;margin:0}
p,small{font-size:13px;color:var(--sub)}p{margin:5px 0 12px}
button,input,summary{font:inherit}button,summary,label{cursor:pointer;touch-action:manipulation}
button{border:none;border-radius:10px;color:var(--pink);font-size:14px;font-weight:600;background:transparent;padding:10px;min-height:42px}
button:disabled{opacity:.34;cursor:default}button:not(:disabled):active{opacity:.55}button.soft{background:var(--tint)}
section,details{background:var(--card);border:1px solid var(--line);border-radius:17px;margin:14px 0;padding:16px}
details{padding:0 16px}summary{padding:14px 0;font-weight:600}
#preview{position:sticky;top:8px;z-index:1;padding-bottom:0;box-shadow:0 3px 12px #00000006}
nav{display:flex;gap:24px;overflow-x:auto;scrollbar-width:thin;white-space:nowrap;margin-top:8px;min-height:48px}
nav span{position:relative;padding:8px 0 13px;font-weight:600}nav span:first-child{color:var(--pink)}
nav span:first-child:after{position:absolute;content:"";height:3px;width:24px;background:currentColor;bottom:3px;left:calc(50% - 12px);border-radius:4px}
nav small{padding:10px 0}.row{gap:3px;border-top:1px solid var(--line);min-height:54px}
.row label{display:flex;align-items:center;gap:10px;flex:1;min-width:0;padding:12px 0;overflow-wrap:anywhere}
.row input{position:absolute;opacity:0;width:22px;height:22px;margin:0}
.badge{width:24px;height:24px;flex:none;border:1px solid var(--line);border-radius:50%;text-align:center;font-size:13px;line-height:22px;font-variant-numeric:tabular-nums}
input:checked+.badge{background:var(--btn);color:white;border-color:transparent}
input:focus-visible+.badge{outline:2px solid var(--pink);outline-offset:3px}.row button{min-width:36px;padding:5px 8px}
.move{color:var(--ink);font-size:19px}.row small{display:block;font-size:11px}
form input{width:100%;border:1px solid var(--line);border-radius:10px;color:var(--ink);padding:12px;margin:3px 0 10px;background:var(--bg)}
form button{width:100%;margin-bottom:16px}form label{font-size:14px}
footer{position:sticky;bottom:0;background:var(--bg);padding:4px 0 max(12px,env(safe-area-inset-bottom));z-index:2}
#notice{font-size:13px;margin:6px 0;color:var(--sub);overflow-wrap:anywhere}#notice.error{color:var(--pink)}
.actions button{min-height:47px;border-radius:13px}.primary{background:var(--btn);color:white;flex:1;font-size:16px}
</style>
</head>
<body>
<main>
<header><h1>首页标签</h1><button id="refresh" class="soft">获取全部标签</button></header>
<section id="preview"><div class="line"><h2>首页预览</h2><small id="count" aria-live="polite"></small></div><nav aria-label="首页标签预览" id="strip"></nav></section>
<details id="manual"><summary>手动添加标签</summary>
<form id="add"><label>标签名称<input required maxlength="64" autocomplete="off" id="name" placeholder="例如 动画"></label>
<label>跳转链接<input required maxlength="2048" id="uri" type="url" placeholder="bilibili://main/regionv2/detail/1" autocomplete="off" autocapitalize="none" spellcheck="false"></label>
<p>支持 bilibili、HTTPS 和 HTTP 公开链接。请勿填写含登录信息的地址。</p>
<button class="soft" type="submit">添加并选中</button></form>
</details>
<section><div class="line"><h2>选择与排序</h2><button id="all">全选</button></div>
<p>勾选顺序就是显示顺序。用 ↑ ↓ 调整位置，取消后再勾选可移到末尾。</p>
<div id="list"></div></section>
<footer><div id="notice" role="status" aria-live="polite"></div><div class="actions"><button id="reset">恢复默认</button><button class="primary" id="save">保存顺序</button></div></footer>
</main>
<script>
"use strict";
const el = id => document.getElementById(id);
const make = (tag, text, css) => {
  const node = document.createElement(tag);
  node.textContent = text;
  if (css) node.className = css;
  return node;
};
let catalog = [], selection = [], saved = [], busy = false, ready = false;
const same = () => selection.length === saved.length && selection.every((key, i) => key === saved[i]);
function notify(text, error = false) {
  el("notice").textContent = text;
  el("notice").className = error ? "error" : "";
}
function update() {
  const names = new Map(catalog.map(t => [t.key, t.name]));
  const order = new Map(selection.map((key, i) => [key, i]));
  el("count").textContent = "已选 " + selection.length + " / " + catalog.length;
  el("strip").replaceChildren(...selection.map(k => make("span", names.get(k))));
  if (!selection.length) el("strip").append(make("small", "选择标签后可在这里预览"));
  for (const row of el("list").querySelectorAll(".row")) {
    const i = order.get(row.dataset.key);
    row.querySelector("input").checked = i !== undefined;
    row.querySelector(".badge").textContent = i === undefined ? "" : i + 1;
    row.querySelector(".up").disabled = busy || i === undefined || i === 0;
    row.querySelector(".down").disabled = busy || i === undefined || i === selection.length - 1;
  }
  el("save").disabled = busy || !selection.length;
  el("all").textContent = selection.length && selection.length === catalog.length ? "取消全选" : "全选";
  el("all").disabled = busy || !catalog.length;
  el("reset").disabled = busy || !ready;
}
function changed() {
  update();
  notify(!selection.length ? "请至少选择一个标签。" : same() ? "" : "有未保存的调整。");
}
function render() {
  const list = el("list");
  list.replaceChildren();
  if (!catalog.length) list.append(make("p", "打开哔哩哔哩刷新首页后重新载入此页，或点击获取全部标签。"));
  for (const t of catalog) {
    const row = make("div", "", "row");
    row.dataset.key = t.key;
    const label = make("label", "");
    const box = make("input", "");
    box.type = "checkbox";
    box.setAttribute("aria-label", t.name);
    const title = make("span", t.name);
    if (t.custom) title.append(make("small", "手动添加"));
    label.append(box, make("span", "", "badge"), title);
    box.onchange = () => {
      selection = selection.filter(k => k !== t.key);
      if (box.checked) selection.push(t.key);
      changed();
    };
    row.append(label);
    if (t.custom) {
      const del = make("button", "删除");
      del.onclick = () => { if (confirm("删除自定义标签「" + t.name + "」？")) send("delete", {key:t.key}); };
      row.append(del);
    }
    for (const dir of [-1, 1]) {
      const b = make("button", dir < 0 ? "↑" : "↓", "move " + (dir < 0 ? "up" : "down"));
      b.setAttribute("aria-label", (dir < 0 ? "前移" : "后移") + t.name);
      b.onclick = () => {
        const i = selection.indexOf(t.key);
        if (i < 0 || i + dir < 0 || i + dir >= selection.length) return;
        selection.splice(i, 1);
        selection.splice(i + dir, 0, t.key);
        changed();
        el("strip").children[i + dir].scrollIntoView({block:"nearest", inline:"nearest"});
      };
      row.append(b);
    }
    list.append(row);
  }
}
async function send(action, args = {}) {
  if (busy) return;
  busy = true;
  document.querySelectorAll("button,input").forEach(node => node.disabled = true);
  notify(action === "refresh" ? "正在获取公开分区和首页标签…" : "正在读取本地设置…");
  try {
    const r = await fetch("/fluxa/tabs", {
      method:"POST", cache:"no-store", credentials:"omit", redirect:"error", referrerPolicy:"same-origin",
      headers:{"Content-Type":"application/json", "X-Fluxa-Tabs":"1"},
      body:JSON.stringify({action, ...args})
    });
    const {message, state} = await r.json();
    if (!r.ok || !state) { notify(message || "操作失败。", true); return; }
    ready = true;
    const prevKeys = new Set(catalog.map(t => t.key));
    catalog = state.catalog;
    saved = state.selected || state.current;
    if (action === "refresh" || action === "add" || action === "delete") {
      const valid = new Set(catalog.map(t => t.key));
      selection = selection.filter(k => valid.has(k));
      if (action === "add") {
        const tab = catalog.find(t => t.custom && !prevKeys.has(t.key) && t.name === args.name.trim() && t.uri === args.uri.trim());
        if (tab) selection.push(tab.key);
        el("add").reset();
        el("manual").open = false;
      }
      if (action === "delete" && !selection.length) selection = saved.slice();
    } else selection = saved.slice();
    render();
    notify(message + (!same() && action !== "add" ? " 请保存调整。" : ""));
  } catch {
    notify("无法连接本地插件，请确认已启用 FLUXA、插件和 HTTPS 解密。", true);
  } finally {
    busy = false;
    document.querySelectorAll("button,input").forEach(node => node.disabled = false);
    update();
  }
}
el("all").onclick = () => {
  selection = selection.length === catalog.length ? [] : Array.from(new Set([...selection, ...catalog.map(t => t.key)]));
  changed();
};
el("refresh").onclick = () => send("refresh");
el("save").onclick = () => send("save", {selected:selection});
el("reset").onclick = () => send("reset");
el("add").onsubmit = e => { e.preventDefault(); send("add", {name:el("name").value, uri:el("uri").value}); };
send("read");
</script>
</body></html>`,
  },
})
