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
  const isPromotedEntry = (entry) => {
    if (!entry || typeof entry !== "object") return false;
    const content = entry.content;
    if (!content || typeof content !== "object") return false;
    if (content.itemContent && isNonEmptyObj(content.itemContent.promotedMetadata)) {
      return true;
    }
    const injectionType =
      content.clientEventInfo &&
      content.clientEventInfo.details &&
      content.clientEventInfo.details.timelinesDetails &&
      content.clientEventInfo.details.timelinesDetails.injectionType;
    return injectionType === "Promoted" || injectionType === "Ads";
  };

  let changed = false;
  const filterInstructions = (instructions) => {
    if (!Array.isArray(instructions)) return;
    for (const inst of instructions) {
      if (
        inst &&
        typeof inst === "object" &&
        inst.type === "TimelineAddEntries" &&
        Array.isArray(inst.entries)
      ) {
        const filtered = inst.entries.filter((entry) => !isPromotedEntry(entry));
        if (filtered.length !== inst.entries.length) {
          inst.entries = filtered;
          changed = true;
        }
      }
    }
  };

  const d = doc.data;
  if (d.home && d.home.home_timeline_urt) {
    filterInstructions(d.home.home_timeline_urt.instructions);
  }
  if (
    d.search_by_raw_query &&
    d.search_by_raw_query.search_timeline &&
    d.search_by_raw_query.search_timeline.timeline
  ) {
    filterInstructions(d.search_by_raw_query.search_timeline.timeline.instructions);
  }
  if (d.threaded_conversation_with_injections_v2) {
    filterInstructions(d.threaded_conversation_with_injections_v2.instructions);
  }

  return changed ? { body: stringifyExact(doc) } : {};
}
