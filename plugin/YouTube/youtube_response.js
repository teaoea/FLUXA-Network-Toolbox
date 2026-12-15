// FLUXA QuickJS 同步响应脚本：仅处理 YouTube JSON 响应体。
// 用途：
// 1. /youtubei/v1/player：移除视频流广告位并补齐后台播放、小窗与画中画字段。
// 2. /youtubei/v1/browse、/search、/next：递归清理任意层级的推广与广告卡片。
// 数据流：只读取 input.body 与 input.request.url，不读取凭据或请求头，无外部请求与持久化写入。
(input) => {
  if (!input || typeof input.body !== "string" || input.body.length === 0) {
    return {};
  }

  let data;
  try {
    data = JSON.parse(input.body);
  } catch (_err) {
    return {};
  }

  if (!data || typeof data !== "object") {
    return {};
  }

  const AD_TOP_KEYS = [
    "adPlacements",
    "playerAds",
    "adSlots",
    "adBreakHeartbeatParams"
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
    "primetimePromoRenderer"
  ]);

  let changed = false;

  for (const key of AD_TOP_KEYS) {
    if (Object.prototype.hasOwnProperty.call(data, key)) {
      delete data[key];
      changed = true;
    }
  }

  const reqUrl = input.request && typeof input.request.url === "string" ? input.request.url : "";
  if (reqUrl.indexOf("/youtubei/v1/player") !== -1) {
    if (!data.playabilityStatus || typeof data.playabilityStatus !== "object") {
      data.playabilityStatus = {};
      changed = true;
    }
    const ps = data.playabilityStatus;

    if (!ps.backgroundability || typeof ps.backgroundability !== "object") {
      ps.backgroundability = {};
      changed = true;
    }
    if (!ps.backgroundability.backgroundabilityRenderer || typeof ps.backgroundability.backgroundabilityRenderer !== "object") {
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

  const isAdCard = (node) => {
    if (!node || typeof node !== "object" || Array.isArray(node)) {
      return false;
    }
    for (const k of Object.keys(node)) {
      if (AD_RENDERER_KEYS.has(k)) {
        return true;
      }
    }
    if (node.richItemRenderer && node.richItemRenderer.content && isAdCard(node.richItemRenderer.content)) {
      return true;
    }
    if (node.richSectionRenderer && node.richSectionRenderer.content && isAdCard(node.richSectionRenderer.content)) {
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
        if (isAdCard(item)) {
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
      if (AD_RENDERER_KEYS.has(key)) {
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
