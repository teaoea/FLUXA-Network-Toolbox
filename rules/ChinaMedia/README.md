# ChinaMedia（国内影音、直播、社交与社区专属直连规则集）

## 用途与适用策略

- **用途**：覆盖爱奇艺、芒果 TV、斗鱼、虎牙、快手、喜马拉雅、酷狗、微博、知乎、豆瓣、IT之家、少数派、米哈游与 TapTap 等国内常用影音娱乐与内容社区（B 站、抖音、优酷、网易云音乐分别见各自专属规则集）。
- **适用策略**：`direct`
- **订阅文件**：`rules/ChinaMedia/ChinaMedia.yaml`
- **测试样例**：`rules/ChinaMedia/cases.yaml`

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范与 304 项受支持后缀白名单整理。
- **规则选择**：按预期覆盖范围选择规则；非白名单后缀（`qingting.fm`、`lizhi.fm`）与 2 字符短标签（`qy.net`、`xd.com`）使用 `domain-suffix`。

## 主配置接入示例

```yaml
rule-providers:
  - name: ChinaMedia
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/ChinaMedia/ChinaMedia.yaml
    policy: direct
```
