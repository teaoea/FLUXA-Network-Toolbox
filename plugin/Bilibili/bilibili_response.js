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
  if (!isObj(doc) || doc.code !== 0) {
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
  const removeBannerAd = readSwitch("移除首页横幅广告", true);
  const removeReplyAd = readSwitch("移除评论区顶部广告", true);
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

  if (url.includes("/x/v2/feed/index")) {
    const data = isObj(doc.data) ? doc.data : null;
    const items = data ? data.items : null;
    if (!data || !Array.isArray(items)) return {};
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
    /** @type {unknown[]} */
    const next = [];
    for (const item of items) {
      if (!isObj(item)) {
        next.push(item);
        continue;
      }
      if (
        isTruthyAd(item.is_ad) ||
        isNonEmptyObj(item.ad_info) ||
        (typeof item.card_type === "string" &&
          cmCardTypes.has(item.card_type) &&
          typeof item.card_goto === "string" &&
          cmCardGotos.has(item.card_goto))
      ) {
        changed = true;
        continue;
      }
      const itemArgs = isObj(item.args) ? item.args : null;
      if (hitsKeyword(item.title, itemArgs ? itemArgs.up_name : undefined)) {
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
          (b) => !(isObj(b) && b.type === "ad")
        );
        if (filteredBanners.length !== item.banner_item.length) {
          changed = true;
          item.banner_item = filteredBanners;
        }
        if (filteredBanners.length === 0) {
          changed = true;
          continue;
        }
      }
      next.push(item);
    }
    if (changed) {
      data.items = next;
    }
  } else if (url.includes("/x/v2/view")) {
    const data = isObj(doc.data) ? doc.data : null;
    if (!data) return {};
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
        if (!isObj(item)) return true;
        if (
          isTruthyAd(item.is_ad) ||
          isNonEmptyObj(item.ad_info) ||
          isNonEmptyObj(item.cm) ||
          (typeof item.goto === "string" && adGotos.has(item.goto))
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
    const data = isObj(doc.data) ? doc.data : null;
    if (!data) return {};
    if (isObj(data.top) && Object.prototype.hasOwnProperty.call(data.top, "ad")) {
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
      (item) => !(isObj(item) && typeof item.type === "string" && hideTypes.has(item.type))
    );
    if (filtered.length !== doc.data.length) {
      doc.data = filtered;
      changed = true;
    }
  }

  return changed ? { body: stringifyExact(doc) } : {};
}
