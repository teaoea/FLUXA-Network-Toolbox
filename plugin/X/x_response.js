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
  if (!isObj(doc) || !isObj(doc.data)) {
    return {};
  }
  const d = doc.data;
  const removeReplyPromo = $fluxa.switch.name("移除回复区推广") ?? true;
  const keywords = ($fluxa.input.name("屏蔽关键词") ?? [])
    .flatMap(line => line.split(/[,，\n]/))
    .map(word => word.trim().toLowerCase()).filter(Boolean);

  /** @param {unknown} v */
  const isNonEmptyObj = (v) => isObj(v) && Object.keys(v).length > 0;
  /** @param {unknown} entry */
  const isPromotedEntry = (entry) => {
    if (!isObj(entry)) return false;
    const content = isObj(entry.content) ? entry.content : null;
    if (!content) return false;
    if (isObj(content.itemContent) && isNonEmptyObj(content.itemContent.promotedMetadata)) {
      return true;
    }
    const eventInfo = isObj(content.clientEventInfo) ? content.clientEventInfo : null;
    const details = eventInfo && isObj(eventInfo.details) ? eventInfo.details : null;
    const tlDetails = details && isObj(details.timelinesDetails) ? details.timelinesDetails : null;
    const injectionType = tlDetails ? tlDetails.injectionType : undefined;
    return injectionType === "Promoted" || injectionType === "Ads";
  };
  /** @param {unknown} entry */
  const hitsKeywordEntry = (entry) => {
    if (keywords.length === 0 || !isObj(entry)) return false;
    const content = isObj(entry.content) ? entry.content : null;
    const itemContent = content && isObj(content.itemContent) ? content.itemContent : null;
    const tweetResults = itemContent && isObj(itemContent.tweet_results) ? itemContent.tweet_results : null;
    const result = tweetResults && isObj(tweetResults.result) ? tweetResults.result : null;
    if (!result) return false;
    const legacy = isObj(result.legacy) ? result.legacy : null;
    const noteTweet = isObj(result.note_tweet) ? result.note_tweet : null;
    const noteResults = noteTweet && isObj(noteTweet.note_tweet_results) ? noteTweet.note_tweet_results : null;
    const noteResult = noteResults && isObj(noteResults.result) ? noteResults.result : null;
    const text =
      (legacy && typeof legacy.full_text === "string" ? legacy.full_text : "") ||
      (noteResult && typeof noteResult.text === "string" ? noteResult.text : "");
    return text.length > 0 && keywords.some((k) => text.toLowerCase().includes(k));
  };

  let changed = false;
  /** @param {unknown} instructions @param {boolean} checkKeywords */
  const filterInstructions = (instructions, checkKeywords) => {
    if (!Array.isArray(instructions)) return;
    for (const inst of instructions) {
      if (isObj(inst) && inst.type === "TimelineAddEntries" && Array.isArray(inst.entries)) {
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

  if (isObj(d.home) && isObj(d.home.home_timeline_urt)) {
    filterInstructions(d.home.home_timeline_urt.instructions, true);
  }
  if (
    isObj(d.search_by_raw_query) &&
    isObj(d.search_by_raw_query.search_timeline) &&
    isObj(d.search_by_raw_query.search_timeline.timeline)
  ) {
    filterInstructions(d.search_by_raw_query.search_timeline.timeline.instructions, true);
  }
  if (removeReplyPromo && isObj(d.threaded_conversation_with_injections_v2)) {
    filterInstructions(d.threaded_conversation_with_injections_v2.instructions, false);
  }

  return changed ? { body: JSON.stringify(doc) } : {};
}
