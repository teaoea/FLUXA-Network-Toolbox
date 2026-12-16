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
  if (!isObj(doc) || doc.code !== 0) {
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
  const removeSearchAd = readSwitch("移除搜索结果广告", true);
  const keywords = readKeywords();
  /** @param {...unknown} fields */
  const hitsKeyword = (...fields) =>
    keywords.length > 0 &&
    fields.some((f) => typeof f === "string" && keywords.some((k) => f.toLowerCase().includes(k)));

  /** @param {unknown} v */
  const isNonEmptyObj = (v) => isObj(v) && Object.keys(v).length > 0;
  /** @param {unknown} v */
  const isTruthyAd = (v) => v === true || v === 1 || v === "1";
  let changed = false;

  if (Array.isArray(doc.data)) {
    const filtered = doc.data.filter((item) => {
      if (!isObj(item)) return true;
      if (isTruthyAd(item.is_ads) || isNonEmptyObj(item.ads_info)) return false;
      if (hitsKeyword(item.title, item.display_title, item.desc)) return false;
      return true;
    });
    if (filtered.length !== doc.data.length) {
      doc.data = filtered;
      changed = true;
    }
  } else if (isObj(doc.data) && Array.isArray(doc.data.items)) {
    const items = doc.data.items;
    const filtered = items.filter((item) => {
      if (!isObj(item)) return true;
      if (
        removeSearchAd &&
        (item.model_type === "ads" || isNonEmptyObj(item.ads) || isTruthyAd(item.is_ads))
      ) {
        return false;
      }
      const note = isObj(item.note) ? item.note : item;
      if (hitsKeyword(note.title, note.display_title, note.desc)) return false;
      return true;
    });
    if (filtered.length !== items.length) {
      doc.data.items = filtered;
      changed = true;
    }
  }

  return changed ? { body: stringifyExact(doc) } : {};
}
