/** @type {FluxaResponseHandler} */
(input) => {
  if (input.status !== 200 || !input.body) return {};
  const raw = input.body;
  // 大整数和大指数按 QuickJS 提供的原文写回，避免转成浮点数或字符串。
  const exact = /\d{16}|\d[eE][+-]?\d{2}/.test(raw);
  /** @param {unknown} v @returns {v is Record<string, unknown>} */
  const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v) && !JSON.isRawJSON(v);

  /** @type {unknown} */
  let doc;
  try {
    doc = exact
      ? JSON.parse(raw, (_, v, ctx) => {
          if (typeof v !== "number" || Number.isSafeInteger(v)) return v;
          if (!ctx?.source) throw new Error("Missing JSON source");
          return JSON.rawJSON(ctx.source);
        })
      : JSON.parse(raw);
  } catch (_) {
    return {};
  }
  if (!isObj(doc)) {
    return {};
  }
  const removeSearchAd = $fluxa.switch.name("移除搜索推广商品") ?? true;
  const keywords = ($fluxa.input.name("屏蔽关键词") ?? [])
    .flatMap(line => line.split(/[,，\n]/))
    .map(word => word.trim().toLowerCase()).filter(Boolean);
  /** @param {...unknown} fields */
  const hitsKeyword = (...fields) =>
    keywords.length > 0 &&
    fields.some((f) => typeof f === "string" && keywords.some((k) => f.toLowerCase().includes(k)));

  const url = input.request && typeof input.request.url === "string" ? input.request.url : "";
  // 与 Core 的 when.query 对齐，避免其他参数中出现同一段文本而误识别。
  const isSearch = url.slice(url.indexOf("?") + 1).split("&").some(pair => {
    const at = pair.indexOf("=");
    if (at < 0) return false;
    try {
      return decodeURIComponent(pair.slice(0, at)) === "functionId" &&
        decodeURIComponent(pair.slice(at + 1)) === "search";
    } catch { return false; }
  });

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
  return changed ? { body: JSON.stringify(doc) } : {};
}
