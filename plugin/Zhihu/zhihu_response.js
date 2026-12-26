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
  if (!isObj(doc) || !Array.isArray(doc.data)) {
    return {};
  }
  const removeDetailAd = $fluxa.switch.name("移除回答与评论广告") ?? true;
  const keywords = ($fluxa.input.name("屏蔽关键词") ?? [])
    .flatMap(line => line.split(/[,，\n]/))
    .map(word => word.trim().toLowerCase()).filter(Boolean);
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

  return changed ? { body: JSON.stringify(doc) } : {};
}
