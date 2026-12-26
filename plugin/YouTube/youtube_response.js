// FLUXA QuickJS 同步响应脚本：仅处理 YouTube JSON 响应体。
// 用途：
// 1. /youtubei/v1/player：移除视频流广告位，并按「启用后台播放与画中画」控件补齐后台播放、小窗与画中画字段。
// 2. /youtubei/v1/browse、/search、/next：递归清理广告卡片，并按「移除 Shorts 短视频推荐」与「屏蔽关键词」控件过滤内容。
// 数据流：只读取 input.body、input.request.url 与 $fluxa 控件值，不读取凭据或请求头，无外部请求与持久化写入。
/** @type {FluxaResponseHandler} */
(input) => {
  if (input.status !== 200 || !input.body) return {};
  const raw = input.body;
  // 大整数和大指数按 QuickJS 提供的原文写回，避免转成浮点数或字符串。
  const exact = /\d{16}|\d[eE][+-]?\d{2}/.test(raw);
  /** @param {unknown} v @returns {v is Record<string, unknown>} */
  const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v) && !JSON.isRawJSON(v);

  /** @type {unknown} */
  let data;
  try {
    data = exact
      ? JSON.parse(raw, (_, v, ctx) => {
          if (typeof v !== "number" || Number.isSafeInteger(v)) return v;
          if (!ctx?.source) throw new Error("Missing JSON source");
          return JSON.rawJSON(ctx.source);
        })
      : JSON.parse(raw);
  } catch (_err) {
    return {};
  }

  if (!isObj(data)) {
    return {};
  }

  const enableBackground = $fluxa.switch.name("启用后台播放与画中画") ?? true;
  const hideShorts = $fluxa.switch.name("移除 Shorts 短视频推荐") ?? false;
  const keywords = ($fluxa.input.name("屏蔽关键词") ?? [])
    .flatMap(line => line.split(/[,，\n]/))
    .map(word => word.trim().toLowerCase()).filter(Boolean);

  const AD_TOP_KEYS = [
    "adPlacements",
    "playerAds",
    "adSlots",
    "adBreakHeartbeatParams",
  ];
  const AD_RENDERER_KEYS = new Set([
    "adSlotRenderer",
    "promotedSparklesWebRenderer",
    "promotedSparklesTextSearchRenderer",
    "promotedVideoRenderer",
    "compactPromotedVideoRenderer",
    "inFeedAdLayoutRenderer",
    "statementBannerRenderer",
    "bannerPromoRenderer",
    "primetimePromoRenderer",
  ]);
  const SHORTS_RENDERER_KEYS = new Set(["reelShelfRenderer", "reelItemRenderer"]);

  let changed = false;

  for (const key of AD_TOP_KEYS) {
    if (Object.prototype.hasOwnProperty.call(data, key)) {
      delete data[key];
      changed = true;
    }
  }

  /** @param {Record<string, unknown>} parent @param {string} key @returns {Record<string, unknown>} */
  const ensureObj = (parent, key) => {
    const cur = parent[key];
    if (isObj(cur)) {
      return cur;
    }
    /** @type {Record<string, unknown>} */
    const next = {};
    parent[key] = next;
    changed = true;
    return next;
  };

  const reqUrl = input.request && typeof input.request.url === "string" ? input.request.url : "";
  if (reqUrl.indexOf("/youtubei/v1/player") !== -1 && enableBackground) {
    const ps = ensureObj(data, "playabilityStatus");
    const bg = ensureObj(ps, "backgroundability");
    const bgRenderer = ensureObj(bg, "backgroundabilityRenderer");
    if (bgRenderer.playableInBackground !== true) {
      bgRenderer.playableInBackground = true;
      changed = true;
    }

    const mini = ensureObj(ps, "miniplayer");
    const miniRenderer = ensureObj(mini, "miniplayerRenderer");
    if (miniRenderer.playbackMode !== "PLAYBACK_MODE_ALLOW") {
      miniRenderer.playbackMode = "PLAYBACK_MODE_ALLOW";
      changed = true;
    }

    const pip = ensureObj(ps, "pip");
    const pipRenderer = ensureObj(pip, "pipRenderer");
    if (pipRenderer.playableInPip !== true) {
      pipRenderer.playableInPip = true;
      changed = true;
    }
  }

  /** @param {unknown} field */
  const extractText = (field) => {
    if (!field) return "";
    if (typeof field === "string") return field;
    if (!isObj(field)) return "";
    if (typeof field.simpleText === "string") return field.simpleText;
    if (Array.isArray(field.runs)) {
      return field.runs.map((r) => (isObj(r) && typeof r.text === "string" ? r.text : "")).join("");
    }
    return "";
  };

  /** @param {unknown} video */
  const matchesKeyword = (video) => {
    if (keywords.length === 0 || !isObj(video)) return false;
    const text = [
      extractText(video.title),
      extractText(video.ownerText),
      extractText(video.longBylineText),
      extractText(video.shortBylineText),
    ]
      .join(" ")
      .toLowerCase();
    return text.length > 0 && keywords.some((k) => text.includes(k));
  };

  /** @param {unknown} node @returns {boolean} */
  const isFilteredCard = (node) => {
    if (!isObj(node)) {
      return false;
    }
    for (const k of Object.keys(node)) {
      if (AD_RENDERER_KEYS.has(k)) {
        return true;
      }
      if (hideShorts && SHORTS_RENDERER_KEYS.has(k)) {
        return true;
      }
    }
    if (
      hideShorts &&
      isObj(node.richShelfRenderer) &&
      extractText(node.richShelfRenderer.title).toLowerCase().includes("shorts")
    ) {
      return true;
    }
    if (keywords.length > 0) {
      if (matchesKeyword(node.videoRenderer) || matchesKeyword(node.compactVideoRenderer)) {
        return true;
      }
    }
    if (
      isObj(node.richItemRenderer) &&
      node.richItemRenderer.content &&
      isFilteredCard(node.richItemRenderer.content)
    ) {
      return true;
    }
    if (
      isObj(node.richSectionRenderer) &&
      node.richSectionRenderer.content &&
      isFilteredCard(node.richSectionRenderer.content)
    ) {
      return true;
    }
    return false;
  };

  /** @param {unknown} node @param {number} depth */
  const pruneAds = (node, depth) => {
    if (!node || typeof node !== "object" || depth > 24) {
      return;
    }
    if (Array.isArray(node)) {
      let writeIdx = 0;
      for (let i = 0; i < node.length; i++) {
        const item = node[i];
        if (isFilteredCard(item)) {
          changed = true;
          continue;
        }
        pruneAds(item, depth + 1);
        node[writeIdx++] = item;
      }
      if (writeIdx !== node.length) {
        node.length = writeIdx;
      }
      return;
    }
    if (!isObj(node)) {
      return;
    }
    for (const key of Object.keys(node)) {
      if (AD_RENDERER_KEYS.has(key) || (hideShorts && SHORTS_RENDERER_KEYS.has(key))) {
        delete node[key];
        changed = true;
      } else {
        pruneAds(node[key], depth + 1);
      }
    }
  };

  if (
    reqUrl.indexOf("/youtubei/v1/browse") !== -1 ||
    reqUrl.indexOf("/youtubei/v1/search") !== -1 ||
    reqUrl.indexOf("/youtubei/v1/next") !== -1
  ) {
    pruneAds(data, 0);
  }

  return changed ? { body: JSON.stringify(data) } : {};
}
