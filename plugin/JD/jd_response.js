/** @type {FluxaResponseHandler} */
(input) => {
  if (!input || typeof input.body !== "string" || !input.body) {
    return {};
  }
  const raw = input.body;
  // 常规正文使用快速路径。大整数从原始字面量读取，写回时保持数字类型。
  const exact = /\d{16}/.test(raw);
  /** @param {unknown} obj */
  const stringifyExact = (obj) =>
    exact
      ? JSON.stringify(obj, (_, v) => (typeof v === "bigint" ? JSON.rawJSON(String(v)) : v))
      : JSON.stringify(obj);
  /** @param {unknown} v @returns {v is Record<string, unknown>} */
  const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

  /** @type {unknown} */
  let doc;
  try {
    doc = exact
      ? JSON.parse(raw, (_, v, ctx) => {
          if (typeof v !== "number" || Number.isSafeInteger(v)) return v;
          if (!ctx || typeof ctx.source !== "string") throw new Error("Missing JSON source");
          return /^-?\d+$/.test(ctx.source) ? BigInt(ctx.source) : JSON.rawJSON(ctx.source);
        })
      : JSON.parse(raw);
  } catch (_) {
    return {};
  }
  if (!isObj(doc)) {
    return {};
  }
  /** @param {string} name @param {boolean} fallback */
  const readSwitch = (name, fallback) => {
    const v = typeof $fluxa !== "undefined" && $fluxa.switch ? $fluxa.switch.name(name) : undefined;
    return typeof v === "boolean" ? v : fallback;
  };
  const readKeywords = () => {
    const list = typeof $fluxa !== "undefined" && $fluxa.input ? $fluxa.input.name("屏蔽关键词") : [];
    return Array.isArray(list)
      ? list.map((s) => String(s || "").trim().toLowerCase()).filter(Boolean)
      : [];
  };
  const removeSearchAd = readSwitch("移除搜索推广商品", true);
  const keywords = readKeywords();
  /** @param {...unknown} fields */
  const hitsKeyword = (...fields) =>
    keywords.length > 0 &&
    fields.some((f) => typeof f === "string" && keywords.some((k) => f.toLowerCase().includes(k)));

  const url = input.request && typeof input.request.url === "string" ? input.request.url : "";
  const isSearch = url.includes("functionId=search");

  /** @param {unknown} v */
  const isNonEmptyObj = (v) => isObj(v) && Object.keys(v).length > 0;
  /** @param {unknown} v */
  const isTruthyAd = (v) => v === true || v === 1 || v === "1" || v === "true";
  /** @param {unknown} item */
  const isAdItem = (item) => {
    if (!isObj(item)) return false;
    return (
      isTruthyAd(item.isAd) ||
      isNonEmptyObj(item.adInfo) ||
      Object.prototype.hasOwnProperty.call(item, "exposalUrl")
    );
  };

  let changed = false;
  for (const key of ["wareInfoList", "wareInfo"]) {
    const list = doc[key];
    if (Array.isArray(list)) {
      const filtered = list.filter((item) => {
        if (!isObj(item)) return true;
        if ((!isSearch || removeSearchAd) && isAdItem(item)) return false;
        if (hitsKeyword(item.wname, item.name, item.title)) return false;
        return true;
      });
      if (filtered.length !== list.length) {
        doc[key] = filtered;
        changed = true;
      }
    }
  }
  return changed ? { body: stringifyExact(doc) } : {};
}
