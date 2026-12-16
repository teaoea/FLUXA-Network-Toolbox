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
  if (!doc || typeof doc !== "object" || !Array.isArray(doc.data)) {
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
  const removeDetailAd = readSwitch("移除回答与评论广告", true);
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
  const isNonEmptyObj = (v) =>
    v !== null && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length > 0;
  const isTruthyAd = (v) => v === true || v === 1 || v === "1";
  let changed = false;

  if (url.includes("/topstory/recommend")) {
    const filtered = doc.data.filter((item) => {
      if (!item || typeof item !== "object") return true;
      if (
        item.type === "feed_advert" ||
        item.type === "ad" ||
        isNonEmptyObj(item.ad_json) ||
        isNonEmptyObj(item.ad) ||
        (item.extra && (item.extra.type === "ad" || item.extra.type === "zvideo_ad"))
      ) {
        return false;
      }
      const target = item.target && typeof item.target === "object" ? item.target : null;
      if (
        target &&
        hitsKeyword(
          target.title,
          target.excerpt,
          target.question && target.question.title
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
      if (!item || typeof item !== "object") return true;
      return !(item.type === "ad" || item.type === "feed_advert" || isNonEmptyObj(item.ad_info));
    });
    if (filtered.length !== doc.data.length) {
      doc.data = filtered;
      changed = true;
    }
  } else if (url.includes("/comment_v5/")) {
    if (!removeDetailAd) return {};
    const filtered = doc.data.filter((item) => {
      if (!item || typeof item !== "object") return true;
      return !(isNonEmptyObj(item.ad_info) || isTruthyAd(item.is_ad));
    });
    if (filtered.length !== doc.data.length) {
      doc.data = filtered;
      changed = true;
    }
  }

  return changed ? { body: stringifyExact(doc) } : {};
}
