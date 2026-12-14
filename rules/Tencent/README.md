# Tencent（腾讯系专属直连规则集）

## 用途与适用策略

- **用途**：覆盖 QQ、腾讯云、腾讯视频、QQ 音乐、腾讯会议、腾讯文档、微云、DNSPod 与公共 DNS 等腾讯系服务。
- **适用策略**：`direct`
- **订阅文件**：`rules/Tencent/Tencent.yaml`
- **测试样例**：`rules/Tencent/cases.yaml`

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范与 304 项受支持后缀白名单整理。
- **规则选择**：按预期覆盖范围选择规则；应用宝 `myapp.com` 为通用英文词，使用 `domain-suffix` 避免外溢到其他后缀。

## 主配置接入示例

```yaml
rule-providers:
  - name: Tencent
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Tencent/Tencent.yaml
    policy: direct
```
