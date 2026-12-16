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
  if (!doc || typeof doc !== "object" || doc.code !== 0) {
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
  const removeBannerAd = readSwitch("移除首页横幅广告", true);
  const removeReplyAd = readSwitch("移除评论区顶部广告", true);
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
      if (hitsKeyword(item.title, item.args && item.args.up_name)) {
        changed = true;
        continue;
      }
      if (
        removeBannerAd &&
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
    if (!removeReplyAd) return {};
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
