// 转换千问会话的文本及用户明确启用的内嵌图片。未配置或无法处理时保留原请求。
/** @type {FluxaRequestHandler} */
(input) => {
  if (!input) return {};
  const selfTest = input.method === "GET" && input.url === "http://127.0.0.1/fluxa/appleai";
  /** @param {string} stage */
  const record = (stage) => {
    $fluxa.log?.info("[AppleAI 1.8.0] " + stage);
  };
  /** @param {string} reason */
  const pass = (reason) => {
    record("保留千问请求 · " + reason);
    return {};
  };

  const route = /^https:\/\/prod-yabuli\.qianwen\.com(?::443)?\/v1\/sessions\/(?:([\w-]+)\/)?responses(?:\?.*)?$/.exec(input.url);
  if (!selfTest && (input.method !== "POST" || !route)) return {};

  /** @param {unknown} v @returns {v is Record<string, unknown>} */
  const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

  /** @param {string} name */
  const readInput = (name) => $fluxa.input.name(name)?.[0]?.trim() ?? "";

  /** @param {string} name @param {string} fallback */
  const readSelect = (name, fallback) => $fluxa.select.name(name)?.trim() || fallback;

  const apiKey = readInput("API Key");
  const protocol = readSelect("API 协议", "OpenAI/DeepSeek");
  const provider = protocol === "OpenAI/DeepSeek" ? "openai" : protocol === "Gemini" ? "gemini" : "";
  /** @type {Record<string, string>} */
  const MODEL_MAP = {
    "DeepSeek Flash": "deepseek-flash",
    "GPT-6.3 Astra": "gpt-6.3-astra",
    "GPT-6.2 Astra": "gpt-6.2-astra",
    "GPT-6.2 Sol": "gpt-6.2-sol",
    "GPT-6.1 Sol": "gpt-6.1-sol",
    "GPT-6 Astra": "gpt-6-astra",
    "GPT-6 Sol": "gpt-6-sol",
    "Gemini 4 Carbon": "gemini-4-carbon",
    "Gemini 4 Neon": "gemini-4-neon",
    "Gemini 4 Hydrogen": "gemini-4-hydrogen",
  };
  const rawModel = readSelect("模型名称", "DeepSeek Flash");
  const model = MODEL_MAP[rawModel] || rawModel;
  /** @type {Record<string, string>} */
  const EFFORT_MAP = {
    关闭: "none",
    低: "low",
    中: "medium",
    高: "high",
    极高: "max",
  };
  const rawEffort = readSelect("思考与推理级别", "中");
  const reasoningEffort = EFFORT_MAP[rawEffort] || "medium";
  const systemPrompt = readInput("系统提示词");
  const configured = readInput("API 地址").replace(/\/+$/, "");
  const defaultBase = "https://api.deepseek.com/v1";
  const hasHttp = typeof $fluxa.http?.post === "function";
  // 只检查地址格式。实际解析结果和地址访问范围由 Core 检查。
  const useGoogleDefault = provider === "gemini" &&
    (!configured || configured === defaultBase || configured === "https://api.deepseek.com/chat/completions");
  const base = useGoogleDefault ? "https://generativelanguage.googleapis.com/v1beta" : configured || defaultBase;
  const address = /^https:\/\/(?:[\w.-]+|\[[\da-fA-F:]+\])(?::(\d{1,5}))?(?:\/[^\s?#\\]*)?$/.exec(base);
  let endpoint = "";
  if (address && (!address[1] || (Number(address[1]) > 0 && Number(address[1]) <= 65535))) {
    if (provider === "gemini") {
      endpoint = base.endsWith(":generateContent") ? base : base + "/models/" + encodeURIComponent(model) + ":generateContent";
    } else if (provider === "openai") {
      endpoint = base.endsWith("/chat/completions") ? base : base + "/chat/completions";
    }
  }
  if (selfTest) {
    // 自检只呈现固定文案，绝不把用户输入的地址、密钥、提示词等拼入页面。
    record("本地自检成功");
    const body = `<!doctype html><html lang="zh-CN"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><title>Apple AI 本地自检</title>
<style>
body{max-width:34rem;margin:2rem auto;padding:0 1.25rem;font:1rem/1.55 system-ui}
small{opacity:.72}h1{font-size:1.55rem;margin:.25rem 0 1rem}
dl{padding:0 1rem;background:rgba(128,128,128,.1);border-radius:1rem}
div{display:flex;flex-wrap:wrap;justify-content:space-between;padding:.85rem 0}
div+div{border-top:1px solid rgba(128,128,128,.2)}dd{margin:0;font-weight:600}
</style></head><body>
<small>FLUXA · Apple AI 1.8.0</small><h1>本地自检成功</h1>
<dl><div><dt>API Key</dt><dd>${apiKey ? "已填写" : "未填写"}</dd></div>
<div><dt>协议与地址格式</dt><dd>${endpoint ? "通过" : "请检查设置"}</dd></div></dl>
<p>请在插件的「外发授权域名」中添加模型接口的 HTTPS 主机及端口，不含路径。</p>
<small>本次未连接外部服务。外发授权、密钥有效性、余额和 Siri 会话解密均未验证。</small>
</body></html>`;
    return {response: {status: 200, headers: [
      {name: "Content-Type", value: "text/html; charset=utf-8"},
      {name: "Cache-Control", value: "no-store"},
      {name: "X-Content-Type-Options", value: "nosniff"},
    ], body}};
  }
  if (!route) return {};
  record(route[1] ? "命中追问" : "命中首次提问");
  if (!apiKey) return pass("未填写 API Key");
  if (!endpoint) return pass("协议或地址不支持");
  if (!hasHttp) return pass("HTTP 接口不可用");
  if (typeof input.body !== "string" || !input.body) return pass("未收到文本正文");

  /** @type {unknown} */
  let reqJson;
  try {
    reqJson = JSON.parse(input.body);
  } catch (_err) {
    return pass("正文不是 JSON");
  }
  if (!isObj(reqJson)) {
    return pass("正文结构不支持");
  }

  if (!Array.isArray(reqJson.input)) return pass("缺少 input 数组");
  const allowImages = $fluxa.switch.name("图片理解") === true;
  /** @typedef {{text: string} | {mimeType: string, data: string}} Part */
  /** @type {{role: string, parts: Part[], text: string, hasImages: boolean}[]} */
  const userMessages = [];
  for (const item of reqJson.input) {
    if (!isObj(item)) return pass("消息格式不支持");
    if (item.type === "metadata" && !("message" in item || "role" in item || "content" in item)) continue;
    if (item.type !== undefined && item.type !== "message") return pass("消息类型不支持");
    const message = "message" in item ? item.message : item;
    if (!isObj(message)) return pass("消息结构不支持");
    const { role, content } = message;
    if (role !== "user" && role !== "assistant") return pass("角色不支持");
    const parts = typeof content === "string" ? [{ text: content }] : content;
    if (!Array.isArray(parts)) return pass("内容结构不支持");
    /** @type {Part[]} */
    const ordered = [];
    const lines = [];
    let hasImages = false;
    for (const part of parts) {
      if (!isObj(part)) return pass("内容项不支持");
      if (part.type === "image_url" || part.type === "input_image") {
        if (!allowImages || role !== "user") return pass("图片未开启或角色不支持");
        const url = isObj(part.image_url) ? part.image_url.url : part.image_url;
        if (typeof url !== "string") return pass("缺少图片数据");
        // 不下载远程链接，也不将链接中的凭据交给模型。
        const prefix = /^data:(image\/(?:jpeg|png|webp));base64,/i.exec(url);
        if (!prefix || !prefix[1]) return pass("仅支持内嵌图片");
        const data = url.slice(prefix[0].length);
        if (!data.length || data.length % 4 || /[^A-Za-z0-9+/]/.test(data.replace(/={1,2}$/, ""))) return pass("图片编码无效");
        ordered.push({ mimeType: prefix[1].toLowerCase(), data });
        hasImages = true;
        continue;
      }
      const value = isObj(part.text) ? part.text.value : part.text;
      if (typeof value !== "string" ||
          (part.type !== undefined && !["text", "input_text", "output_text"].includes(String(part.type)))) return pass("文本格式不支持");
      let line = value;
      if (role === "assistant" && line.trimStart().startsWith("{")) {
        try {
          const prior = JSON.parse(line);
          if (isObj(prior) && typeof prior.body === "string" && Array.isArray(prior.refinements)) line = prior.body;
          else if (isObj(prior) && typeof prior.content === "string" && (Array.isArray(prior.suggestions) || typeof prior.summary === "string")) line = prior.content;
        } catch (_) { /* 普通文本也可能以左花括号开头。 */ }
      }
      if (line.trim()) {
        lines.push(line);
        ordered.push({ text: line });
      }
    }
    if (!ordered.length) return pass("空消息");
    userMessages.push({ role, parts: ordered, hasImages, text: lines.join("\n") });
  }
  const question = userMessages[userMessages.length - 1];
  if (!question || question.role !== "user") return pass("缺少最后一条用户消息");

  /** @type {Record<string, string>} */
  const headers = { "Content-Type": "application/json" };
  /** @type {Record<string, unknown>} */
  let bodyObj;

  if (provider === "gemini") {
    headers["x-goog-api-key"] = apiKey;
    const thinkingLevel =
      reasoningEffort === "none"
        ? "minimal"
        : reasoningEffort === "max"
          ? "high"
          : reasoningEffort;
    bodyObj = {
      contents: userMessages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: m.parts.map((part) => "text" in part ? part : { inlineData: part }),
      })),
      generationConfig: {
        thinkingConfig: {
          thinkingLevel: thinkingLevel,
        },
      },
    };
    if (systemPrompt) {
      bodyObj.systemInstruction = { parts: [{ text: systemPrompt }] };
    }
  } else {
    headers["Authorization"] = "Bearer " + apiKey;
    const msgs = userMessages.map((m) => ({
      role: m.role,
      content: m.hasImages ? m.parts.map((part) => "text" in part
        ? { type: "text", text: part.text }
        : { type: "image_url", image_url: { url: "data:" + part.mimeType + ";base64," + part.data } }
      ) : m.text,
    }));
    if (systemPrompt) msgs.unshift({ role: "system", content: systemPrompt });
    bodyObj = {
      model: model,
      stream: false,
      messages: msgs,
      reasoning_effort: reasoningEffort,
    };
    if (endpoint.startsWith("https://api.deepseek.com/")) {
      if (reasoningEffort === "none") delete bodyObj.reasoning_effort;
      bodyObj.thinking = { type: reasoningEffort === "none" ? "disabled" : "enabled" };
    }
  }

  record("解析成功 · 调用模型");
  let res;
  try {
    res = $fluxa.http.post(endpoint, {
      headers, body: JSON.stringify(bodyObj), timeoutMs: 30000,
    });
  } catch (_) {
    return pass("模型请求异常");
  }
  if (!res || !res.ok) {
    /** @type {Record<string, string>} */
    const httpErrorMessages = {
      timeout: "模型请求超时",
      dns_timeout: "DNS 解析超时",
      dns_nxdomain: "域名不存在",
      dns_no_address: "域名无可用地址",
      dns_failed: "DNS 解析失败",
      tls_failed: "TLS 握手失败",
      connect_failed: "连接模型服务失败",
      rejected: "模型请求被规则拒绝",
      resource_limit: "超出请求次数或资源限制",
      cancelled: "模型请求已取消",
      permission_denied: "请检查插件「外发授权域名」、模型接口端口和 DNS 地址策略",
      http_unavailable: "HTTP 客户端不可用",
      invalid_request: "模型请求参数无效",
      invalid_state: "模型请求状态无效",
      invalid_base64: "模型请求编码无效",
    };
    const msg = typeof res?.error === "string" ? httpErrorMessages[res.error] : undefined;
    return pass(msg || "模型请求失败");
  }
  if (!Number.isInteger(res.status) || res.status < 100 || res.status > 599) return pass("状态码无效");
  record("模型 HTTP " + res.status);
  if (res.status < 200 || res.status >= 300) return pass("模型返回错误");
  if (typeof res.body !== "string") return pass("模型响应不是文本");

  /** @type {unknown} */
  let parsed;
  try {
    parsed = JSON.parse(res.body);
  } catch (_err) {
    return pass("模型响应不是 JSON");
  }
  if (!isObj(parsed)) {
    return pass("模型响应格式不支持");
  }

  let replyText = "";
  if (provider === "gemini" && Array.isArray(parsed.candidates)) {
    const first = isObj(parsed.candidates[0]) ? parsed.candidates[0] : null;
    const content = first && isObj(first.content) ? first.content : null;
    if (content && Array.isArray(content.parts)) {
      replyText = content.parts
        .map((p) => (isObj(p) && !p.thought && typeof p.text === "string" ? p.text : ""))
        .join("");
    }
  } else if (Array.isArray(parsed.choices)) {
    const first = isObj(parsed.choices[0]) ? parsed.choices[0] : null;
    const message = first && isObj(first.message) ? first.message : null;
    if (message && typeof message.content === "string") {
      replyText = message.content;
    }
  }

  if (!replyText) {
    return pass("模型未返回文本");
  }

  // 模型返回完整文本后，一次性构造客户端消费的 SSE 事件。
  const format = reqJson.response_format;
  const key = isObj(format) && isObj(format.json_schema) ? format.json_schema.content_property : undefined;
  const group = isObj(reqJson.configuration) ? reqJson.configuration.response_configuration_group_id : "";
  const compose = /^compose/i.test(String(group)) || (typeof key === "string" && !!key && key !== "content");
  const encoded = JSON.stringify(compose
    ? { [typeof key === "string" && key ? key : "body"]: replyText, refinements: [] }
    : { content: replyText, suggestions: ["", "", ""], summary: Array.from(question.text || "图片理解").slice(0, 20).join("") });

  // 仅用于关联同一响应的各帧。
  const uuid = () => "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const n = Math.floor(Math.random() * 16);
    return (c === "x" ? n : (n & 3) | 8).toString(16);
  });
  const now = Math.floor(Date.now() / 1000);
  const sessionId = route[1] || "sess_" + uuid();
  const response = {
    id: "resp_" + uuid().replace(/-/g, ""), object: "session.response", created_at: now,
    model: "qwenapp-apple-tqa", session_id: sessionId, notices: [],
  };
  const choice = { id: "choice_" + uuid(), continue_url: "https://m.qianwen.com/" };
  /** @param {string} value */
  const text = (value) => ({ type: "text", text: { value, annotations: [] } });
  /** @param {ReturnType<typeof text>[]} content */
  const message = (content) => ({ type: "message", message: { role: "assistant", content } });
  const completed = { ...choice, status: "completed", moderation: [], output: [message([text(encoded)])] };

  /** @type {string[]} */
  const frames = [];
  /** @param {string} name @param {object} payload */
  const emit = (name, payload) => {
    frames.push("event: " + name + "\ndata: " + JSON.stringify({ [name]: payload, type: name }) + "\n\n");
  };
  const choices = "session.response.choices[]";
  const items = choices + ".items[]";
  const contents = items + ".message.content[]";
  const position = { item_index: 0, choice_index: 0 };
  if (!route[1]) {
    emit("session.created", {
      id: sessionId, object: "session", created_at: now, last_active_at: now,
      expires_at: now + 600, expires_after: { seconds: 600, anchor: "last_active_at" },
    });
  }
  emit("session.response.created", { ...response, choices: [] });
  emit(choices + ".added", { index: 0, choice: { ...choice, status: "incomplete", output: [] } });
  emit(items + ".added", { choice_index: 0, index: 0, item: message([]) });
  emit(contents + ".added", { ...position, index: 0, content: text("") });
  emit(contents + ".text.value.delta", { ...position, content_index: 0, delta: encoded });
  emit(contents + ".text.value.done", { ...position, content_index: 0, value: encoded });
  emit(contents + ".done", { ...position, index: 0, content: text(encoded) });
  emit(items + ".done", { choice_index: 0, index: 0, item: completed.output[0] });
  emit(choices + ".completed", { index: 0, choice: completed });
  emit(choices + ".done", { index: 0, choice: completed });
  emit("session.response.done", { ...response, choices: [completed] });
  record("替换成功 · 已生成 SSE");
  return {
    response: {
      status: 200,
      headers: [
        { name: "Content-Type", value: "text/event-stream; charset=utf-8" },
        { name: "Cache-Control", value: "no-cache" },
      ],
      body: frames.join(""),
    },
  };
}
