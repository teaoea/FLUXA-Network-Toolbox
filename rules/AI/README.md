# AI（海外 AI 服务独立规则集）

覆盖 OpenAI / ChatGPT、Anthropic Claude、Google Gemini、xAI Grok、Perplexity、Cursor、Hugging Face 等海外 AI 服务，方便单独绑定高纯净度原生节点。

订阅地址：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/AI/AI.yaml
```

测试样例：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/AI/cases.yaml
```

## 用途与适用策略

- **覆盖服务**：OpenAI / ChatGPT、Anthropic Claude、Google Gemini / AI Studio / DeepMind、xAI / Grok、Perplexity、Cursor、Hugging Face、Poe、Groq、Mistral、Cohere、Midjourney、Runway、ElevenLabs 与 Suno。
- **明确排除**：不包含通用 Google 搜索与国内大模型服务（如 DeepSeek、通义、豆包、Kimi），避免影响国内直连。
- **推荐策略**：`proxy`（可在主配置中替换为具体的节点或策略组名称）。
- **主文件与样例**：[AI.yaml](AI.yaml) · [cases.yaml](cases.yaml)

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范与 304 项受支持后缀白名单整理。
- **规则选择**：品牌独有且跨后缀的域使用 `domain-keyword`；`.ai` 等不在 304 项白名单中的后缀或 Google 旗下特定 AI 子域使用 `domain-suffix` 精确限定。

## 主配置接入示例

将以下片段加入主配置的 `rule-providers`（如已有同名配置项，追加列表项即可）：

```yaml
rule-providers:
  - name: AI
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/AI/AI.yaml
    policy: proxy
```

## 校验样例说明

以下样例摘自 [cases.yaml](cases.yaml)：`api.openai.com`、`claude.ai` 与 `gemini.google.com` 应命中；`myopenai.com`、`www.google.com` 与 `cursor.cn` 不应命中。
