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
  /** @param {unknown} x @returns {x is Record<string, any>} */
  const object = x => x !== null && typeof x === "object" && !Array.isArray(x) && !JSON.isRawJSON(x);
  const storeKey = /** @type {const} */ ({type: "string", value: "bilibili.tabs.v1"});
  const shop = on("隐藏会员购入口");
  const hidePublish = () => on("隐藏发布入口");
  if (!("request" in input)) return manage(input);
  const ads = on("去广告", true);
  const live = on("屏蔽直播内容");
  const game = on("隐藏游戏推广");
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
  const isSplash = path.includes("/splash/");
  if ((isSplash ? req.method !== "GET" && req.method !== "POST" : req.method !== "GET") || !input.body || (media && !media.includes("json"))) return {};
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
      // 上游已有拉取周期时保留，调整冷/热启动开屏接口中的短展示间隔。
      if ((path === "/x/v2/splash/list" || path === "/x/v2/splash/show") && typeof data.min_interval === "number" && data.min_interval < 31536000) {
        data.min_interval = 31536000;
        changed = true;
      }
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
    const publish = hidePublish();
    for (const key of ["top", "bottom"]) {
      if (filter(data, key, item => !(game && item?.name === "游戏中心" ||
        shop && (item?.name === "会员购" || item?.tab_id === "会员购Bottom" ||
          /^bilibili:\/\/mall\/home\/?(?:[?#]|$)/.test(item?.uri)) ||
        publish && (item?.name === "发布" || item?.tab_id === "publish")))) positions(data[key]);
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
      /** @param {number[]} route */
      const attention = route => ({
        path: route, field: 4, equals: { text: "#ATTENTION#" }, mode: /** @type {const} */ ("remove-matching"),
      });
      if (path.endsWith("/ViewProgress")) return patch({
        "remove-paths": [[1, 1], [1, 5]], "filter-messages": [attention([1, 2])],
      });
      if (web) return patch({ "filter-messages": [attention([9])] });
      // DmView 的 22 是一组指令，组内的 1 才是单条。只删匹配项，同组投票等照常保留。
      // 直列消息的 1 是数字 ID，不能与分组路径合并为一次强制嵌套解析。
      const grouped = patch({ "filter-messages": [attention([22, 1])] });
      return grouped.bodyBase64 ? grouped : patch({ "filter-messages": [attention([22])] });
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
    let regions = 0, home = 0, denied = false;
    const host = "https://app.bilibili.com";
    try {
      const result = $fluxa.http.post(host + "/bilibili.app.show.v1.Mixture/RegionList", {
        headers: {"Content-Type": "application/grpc", "grpc-accept-encoding": "identity"},
        bodyBase64: "AAAAAAA=", timeoutMs: 3000,
      });
      denied = result.error === "permission_denied";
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
      denied ||= result.error === "permission_denied";
      const doc = result.status === 200 && JSON.parse(result.body);
      if (object(doc) && doc.code === 0 && Array.isArray(doc.data?.tab))
        for (const item of doc.data.tab) if (merge(item)) home++;
    } catch { /* 匿名首页失败时保留原目录和已解析的公开分区。 */ }
    let bundled = 0;
    if (!regions && (!index.size || denied || home)) {
      // 匿名公开目录的精简快照。只在手动刷新时补缺，绝不替换客户端或手动标签。
      /** @type {Array<[number, string, string?, string?]>} */
      const tabs = [
        [39, "直播", "bilibili://live/home", "直播tab"],
        [40, "推荐", "bilibili://pegasus/promo", "推荐tab"],
        [41, "热门", "bilibili://pegasus/hottopic", "hottopic"],
        [2894, "追番", "bilibili://pgc/home", "bangumi"],
        [2898, "影视", "bilibili://pgc/cinema-tab", "bilibili://pgc/cinema-tab"],
        [13, "番剧", "bilibili://pgc/partition_page?page_name=bangumi-operation&title=%E7%95%AA%E5%89%A7&select_id=1"],
        [167, "国创", "bilibili://pgc/partition_page?page_name=gc-operation&title=%E5%9B%BD%E5%88%9B&select_id=1"],
        [177, "纪录片", "bilibili://pgc/partition_page?page_name=documentary-operation&title=%E7%BA%AA%E5%BD%95%E7%89%87&select_id=1"],
        [23, "电影", "bilibili://pgc/page/operation_list?page_id=movie-operation&title=%E7%94%B5%E5%BD%B1"],
        [11, "电视剧", "bilibili://pgc/partition_page?page_name=tv-operation&title=%E7%94%B5%E8%A7%86%E5%89%A7&select_id=1"],
        [65545, "放映厅", "bilibili://pgc/cinema"],
        [1001, "影视"],
        [1002, "娱乐"],
        [1003, "音乐"],
        [1004, "舞蹈"],
        [1005, "动画"],
        [1006, "绘画"],
        [1007, "鬼畜"],
        [1008, "游戏"],
        [65571, "视频播客", "https://www.bilibili.com/blackboard/era/jpyPhRRrMn3fmZ2B.html"],
        [1009, "资讯"],
        [1010, "知识"],
        [1011, "人工智能"],
        [1012, "科技数码"],
        [1013, "汽车"],
        [1014, "时尚美妆"],
        [1015, "家装房产"],
        [1016, "户外潮流"],
        [1017, "健身"],
        [1018, "体育运动"],
        [1019, "手工"],
        [1020, "美食"],
        [1021, "小剧场"],
        [1022, "旅游出行"],
        [1023, "三农"],
        [1024, "动物"],
        [1025, "亲子"],
        [1026, "健康"],
        [1027, "情感"],
        [1029, "vlog"],
        [1030, "生活兴趣"],
        [1031, "生活经验"],
        [65552, "全区排行榜", "bilibili://rank/"],
        [65563, "新歌热榜", "https://music.bilibili.com/h5/music-center?-Abrowser=live&is_live_webview=1&hybrid_set_header=2"],
        [65551, "小黑屋", "https://www.bilibili.com/blackroom"],
        [65539, "游戏中心", "bilibili://game_center?from=category"],
        [65550, "游戏赛事", "https://www.bilibili.com/h5/match/data/home?navhide=1"],
        [65555, "漫画", "bilibili://comic/home?from=manga_channel"],
        [65560, "课堂", "https://m.bilibili.com/cheese/home?navhide=1&native.theme=1&night=0"],
        [65541, "专栏", "bilibili://article/category/"],
        [65565, "超高清专区", "https://www.bilibili.com/blackboard/era/LqwJ5qsaKiEE0yj8.html?auto_media_playback=1"],
      ];
      for (const [id, name, uri, key] of tabs) {
        const tab_id = key || String(id);
        if (index.has("tab:" + tab_id)) continue;
        if (merge({id, tab_id, name, uri: uri || "bilibili://main/regionv2/detail/" + id})) bundled++;
      }
    }
    if (fetched.size) state.catalog = [...index.values()];
    return {regions, home, bundled};
  }

  // 页面和设置接口共用同一规则。只在 GET 时生成 HTML，普通推荐不读取标签存储。
  /** @returns {FluxaRequestOutput} */
  function page() {
    // 宿主限定网络和导航范围。页面自身用哈希限定可以执行的内联脚本和样式。
    const policy = "style-src 'sha256-oVfcpMzgnEWKifB5MkE681YSFbSMaGS51QvtXKcAXME='; script-src 'sha256-xoBqIwiWxCFFhTuoRRo36N8yWuOHdn938qlTWiWtrXc='; base-uri 'none';";
    return {
      response: {
        status: 200,
        headers: [
          {name: "Content-Type", value: "text/html; charset=utf-8"},
          {name: "Cache-Control", value: "no-store"},
          {name: "X-Content-Type-Options", value: "nosniff"},
          {name: "Referrer-Policy", value: "no-referrer"},
          {name: "Content-Security-Policy", value: policy + " frame-ancestors 'self'; form-action 'none'"},
        ],
        body: `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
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
<section id="preview"><div class="line"><h2>首页预览</h2><small id="count" aria-live="polite"></small></div><nav aria-label="首页标签预览" id="strip"></nav><p id="bottom"></p></section>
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
      del.onclick = () => {
        if (del.textContent === "确认删除") return send("delete", {key:t.key});
        del.textContent = "确认删除";
        del.onblur = () => { del.textContent = "删除"; };
      };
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
    const r = await fetch(location.pathname, {
      method:"POST", cache:"no-store", credentials:"omit", redirect:"error", referrerPolicy:"no-referrer",
      headers:{"Content-Type":"application/json", "X-Fluxa-Page":action === "refresh" ? "refresh" : "local"},
      body:JSON.stringify({action, ...args})
    });
    const {message, state, bottom} = await r.json();
    if (!r.ok || !state) { notify(message || "操作失败。", true); return; }
    ready = true;
    const prevKeys = new Set(catalog.map(t => t.key));
    catalog = state.catalog;
    if (bottom) el("bottom").textContent = "底栏设置 · " + (bottom.publish ? "隐藏" : "保留") +
      "发布 · " + (bottom.shop ? "隐藏" : "保留") + "会员购";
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
    notify("本地页面已断开，请从 FLUXA 的插件详情重新打开。", true);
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
    };
  }

  /** @param {FluxaRequestInput} request @returns {FluxaRequestOutput} */
  function manage(request) {
    if (request.url !== "http://127.0.0.1/fluxa/tabs") return {};
    if (request.method === "GET") return page();
    if (request.method !== "POST") return {};
    /** @param {number} status @param {string} message @param {Settings} [state] */
    const reply = (status, message, state) => ({response: {
      status,
      headers: [
        {name: "Content-Type", value: "application/json; charset=utf-8"},
        {name: "Cache-Control", value: "no-store"},
        {name: "X-Content-Type-Options", value: "nosniff"},
      ],
      body: JSON.stringify({message, state, bottom: state ? {publish: hidePublish(), shop} : undefined}),
    }});
    if (!["local", "refresh"].includes(header("x-fluxa-page")) ||
        !/^application\/json(?:;|$)/i.test(header("content-type"))) return reply(403, "请从本地管理页操作。");
    if (!$fluxa.storage?.write) return reply(503, "当前未启用插件存储。");
    let command;
    try { command = JSON.parse(request.body || ""); } catch { return reply(400, "参数格式错误。"); }
    if (!object(command)) return reply(400, "参数格式错误。");
    if ((command.action === "refresh") !== (header("x-fluxa-page") === "refresh"))
      return reply(403, "请从本地管理页操作。");
    try {
      const {state, previous} = settings();
      let message = "";
      switch (command.action) {
        case "read": return reply(200, "", state);
        case "refresh": {
          const {regions, home, bundled} = refresh(state);
          if (!regions && !home && !bundled) return reply(502, "在线获取失败，已保留本机列表和选择。");
          message = regions || home ? "在线获取了 " + regions + " 个分区、" + home + " 个首页标签。" : "在线获取失败。";
          if (bundled) message += "已补充 " + bundled + " 个内置标签。";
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
