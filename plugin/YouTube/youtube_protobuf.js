/** @type {FluxaResponseHandler} */
(input) => {
  if (!input || typeof input.bodyBase64 !== "string" || !input.bodyBase64) {
    return {};
  }
  const enableBackground = $fluxa.switch.name("启用后台播放与画中画") ?? true;
  /** @type {FluxaProtobufEditOptions} */
  const options = {
    format: "message",
    // 7=adPlacements, 10=playerAds, 42=adSlots, 43=adBreakHeartbeatParams
    "remove-fields": [7, 10, 42, 43],
    // 仅在用户启用时写入后台播放和小窗播放模式。
    ...(enableBackground ? {
      "set-fields": [
        { path: [2, 11, 64657230, 1], value: { varint: 1 } },
        { path: [2, 21, 151635310, 1], value: { varint: 1 } },
      ],
    } : {}),
  };

  try {
    const bodyBase64 = $fluxa.protobuf.editBase64(input.bodyBase64, options);
    return typeof bodyBase64 === "string" && bodyBase64 !== input.bodyBase64 ? { bodyBase64 } : {};
  } catch (_) {
    return {};
  }
}
