// FLUXA QuickJS 同步响应脚本：仅处理 YouTube JSON 响应体。
// 用途：
// 1. /youtubei/v1/player：移除视频流广告位，并按「启用后台播放与画中画」控件补齐后台播放、小窗与画中画字段。
// 2. /youtubei/v1/browse、/search、/next：递归清理广告卡片，并按「移除 Shorts 短视频推荐」与「屏蔽关键词」控件过滤内容。
// 数据流：只读取 input.body、input.request.url 与 $fluxa 控件值，不读取凭据或请求头，无外部请求与持久化写入。
(input) => {
  if (!input || typeof input.body !== "string" || input.body.length === 0) {
    return {};
  }

  const raw = input.body;
  const exact = /\d{16}/.test(raw);
  const stringifyExact = (obj) =>
    exact
      ? JSON.stringify(obj, (_, v) => (typeof v === "bigint" ? JSON.rawJSON(String(v)) : v))
      : JSON.stringify(obj);

  let data;
  try {
    data = exact
      ? JSON.parse(raw, (_, v, ctx) => {
          if (typeof v !== "number" || Number.isSafeInteger(v)) return v;
          if (!ctx || typeof ctx.source !== "string") throw new Error("Missing JSON source");
          return /^-?\d+$/.test(ctx.source) ? BigInt(ctx.source) : JSON.rawJSON(ctx.source);
        })
      : JSON.parse(raw);
  } catch (_err) {
    return {};
  }

  if (!data || typeof data !== "object") {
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

  const enableBackground = readSwitch("启用后台播放与画中画", true);
  const hideShorts = readSwitch("移除 Shorts 短视频推荐", false);
  const keywords = readKeywords();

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

  const reqUrl = input.request && typeof input.request.url === "string" ? input.request.url : "";
  if (reqUrl.indexOf("/youtubei/v1/player") !== -1 && enableBackground) {
    if (!data.playabilityStatus || typeof data.playabilityStatus !== "object") {
      data.playabilityStatus = {};
      changed = true;
    }
    const ps = data.playabilityStatus;

    if (!ps.backgroundability || typeof ps.backgroundability !== "object") {
      ps.backgroundability = {};
      changed = true;
    }
    if (
      !ps.backgroundability.backgroundabilityRenderer ||
      typeof ps.backgroundability.backgroundabilityRenderer !== "object"
    ) {
      ps.backgroundability.backgroundabilityRenderer = {};
      changed = true;
    }
    if (ps.backgroundability.backgroundabilityRenderer.playableInBackground !== true) {
      ps.backgroundability.backgroundabilityRenderer.playableInBackground = true;
      changed = true;
    }

    if (!ps.miniplayer || typeof ps.miniplayer !== "object") {
      ps.miniplayer = {};
      changed = true;
    }
    if (!ps.miniplayer.miniplayerRenderer || typeof ps.miniplayer.miniplayerRenderer !== "object") {
      ps.miniplayer.miniplayerRenderer = {};
      changed = true;
    }
    if (ps.miniplayer.miniplayerRenderer.playbackMode !== "PLAYBACK_MODE_ALLOW") {
      ps.miniplayer.miniplayerRenderer.playbackMode = "PLAYBACK_MODE_ALLOW";
      changed = true;
    }

    if (!ps.pip || typeof ps.pip !== "object") {
      ps.pip = {};
      changed = true;
    }
    if (!ps.pip.pipRenderer || typeof ps.pip.pipRenderer !== "object") {
      ps.pip.pipRenderer = {};
      changed = true;
    }
    if (ps.pip.pipRenderer.playableInPip !== true) {
      ps.pip.pipRenderer.playableInPip = true;
      changed = true;
    }
  }

  const extractText = (field) => {
    if (!field) return "";
    if (typeof field === "string") return field;
    if (typeof field.simpleText === "string") return field.simpleText;
    if (Array.isArray(field.runs)) {
      return field.runs.map((r) => (r && typeof r.text === "string" ? r.text : "")).join("");
    }
    return "";
  };

  const matchesKeyword = (video) => {
    if (keywords.length === 0 || !video || typeof video !== "object") return false;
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

  const isFilteredCard = (node) => {
    if (!node || typeof node !== "object" || Array.isArray(node)) {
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
      node.richShelfRenderer &&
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
      node.richItemRenderer &&
      node.richItemRenderer.content &&
      isFilteredCard(node.richItemRenderer.content)
    ) {
      return true;
    }
    if (
      node.richSectionRenderer &&
      node.richSectionRenderer.content &&
      isFilteredCard(node.richSectionRenderer.content)
    ) {
      return true;
    }
    return false;
  };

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

  return changed ? { body: stringifyExact(data) } : {};
}
