// FLUXA 受控 MITM 请求脚本：将国行 Apple AI / 第三方大模型问答请求转发至用户配置的官方模型接口（DeepSeek / OpenAI / Gemini）。
// 数据流：
// 1. 仅读取 input.body（提取用户输入消息）与只读控件取值（$fluxa.select / $fluxa.input）。
// 2. 若未配置「API Key」，直接返回 {} 原样透传，不影响默认服务。
// 3. 通过 FLUXA 受控 $fluxa.http.post 仅向 permissions.http.allow-hosts 白名单内的目标接口发起 HTTPS 请求，
//    并将返回文本封装为原接口兼容 JSON 作为本地响应返回；不外传 Apple 账号凭据或原始请求头。
/** @type {FluxaRequestHandler} */
(input) => {
  if (!input || typeof input.body !== "string" || input.body.length === 0) {
    return {};
  }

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

  /**
   * 提取对话消息（兼容 OpenAI / DashScope / 文心格式）
   * @param {Record<string, unknown>} payload
   * @returns {{ role: string; content: string }[]}
   */
  const extractMessages = (payload) => {
    /** @param {unknown[]} arr */
    const mapMessages = (arr) => {
      /** @type {{ role: string; content: string }[]} */
      const out = [];
      for (const m of arr) {
        if (isObj(m) && typeof m.role === "string" && typeof m.content === "string") {
          out.push({ role: m.role, content: m.content });
        }
      }
      return out;
    };
    if (Array.isArray(payload.messages)) {
      return mapMessages(payload.messages);
    }
    if (isObj(payload.input) && Array.isArray(payload.input.messages)) {
      return mapMessages(payload.input.messages);
    }
    if (isObj(payload.input) && typeof payload.input.prompt === "string") {
      return [{ role: "user", content: payload.input.prompt }];
    }
    if (typeof payload.prompt === "string") {
      return [{ role: "user", content: payload.prompt }];
    }
    return [];
  };

  const userMessages = extractMessages(reqJson);
  if (userMessages.length === 0) {
    return {};
  }

  const provider = readSelect("模型协议", "openai").toLowerCase();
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
  const rawEffort = readSelect("推理级别", "中");
  const reasoningEffort = EFFORT_MAP[rawEffort] || EFFORT_MAP[rawEffort.toLowerCase()] || "medium";
  const systemPrompt = readInput("系统提示词");
  const defaultBase =
    provider === "gemini"
      ? "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent"
      : "https://api.deepseek.com/chat/completions";
  const configuredBase = readInput("API 地址");
  const endpoint = configuredBase || defaultBase;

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
        parts: [{ text: m.content }],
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
    const msgs = systemPrompt ? [{ role: "system", content: systemPrompt }].concat(userMessages) : userMessages;
    bodyObj = {
      model: model,
      stream: false,
      messages: msgs,
      reasoning_effort: reasoningEffort,
    };
    if (endpoint.indexOf("api.deepseek.com") !== -1) {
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
        .map((p) => (isObj(p) && typeof p.text === "string" ? p.text : ""))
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

  // 按原接口形状封装返回，确保调用方无感解析
  const reqUrl = typeof input.url === "string" ? input.url : "";
  /** @type {Record<string, unknown>} */
  let responsePayload;
  if (reqUrl.indexOf("aip.baidubce.com") !== -1) {
    responsePayload = {
      id: "as-fluxa-sirillm",
      object: "chat.completion",
      result: replyText,
      is_end: true,
    };
  } else if (reqUrl.indexOf("/services/aigc/text-generation/generation") !== -1) {
    responsePayload = {
      output: {
        text: replyText,
        finish_reason: "stop",
      },
      request_id: "fluxa-sirillm",
    };
  } else {
    responsePayload = {
      id: "chatcmpl-fluxa-sirillm",
      object: "chat.completion",
      model: model,
      choices: [
        {
          index: 0,
          message: { role: "assistant", content: replyText },
          finish_reason: "stop",
        },
      ],
    };
  }

  return {
    response: {
      status: 200,
      headers: [{ name: "Content-Type", value: "application/json; charset=utf-8" }],
      body: JSON.stringify(responsePayload),
    },
  };
}
