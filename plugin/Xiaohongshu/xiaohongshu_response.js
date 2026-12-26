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
  if (!isObj(doc) || doc.code !== 0) {
    return {};
  }
  const removeSearchAd = $fluxa.switch.name("移除搜索结果广告") ?? true;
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

  return changed ? { body: JSON.stringify(doc) } : {};
}
