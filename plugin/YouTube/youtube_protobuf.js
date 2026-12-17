/** @type {FluxaResponseHandler} */
(input) => {
  if (!input || typeof input.bodyBase64 !== "string" || !input.bodyBase64) {
    return {};
  }
  if (typeof $fluxa === "undefined" || !$fluxa.protobuf) {
    return {};
  }

  const readSwitch = (/** @type {string} */ name, /** @type {boolean} */ fallback) => {
    const v = $fluxa.switch ? $fluxa.switch.name(name) : undefined;
    return typeof v === "boolean" ? v : fallback;
  };
  const enableBackground = readSwitch("启用后台播放与画中画", true);

  /** @type {FluxaProtobufEditOptions} */
  const options = enableBackground
    ? {
        format: "message",
        // 7=adPlacements, 10=playerAds, 42=adSlots, 43=adBreakHeartbeatParams
        "remove-fields": [7, 10, 42, 43],
        // 2.11.64657230.1 = playableInBackground, 2.21.151635310.1 = miniplayer playbackMode
        "set-fields": [
          { path: [2, 11, 64657230, 1], value: { varint: 1 } },
          { path: [2, 21, 151635310, 1], value: { varint: 1 } },
        ],
      }
    : {
        format: "message",
        "remove-fields": [7, 10, 42, 43],
      };

  try {
    const bodyBase64 = $fluxa.protobuf.editBase64(input.bodyBase64, options);
    return typeof bodyBase64 === "string" && bodyBase64 !== input.bodyBase64 ? { bodyBase64 } : {};
  } catch (_) {
    return {};
  }
}
