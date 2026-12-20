/** @type {FluxaResponseHandler} */
(input) => {
  if (!input) {
    return {};
  }

  const reqUrl = input.request && typeof input.request.url === "string" ? input.request.url : "";
  const headers = Array.isArray(input.headers) ? input.headers : [];

  /** @param {string} target */
  const getHeader = (target) => {
    const lower = target.toLowerCase();
    for (const h of headers) {
      if (h && typeof h.name === "string" && h.name.toLowerCase() === lower) {
        return String(h.value || "").trim();
      }
    }
    return "";
  };

  const contentType = getHeader("content-type").toLowerCase();

  // ---------------------------------------------------------------------------
  // 1. 视频详情页 gRPC 响应（兼容 application/grpc 与 application/grpc+proto）
  // ---------------------------------------------------------------------------
  if (
    reqUrl.includes("/bilibili.app.viewunite.v1.View/") ||
    reqUrl.includes("/bilibili.app.view.v1.View/View")
  ) {
    if (contentType && !contentType.startsWith("application/grpc")) {
      return {};
    }
    if (typeof input.bodyBase64 !== "string" || !input.bodyBase64) {
      return {};
    }
    if (typeof $fluxa === "undefined" || !$fluxa.protobuf) {
      return {};
    }

    const grpcEncoding = getHeader("grpc-encoding");

    /**
     * 单步安全执行 gRPC Protobuf 编辑；任何结构不匹配或版本差异均原样回退，
     * 绝不中断视频流与评论区加载。
     * @param {string} current
     * @param {Omit<FluxaProtobufEditOptions, "format" | "encoding">} ops
     * @returns {string}
     */
    const tryEdit = (current, ops) => {
      try {
        /** @type {FluxaProtobufEditOptions} */
        const options = grpcEncoding
          ? Object.assign({ format: /** @type {const} */ ("grpc"), encoding: grpcEncoding }, ops)
          : Object.assign({ format: /** @type {const} */ ("grpc") }, ops);
        const next = $fluxa.protobuf.editBase64(current, options);
        return typeof next === "string" && next.length > 0 ? next : current;
      } catch (_) {
        return current;
      }
    };

    let bodyBase64 = input.bodyBase64;

    if (reqUrl.includes("/bilibili.app.viewunite.v1.View/View")) {
      // 1. 移除 ViewReply.cm (field 7，播放器下方广告横幅)
      bodyBase64 = tryEdit(bodyBase64, { "remove-fields": [7] });
      // 2. 过滤简介 Tab 内相关推荐广告卡（Tab.tab_module[1].introduction[2].modules[2].relates[22].cards[1]）
      bodyBase64 = tryEdit(bodyBase64, {
        "filter-messages": [
          { path: [5, 1, 2, 2, 22, 1], field: 1, equals: { varint: 5 }, mode: "remove-matching" },
          { path: [5, 1, 2, 2, 22, 1], field: 1, equals: { varint: 14 }, mode: "remove-matching" },
        ],
      });
    } else if (reqUrl.includes("/bilibili.app.viewunite.v1.View/RelatesFeed")) {
      // RelatesFeedReply.relates (field 1)，RelateCard.relate_card_type (5 = CM, 14 = CM_STOCK)
      bodyBase64 = tryEdit(bodyBase64, {
        "filter-messages": [
          { path: [1], field: 1, equals: { varint: 5 }, mode: "remove-matching" },
          { path: [1], field: 1, equals: { varint: 14 }, mode: "remove-matching" },
        ],
      });
    } else if (reqUrl.includes("/bilibili.app.view.v1.View/View")) {
      // 旧版 ViewReply：30 = cms, 31 = cm_config, 41 = cm_ipad
      bodyBase64 = tryEdit(bodyBase64, { "remove-fields": [30, 31, 41] });
      // 旧版 ViewReply.relates (field 10)，Relate.goto (field 11)
      bodyBase64 = tryEdit(bodyBase64, {
        "filter-messages": [
          { path: [10], field: 11, equals: { text: "cm" }, mode: "remove-matching" },
          { path: [10], field: 11, equals: { text: "ad_web_s" }, mode: "remove-matching" },
          { path: [10], field: 11, equals: { text: "ad_av" }, mode: "remove-matching" },
          { path: [10], field: 11, equals: { text: "ad_player" }, mode: "remove-matching" },
          { path: [10], field: 11, equals: { text: "ad" }, mode: "remove-matching" },
        ],
      });
    }

    return bodyBase64 !== input.bodyBase64 ? { bodyBase64 } : {};
  }

  // ---------------------------------------------------------------------------
  // 2. JSON 接口响应（开屏、推荐流、视频详情页、评论区、搜索发现页）
  // ---------------------------------------------------------------------------
  if (contentType && !contentType.includes("json")) {
    return {};
  }
  if (typeof input.body !== "string" || !input.body) {
    return {};
  }

  /** @param {string} name @param {boolean} fallback */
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

  // 关闭的开关对应的接口直接放行，避免无意义的 JSON 解析开销
  if (reqUrl.includes("/x/v2/reply/") && !readSwitch("移除评论区顶部广告", true)) {
    return {};
  }
  if (reqUrl.includes("/x/v2/search/square") && !readSwitch("隐藏搜索热搜与推荐", false)) {
    return {};
  }

  const raw = input.body;
  // 常规正文使用快速路径。大整数从原始字面量读取，写回时保持数字类型。
  const canUseRawJson = typeof JSON.rawJSON === "function";
  let useExact = canUseRawJson && /\d{16}/.test(raw);
  /** @param {unknown} obj */
  const stringifyExact = (obj) =>
    useExact
      ? JSON.stringify(obj, (_, v) => (typeof v === "bigint" ? JSON.rawJSON(String(v)) : v))
      : JSON.stringify(obj);
  /** @param {unknown} v @returns {v is Record<string, unknown>} */
  const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

  /** @type {unknown} */
  let doc;
  try {
    if (useExact) {
      try {
        doc = JSON.parse(raw, (_, v, ctx) => {
          if (typeof v !== "number" || Number.isSafeInteger(v)) return v;
          if (!ctx || typeof ctx.source !== "string") throw new Error("Missing JSON source");
          return /^-?\d+$/.test(ctx.source) ? BigInt(ctx.source) : JSON.rawJSON(ctx.source);
        });
      } catch (_) {
        useExact = false;
        doc = JSON.parse(raw);
      }
    } else {
      doc = JSON.parse(raw);
    }
  } catch (_) {
    return {};
  }
  if (!isObj(doc) || doc.code !== 0) {
    return {};
  }

  /** @param {unknown} v */
  const isNonEmptyObj = (v) => isObj(v) && Object.keys(v).length > 0;
  /** @param {unknown} v */
  const isTruthyAd = (v) => v === true || v === 1 || v === "1";
  let changed = false;

  if (reqUrl.includes("/x/v2/splash/")) {
    return {
      body: '{"code":0,"message":"0","ttl":1,"data":{"list":[],"show":[],"event_list":[],"keep_ids":[],"max_time":0}}',
    };
  } else if (reqUrl.includes("/x/v2/feed/index")) {
    const data = isObj(doc.data) ? doc.data : null;
    const items = data ? data.items : null;
    if (!data || !Array.isArray(items)) return {};
    const removeBannerAd = readSwitch("移除首页横幅广告", true);
    const keywords = readKeywords();
    /** @param {...unknown} fields */
    const hitsKeyword = (...fields) =>
      keywords.length > 0 &&
      fields.some((f) => typeof f === "string" && keywords.some((k) => f.toLowerCase().includes(k)));
    const cmCardTypes = new Set(["cm_v2", "cm_double_v9"]);
    const cmCardGotos = new Set([
      "ad_web_s",
      "ad_av",
      "ad_web_gif",
      "ad_player",
      "ad_inline_3d",
      "ad_inline_eggs",
      "ad_inline_av",
    ]);
    /** @type {unknown[]} */
    const next = [];
    for (const item of items) {
      if (!isObj(item)) {
        next.push(item);
        continue;
      }
      if (
        isTruthyAd(item.is_ad) ||
        isNonEmptyObj(item.ad_info) ||
        (typeof item.card_type === "string" &&
          cmCardTypes.has(item.card_type) &&
          typeof item.card_goto === "string" &&
          cmCardGotos.has(item.card_goto))
      ) {
        changed = true;
        continue;
      }
      const itemArgs = isObj(item.args) ? item.args : null;
      if (hitsKeyword(item.title, itemArgs ? itemArgs.up_name : undefined)) {
        changed = true;
        continue;
      }
      if (
        removeBannerAd &&
        item.card_type === "banner_v8" &&
        item.card_goto === "banner" &&
        Array.isArray(item.banner_item)
      ) {
        const filteredBanners = item.banner_item.filter(
          (b) => !(isObj(b) && b.type === "ad")
        );
        if (filteredBanners.length !== item.banner_item.length) {
          changed = true;
          item.banner_item = filteredBanners;
        }
        if (filteredBanners.length === 0) {
          changed = true;
          continue;
        }
      }
      next.push(item);
    }
    if (changed) {
      data.items = next;
    }
  } else if (reqUrl.includes("/x/v2/view")) {
    const data = isObj(doc.data) ? doc.data : null;
    if (!data) return {};
    for (const key of ["cms", "cm_config", "cm_ipad", "ad_info"]) {
      if (Object.prototype.hasOwnProperty.call(data, key)) {
        delete data[key];
        changed = true;
      }
    }
    if (Array.isArray(data.relates)) {
      const adGotos = new Set([
        "cm",
        "ad",
        "ad_web",
        "ad_web_s",
        "ad_av",
        "ad_player",
        "ad_inline_3d",
        "ad_inline_eggs",
        "ad_inline_av",
        "ad_web_gif",
      ]);
      const filtered = data.relates.filter((item) => {
        if (!isObj(item)) return true;
        if (
          isTruthyAd(item.is_ad) ||
          isNonEmptyObj(item.ad_info) ||
          isNonEmptyObj(item.cm) ||
          (typeof item.goto === "string" && adGotos.has(item.goto))
        ) {
          return false;
        }
        return true;
      });
      if (filtered.length !== data.relates.length) {
        data.relates = filtered;
        changed = true;
      }
    }
  } else if (reqUrl.includes("/x/v2/reply/")) {
    const data = isObj(doc.data) ? doc.data : null;
    if (!data) return {};
    if (isObj(data.top) && Object.prototype.hasOwnProperty.call(data.top, "ad")) {
      delete data.top.ad;
      changed = true;
    }
    for (const key of ["cm", "cm_info"]) {
      if (Object.prototype.hasOwnProperty.call(data, key)) {
        delete data[key];
        changed = true;
      }
    }
  } else if (reqUrl.includes("/x/v2/search/square")) {
    if (!Array.isArray(doc.data)) return {};
    const hideTypes = new Set(["trending", "recommend"]);
    const filtered = doc.data.filter(
      (item) => !(isObj(item) && typeof item.type === "string" && hideTypes.has(item.type))
    );
    if (filtered.length !== doc.data.length) {
      doc.data = filtered;
      changed = true;
    }
  }

  return changed ? { body: stringifyExact(doc) } : {};
}
