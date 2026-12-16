(input) => {
  if (!input || typeof input.body !== "string" || !input.body) {
    return {};
  }
  const raw = input.body;
  // 常规正文使用快速路径。大整数从原始字面量读取，写回时保持数字类型。
  const exact = /\d{16}/.test(raw);
  const stringifyExact = (obj) =>
    exact
      ? JSON.stringify(obj, (_, v) => (typeof v === "bigint" ? JSON.rawJSON(String(v)) : v))
      : JSON.stringify(obj);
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
  if (!doc || typeof doc !== "object") {
    return {};
  }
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
  const hitsKeyword = (...fields) =>
    keywords.length > 0 &&
    fields.some((f) => typeof f === "string" && keywords.some((k) => f.toLowerCase().includes(k)));

  const url =
    input.request && typeof input.request.url === "string"
      ? input.request.url
      : typeof input.url === "string"
        ? input.url
        : "";
  const isSearch = url.includes("functionId=search");

  const isNonEmptyObj = (v) =>
    v !== null && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length > 0;
  const isTruthyAd = (v) => v === true || v === 1 || v === "1" || v === "true";
  const isAdItem = (item) => {
    if (!item || typeof item !== "object") return false;
    return (
      isTruthyAd(item.isAd) ||
      isNonEmptyObj(item.adInfo) ||
      Object.prototype.hasOwnProperty.call(item, "exposalUrl")
    );
  };

  let changed = false;
  for (const key of ["wareInfoList", "wareInfo"]) {
    if (Array.isArray(doc[key])) {
      const filtered = doc[key].filter((item) => {
        if (!item || typeof item !== "object") return true;
        if ((!isSearch || removeSearchAd) && isAdItem(item)) return false;
        if (hitsKeyword(item.wname, item.name, item.title)) return false;
        return true;
      });
      if (filtered.length !== doc[key].length) {
        doc[key] = filtered;
        changed = true;
      }
    }
  }
  return changed ? { body: stringifyExact(doc) } : {};
}
