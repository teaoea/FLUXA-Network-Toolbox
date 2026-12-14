# NetEase（网易系专属直连规则集）

## 用途与适用策略

- **用途**：覆盖网易门户、网易邮箱、网易云音乐、有道词典/云笔记、LOFTER 及相关静态 CDN。
- **适用策略**：`direct`
- **订阅文件**：`rules/NetEase/NetEase.yaml`
- **测试样例**：`rules/NetEase/cases.yaml`

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范与 304 项受支持后缀白名单整理。
- **规则选择**：优先使用 `domain-keyword`；纯数字短标签（`163.com`、`126.com`、`126.net`、`127.net`）采用 `domain-suffix` 防止误伤其他后缀下的无关域名。

## 主配置接入示例

```yaml
rule-providers:
  - name: NetEase
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/NetEase/NetEase.yaml
    policy: direct
```
