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
  if (!doc || typeof doc !== "object" || !doc.data || typeof doc.data !== "object") {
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

  const isNonEmptyObj = (v) =>
    v !== null && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length > 0;
  const isTruthyAd = (v) => v === true || v === 1 || v === "1" || v === "true";
  let changed = false;

  if (Array.isArray(doc.data.sections)) {
    const adTemplates = new Set(["fish_home_ad_card", "fish_home_yunying_card"]);
    const filtered = doc.data.sections.filter((sec) => {
      if (!sec || typeof sec !== "object") return true;
      if (sec.template && adTemplates.has(sec.template.name)) return false;
      if (sec.data && (isTruthyAd(sec.data.isAd) || isNonEmptyObj(sec.data.adInfo))) {
        return false;
      }
      if (sec.data && hitsKeyword(sec.data.title, sec.data.desc)) {
        return false;
      }
      return true;
    });
    if (filtered.length !== doc.data.sections.length) {
      doc.data.sections = filtered;
      changed = true;
    }
  }

  if (Array.isArray(doc.data.resultList)) {
    const filtered = doc.data.resultList.filter((entry) => {
      if (!entry || typeof entry !== "object") return true;
      const main =
        entry.data && entry.data.item && entry.data.item.main ? entry.data.item.main : null;
      if (!main || typeof main !== "object") return true;
      const ex = main.exContent;
      if (removeSearchAd && ex && (isTruthyAd(ex.isAd) || isNonEmptyObj(ex.adInfo))) {
        return false;
      }
      const clickArgs = main.clickParam && main.clickParam.args;
      if (removeSearchAd && clickArgs && isTruthyAd(clickArgs.is_ad)) {
        return false;
      }
      if (ex && hitsKeyword(ex.title, ex.userNickName)) {
        return false;
      }
      return true;
    });
    if (filtered.length !== doc.data.resultList.length) {
      doc.data.resultList = filtered;
      changed = true;
    }
  }

  return changed ? { body: stringifyExact(doc) } : {};
}
