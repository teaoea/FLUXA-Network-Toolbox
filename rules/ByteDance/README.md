# ByteDance（字节跳动系专属直连规则集）

## 用途与适用策略

- **用途**：覆盖抖音、今日头条、西瓜视频、飞书、火山引擎、豆包、剪映及字节静态 CDN 等中国大陆业务（不含海外 TikTok）。
- **适用策略**：`direct`
- **订阅文件**：`rules/ByteDance/ByteDance.yaml`
- **测试样例**：`rules/ByteDance/cases.yaml`

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范与 304 项受支持后缀白名单整理。
- **规则选择**：全部使用 `domain-keyword`，不使用 `domain-suffix`。

## 主配置接入示例

```yaml
rule-providers:
  - name: ByteDance
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ByteDance/ByteDance.yaml
    policy: direct
```
