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
  if (!doc || typeof doc !== "object" || !Array.isArray(doc.data)) {
    return {};
  }
  const url = (input.request && typeof input.request.url === "string") ? input.request.url : (typeof input.url === "string" ? input.url : "");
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
      return true;
    });
    if (filtered.length !== doc.data.length) {
      doc.data = filtered;
      changed = true;
    }
  } else if (url.includes("/questions/")) {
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
