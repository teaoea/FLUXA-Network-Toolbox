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
  if (!doc || typeof doc !== "object" || doc.code !== 0) {
    return {};
  }
  const isNonEmptyObj = (v) =>
    v !== null && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length > 0;
  const isTruthyAd = (v) => v === true || v === 1 || v === "1";
  let changed = false;

  if (Array.isArray(doc.data)) {
    const filtered = doc.data.filter((item) => {
      if (!item || typeof item !== "object") return true;
      return !(isTruthyAd(item.is_ads) || isNonEmptyObj(item.ads_info));
    });
    if (filtered.length !== doc.data.length) {
      doc.data = filtered;
      changed = true;
    }
  } else if (doc.data && Array.isArray(doc.data.items)) {
    const filtered = doc.data.items.filter((item) => {
      if (!item || typeof item !== "object") return true;
      return !(
        item.model_type === "ads" ||
        isNonEmptyObj(item.ads) ||
        isTruthyAd(item.is_ads)
      );
    });
    if (filtered.length !== doc.data.items.length) {
      doc.data.items = filtered;
      changed = true;
    }
  }

  return changed ? { body: stringifyExact(doc) } : {};
}
