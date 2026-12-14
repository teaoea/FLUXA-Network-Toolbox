# Alibaba（阿里系专属直连规则集）

## 用途与适用策略

- **用途**：覆盖淘宝、天猫、1688、支付宝、阿里云、钉钉、高德地图、优酷、菜鸟、飞猪、饿了么、夸克与阿里云盘等阿里系服务。
- **适用策略**：`direct`
- **订阅文件**：`rules/Alibaba/Alibaba.yaml`
- **测试样例**：`rules/Alibaba/cases.yaml`

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范与 304 项受支持后缀白名单整理。
- **规则选择**：优先使用 `domain-keyword`；仅 `ele.me` 因短标签 `ele` 在其他后缀下存在不同归属，使用 `domain-suffix,ele.me`。

## 主配置接入示例

```yaml
rule-providers:
  - name: Alibaba
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Alibaba/Alibaba.yaml
    policy: direct
```
