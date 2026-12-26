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
  if (!isObj(doc)) {
    return {};
  }
  const removeDiscoverAd = $fluxa.switch.name("移除发现与搜索推广") ?? true;
  const removeCommentAd = $fluxa.switch.name("移除评论区推广") ?? true;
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
  const isTruthyAd = (v) => v === 1 || v === "1" || v === true;
  let changed = false;

  if (url.includes("/2/statuses/")) {
    if (!Array.isArray(doc.statuses)) return {};
    for (const key of ["ad", "advertises"]) {
      if (Object.prototype.hasOwnProperty.call(doc, key)) {
        delete doc[key];
        changed = true;
      }
    }
    const filtered = doc.statuses.filter((item) => {
      if (!isObj(item)) return true;
      if (
        item.mblogtype === 1 ||
        isTruthyAd(item.ad_state) ||
        isTruthyAd(item.is_ad) ||
        isNonEmptyObj(item.promotion)
      ) {
        return false;
      }
      const user = isObj(item.user) ? item.user : null;
      if (hitsKeyword(item.text, item.text_raw, user ? user.screen_name : undefined)) {
        return false;
      }
      return true;
    });
    if (filtered.length !== doc.statuses.length) {
      doc.statuses = filtered;
      changed = true;
    }
  } else if (
    url.includes("/2/cardlist") ||
    url.includes("/2/search/finder") ||
    url.includes("/2/searchall")
  ) {
    if (!removeDiscoverAd || !Array.isArray(doc.cards)) return {};
    const adCardTypes = new Set([118, 178]);
    const filtered = doc.cards.filter((card) => {
      if (!isObj(card)) return true;
      const mblog = isObj(card.mblog) ? card.mblog : null;
      if (
        isNonEmptyObj(card.promotion) ||
        (mblog && (isNonEmptyObj(mblog.promotion) || mblog.mblogtype === 1)) ||
        (typeof card.card_type === "number" && adCardTypes.has(card.card_type))
      ) {
        return false;
      }
      if (mblog) {
        const user = isObj(mblog.user) ? mblog.user : null;
        if (hitsKeyword(mblog.text, mblog.text_raw, user ? user.screen_name : undefined)) {
          return false;
        }
      }
      return true;
    });
    if (filtered.length !== doc.cards.length) {
      doc.cards = filtered;
      changed = true;
    }
  } else if (url.includes("/2/comments/build_comments")) {
    if (!removeCommentAd || !Array.isArray(doc.datas)) return {};
    const filtered = doc.datas.filter((item) => {
      if (!isObj(item)) return true;
      if (Object.prototype.hasOwnProperty.call(item, "adType")) return false;
      const inner = isObj(item.data) ? item.data : null;
      if (inner && (isNonEmptyObj(inner.promotion) || isTruthyAd(inner.ad_state))) {
        return false;
      }
      return true;
    });
    if (filtered.length !== doc.datas.length) {
      doc.datas = filtered;
      changed = true;
    }
  }

  return changed ? { body: JSON.stringify(doc) } : {};
}
