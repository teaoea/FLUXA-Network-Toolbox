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
  if (!isObj(doc) || !isObj(doc.data)) {
    return {};
  }
  const data = doc.data;
  const removeSearchAd = $fluxa.switch.name("移除搜索推广商品") ?? true;
  const keywords = ($fluxa.input.name("屏蔽关键词") ?? [])
    .flatMap(line => line.split(/[,，\n]/))
    .map(word => word.trim().toLowerCase()).filter(Boolean);
  /** @param {...unknown} fields */
  const hitsKeyword = (...fields) =>
    keywords.length > 0 &&
    fields.some((f) => typeof f === "string" && keywords.some((k) => f.toLowerCase().includes(k)));

  /** @param {unknown} v */
  const isNonEmptyObj = (v) => isObj(v) && Object.keys(v).length > 0;
  /** @param {unknown} v */
  const isTruthyAd = (v) => v === true || v === 1 || v === "1" || v === "true";
  let changed = false;

  if (isObj(data.containers)) {
    for (const key of ["splash_home_base", "main_home_pop"]) {
      if (Object.prototype.hasOwnProperty.call(data.containers, key)) {
        delete data.containers[key];
        changed = true;
      }
    }
  }
  if (Array.isArray(data.itemsArray)) {
    const filtered = data.itemsArray.filter((item) => {
      if (!isObj(item)) return true;
      if (
        removeSearchAd &&
        (isTruthyAd(item.isP4p) ||
          isNonEmptyObj(item.adInfo) ||
          Object.prototype.hasOwnProperty.call(item, "p4pUrl"))
      ) {
        return false;
      }
      if (hitsKeyword(item.title, item.nick)) return false;
      return true;
    });
    if (filtered.length !== data.itemsArray.length) {
      data.itemsArray = filtered;
      changed = true;
    }
  }

  return changed ? { body: JSON.stringify(doc) } : {};
}
