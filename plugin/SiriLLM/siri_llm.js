// FLUXA 受控 MITM 请求脚本：将国行 Apple AI / 第三方大模型问答请求转发至用户配置的自定义模型接口。
// 数据流：
// 1. 仅读取 input.body（提取用户输入消息）与只读控件取值（$fluxa.select / $fluxa.input）。
// 2. 若未配置「API Key」，直接返回 {} 原样透传，不影响默认服务。
// 3. 通过 FLUXA 受控 $fluxa.http.post 仅向 permissions.http.allow-hosts 白名单内的目标接口发起 HTTPS 请求，
//    并将返回文本封装为原接口兼容 JSON 作为本地响应返回；不外传 Apple 账号凭据或原始请求头。
(input) => {
  if (!input || typeof input.body !== "string" || input.body.length === 0) {
    return {};
  }

  const readInput = (name) => {
    if (typeof $fluxa !== "object" || !$fluxa || !$fluxa.input || typeof $fluxa.input.name !== "function") {
      return "";
    }
    const items = $fluxa.input.name(name);
    return Array.isArray(items) && typeof items[0] === "string" ? items[0].trim() : "";
  };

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

  let reqJson;
  try {
    reqJson = JSON.parse(input.body);
  } catch (_err) {
    return {};
  }
  if (!reqJson || typeof reqJson !== "object") {
    return {};
  }

  // 提取对话消息（兼容 OpenAI / DashScope / 文心格式）
  const extractMessages = (payload) => {
    if (Array.isArray(payload.messages)) {
      return payload.messages
        .filter((m) => m && typeof m.role === "string" && typeof m.content === "string")
        .map((m) => ({ role: m.role, content: m.content }));
    }
    if (payload.input && Array.isArray(payload.input.messages)) {
      return payload.input.messages
        .filter((m) => m && typeof m.role === "string" && typeof m.content === "string")
        .map((m) => ({ role: m.role, content: m.content }));
    }
    if (payload.input && typeof payload.input.prompt === "string") {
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
  const model = readInput("模型名称") || "DeepSeek-v4.1";
  const systemPrompt = readInput("系统提示词");
  const defaultBase =
    provider === "anthropic"
      ? "https://api.anthropic.com/v1/messages"
      : provider === "gemini"
        ? "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent"
        : "https://api.deepseek.com/chat/completions";
  const configuredBase = readInput("API 地址");
  const endpoint = configuredBase || defaultBase;

  if (typeof $fluxa.http !== "object" || !$fluxa.http || typeof $fluxa.http.post !== "function") {
    return {};
  }

  let headers = { "Content-Type": "application/json" };
  let bodyObj;

  if (provider === "anthropic") {
    headers["x-api-key"] = apiKey;
    headers["anthropic-version"] = "2023-06-01";
    bodyObj = {
      model: model,
      max_tokens: 2048,
      messages: userMessages.filter((m) => m.role !== "system"),
    };
    if (systemPrompt) {
      bodyObj.system = systemPrompt;
    }
  } else if (provider === "gemini") {
    headers["x-goog-api-key"] = apiKey;
    bodyObj = {
      contents: userMessages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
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
    };
  }

  const res = $fluxa.http.post(endpoint, {
    headers: headers,
    body: JSON.stringify(bodyObj),
    timeoutMs: 30000,
  });

  if (!res || !res.ok || res.status < 200 || res.status >= 300 || typeof res.body !== "string") {
    return {};
  }

  let parsed;
  try {
    parsed = JSON.parse(res.body);
  } catch (_err) {
    return {};
  }

  let replyText = "";
  if (provider === "anthropic" && Array.isArray(parsed.content)) {
    replyText = parsed.content
      .filter((c) => c && c.type === "text" && typeof c.text === "string")
      .map((c) => c.text)
      .join("");
  } else if (
    provider === "gemini" &&
    Array.isArray(parsed.candidates) &&
    parsed.candidates[0] &&
    parsed.candidates[0].content &&
    Array.isArray(parsed.candidates[0].content.parts)
  ) {
    replyText = parsed.candidates[0].content.parts
      .filter((p) => p && typeof p.text === "string")
      .map((p) => p.text)
      .join("");
  } else if (
    Array.isArray(parsed.choices) &&
    parsed.choices[0] &&
    parsed.choices[0].message &&
    typeof parsed.choices[0].message.content === "string"
  ) {
    replyText = parsed.choices[0].message.content;
  }

  if (!replyText) {
    return {};
  }

  // 按原接口形状封装返回，确保调用方无感解析
  const reqUrl = typeof input.url === "string" ? input.url : "";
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
