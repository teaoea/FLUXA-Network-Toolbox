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
  if (!isObj(doc) || !Array.isArray(doc.data)) {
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
  const removeDetailAd = readSwitch("移除回答与评论广告", true);
  const keywords = readKeywords();
  /** @param {...unknown} fields */
  const hitsKeyword = (...fields) =>
    keywords.length > 0 &&
    fields.some((f) => typeof f === "string" && keywords.some((k) => f.toLowerCase().includes(k)));

  const url = input.request && typeof input.request.url === "string" ? input.request.url : "";
  /** @param {unknown} v */
  const isNonEmptyObj = (v) => isObj(v) && Object.keys(v).length > 0;
  /** @param {unknown} v */
  const isTruthyAd = (v) => v === true || v === 1 || v === "1";
  let changed = false;

  if (url.includes("/topstory/recommend")) {
    const filtered = doc.data.filter((item) => {
      if (!isObj(item)) return true;
      const extra = isObj(item.extra) ? item.extra : null;
      if (
        item.type === "feed_advert" ||
        item.type === "ad" ||
        isNonEmptyObj(item.ad_json) ||
        isNonEmptyObj(item.ad) ||
        (extra && (extra.type === "ad" || extra.type === "zvideo_ad"))
      ) {
        return false;
      }
      const target = isObj(item.target) ? item.target : null;
      const question = target && isObj(target.question) ? target.question : null;
      if (
        target &&
        hitsKeyword(
          target.title,
          target.excerpt,
          question ? question.title : undefined
        )
      ) {
        return false;
      }
      return true;
    });
    if (filtered.length !== doc.data.length) {
      doc.data = filtered;
      changed = true;
    }
  } else if (url.includes("/questions/")) {
    if (!removeDetailAd) return {};
    if (Object.prototype.hasOwnProperty.call(doc, "ad_info")) {
      delete doc.ad_info;
      changed = true;
    }
    const filtered = doc.data.filter((item) => {
      if (!isObj(item)) return true;
      return !(item.type === "ad" || item.type === "feed_advert" || isNonEmptyObj(item.ad_info));
    });
    if (filtered.length !== doc.data.length) {
      doc.data = filtered;
      changed = true;
    }
  } else if (url.includes("/comment_v5/")) {
    if (!removeDetailAd) return {};
    const filtered = doc.data.filter((item) => {
      if (!isObj(item)) return true;
      return !(isNonEmptyObj(item.ad_info) || isTruthyAd(item.is_ad));
    });
    if (filtered.length !== doc.data.length) {
      doc.data = filtered;
      changed = true;
    }
  }

  return changed ? { body: stringifyExact(doc) } : {};
}
