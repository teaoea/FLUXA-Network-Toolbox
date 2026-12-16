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
  if (!isObj(doc) || doc.code !== 200) {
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
  const removeBannerAd = readSwitch("移除发现页广告横幅", true);
  const keywords = readKeywords();
  /** @param {...unknown} fields */
  const hitsKeyword = (...fields) =>
    keywords.length > 0 &&
    fields.some((f) => typeof f === "string" && keywords.some((k) => f.toLowerCase().includes(k)));

  const data = isObj(doc.data) ? doc.data : null;
  const blocks = data ? data.blocks : null;
  if (!data || !Array.isArray(blocks)) {
    return {};
  }
  let changed = false;
  /** @type {unknown[]} */
  const nextBlocks = [];
  for (const block of blocks) {
    if (!isObj(block)) {
      nextBlocks.push(block);
      continue;
    }
    if (removeBannerAd && block.blockCode === "HOMEPAGE_BLOCK_AD") {
      changed = true;
      continue;
    }
    if (block.blockCode === "HOMEPAGE_BANNER" && isObj(block.extInfo) && Array.isArray(block.extInfo.banners)) {
      const banners = block.extInfo.banners;
      const filtered = banners.filter((banner) => {
        if (!isObj(banner)) return true;
        if (removeBannerAd) {
          if (banner.bannerBizType === "AD" || banner.bannerBizType === "ad") return false;
          if (Object.prototype.hasOwnProperty.call(banner, "adLocation")) return false;
        }
        if (hitsKeyword(banner.typeTitle, banner.title)) return false;
        return true;
      });
      if (filtered.length !== banners.length) {
        block.extInfo.banners = filtered;
        changed = true;
      }
    }
    nextBlocks.push(block);
  }
  if (!changed) {
    return {};
  }
  data.blocks = nextBlocks;
  return { body: stringifyExact(doc) };
}
