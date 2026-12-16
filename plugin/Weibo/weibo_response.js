(input) => {
  if (!input || typeof input.body !== "string" || !input.body) {
    return {};
  }
  const raw = input.body;
  const tag = "__FLUXA_BIGINT_";
  // JSON 字符串和键可以用 Unicode 转义拼出占位符，遇到冲突时保留原文。
  if (raw.includes(tag) || (raw.includes("\\u") &&
      raw.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16))).includes(tag))) {
    return {};
  }
  const safeJson = raw.replace(
    /"(?:\\.|[^"\\])*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/g,
    (m) => {
      if (m[0] === '"' || m.indexOf(".") !== -1 || m.indexOf("e") !== -1 || m.indexOf("E") !== -1) {
        return m;
      }
      if (m.length >= 16 && String(Number(m)) !== m) {
        return '"' + tag + m + '__"';
      }
      return m;
    }
  );
  const stringifyExact = (obj) =>
    JSON.stringify(obj).replace(/"__FLUXA_BIGINT_(-?\d+)__"/g, "$1");
  let doc;
  try {
    doc = JSON.parse(safeJson);
  } catch (_) {
    return {};
  }
  if (!doc || typeof doc !== "object") {
    return {};
  }
  const url = (input.request && typeof input.request.url === "string") ? input.request.url : (typeof input.url === "string" ? input.url : "");
  const isNonEmptyObj = (v) =>
    v !== null && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length > 0;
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
      if (!item || typeof item !== "object") return true;
      if (
        item.mblogtype === 1 ||
        isTruthyAd(item.ad_state) ||
        isTruthyAd(item.is_ad) ||
        isNonEmptyObj(item.promotion)
      ) {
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
    if (!Array.isArray(doc.cards)) return {};
    const adCardTypes = new Set([118, 178]);
    const filtered = doc.cards.filter((card) => {
      if (!card || typeof card !== "object") return true;
      const mblog = card.mblog && typeof card.mblog === "object" ? card.mblog : null;
      if (
        isNonEmptyObj(card.promotion) ||
        (mblog && (isNonEmptyObj(mblog.promotion) || mblog.mblogtype === 1)) ||
        adCardTypes.has(card.card_type)
      ) {
        return false;
      }
      return true;
    });
    if (filtered.length !== doc.cards.length) {
      doc.cards = filtered;
      changed = true;
    }
  } else if (url.includes("/2/comments/build_comments")) {
    if (!Array.isArray(doc.datas)) return {};
    const filtered = doc.datas.filter((item) => {
      if (!item || typeof item !== "object") return true;
      if (Object.prototype.hasOwnProperty.call(item, "adType")) return false;
      const inner = item.data && typeof item.data === "object" ? item.data : null;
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

  return changed ? { body: stringifyExact(doc) } : {};
}
