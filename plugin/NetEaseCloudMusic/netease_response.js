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
  if (!isObj(doc) || doc.code !== 200) {
    return {};
  }
  const removeBannerAd = $fluxa.switch.name("移除发现页广告横幅") ?? true;
  const keywords = ($fluxa.input.name("屏蔽关键词") ?? [])
    .flatMap(line => line.split(/[,，\n]/))
    .map(word => word.trim().toLowerCase()).filter(Boolean);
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
  return { body: JSON.stringify(doc) };
}
