/** @type {FluxaResponseHandler} */
(input) => {
  if (!input || typeof input.bodyBase64 !== "string" || !input.bodyBase64) {
    return {};
  }
  if (typeof $fluxa === "undefined" || !$fluxa.protobuf) {
    return {};
  }

  const reqUrl = input.request && typeof input.request.url === "string" ? input.request.url : "";
  const headers = Array.isArray(input.headers) ? input.headers : [];
  let grpcEncoding = "";
  for (const h of headers) {
    if (h && typeof h.name === "string" && h.name.toLowerCase() === "grpc-encoding") {
      grpcEncoding = String(h.value || "").trim();
      break;
    }
  }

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
    //    独立 try/catch 兜底，避免客户端 proto 迭代影响视频流与评论 Tab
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
