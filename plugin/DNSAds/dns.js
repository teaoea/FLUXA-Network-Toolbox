/** @type {FluxaRequestHandler} */
(input) => {
  if (input.url !== "http://127.0.0.1/fluxa/dns") return {};
  /** @param {string} name */
  const header = name => input.headers.find(h => h.name.toLowerCase() === name)?.value ?? "";
  /** @param {number} status @param {unknown} data */
  const json = (status, data) => ({response: {
    status, headers: [{name: "Content-Type", value: "application/json; charset=utf-8"}],
    body: JSON.stringify(data),
  }});
  if (input.method === "GET") return {response: {
    status: 200,
    headers: [{name: "Content-Type", value: "text/html; charset=utf-8"}],
    body: `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="light dark"><title>DNS 去广告</title>
<style>
:root{--bg:#f3f5f7;--card:#fff;--ink:#172329;--hint:#596872;--line:#dae2e6;--teal:#006956;--soft:#dff5ec;--red:#b33437;--rose:#fff0ee}
@media(prefers-color-scheme:dark){:root{--bg:#101415;--card:#1c2325;--ink:#eaf2f3;--hint:#aabdc4;--line:#354448;--teal:#84e5cb;--soft:#14382f;--red:#ffaaa4;--rose:#45272a}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.45 -apple-system,system-ui,sans-serif}
main{max-width:620px;margin:auto;padding:24px 16px max(30px,env(safe-area-inset-bottom))}header,.row,form,.entry,.actions{display:flex;align-items:center;gap:10px}
header,.row,.entry{justify-content:space-between}h1,h2,p{margin:0}h1{font-size:28px;letter-spacing:-.5px}h2,summary{font-size:16px;font-weight:650}
header small{color:var(--teal);font-weight:600}section,details{background:var(--card);border-radius:18px;padding:18px;margin-top:15px}
p,li{font-size:14px;color:var(--hint);margin-top:7px}p,span,b,li{overflow-wrap:anywhere}ul{padding-left:17px;margin:0}b{font-weight:600}
#count{font-size:32px;line-height:1.15;font-variant-numeric:tabular-nums;letter-spacing:-1px}summary,button{cursor:pointer}
input,button{font:inherit;border:0;border-radius:11px;min-height:44px;color:var(--ink);background:var(--bg);padding:9px 13px}
input{min-width:0;flex:1;border:1px solid var(--line)}button{font-size:15px;font-weight:600;touch-action:manipulation;white-space:nowrap}
form{margin-top:13px}form button{background:#007663;color:white}button:disabled{opacity:.45}.actions{margin-top:14px;flex-wrap:wrap}.actions button{flex:1}
#allow{color:var(--teal);background:var(--soft)}#reject{color:var(--red);background:var(--rose)}#result{padding-top:14px}#answer{font-weight:600}
.entry{border-top:1px solid var(--line);margin-top:12px;padding-top:12px}.entry button{font-size:14px}.entry span{min-width:0}
#notice{color:var(--red)}[hidden],#notice:empty{display:none}small{font-size:13px;color:var(--hint)}
</style></head><body><main>
<header><h1>DNS 去广告</h1><small>● 本机管理</small></header>
<section><div class="row"><h2>已载入的拦截规则</h2><strong id="count">…</strong></div>
<p>输入域名查看当前插件的匹配结果。检查在本机完成，不会发起 DNS 查询。</p>
<form id="query"><input id="domain" type="text" inputmode="url" placeholder="例如 mobads.baidu.com" aria-label="域名" autocomplete="off" autocapitalize="none" spellcheck="false" required><button id="check">查询</button></form>
<p id="notice" role="alert"></p><div id="result" hidden><div id="answer" aria-live="polite"></div><p id="reason"></p>
<div class="actions"><button id="allow">放行</button><button id="reject">拦截</button><button id="reset">恢复默认</button></div></div></section>
<section><div class="row"><h2>自定义名单</h2><small id="custom"></small></div>
<p>只影响填入的完整域名，优先于本插件的订阅规则。更改保存到本机，对下一次解析生效。</p><div id="items"></div></section>
<details><summary>规则来源与范围</summary><ul>
<li>anti-AD 域名表和内置清单按完整域名拦截，anti-AD 放行表保留例外。</li>
<li>EasyList 和 EasyList China 按整域规则匹配主机和子域。保留可识别的放行例外，不处理路径、页面元素和条件拦截。</li>
<li>在 FLUXA 更新插件时同步列表。已有连接、应用缓存、自带加密 DNS 和其他插件可能影响实际结果。</li>
</ul></details></main>
<script>
const el=id=>document.getElementById(id), names=['内置清单','anti-AD','anti-AD 放行表','EasyList','EasyList China'];
let selected='',busy=false;
async function call(op,domain){
 const response=await fetch(location.pathname,{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json','X-Fluxa-Page':'local'},body:JSON.stringify({op,domain})});
 const reply=await response.json();
 if(!response.ok)throw Error(reply.error||'操作失败，请重新打开管理页。');
 return reply;
}
function draw(data){
 el('count').textContent=data.count.toLocaleString();
 const entries=[...data.allow.map(host=>[host,'放行']),...data.reject.map(host=>[host,'拦截'])];
 el('custom').textContent=entries.length+' 项';
 const list=el('items');list.replaceChildren();
 for(const [host,label] of entries){
  const row=document.createElement('div'),text=document.createElement('span'),btn=document.createElement('button');
  row.className='entry';text.textContent=label+' · '+host;btn.textContent='移除';btn.disabled=!data.editable;
  btn.addEventListener('click',()=>run('reset',host));row.append(text,btn);list.append(row);
 }
 if(!data.editable)el('notice').textContent='当前会话没有可写的插件存储，仅支持查询。';
 selected=data.domain;el('result').hidden=!selected;
 if(!selected)return;
 el('domain').value=selected;
 const [kind,source,rule]=data.match.split(' ');
 const denied=kind==='reject'||kind==='custom-reject',custom=kind.startsWith('custom-');
 el('answer').textContent=(denied?'拦截 · ':'放行 · ')+selected;
 el('answer').style.color=denied?'var(--red)':'var(--teal)';
 el('reason').textContent=custom?'命中自定义名单':kind==='none'?'未命中本插件的规则':(names[Number(source)]||'订阅规则')+' · '+rule;
 el('allow').disabled=!data.editable||kind==='custom-allow';
 el('reject').disabled=!data.editable||kind==='custom-reject';
 el('reset').hidden=!custom;
}
async function run(op,domain){
 if(busy)return;busy=true;el('check').disabled=true;el('domain').readOnly=true;el('notice').textContent='';
 try{const data=await call(op,domain);draw(data.changed?await call('check',domain):data)}
 catch(e){el('notice').textContent=e.message;el('result').hidden=true}
 finally{busy=false;el('check').disabled=false;el('domain').readOnly=false}
}
el('query').onsubmit=e=>{e.preventDefault();run('check',el('domain').value.trim().toLowerCase())};
el('domain').oninput=()=>{el('result').hidden=true;selected=''};
for(const op of ['allow','reject','reset'])el(op).onclick=()=>run(op,selected);
run('list','');
</script></body></html>`
  }};
  if (input.method !== "POST" || header("x-fluxa-page") !== "local") return json(403, {error: "仅支持本机操作。"});
  const key = /** @type {const} */ ({type: "string", value: "dns.overrides.v1"});
  const store = $fluxa.storage;
  const editable = header("x-fluxa-dns-editable") === "true" && typeof store?.write === "function";
  try {
    /** @param {unknown} value @returns {value is Record<string, unknown>} */
    const object = value => !!value && typeof value === "object" && !Array.isArray(value);
    const request = JSON.parse(input.body || "{}");
    if (!object(request) || typeof request.op !== "string") return json(400, {error: "缺少操作。"});
    const op = request.op;
    const raw = typeof request?.domain === "string" ? request.domain : "";
    const domain = raw.toLowerCase().replace(/\.$/, "");
    const match = header("x-fluxa-dns-match");
    // 域名由当前版本 Core 规范化、判定。未提供有效结果时不接受写入。
    if (op !== "list" && (!domain || !match || match === "invalid")) {
      return json(400, {error: "请填写完整域名，不含协议、端口或路径。"});
    }
    const saved = JSON.parse(store?.read(key) ?? '{"allow":[],"reject":[]}');
    /** @param {unknown} v @returns {v is string[]} */
    const valid = v => Array.isArray(v) && v.every(item => typeof item === "string");
    if (!object(saved) || !valid(saved.allow) || !valid(saved.reject)) return json(409, {error: "无法读取已保存的名单。"});
    if (op === "list" || op === "check") {
      return json(200, {editable, count: Number(header("x-fluxa-dns-count")), domain: op === "list" ? "" : domain,
        match, allow: saved.allow, reject: saved.reject});
    }
    if (!["allow", "reject", "reset"].includes(op)) return json(400, {error: "不支持的操作。"});
    if (!editable) return json(403, {error: "插件存储不可写。"});
    const allow = new Set(saved.allow), reject = new Set(saved.reject);
    allow.delete(domain); reject.delete(domain);
    if (op === "allow") allow.add(domain);
    if (op === "reject") reject.add(domain);
    const next = JSON.stringify({allow: [...allow].sort(), reject: [...reject].sort()});
    if (!store?.write?.(next, key)) return json(503, {error: "未能保存，请重新打开管理页。"});
    return json(200, {changed: true});
  } catch {
    return json(400, {error: "操作失败，无法读取或写入名单。"});
  }
}
