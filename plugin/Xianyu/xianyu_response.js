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

  if (Array.isArray(doc.data.sections)) {
    const adTemplates = new Set(["fish_home_ad_card", "fish_home_yunying_card"]);
    const filtered = doc.data.sections.filter((sec) => {
      if (!sec || typeof sec !== "object") return true;
      if (sec.template && adTemplates.has(sec.template.name)) return false;
      if (sec.data && (isTruthyAd(sec.data.isAd) || isNonEmptyObj(sec.data.adInfo))) {
        return false;
      }
      return true;
    });
    if (filtered.length !== doc.data.sections.length) {
      doc.data.sections = filtered;
      changed = true;
    }
  }

  if (Array.isArray(doc.data.resultList)) {
    const filtered = doc.data.resultList.filter((entry) => {
      if (!entry || typeof entry !== "object") return true;
      const main =
        entry.data && entry.data.item && entry.data.item.main ? entry.data.item.main : null;
      if (!main || typeof main !== "object") return true;
      const ex = main.exContent;
      if (ex && (isTruthyAd(ex.isAd) || isNonEmptyObj(ex.adInfo))) {
        return false;
      }
      const clickArgs = main.clickParam && main.clickParam.args;
      if (clickArgs && isTruthyAd(clickArgs.is_ad)) {
        return false;
      }
      return true;
    });
    if (filtered.length !== doc.data.resultList.length) {
      doc.data.resultList = filtered;
      changed = true;
    }
  }

  return changed ? { body: stringifyExact(doc) } : {};
}
