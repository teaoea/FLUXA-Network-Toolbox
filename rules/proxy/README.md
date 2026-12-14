# proxy（常用代理规则集）

## 用途与适用策略

- **用途**：覆盖常用海外基础服务，包含 Google / YouTube、主流 AI 服务、开发与代码托管、即时通讯与社交平台、知识与资讯、流媒体以及 Telegram 常用 IP 段。
- **适用策略**：`proxy`（在主配置 `rule-providers` 中绑定代理节点名称或策略组）
- **订阅文件**：`rules/proxy/proxy.yaml`
- **测试样例**：`rules/proxy/cases.yaml`

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集格式（`Core/src/resources/providers/document.rs`）与受支持后缀白名单（304 项，绑定 `psl = "=2.1.238"`）人工整理。
- **优先 `domain-keyword` 与 `domain`**：
  - 同一品牌或服务在受支持后缀下归属一致时，优先使用 `domain-keyword`（如 `google` 可同时覆盖 `google.com`、`google.co.jp`、`google.com.hk` 等及其子域）。
  - 仅需匹配单个主机时（如 `youtu.be`、`t.me`、`t.co`、`discord.gg`、`dns.google`、`one.one.one.one`、`brew.sh`），使用 `domain`。
  - 仅在以下三类必要场景使用 `domain-suffix`：
    1. 后缀不在 Core 304 项受支持白名单内：`claude.ai`、`perplexity.ai`、`x.ai`、`notion.so`、`redd.it`；
    2. 域名本身属于 Core 白名单中的私有托管后缀（`domain-keyword` 会把其左侧子域视为可注册标签而无法命中）：`appspot.com`、`github.io`、`gitlab.io`、`vercel.app`、`netlify.app`、`notion.site`；
    3. 单字符短标签不能安全用于跨后缀关键词：`x.com`。

## 主配置接入示例

```yaml
rule-providers:
  - name: proxy
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/proxy/proxy.yaml
    policy: [fallback, (proxy-a, proxy-b)]
```

## 校验样例说明

完整自动化正反例见 `cases.yaml`，覆盖：
- **应命中**：`google.com`、`www.google.co.jp`、`mail.google.com.hk`、`api.openai.com`、`youtu.be`、`t.me`、`api.claude.ai`、`demo.github.io`、`api.x.com`、`149.154.167.50`。
- **不应命中**：`mygoogle.com`（相似标签）、`google.other.com`（非注册标签位置）、`google.invalid` / `openai.ai`（非白名单后缀）、`sub.youtu.be` / `sub.t.me`（精确主机不外溢）、`x.org` / `t.com`（短标签不误伤）、`baidu.com`、`192.168.1.1`。
