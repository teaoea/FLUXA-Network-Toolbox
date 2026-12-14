# ChinaEcommerce（国内电商、本地生活与出行专属直连规则集）

## 用途与适用策略

- **用途**：覆盖京东、拼多多、美团、大众点评、小红书、得物、携程、去哪儿、滴滴、12306、顺丰、主流快递及生活招聘等国内常用服务（淘宝/天猫见 `Alibaba`）。
- **适用策略**：`direct`
- **订阅文件**：`rules/ChinaEcommerce/ChinaEcommerce.yaml`
- **测试样例**：`rules/ChinaEcommerce/cases.yaml`

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范与 304 项受支持后缀白名单整理。
- **规则选择**：优先使用 `domain-keyword`；仅 `jd.com`、`ke.com` 因短标签存在海外同名域风险，使用 `domain-suffix`。

## 主配置接入示例

```yaml
rule-providers:
  - name: ChinaEcommerce
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ChinaEcommerce/ChinaEcommerce.yaml
    policy: direct
```
