// 转换千问会话的文本及用户明确启用的内嵌图片。未配置或无法处理时保留原请求。
/** @type {FluxaRequestHandler} */
(input) => {
  if (!input || typeof input.body !== "string" || input.body.length === 0) {
    return {};
  }

  const route = /^https:\/\/prod-yabuli\.qianwen\.com(?::443)?\/v1\/sessions\/(?:([\w-]+)\/)?responses(?:\?.*)?$/.exec(input.url);
  if (input.method !== "POST" || !route) return {};

  /** @param {unknown} v @returns {v is Record<string, unknown>} */
  const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

  /** @param {string} name */
  const readInput = (name) => {
    if (typeof $fluxa !== "object" || !$fluxa || !$fluxa.input || typeof $fluxa.input.name !== "function") {
      return "";
    }
    const items = $fluxa.input.name(name);
    return Array.isArray(items) && typeof items[0] === "string" ? items[0].trim() : "";
  };

  /** @param {string} name @param {string} fallback */
  const readSelect = (name, fallback) => {
    if (typeof $fluxa !== "object" || !$fluxa || !$fluxa.select || typeof $fluxa.select.name !== "function") {
      return fallback;
    }
    const value = $fluxa.select.name(name);
    return typeof value === "string" && value.trim() ? value.trim() : fallback;
  };

  const apiKey = readInput("API Key");
  if (!apiKey) {
    return {};
  }

  /** @type {unknown} */
  let reqJson;
  try {
    reqJson = JSON.parse(input.body);
  } catch (_err) {
    return {};
  }
  if (!isObj(reqJson)) {
    return {};
  }

  if (!Array.isArray(reqJson.input)) return {};
  const allowImages = $fluxa.switch?.name("图片理解") === true;
  /** @typedef {{text: string} | {mimeType: string, data: string}} Part */
  /** @type {{role: string, parts: Part[], text: string, hasImages: boolean}[]} */
  const userMessages = [];
  for (const item of reqJson.input) {
    if (!isObj(item) || item.type !== "message" || !isObj(item.message)) return {};
    const { role, content } = item.message;
    if (role !== "user" && role !== "assistant") return {};
    const parts = typeof content === "string" ? [{ text: content }] : content;
    if (!Array.isArray(parts)) return {};
    /** @type {Part[]} */
    const ordered = [];
    const lines = [];
    let hasImages = false;
    for (const part of parts) {
      if (!isObj(part)) return {};
      if (part.type === "image_url" || part.type === "input_image") {
        if (!allowImages || role !== "user") return {};
        const url = isObj(part.image_url) ? part.image_url.url : part.image_url;
        if (typeof url !== "string") return {};
        // 不下载远程链接，也不将链接中的凭据交给模型。
        const prefix = /^data:(image\/(?:jpeg|png|webp));base64,/i.exec(url);
        if (!prefix || !prefix[1]) return {};
        const data = url.slice(prefix[0].length);
        if (!data.length || data.length % 4 || /[^A-Za-z0-9+/]/.test(data.replace(/={1,2}$/, ""))) return {};
        ordered.push({ mimeType: prefix[1].toLowerCase(), data });
        hasImages = true;
        continue;
      }
      if (typeof part.text !== "string" ||
          (part.type !== undefined && !["text", "input_text", "output_text"].includes(String(part.type)))) return {};
      let line = part.text;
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
    if (!ordered.length) return {};
    userMessages.push({ role, parts: ordered, hasImages, text: lines.join("\n") });
  }
  const question = userMessages[userMessages.length - 1];
  if (!question || question.role !== "user") return {};

  const protocol = readSelect("API 协议", "") || readSelect("模型协议", "OpenAI/DeepSeek");
  const provider = protocol === "OpenAI/DeepSeek" ? "openai" : protocol.toLowerCase();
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
    none: "none",
    low: "low",
    medium: "medium",
    high: "high",
    max: "max",
  };
  const rawEffort = readSelect("思考与推理级别", "") || readSelect("推理级别", "中");
  const reasoningEffort = EFFORT_MAP[rawEffort] || EFFORT_MAP[rawEffort.toLowerCase()] || "medium";
  const systemPrompt = readInput("系统提示词");
  const configured = readInput("API 地址").replace(/\/+$/, "");
  const defaultBase = "https://api.deepseek.com/v1";
  let endpoint;
  if (provider === "gemini") {
    const base = !configured || configured === defaultBase || configured === "https://api.deepseek.com/chat/completions"
      ? "https://generativelanguage.googleapis.com/v1beta" : configured;
    if (!/^https:\/\/generativelanguage\.googleapis\.com\/v1(?:beta)?(?:\/models\/[\w.-]+:generateContent)?$/.test(base)) return {};
    endpoint = base.endsWith(":generateContent") ? base : base + "/models/" + encodeURIComponent(model) + ":generateContent";
  } else if (provider === "openai") {
    const base = configured || defaultBase;
    if (!/^https:\/\/(?:api\.deepseek\.com|api\.openai\.com|api\.x\.ai|openrouter\.ai)(?:\/[\w-]+)*$/.test(base)) return {};
    endpoint = base.endsWith("/chat/completions") ? base : base + "/chat/completions";
  } else return {};

  if (typeof $fluxa.http !== "object" || !$fluxa.http || typeof $fluxa.http.post !== "function") {
    return {};
  }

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

  const res = $fluxa.http.post(endpoint, {
    headers: headers,
    body: JSON.stringify(bodyObj),
    timeoutMs: 30000,
  });

  if (!res || !res.ok || res.status < 200 || res.status >= 300 || typeof res.body !== "string") {
    return {};
  }

  /** @type {unknown} */
  let parsed;
  try {
    parsed = JSON.parse(res.body);
  } catch (_err) {
    return {};
  }
  if (!isObj(parsed)) {
    return {};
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
    return {};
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
