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
  if (!doc || typeof doc !== "object" || !doc.data || typeof doc.data !== "object") {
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
  const removeReplyPromo = readSwitch("移除回复区推广", true);
  const keywords = readKeywords();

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
  const hitsKeywordEntry = (entry) => {
    if (keywords.length === 0 || !entry || typeof entry !== "object") return false;
    const result =
      entry.content &&
      entry.content.itemContent &&
      entry.content.itemContent.tweet_results &&
      entry.content.itemContent.tweet_results.result;
    if (!result || typeof result !== "object") return false;
    const text =
      (result.legacy && typeof result.legacy.full_text === "string" ? result.legacy.full_text : "") ||
      (result.note_tweet &&
      result.note_tweet.note_tweet_results &&
      result.note_tweet.note_tweet_results.result &&
      typeof result.note_tweet.note_tweet_results.result.text === "string"
        ? result.note_tweet.note_tweet_results.result.text
        : "");
    return text.length > 0 && keywords.some((k) => text.toLowerCase().includes(k));
  };

  let changed = false;
  const filterInstructions = (instructions, checkKeywords) => {
    if (!Array.isArray(instructions)) return;
    for (const inst of instructions) {
      if (
        inst &&
        typeof inst === "object" &&
        inst.type === "TimelineAddEntries" &&
        Array.isArray(inst.entries)
      ) {
        const filtered = inst.entries.filter(
          (entry) => !isPromotedEntry(entry) && !(checkKeywords && hitsKeywordEntry(entry))
        );
        if (filtered.length !== inst.entries.length) {
          inst.entries = filtered;
          changed = true;
        }
      }
    }
  };

  const d = doc.data;
  if (d.home && d.home.home_timeline_urt) {
    filterInstructions(d.home.home_timeline_urt.instructions, true);
  }
  if (
    d.search_by_raw_query &&
    d.search_by_raw_query.search_timeline &&
    d.search_by_raw_query.search_timeline.timeline
  ) {
    filterInstructions(d.search_by_raw_query.search_timeline.timeline.instructions, true);
  }
  if (removeReplyPromo && d.threaded_conversation_with_injections_v2) {
    filterInstructions(d.threaded_conversation_with_injections_v2.instructions, false);
  }

  return changed ? { body: stringifyExact(doc) } : {};
}
