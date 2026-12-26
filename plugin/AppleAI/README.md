# Apple AI

[插件配置](AppleAI.plugin.yaml)和[配套脚本](AppleAI.js)可将国行 Siri 千问会话中的文本问答、撰写和图文问答交给指定模型。账号、设置和独立图片上传接口保持原样。协议参考见[第三方说明](../../licence/THIRD_PARTY_NOTICES.md)。

> [!IMPORTANT]
> 本插件需要开启 HTTPS 解密（MitM）并信任本机根证书，且会向用户显式授权的第三方大模型 API 发起 HTTPS 外发请求。开启「图片理解」后，所选服务商也会收到会话中附带的图片，包括截图中的个人信息。请先确认服务商的数据处理策略。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/AppleAI/AppleAI.plugin.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/AppleAI/cases.yaml
```

**配套脚本**（由插件自动引用）

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/AppleAI/AppleAI.js
```

[全部插件](../../README.md#插件)

## 使用方式

1. 复制上方「订阅文件」代码块中的完整 HTTPS 链接。
2. 打开 FLUXA，进入「策略 → 插件」，新增插件订阅并粘贴该链接，下载完成后打开「Apple AI」开关。
3. 进入插件设置。填入所选服务商的 API Key，并在「外发授权域名」中添加所选服务的 HTTPS 源地址。默认 DeepSeek 填 `https://api.deepseek.com`。OpenAI 填 `https://api.openai.com`，Gemini 填 `https://generativelanguage.googleapis.com`。只添加要使用的服务，不含接口路径。自定义端口请保留，例如 `https://models.example.org:8443`。升级后请核对已保存的地址和模型，切换服务商时同时更换密钥。

| 控件 | 默认值 | 填写方式 |
| --- | --- | --- |
| API 协议 | `OpenAI/DeepSeek` | 必选。DeepSeek 和 OpenAI 使用 `OpenAI/DeepSeek`，Google 使用 `Gemini` |
| API 地址 | `https://api.deepseek.com/v1` | 可选。自动补全 `/chat/completions`，也可填写完整接口地址。OpenAI 填 `https://api.openai.com/v1`，Gemini 填 `https://generativelanguage.googleapis.com/v1beta` |
| API Key | 空 | 启用替换必填，例如 `<YOUR_API_KEY>`。留空时原样透传 |
| 模型名称 | `DeepSeek Flash` | 必选。对应 `deepseek-flash`，切换接口时选择该服务支持的模型 |
| 思考与推理级别 | 中 | 必选。可改为关闭、低、高、极高，实际支持程度取决于模型 |
| 图片理解 | 关闭 | 可选。开启后向所选模型发送会话附带的图片，需使用支持图片输入的模型 |
| 系统提示词 | 你是运行在 Apple 设备上的智能助手，请用简洁准确的中文回答。 | 可选，清空后不附加 |

4. 保存并应用设置。授权范围变化后请重新连接，使新版授权生效。可临时在系统提示词中要求回答以“测试成功”开头，再让 Siri 通过千问回答一个简单问题。检查插件命中记录和回答前缀，验证后恢复提示词。

5. 如需识图，打开「图片理解」并重连。用一张不含隐私的图片提问「图片里有什么」，或附上两张图片提问「对比两张图的差异」。仅当客户端将图片内嵌在千问会话中时，脚本才能处理。

## 本机自检与诊断日志

启用插件、复写和脚本，启动代理或 VPN，点击详情页「Apple AI 本地自检」。需要配套支持本机页面的 App 和内核。iOS 弹出 Safari，macOS 使用 Safari。自检只使用一条本机 GET 规则，无需密钥、证书或模型外发授权。不要手动访问千问网站。

「本地自检成功」仅说明页面脚本已执行。页面只展示是否填写密钥以及协议和地址格式是否通过，不显示输入值，也不访问模型。余额、实际外发授权、密钥有效性和 Siri 解密状态需要通过真实调用另行确认。

随后让 Siri 通过千问提问，在插件运行日志的脚本详情里查找 `[AppleAI 1.8.0]`。正常顺序为「命中首次提问」或「命中追问」→「解析成功 · 调用模型」→「模型 HTTP 200」→「替换成功 · 已生成 SSE」。最后一步仅表示脚本已生成响应。出现「保留千问请求」时，查看同条日志的原因。自检有记录、提问无记录时，单独核对会话 POST 规则是否开启。

脚本新增的诊断消息只含固定阶段、原因和 HTTP 状态码，不输出密钥、请求头、会话 ID、对话或图片。宿主的请求记录和脚本详情可能另含敏感内容，分享时只复制诊断消息。

## 受影响域名

插件仅声明一个解密域名 `prod-yabuli.qianwen.com`。外部业务只处理 POST 到 `/v1/sessions/responses` 和 `/v1/sessions/{会话 ID}/responses` 的请求。
可填写可信的公网 HTTPS 兼容接口（例如 `https://models.example.org:8443/v1`），不支持在地址中嵌入用户名、密码、查询参数或片段。密钥和会话将发往填写的地址，请核对域名并使用匹配的密钥。Gemini 协议下若保留默认 DeepSeek 地址，脚本使用 Google 接口。

## 启用条件与 HTTPS 解密需求

1.8.0 使用按插件授权的 Core。订阅 `permissions.http.allow-origins` 为空，公网外发默认关闭。更改模型地址不会自动增加授权，变更域名或端口时请同步调整授权。若日志出现外发权限错误，核对授权域名、端口和 DNS 地址策略。模型替换需要 HTTPS 解密。请先在主配置启用 HTTPS 解密（MitM），安装并信任本机 CA 证书，确认模型服务可达。插件已声明 `mitm.enabled: true`，无需在主配置重复填写 `prod-yabuli.qianwen.com`。主配置的排除规则仍然优先。

## 处理范围与隐私说明

脚本在请求阶段向模型服务发送当前请求携带的对话文本、开启图片理解后附带的用户图片、可选系统提示词、模型参数及用户填写的 API Key。不会复制原请求头、Cookie 或账号令牌，不保存会话历史。每次最多外发一次，超时上限 30 秒。未填写密钥、遇到不支持的内容或模型调用失败时，原请求会继续发往千问。调用失败时两家服务都有可能收到问题及附图。

## 已知限制

支持文本及内嵌的 JPEG、PNG、WebP 图片。按 [DeepSeek 兼容接口](https://api-docs.deepseek.com/zh-cn/api/create-chat-completion/) 或 [Gemini 接口](https://ai.google.dev/api/generate-content) 转换图文消息，返回文字回答。不会下载外部图片，不处理图片生成、音频、视频或独立附件。图片过大可能超过客户端或模型的请求限制。追问只使用当次请求附带的上下文。模型完整回复后一次性生成 SSE 事件流，长回答可能超时。无法处理证书固定或端到端加密的通道。离线样例不代表已通过真机验证。

## 停用方式

关闭插件并重连可停用全部功能。清空 API Key 只停用模型替换，自检仍可用。停用插件不会移除主配置中的解密域名。

## 回归样例

[离线样例](cases.yaml)覆盖自定义 HTTPS 接口、首次提问、追问和 API 路径补全。自检 GET 返回本地说明，普通会话 GET 和普通 DashScope 对话不命中，关闭图片理解或遇到外部图片链接时原样透传。开启后验证 DeepSeek 和 Gemini 两种图文请求。
