# Microsoft-PROXY（微软推荐代理规则集）

覆盖微软 Copilot、Bing 国际版、LinkedIn、OneDrive 国际服务与 Skype 等需要走代理或外区节点的微软生态服务。推荐放在 [Microsoft-DIRECT](../Microsoft-DIRECT/README.md) 之前配合使用。

订阅地址：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Microsoft-PROXY/Microsoft-PROXY.yaml
```

测试样例：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Microsoft-PROXY/cases.yaml
```

## 用途与适用策略

- **覆盖服务**：Microsoft Copilot、Bing 国际版、LinkedIn、OneDrive 国际端、Skype 与 Xbox Cloud Gaming。
- **明确排除**：不包含 Windows Update、Office/Xbox 下载 CDN 与中国区 Azure（归入 [Microsoft-DIRECT](../Microsoft-DIRECT/README.md)）。
- **推荐策略**：`proxy`。
- **主文件与样例**：[Microsoft-PROXY.yaml](Microsoft-PROXY.yaml) · [cases.yaml](cases.yaml)

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范整理。
- **规则选择**：Copilot/Bing/OneDrive 使用精确子域 `domain-suffix` 或 `domain`；LinkedIn 品牌域使用 `domain-keyword` 覆盖。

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

以下样例摘自 [cases.yaml](cases.yaml)：`copilot.microsoft.com`、`www.linkedin.com` 与 `onedrive.live.com` 应命中；`fe2.update.microsoft.com`、`portal.azure.cn` 与 `mylinkedin.com` 不应命中。
