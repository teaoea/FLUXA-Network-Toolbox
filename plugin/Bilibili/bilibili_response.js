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
  if (!doc || typeof doc !== "object" || doc.code !== 0) {
    return {};
  }
  const url = (input.request && typeof input.request.url === "string") ? input.request.url : (typeof input.url === "string" ? input.url : "");
  const isNonEmptyObj = (v) =>
    v !== null && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length > 0;
  const isTruthyAd = (v) => v === true || v === 1 || v === "1";
  let changed = false;

  if (url.includes("/x/v2/feed/index")) {
    const items = doc.data && doc.data.items;
    if (!Array.isArray(items)) return {};
    const cmCardTypes = new Set(["cm_v2", "cm_double_v9"]);
    const cmCardGotos = new Set([
      "ad_web_s",
      "ad_av",
      "ad_web_gif",
      "ad_player",
      "ad_inline_3d",
      "ad_inline_eggs",
      "ad_inline_av",
    ]);
    const next = [];
    for (const item of items) {
      if (!item || typeof item !== "object") {
        next.push(item);
        continue;
      }
      if (
        isTruthyAd(item.is_ad) ||
        isNonEmptyObj(item.ad_info) ||
        (cmCardTypes.has(item.card_type) && cmCardGotos.has(item.card_goto))
      ) {
        changed = true;
        continue;
      }
      if (
        item.card_type === "banner_v8" &&
        item.card_goto === "banner" &&
        Array.isArray(item.banner_item)
      ) {
        const filteredBanners = item.banner_item.filter(
          (b) => !(b && typeof b === "object" && b.type === "ad")
        );
        if (filteredBanners.length !== item.banner_item.length) {
          changed = true;
          item.banner_item = filteredBanners;
        }
        if (item.banner_item.length === 0) {
          changed = true;
          continue;
        }
      }
      next.push(item);
    }
    if (changed) {
      doc.data.items = next;
    }
  } else if (url.includes("/x/v2/view")) {
    const data = doc.data;
    if (!data || typeof data !== "object") return {};
    for (const key of ["cms", "cm_config", "cm_ipad", "ad_info"]) {
      if (Object.prototype.hasOwnProperty.call(data, key)) {
        delete data[key];
        changed = true;
      }
    }
    if (Array.isArray(data.relates)) {
      const adGotos = new Set([
        "cm",
        "ad",
        "ad_web",
        "ad_web_s",
        "ad_av",
        "ad_player",
        "ad_inline_3d",
        "ad_inline_eggs",
        "ad_inline_av",
        "ad_web_gif",
      ]);
      const filtered = data.relates.filter((item) => {
        if (!item || typeof item !== "object") return true;
        if (
          isTruthyAd(item.is_ad) ||
          isNonEmptyObj(item.ad_info) ||
          isNonEmptyObj(item.cm) ||
          adGotos.has(item.goto)
        ) {
          return false;
        }
        return true;
      });
      if (filtered.length !== data.relates.length) {
        data.relates = filtered;
        changed = true;
      }
    }
  } else if (url.includes("/x/v2/reply/")) {
    const data = doc.data;
    if (!data || typeof data !== "object") return {};
    if (data.top && typeof data.top === "object" && Object.prototype.hasOwnProperty.call(data.top, "ad")) {
      delete data.top.ad;
      changed = true;
    }
    for (const key of ["cm", "cm_info"]) {
      if (Object.prototype.hasOwnProperty.call(data, key)) {
        delete data[key];
        changed = true;
      }
    }
  } else if (url.includes("/x/v2/search/square")) {
    if (!Array.isArray(doc.data)) return {};
    const hideTypes = new Set(["trending", "recommend"]);
    const filtered = doc.data.filter(
      (item) => !(item && typeof item === "object" && hideTypes.has(item.type))
    );
    if (filtered.length !== doc.data.length) {
      doc.data = filtered;
      changed = true;
    }
  }

  return changed ? { body: stringifyExact(doc) } : {};
}
