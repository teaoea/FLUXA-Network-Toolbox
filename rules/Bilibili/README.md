# Bilibili（哔哩哔哩专属规则集）

## 用途与适用策略

- **用途**：覆盖 B 站主站、视频流 CDN、直播、图片静态资源、短链 `b23.tv`、游戏与漫画域名。
- **适用策略**：`direct`（默认推荐直连；需要港澳台番剧分流时，可在主配置中将该规则集绑定至对应节点）
- **订阅文件**：`rules/Bilibili/Bilibili.yaml`
- **测试样例**：`rules/Bilibili/cases.yaml`

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范与 304 项受支持后缀白名单整理。
- **规则选择**：按预期覆盖范围选择规则；短链使用精确主机 `domain,b23.tv`，`im9.com` 使用 `domain-suffix`，其余跨后缀品牌域使用 `domain-keyword`。

## 主配置接入示例

```yaml
rule-providers:
  - name: Bilibili
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Bilibili/Bilibili.yaml
    policy: direct
```
