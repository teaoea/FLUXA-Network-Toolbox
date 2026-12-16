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
