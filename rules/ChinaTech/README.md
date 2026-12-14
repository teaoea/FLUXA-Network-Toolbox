# ChinaTech（国内终端厂商、云服务、办公、开发与 AI 专属直连规则集）

## 用途与适用策略

- **用途**：覆盖华为、小米、OPPO、vivo、大疆、WPS、语雀、石墨文档、七牛云、又拍云、Gitee、CSDN、掘金、npmmirror 以及 DeepSeek、Kimi（月之暗面）、智谱、讯飞等国内主流科技与 AI 服务。
- **适用策略**：`direct`
- **订阅文件**：`rules/ChinaTech/ChinaTech.yaml`
- **测试样例**：`rules/ChinaTech/cases.yaml`

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范与 304 项受支持后缀白名单整理。
- **规则选择**：优先使用 `domain-keyword`；仅 `honor.com`、`115.com` 因通用词或纯数字短标签风险，使用 `domain-suffix`。

## 主配置接入示例

```yaml
rule-providers:
  - name: ChinaTech
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ChinaTech/ChinaTech.yaml
    policy: direct
```
