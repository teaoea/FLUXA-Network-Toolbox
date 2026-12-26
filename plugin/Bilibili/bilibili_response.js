/**
 * 首页与视频共用一套屏蔽规则。只有导航响应和本地标签接口会访问插件存储。
 * @overload
 * @param {FluxaRequestInput} input
 * @returns {FluxaRequestOutput}
 */
/**
 * @overload
 * @param {FluxaResponseInput} input
 * @returns {FluxaResponseOutput}
 */
/**
 * @param {FluxaResponseInput | FluxaRequestInput} input
 * @returns {FluxaResponseOutput | FluxaRequestOutput}
 */
(input) => {
  const req = "request" in input ? input.request : input;
  const path = req.url.replace(/^https:\/\/[^/]+/, "").split(/[?#]/, 1)[0];
  /** @param {string} name */
  const header = name => input.headers.find(h => h.name.toLowerCase() === name)?.value.trim() || "";
  /** @param {string} name */
  const on = (name, fallback = false) => $fluxa.switch.name(name) ?? fallback;
  const ads = on("去广告", true);
  const live = on("屏蔽直播内容");
  const game = on("隐藏游戏推广");
  const shop = on("隐藏会员购入口");
  /** @param {unknown} x @returns {x is Record<string, any>} */
  const object = x => x !== null && typeof x === "object" && !Array.isArray(x) && !JSON.isRawJSON(x);
  const storeKey = /** @type {const} */ ({type: "string", value: "bilibili.tabs.v1"});
  if (!("request" in input)) return manage(input);
  /** @param {unknown} x */
  const uid = x => {
    const id = JSON.isRawJSON(x) ? x.rawJSON : typeof x === "number" || typeof x === "string" ? String(x) : "";
    return /^\d+$/.test(id) ? id.replace(/^0+(?=\d)/, "") : "";
  };
  /** @param {string} name */
  const terms = (name, split = /[,，\n]/) => ($fluxa.input.name(name) || [])
    .flatMap(v => v.split(split)).map(v => v.trim().toLowerCase()).filter(Boolean);
  const recommendations = path.includes("/feed/") || path.startsWith("/x/v2/view") ||
    (path.startsWith("/bilibili.app.view") && !path.endsWith("/ViewProgress"));
  const uids = new Set(recommendations ? terms("屏蔽 UP 主 UID", /[\s,，;；]+/).map(uid).filter(Boolean) : []);
  const legacy = recommendations ? terms("屏蔽关键词") : [];
  const titles = recommendations ? terms("标题关键词屏蔽").concat(legacy) : [];
  /** @param {unknown} text @param {string[]} list */
  function matches(text, list) {
    if (typeof text !== "string" || !list.length) return false;
    const lower = text.toLowerCase();
    return list.some(word => lower.includes(word));
  }
  /** @param {unknown} goto @param {unknown} uri */
  const isLive = (goto, uri) => live && (goto === "live" || goto === "live_rcmd" ||
    typeof uri === "string" && /^(?:bilibili:\/\/live|https?:\/\/live\.bilibili\.com(?::443)?)(?:[/?#]|$)/i.test(uri));
  const adRoutes = new Set(["cm", "ad", "ad_web", "ad_web_s", "ad_av", "ad_player",
    "ad_inline_3d", "ad_inline_eggs", "ad_inline_av", "ad_web_gif"]);
  const media = header("content-type").toLowerCase().split(";")[0].trim();
  if (input.status !== 200) return {};
  if (recommendations && !ads && !live && !game && !shop && !titles.length && !uids.size) return {};
  if (path.startsWith("/bilibili.") || path === "/x/v2/dm/web/view") return binary(input);
  if (req.method !== "GET" || !input.body || (media && !media.includes("json"))) return {};
  const discovery = on("隐藏搜索热搜与推荐");
  const defaults = on("清空搜索框默认词", true);
  if (path.includes("/search/") && !(path.includes("/search/default") ? defaults : discovery)) return {};
  if (!ads && (path.includes("/splash/") || path.includes("/reply/") || path.includes("/account/"))) return {};

  const raw = input.body;
  let doc;
  try {
    // 超长 UID 与其他整数字段保持原始数字字面量。缺少精确解析能力时放行该响应。
    doc = /\d{16}|\d[eE][+-]?\d{3}/.test(raw) ? JSON.parse(raw, (_, value, ctx) => {
      if (typeof value !== "number" || Number.isSafeInteger(value)) return value;
      if (!ctx?.source) throw new Error("source");
      return JSON.rawJSON(ctx.source);
    }) : JSON.parse(raw);
  } catch { return {}; }
  if (!object(doc) || doc.code !== 0) return {};
  const data = doc.data;
  let changed = false;
  /** @param {Record<string,any>} obj @param {string[]} fields */
  function remove(obj, fields) {
    for (const key of fields) if (Object.hasOwn(obj, key)) {
      delete obj[key];
      changed = true;
    }
  }
  /** @param {Record<string,any>} obj @param {string} key @param {(item: any) => boolean} keep */
  function filter(obj, key, keep) {
    const items = obj[key];
    if (!Array.isArray(items)) return false;
    const next = items.filter(keep);
    if (next.length === items.length) return false;
    obj[key] = next;
    changed = true;
    return true;
  }
  /** @param {Record<string,any>} obj @param {string[]} fields */
  function empty(obj, fields) {
    for (const key of fields) if (Array.isArray(obj[key]) && obj[key].length) {
      obj[key] = [];
      changed = true;
    }
  }
  /** @param {unknown} item */
  function keepCard(item) {
    if (!object(item)) return true;
    if (ads && ([true, 1, "1"].includes(item.is_ad) ||
      [item.ad_info, item.cm].some(v => object(v) && Object.keys(v).length) ||
      adRoutes.has(item.goto) || (["cm_v2", "cm_double_v9"].includes(item.card_type) && adRoutes.has(item.card_goto)))) return false;
    if (isLive(item.card_goto, item.uri) || isLive(item.goto, null) || (game && item.card_goto === "game")) return false;
    if (shop && (item.card_goto === "mall" || item.rcmd_reason_style?.text === "会员购" ||
      item.desc_button?.text === "会员购" || typeof item.uri === "string" &&
      /^(?:bilibili:\/\/mall|https?:\/\/mall\.bilibili\.com(?::443)?)(?:[/?#]|$)/i.test(item.uri))) return false;
    if (matches(item.title, titles) || matches(item.args?.up_name ?? item.owner?.name ?? item.author?.name, legacy) ||
        (uids.size && uids.has(uid(item.args?.up_id ?? item.owner?.mid ?? item.author?.mid)))) return false;
    if (ads && item.card_type === "banner_v8" && item.card_goto === "banner" && Array.isArray(item.banner_item)) {
      filter(item, "banner_item", b => b?.type !== "ad");
      return item.banner_item.length > 0;
    }
    return true;
  }

  /** @param {Record<string,any>} node */
  function cleanMine(node) {
    // 只遍历布局容器。账号的 vip、到期时间和普通服务项不属于推广。
    remove(node, ["vip_section", "vip_section_v2", "modular_vip_section"]);
    for (const key of ["sections_v2", "sections", "modules", "items"]) {
      filter(node, key, entry => {
        if (!object(entry)) return true;
        const button = entry.button;
        const link = button?.uri || button?.url || entry.uri || entry.url;
        if (["我的大会员", "续订会员", "开通会员", "续费大会员", "开通大会员"].includes(entry.title) &&
            (button?.title === "会员中心" || button?.text === "会员中心" || typeof link === "string" &&
            /^(?:bilibili:\/\/vip|https?:\/\/account\.bilibili\.com\/big)(?:[/?#]|$)/i.test(link))) return false;
        cleanMine(entry);
        return true;
      });
    }
  }
  if (path.endsWith("/search/square")) {
    const hot = ["trending", "recommend", "hot_search"];
    /** @param {any} item */
    const keep = item => !hot.includes(item?.type);
    if (Array.isArray(data)) filter(doc, "data", keep);
    else if (object(data)) {
      empty(data, [...hot, "top_list"]);
      if (Array.isArray(data.list) && data.list.some((x) => typeof x?.type === "string")) filter(data, "list", keep);
      else empty(data, ["list"]);
    } else return {};
    remove(doc, ["search_discover_meta"]);
  } else if (path.includes("/search/default")) {
    if (Array.isArray(data)) empty(doc, ["data"]);
    else if (object(data)) {
      empty(data, ["list", "items", "default_words", "defaultwords", "words"]);
      for (const key of ["show", "show_name", "name", "word", "keyword", "param", "goto", "value", "uri"]) {
        if (typeof data[key] === "string" && data[key]) {
          data[key] = "";
          changed = true;
        }
      }
    }
  } else if (!object(data)) return {};
  else if (path.endsWith("/search/trending/ranking")) empty(data, ["list", "top_list"]);
  else if (path.includes("/splash/")) {
    empty(data, ["list", "show", "event_list"]);
    if (!path.endsWith("/brand/list")) {
      empty(data, ["keep_ids"]);
      if (typeof data.max_time === "number" && data.max_time !== 0) {
        data.max_time = 0;
        changed = true;
      }
    }
  } else if (path.includes("/feed/")) filter(data, "items", keepCard);
  else if (path.startsWith("/x/v2/view")) {
    if (ads) remove(data, ["cms", "cm_config", "cm_ipad", "ad_info"]);
    filter(data, "relates", keepCard);
  } else if (path.includes("/reply/")) {
    if (object(data.top)) remove(data.top, ["ad"]);
    remove(data, ["cm", "cm_info"]);
  } else if (path.includes("/account/mine")) cleanMine(data);
  else if (path.startsWith("/x/resource/show/tab")) {
    if (Array.isArray(data.tab)) {
      const sorted = navigation(data.tab);
      if (sorted !== data.tab) {
        data.tab = sorted;
        changed = true;
      }
    }
    const hidePublish = on("隐藏发布入口");
    for (const key of ["top", "bottom"]) {
      if (filter(data, key, item => !(game && item?.name === "游戏中心" ||
        shop && (item?.name === "会员购" || item?.tab_id === "会员购Bottom") ||
        hidePublish && item?.name === "发布"))) positions(data[key]);
    }
  }
  return changed ? { body: JSON.stringify(doc) } : {};

  // 字段仅在已知路径读取。保留原始字节区间，推荐卡的 UID 不经过浮点数。
  /** @param {Uint8Array} bytes */
  function* fields(bytes) {
    let pos = 0;
    const integer = () => {
      let n = 0;
      for (let shift = 0; shift < 70; shift += 7) {
        if (pos >= bytes.length) break;
        const b = bytes[pos++];
        if (shift === 63 && b > 1) break;
        n += (b & 127) * 2 ** shift;
        if (b < 128) return n;
      }
      throw new Error("varint");
    };
    while (pos < bytes.length) {
      const start = pos;
      const tag = integer();
      const wire = tag & 7;
      if (tag < 8 || tag > 0xffffffff || ![0, 1, 2, 5].includes(wire)) throw new Error("tag");
      const length = wire === 2 ? integer() : wire === 1 ? 8 : wire === 5 ? 4 : 0;
      const at = pos;
      const num = wire === 0 ? integer() : undefined;
      pos += length;
      if (pos > bytes.length) throw new Error("length");
      yield { id: tag >>> 3, start, at, end: pos, wire, num, value: bytes.subarray(at, pos) };
    }
  }
  /** @typedef {ReturnType<typeof fields> extends Generator<infer T, any, any> ? T : never} Field */
  /** @param {Field[]} list @param {number} id */
  function bytesOf(list, id) { return list.find(f => f.id === id && f.wire === 2)?.value; }
  /** @param {Uint8Array | undefined} bytes */
  function decode(bytes) {
    if (!bytes) return "";
    let escaped = "";
    for (const b of bytes) escaped += "%" + b.toString(16).padStart(2, "0");
    try { return decodeURIComponent(escaped); } catch { return ""; }
  }
  /** @param {string} text */
  function encode(text) {
    const bytes = encodeURIComponent(text).replace(/%([0-9A-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    return Uint8Array.from(bytes, ch => ch.charCodeAt(0));
  }
  /** @param {Uint8Array} bytes */
  function unpack(bytes) {
    return bytes.length >= 5 && bytes[0] === 0 &&
      new DataView(bytes.buffer, bytes.byteOffset).getUint32(1) === bytes.length - 5 ? bytes.subarray(5) : null;
  }

  /** @param {Uint8Array} card @param {boolean} united */
  function blocked(card, united) {
    const list = Array.from(fields(card));
    if (united) {
      const type = list.find(f => f.id === 1 && f.wire === 0)?.num;
      if (ads && (type === 5 || type === 14 || list.some(f => (f.id === 6 || f.id === 11) && f.wire === 2 && f.value.length))) return true;
      if (live && (type === 6 || bytesOf(list, 7)?.length)) return true;
      if (!type || type > 10) return false;
    } else {
      const go = decode(bytesOf(list, 7));
      if (ads && (bytesOf(list, 28)?.length || adRoutes.has(go) || adRoutes.has(decode(bytesOf(list, 11))))) return true;
      if (live && isLive(go, decode(bytesOf(list, 9)))) return true;
    }
    if (!titles.length && !uids.size) return false;
    const basic = united ? bytesOf(list, 12) : card;
    if (!basic) return false;
    const info = united ? Array.from(fields(basic)) : list;
    if (titles.length && matches(decode(bytesOf(info, united ? 1 : 3)), titles)) return true;
    const author = bytesOf(info, united ? 11 : 4);
    if (author && uids.size) {
      for (const f of fields(author)) if (f.id === (united ? 12 : 1) && f.wire === 0) {
        let mid = 0n;
        for (let i = f.value.length - 1; i >= 0; i--) mid = (mid << 7n) | BigInt(f.value[i] & 127);
        return uids.has(String(mid));
      }
    }
    return false;
  }
  // 只删除卡片，所有父节点长度只会缩小。原地前移保留字节，不按层复制整帧。
  /** @param {Uint8Array} bytes @param {number[]} route @param {boolean} united @param {number[]} top */
  function compact(bytes, route, united, top, depth = 0) {
    let written = 0;
    for (const f of fields(bytes)) {
      if (!depth && ads && top.includes(f.id)) continue;
      let from = f.start, end = f.end;
      if (f.id === route[depth] && f.wire === 2) {
        if (depth + 1 === route.length) {
          if (blocked(f.value, united)) continue;
        } else {
          const size = compact(f.value, route, united, top, depth + 1);
          if (size < f.value.length) {
            let tag = f.id * 8 + 2;
            while (tag > 127) { bytes[written++] = tag | 128; tag >>>= 7; }
            bytes[written++] = tag;
            let n = size;
            while (n > 127) { bytes[written++] = n | 128; n >>>= 7; }
            bytes[written++] = n;
            from = f.at;
            end = from + size;
          }
        }
      }
      if (written !== from) bytes.copyWithin(written, from, end);
      written += end - from;
    }
    return written;
  }
  /** @param {FluxaResponseInput} response @returns {FluxaResponseOutput} */
  function binary(response) {
    const web = path === "/x/v2/dm/web/view";
    if (web ? req.method !== "GET" || !["application/protobuf", "application/x-protobuf", "application/octet-stream", ""].includes(media)
      : req.method !== "POST" || !["application/grpc", "application/grpc+proto"].includes(media) || header("grpc-status")) return {};
    const raw = response.bodyBase64 ?? (web && response.body ? encode(response.body).toBase64() : "");
    if (!raw) return {};
    const united = path.startsWith("/bilibili.app.viewunite.");
    const encoding = header("grpc-encoding");
    /** @param {Omit<FluxaProtobufEditOptions, "format"|"encoding">} edits @returns {FluxaResponseOutput} */
    function patch(edits) {
      try {
        const bodyBase64 = $fluxa.protobuf.editBase64(raw, {
          format: web ? "message" : "grpc", ...(!web && encoding ? { encoding } : {}), ...edits,
        });
        return raw === bodyBase64 ? {} : { bodyBase64 };
      } catch { return {}; }
    }
    if (path.endsWith("/DefaultWords")) {
      return on("清空搜索框默认词", true) ? patch({ "set-fields": [
        ...[2, 3, 4, 7, 8, 9].map(n => ({ path: [n], value: { text: n === 3 ? " " : "" } })),
        { path: [5], value: { varint: 1 } },
      ] }) : {};
    }
    if (web || path.endsWith("/DmView") || path.endsWith("/ViewProgress")) {
      if (!on("移除三连与关注浮层", true)) return {};
      if (united) return patch({ "remove-paths": [[1, 3]] });
      const progress = path.endsWith("/ViewProgress");
      return patch({
        ...(progress ? { "remove-paths": [[1, 1], [1, 5]] } : {}),
        "filter-messages": [{ path: progress ? [1, 2] : [web ? 9 : 22], field: 4,
          equals: { text: "#ATTENTION#" }, mode: "remove-matching" }],
      });
    }
    if (!ads && !live && !titles.length && !uids.size) return {};
    const view = path.endsWith("/View");
    const route = !view ? [1] : united ? [5, 1, 2, 2, 22, 1] : [10];
    const top = !view ? [] : united ? [7] : [30, 31, 41, 48];
    /** @param {string} source @returns {FluxaResponseOutput} */
    function filterFrame(source) {
      const fallback = source === raw ? {} : {bodyBase64: source};
      try {
        const frame = Uint8Array.fromBase64(source);
        const payload = unpack(frame);
        if (!payload) return fallback;
        const size = compact(payload, route, united, top);
        if (size === payload.length) return fallback;
        new DataView(frame.buffer, frame.byteOffset).setUint32(1, size);
        return { bodyBase64: frame.subarray(0, size + 5).toBase64() };
      } catch {
        // 嵌套结构变化时保留原卡片，只尝试去掉已知顶层广告。
        return source === raw && ads && top.length ? patch({ "remove-fields": top }) : fallback;
      }
    }
    // gRPC 帧首字节为 1 时 Base64 以 AQ 开头（插件消息上限内长度最高字节为零）。
    if (!raw.startsWith("AQ")) return filterFrame(raw);
    // 服务端仍选择 gzip 时，交由 Core 解压并按确切的标量字段处理。
    /** @type {NonNullable<FluxaProtobufEditOptions["filter-messages"]>[number][]} */
    const rules = [];
    if (united) {
      for (const n of [...(ads ? [5, 14] : []), ...(live ? [6] : [])])
        rules.push({ path: route, field: 1, equals: {varint: n}, mode: "remove-matching" });
    } else {
      for (const text of [...(ads ? adRoutes : []), ...(live ? ["live", "live_rcmd"] : [])])
        for (const field of [7, 11]) rules.push({ path: route, field, equals: {text}, mode: "remove-matching" });
    }
    if (!rules.length) return {};
    let patched = patch({ ...(ads && top.length ? { "remove-fields": top } : {}), "filter-messages": rules });
    if (!patched.bodyBase64 && ads && top.length) patched = patch({ "remove-fields": top });
    // Core 将有改动的帧以明文返回，此时可以继续检查嵌套标题与作者。
    return patched.bodyBase64 ? filterFrame(patched.bodyBase64) : {};
  }

  /** @typedef {{key:string, name:string, uri?:string, id?:number, custom?:boolean}} Tab */
  /** @typedef {{catalog:Tab[], current:string[], selected:string[] | null}} Settings */

  /** @param {unknown} item @returns {Tab | null} */
  function tabInfo(item) {
    if (!object(item) || typeof item.name !== "string" || !item.name.trim() || item.name.length > 64) return null;
    const tab = item.tab_id;
    if (typeof tab === "string" && /^[\w\u4e00-\u9fff:/.-]{1,96}$/.test(tab))
      return {key: "tab:" + tab, name: item.name};
    if (Number.isSafeInteger(item.id) && item.id >= 0) return {key: "id:" + item.id, name: item.name};
    return null;
  }
  /** @param {unknown} value */
  function customURL(value) {
    if (typeof value !== "string") return "";
    const uri = value.trim();
    if (uri.length > 2048 || !/^(?:https?:\/\/[\w.-]+(?::[0-9]+)?|bilibili:\/\/[\w.-]+)(?:[/?#][^\s\\]*)?$/i.test(uri)) return "";
    try {
      const decoded = decodeURIComponent(uri);
      if (/[\x00-\x1f\x7f\\]|(?:javascript|data|file):|[?&#](?:access_key|access_token|token|authorization|cookie|sign|password|passwd|secret|api_key|sessdata)=/i.test(decoded)) return "";
      return uri;
    } catch { return ""; }
  }
  /** @param {unknown} value */
  function publicURL(value) {
    if (typeof value !== "string" || value.length > 1024 || value.includes("#") || value.indexOf("?") !== value.lastIndexOf("?")) return "";
    const [base, query = ""] = value.split("?");
    if (!/^bilibili:\/\/(?:main\/regionv2\/detail\/\d+|pgc\/(?:partition_page|page\/operation_list|cinema|home|cinema-tab)|pegasus\/(?:promo|hottopic)|live\/home|rank\/|game_center|comic\/home|article\/category\/)$/.test(base) &&
        !/^https:\/\/(?:www\.bilibili\.com\/(?:blackroom|h5\/match\/data\/home|blackboard\/era\/[\w-]+\.html)|music\.bilibili\.com\/h5\/music-center|mall\.bilibili\.com\/neul-next\/index\.html|m\.bilibili\.com\/cheese\/home)$/.test(base)) return "";
    const allowed = ["page_name", "page_id", "title", "select_id", "from", "page", "noTitleBar", "navhide", "is_live_webview",
      "hybrid_set_header", "native.theme", "night", "auto_media_playback", "-Abrowser"];
    const params = [];
    for (const pair of query.split("&")) {
      const [key, val] = pair.split("=");
      if (!allowed.includes(key) || !val) continue;
      try {
        const text = decodeURIComponent(val);
        if (/^[\w\u4e00-\u9fff .-]{1,64}$/.test(text)) params.push(key + "=" + encodeURIComponent(text));
      } catch { return ""; }
    }
    return params.length ? base + "?" + params.join("&") : base;
  }
  /** @returns {{state:Settings, previous:string}} */
  function settings() {
    const previous = $fluxa.storage?.read(storeKey) || "";
    if (!previous) return {state: {catalog: [], current: [], selected: null}, previous};
    const state = JSON.parse(previous);
    if (!object(state) || !Array.isArray(state.catalog) || !Array.isArray(state.current) ||
        !(state.selected === null || Array.isArray(state.selected))) throw new Error("settings");
    return {state: /** @type {Settings} */ (state), previous};
  }
  /** @param {Settings} state @param {string} previous */
  function persist(state, previous) {
    const next = JSON.stringify(state);
    return next === previous || $fluxa.storage?.write?.(next, storeKey) === true;
  }
  /** @param {any[]} items */
  function positions(items) {
    items.forEach((item, i) => { if (object(item) && typeof item.pos === "number") item.pos = i + 1; });
  }
  /** @param {any[]} items */
  function navigation(items) {
    if (!items.length || !$fluxa.storage) return items;
    try {
      const {state, previous} = settings();
      const index = new Map(state.catalog.map(t => [t.key, t]));
      const native = new Map();
      for (const item of items) {
        const tab = tabInfo(item);
        if (!tab) continue;
        native.set(tab.key, item);
        const known = index.get(tab.key);
        if (!known) index.set(tab.key, tab);
        else if (!known.custom) known.name = tab.name;
      }
      if (!native.size) return items;
      // 仅学习 App 的显示名、标识和顺序，当前响应中的 URI、用户字段一律不入库。
      state.catalog = [...index.values()];
      state.current = [...native.keys()];
      persist(state, previous);
      if (!state.selected?.length) return items;
      const ordered = [];
      for (const key of state.selected) {
        const tab = index.get(key);
        if (native.has(key)) ordered.push(native.get(key));
        else if (tab?.uri && tab.id && key.startsWith("tab:") &&
            (tab.custom ? customURL(tab.uri) : publicURL(tab.uri)) === tab.uri)
          ordered.push({id: tab.id, tab_id: key.slice(4), name: tab.name, uri: tab.uri, pos: 0});
      }
      if (!ordered.length) return items;
      // 未识别的标签留在原来的槽位，已选标签用本次真实响应填充。
      const result = [];
      let slot = 0;
      for (const item of items) {
        if (!tabInfo(item)) result.push(item);
        else if (slot < ordered.length) result.push(ordered[slot++]);
      }
      result.push(...ordered.slice(slot));
      if (result.length === items.length && result.every((x, i) => x === items[i])) return items;
      positions(result);
      if (!result.some(x => x?.default_selected === 1)) {
        for (const entry of ordered) entry.default_selected = entry === ordered[0] ? 1 : 0;
      }
      return result;
    } catch { return items; }
  }

  // 仅由本地管理页的“获取全部标签”触发。两次请求分别处理，无需登录信息。
  /** @param {Settings} state */
  function refresh(state) {
    const index = new Map(state.catalog.map(tab => [tab.key, tab]));
    const fetched = new Set();
    /** @param {unknown} item */
    function merge(item) {
      const tab = tabInfo(item);
      if (!tab || !object(item) || !tab.key.startsWith("tab:") || !Number.isSafeInteger(item.id) || item.id <= 0) return false;
      const uri = publicURL(item.uri);
      if (!uri) return false;
      const existing = index.get(tab.key);
      if (existing?.custom || fetched.has(tab.key)) return false;
      fetched.add(tab.key);
      index.set(tab.key, {key: tab.key, name: existing?.name || tab.name, id: item.id, uri});
      return true;
    }
    let regions = 0, home = 0;
    const host = "https://app.bilibili.com";
    try {
      const result = $fluxa.http.post(host + "/bilibili.app.show.v1.Mixture/RegionList", {
        headers: {"Content-Type": "application/grpc", "grpc-accept-encoding": "identity"},
        bodyBase64: "AAAAAAA=", timeoutMs: 3000,
      });
      if (result.status === 200 && !result.headers.some(h => h.name.toLowerCase() === "grpc-status" && h.value !== "0")) {
        const data = unpack(result.bodyBase64 ? Uint8Array.fromBase64(result.bodyBase64) : encode(result.body));
        if (data) for (const group of fields(data)) {
          if (group.wire !== 2 || (group.id !== 1 && group.id !== 2)) continue;
          for (const icon of fields(group.value)) {
            if (icon.id !== 2 || icon.wire !== 2) continue;
            const list = Array.from(fields(icon.value));
            const id = list.find(f => f.id === 4 && f.wire === 0)?.num;
            if (merge({id, tab_id: String(id), name: decode(bytesOf(list, 2)), uri: decode(bytesOf(list, 3))})) regions++;
          }
        }
      }
    } catch { /* 分区不可用时仍尝试获取匿名首页。 */ }
    try {
      const result = $fluxa.http.get(host + "/x/resource/show/tab/v2?mobi_app=iphone&platform=ios&build=80000100", {timeoutMs: 3000});
      const doc = result.status === 200 && JSON.parse(result.body);
      if (object(doc) && doc.code === 0 && Array.isArray(doc.data?.tab))
        for (const item of doc.data.tab) if (merge(item)) home++;
    } catch { /* 匿名首页失败时保留原目录和已解析的公开分区。 */ }
    if (regions || home) state.catalog = [...index.values()];
    return {regions, home};
  }
  /** @param {FluxaRequestInput} request @returns {FluxaRequestOutput} */
  function manage(request) {
    /** @param {number} status @param {string} message @param {Settings} [state] */
    const reply = (status, message, state) => ({response: {
      status,
      headers: [
        {name: "Content-Type", value: "application/json; charset=utf-8"},
        {name: "Cache-Control", value: "no-store"},
        {name: "X-Content-Type-Options", value: "nosniff"},
      ],
      body: JSON.stringify({message, state}),
    }});
    if (path !== "/fluxa/tabs" || request.method !== "POST" ||
        header("origin") !== "https://app.bilibili.com" || header("x-fluxa-tabs") !== "1" ||
        !/^application\/json(?:;|$)/i.test(header("content-type"))) return reply(403, "请从本地管理页操作。");
    if (!$fluxa.storage?.write) return reply(503, "当前未启用插件存储。");
    let command;
    try { command = JSON.parse(request.body || ""); } catch { return reply(400, "参数格式错误。"); }
    if (!object(command)) return reply(400, "参数格式错误。");
    try {
      const {state, previous} = settings();
      let message = "";
      switch (command.action) {
        case "read": return reply(200, "", state);
        case "refresh": {
          const {regions, home} = refresh(state);
          if (!regions && !home) return reply(502, "未获取到公开标签，已保留原有列表。");
          message = "已获取 " + regions + " 个分区、" + home + " 个首页标签。";
          break;
        }
        case "save": {
          const keys = command.selected;
          const valid = new Set(state.catalog.map(t => t.key));
          if (!Array.isArray(keys) || !keys.length || new Set(keys).size !== keys.length || !keys.every(k => valid.has(k)))
            return reply(400, "请至少选择一个有效标签，不能重复。");
          state.selected = keys;
          message = "已保存。重新打开哔哩哔哩并刷新首页即可生效。";
          break;
        }
        case "reset":
          state.selected = null;
          message = "已恢复客户端默认顺序，手动添加的标签仍在列表中。";
          break;
        case "add": {
          const name = typeof command.name === "string" && command.name.trim();
          const uri = customURL(command.uri);
          if (!name || name.length > 64 || !uri) return reply(400, "请填写名称和有效的公开链接，不能包含凭据。");
          if (state.catalog.some(t => t.custom && t.name === name && t.uri === uri)) return reply(409, "相同标签已存在。");
          let id = 900000001;
          while (state.catalog.some(t => t.id === id || t.key === "tab:fluxa_" + id)) id++;
          state.catalog.push({key: "tab:fluxa_" + id, name, uri, id, custom: true});
          message = "已添加到列表，保存后显示在首页。";
          break;
        }
        case "delete": {
          const i = state.catalog.findIndex(t => t.custom && t.key === command.key);
          if (i < 0) return reply(400, "只能删除手动添加的标签。");
          state.catalog.splice(i, 1);
          if (state.selected) {
            state.selected = state.selected.filter(key => key !== command.key);
            if (!state.selected.length) state.selected = null;
          }
          message = "已删除自定义标签。";
          break;
        }
        default: return reply(400, "未知操作。");
      }
      return persist(state, previous) ? reply(200, message, state) : reply(503, "保存失败，请检查插件存储。");
    } catch { return reply(503, "无法读写标签设置，原有设置已保留。"); }
  }
}
