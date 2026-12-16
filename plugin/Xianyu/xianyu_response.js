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
  if (!isObj(doc) || !isObj(doc.data)) {
    return {};
  }
  const data = doc.data;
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

  return changed ? { body: stringifyExact(doc) } : {};
}
