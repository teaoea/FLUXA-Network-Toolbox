(input) => {
  if (!input || typeof input.body !== "string" || !input.body) {
    return {};
  }
  const raw = input.body;
  // 常规正文使用快速路径。大整数从原始字面量读取，写回时保持数字类型。
  const exact = /\d{16}/.test(raw);
  const stringifyExact = obj => exact
    ? JSON.stringify(obj, (_, v) => typeof v === "bigint" ? JSON.rawJSON(String(v)) : v)
    : JSON.stringify(obj);
  let doc;
  try {
    doc = exact ? JSON.parse(raw, (_, v, ctx) => {
      if (typeof v !== "number" || Number.isSafeInteger(v)) return v;
      if (!ctx || typeof ctx.source !== "string") throw new Error("Missing JSON source");
      return /^-?\d+$/.test(ctx.source) ? BigInt(ctx.source) : JSON.rawJSON(ctx.source);
    }) : JSON.parse(raw);
  } catch (_) {
    return {};
  }
  if (!doc || typeof doc !== "object" || doc.code !== 200) {
    return {};
  }
  const blocks = doc.data && doc.data.blocks;
  if (!Array.isArray(blocks)) {
    return {};
  }
  let changed = false;
  const nextBlocks = [];
  for (const block of blocks) {
    if (!block || typeof block !== "object") {
      nextBlocks.push(block);
      continue;
    }
    if (block.blockCode === "HOMEPAGE_BLOCK_AD") {
      changed = true;
      continue;
    }
    if (
      block.blockCode === "HOMEPAGE_BANNER" &&
      block.extInfo &&
      Array.isArray(block.extInfo.banners)
    ) {
      const filtered = block.extInfo.banners.filter((banner) => {
        if (!banner || typeof banner !== "object") return true;
        if (banner.bannerBizType === "AD" || banner.bannerBizType === "ad") return false;
        if (Object.prototype.hasOwnProperty.call(banner, "adLocation")) return false;
        return true;
      });
      if (filtered.length !== block.extInfo.banners.length) {
        block.extInfo.banners = filtered;
        changed = true;
      }
    }
    nextBlocks.push(block);
  }
  if (!changed) {
    return {};
  }
  doc.data.blocks = nextBlocks;
  return { body: stringifyExact(doc) };
}
