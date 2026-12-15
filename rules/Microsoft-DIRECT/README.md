# Microsoft-DIRECT（微软推荐直连规则集）

覆盖适合中国大陆直连的微软服务，包括 Windows Update、Office / Microsoft Store 下载 CDN、世纪互联中国区云服务与系统联网检测。推荐与 [Microsoft-PROXY](../Microsoft-PROXY/README.md) 配合使用。

订阅地址：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Microsoft-DIRECT/Microsoft-DIRECT.yaml
```

测试样例：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Microsoft-DIRECT/cases.yaml
```

## 用途与适用策略

- **覆盖服务**：Windows Update、Delivery Optimization、Office CDN、Xbox 游戏下载 CDN、联网检测（`msftconnecttest.com` / `msftncsi.com`）与世纪互联中国区 Azure / Microsoft 服务。
- **明确排除**：不包含 Copilot、Bing 国际版、LinkedIn、OneDrive 国际同步与 GitHub（归入 [Microsoft-PROXY](../Microsoft-PROXY/README.md) 或 [GitHub](../GitHub/README.md)）。
- **推荐策略**：`direct`。
- **主文件与样例**：[Microsoft-DIRECT.yaml](Microsoft-DIRECT.yaml) · [cases.yaml](cases.yaml)

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范整理。
- **规则选择**：按功能精确拆分子域，避免覆盖 `microsoft.com` 顶域而影响 Copilot 等需走代理的业务。

## 主配置接入示例

将以下片段加入主配置的 `rule-providers`（如已有同名配置项，追加列表项即可）：

```yaml
rule-providers:
  - name: Microsoft-PROXY
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Microsoft-PROXY/Microsoft-PROXY.yaml
    policy: proxy
  - name: Microsoft-DIRECT
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Microsoft-DIRECT/Microsoft-DIRECT.yaml
    policy: direct
```

## 校验样例说明

以下样例摘自 [cases.yaml](cases.yaml)：`fe2.update.microsoft.com`、`officecdn.microsoft.com` 与 `portal.azure.cn` 应命中；`copilot.microsoft.com`、`www.linkedin.com` 与 `www.bing.com` 不应命中。
