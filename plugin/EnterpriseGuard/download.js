/** @type {FluxaResponseHandler} */
(input) => {
  if (input.request.method !== "GET" || input.status !== 200 ||
      !/^http:\/\/workspace\.example\.test\/download(?:\?.*)?$/.test(input.request.url)) return {};
  // 只信任企业下载服务返回的扫描清单，不使用客户端提交的判断结果。
  let verdict = "unreadable";
  try {
    const manifest = /** @type {Record<string, unknown>} */ (JSON.parse(input.body || ""));
    verdict = manifest?.verdict === "malicious" ? "malicious" : "unknown-or-invalid";
    if (manifest && manifest.verdict === "clean" && typeof manifest.id === "string" &&
        /^[a-zA-Z0-9_-]+$/.test(manifest.id) && Object.keys(manifest).length === 2) return {};
  } catch { /* 清单不可读时拒绝发放下载标识 */ }
  const time = Date.now();
  const event = time.toString(36) + "-" + Math.random().toString(36).slice(2, 13);
  $fluxa.log?.warn(JSON.stringify({
    plugin: "EnterpriseGuard", event, time, phase: "response", method: "GET",
    path: "/download", status: 403, action: "deny", reason: "download-denied",
    evidence: {verdict, expected: "clean"}
  }));
  return {status: 403, headers: [
    {name: "Content-Type", value: "application/json; charset=utf-8"},
    {name: "Cache-Control", value: "no-store"}, {name: "X-Policy-Event", value: event}
  ], body: '{"error":"download_denied"}'};
}
