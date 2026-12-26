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
  if (!isObj(doc) || doc.code !== 1) {
    return {};
  }
  const removeNoticeAd = $fluxa.switch.name("移除首页推广公告") ?? true;
  const keywords = ($fluxa.input.name("屏蔽关键词") ?? [])
    .flatMap(line => line.split(/[,，\n]/))
    .map(word => word.trim().toLowerCase()).filter(Boolean);
  /** @param {...unknown} fields */
  const hitsKeyword = (...fields) =>
    keywords.length > 0 &&
    fields.some((f) => typeof f === "string" && keywords.some((k) => f.toLowerCase().includes(k)));

  const data = isObj(doc.data) ? doc.data : null;
  const list = data ? data.noticeList : null;
  if (!data || !Array.isArray(list)) {
    return {};
  }
  /** @param {unknown} v */
  const isNonEmptyObj = (v) => isObj(v) && Object.keys(v).length > 0;
  const adTypes = new Set(["ad", "promotion", "marketing"]);
  const filtered = list.filter((item) => {
    if (!isObj(item)) return true;
    if (
      removeNoticeAd &&
      ((typeof item.type === "string" && adTypes.has(item.type)) || isNonEmptyObj(item.adInfo))
    ) {
      return false;
    }
    if (hitsKeyword(item.title, item.content)) return false;
    return true;
  });
  if (filtered.length === list.length) {
    return {};
  }
  data.noticeList = filtered;
  return { body: JSON.stringify(doc) };
}
