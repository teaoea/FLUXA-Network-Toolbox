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
  if (!doc || typeof doc !== "object" || !doc.data || typeof doc.data !== "object") {
    return {};
  }
  const isNonEmptyObj = (v) =>
    v !== null && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length > 0;
  const isTruthyAd = (v) => v === true || v === 1 || v === "1" || v === "true";
  let changed = false;

  if (doc.data.containers && typeof doc.data.containers === "object") {
    for (const key of ["splash_home_base", "main_home_pop"]) {
      if (Object.prototype.hasOwnProperty.call(doc.data.containers, key)) {
        delete doc.data.containers[key];
        changed = true;
      }
    }
  }
  if (Array.isArray(doc.data.itemsArray)) {
    const filtered = doc.data.itemsArray.filter((item) => {
      if (!item || typeof item !== "object") return true;
      if (
        isTruthyAd(item.isP4p) ||
        isNonEmptyObj(item.adInfo) ||
        Object.prototype.hasOwnProperty.call(item, "p4pUrl")
      ) {
        return false;
      }
      return true;
    });
    if (filtered.length !== doc.data.itemsArray.length) {
      doc.data.itemsArray = filtered;
      changed = true;
    }
  }

  return changed ? { body: stringifyExact(doc) } : {};
}
