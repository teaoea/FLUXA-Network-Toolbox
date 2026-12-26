/** @type {FluxaRequestHandler} */
(input) => {
  const route = /^http:\/\/workspace\.example\.test\/(upload|ai|api|open)(?:\?.*)?$/.exec(input.url);
  if (!route || input.method !== "POST") return {};
  /**
   * @param {string} reason
   * @param {Record<string, unknown>} [evidence]
   */
  const deny = (reason, evidence = {}) => {
    const time = Date.now();
    const event = time.toString(36) + "-" + Math.random().toString(36).slice(2, 13);
    const warning = reason === "phishing";
    $fluxa.log?.warn(JSON.stringify({
      plugin: "EnterpriseGuard", event, time, phase: "request", method: "POST",
      path: "/" + route[1], status: 403, action: warning ? "warn-and-deny" : "deny",
      reason, evidence
    }));
    return { response: {
      status: 403,
      headers: [{name: "Content-Type", value: (warning ? "text/html" : "text/plain") + "; charset=utf-8"},
                {name: "Cache-Control", value: "no-store"}, {name: "X-Policy-Event", value: event}],
      body: warning
        ? '<!doctype html><meta charset="utf-8"><title>风险提示</title><h1>疑似钓鱼页面</h1><p>访问已停止，请联系管理员核实。事件编号 ' + event + '</p>'
        : "操作已被企业内容策略拒绝。事件编号 " + event
    }};
  };
  /** @type {unknown} */
  let obj;
  try { obj = JSON.parse(input.body || ""); } catch { return deny("invalid-json"); }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return deny("invalid-format");
  const doc = /** @type {Record<string, unknown>} */ (obj);
  const keys = Object.keys(doc);
  // 企业应用明确的请求结构，禁止附加未检查的业务字段。
  if (route[1] === "api") {
    const evidence = {
      operation: doc.operation === "list" ? "list" : (doc.operation === undefined ? "missing" : "unapproved"),
      limit: typeof doc.limit === "number" && Number.isSafeInteger(doc.limit) ? doc.limit : typeof doc.limit,
      unexpectedFields: keys.filter(k => k !== "operation" && k !== "limit").length,
      expected: { operation: "list", limit: "integer 1..100", unexpectedFields: 0 }
    };
    if (evidence.unexpectedFields) return deny("api-unexpected-fields", evidence);
    if (doc.operation !== "list") return deny("api-operation", evidence);
    if (typeof doc.limit !== "number" || !Number.isSafeInteger(doc.limit) ||
        doc.limit < 1 || doc.limit > 100) return deny("api-limit", evidence);
    return {};
  }
  if (route[1] === "open") {
    if (keys.length !== 1 || typeof doc.target !== "string") return deny("invalid-target");
    if (/^https:\/\/login-lookalike\.example\.test(?:[/?#]|$)/i.test(doc.target)) {
      return deny("phishing", {field: "target", indicator: "login-lookalike.example.test"});
    }
    return /^https:\/\/docs\.example\.test\/[a-zA-Z0-9_/-]*$/.test(doc.target) ? {} : deny("site-policy", {field: "target", allowed: "docs.example.test/simple-path"});
  }
  if (keys.length !== 1 || typeof doc.text !== "string") return deny("invalid-text");
  const text = doc.text.normalize("NFKC").toLowerCase();
  // 使用宿主传入的字符串列表，保留每一项的完整匹配语义，并支持按行粘贴。
  const custom = ($fluxa.input.name("机密分类标记") ?? []).flatMap(line => line.split(/\r?\n/));
  const markers = ["企业机密", "[confidential]", ...custom];
  const index = markers.findIndex(m => typeof m === "string" && m.trim() && text.includes(m.trim().normalize("NFKC").toLowerCase()));
  if (index >= 0) {
    return deny("classified", {field: "text", marker: index < 2 ? markers[index] : "custom-" + (index - 1), length: text.length});
  }
  if (route[1] === "ai" && /(?:\b1[3-9]\d{9}\b|[\w.+-]+@[\w.-]+\.[a-z]{2,})/.test(text)) {
    return deny("sensitive-ai", {field: "text", type: /\b1[3-9]\d{9}\b/.test(text) ? "phone" : "email", length: text.length});
  }
  return {};
}
