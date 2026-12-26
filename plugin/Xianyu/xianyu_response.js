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

  if (Array.isArray(data.sections)) {
    const adTemplates = new Set(["fish_home_ad_card", "fish_home_yunying_card"]);
    const filtered = data.sections.filter((sec) => {
      if (!isObj(sec)) return true;
      if (isObj(sec.template) && typeof sec.template.name === "string" && adTemplates.has(sec.template.name)) {
        return false;
      }
      if (isObj(sec.data) && (isTruthyAd(sec.data.isAd) || isNonEmptyObj(sec.data.adInfo))) {
        return false;
      }
      if (isObj(sec.data) && hitsKeyword(sec.data.title, sec.data.desc)) {
        return false;
      }
      return true;
    });
    if (filtered.length !== data.sections.length) {
      data.sections = filtered;
      changed = true;
    }
  }

  if (Array.isArray(data.resultList)) {
    const filtered = data.resultList.filter((entry) => {
      if (!isObj(entry)) return true;
      const entryData = isObj(entry.data) ? entry.data : null;
      const entryItem = entryData && isObj(entryData.item) ? entryData.item : null;
      const main = entryItem && isObj(entryItem.main) ? entryItem.main : null;
      if (!main) return true;
      const ex = isObj(main.exContent) ? main.exContent : null;
      if (removeSearchAd && ex && (isTruthyAd(ex.isAd) || isNonEmptyObj(ex.adInfo))) {
        return false;
      }
      const clickParam = isObj(main.clickParam) ? main.clickParam : null;
      const clickArgs = clickParam && isObj(clickParam.args) ? clickParam.args : null;
      if (removeSearchAd && clickArgs && isTruthyAd(clickArgs.is_ad)) {
        return false;
      }
      if (ex && hitsKeyword(ex.title, ex.userNickName)) {
        return false;
      }
      return true;
    });
    if (filtered.length !== data.resultList.length) {
      data.resultList = filtered;
      changed = true;
    }
  }

  return changed ? { body: JSON.stringify(doc) } : {};
}
