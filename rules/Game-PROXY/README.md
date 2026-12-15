# Game-PROXY（游戏平台商店与社区代理规则集）

覆盖 Steam 商店与社区、PlayStation Store、Nintendo eShop、Epic Games 商店及 Discord 语音社区，与 [Game-DIRECT](../Game-DIRECT/README.md) 配合实现商店走代理、下载走直连。

订阅地址：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Game-PROXY/Game-PROXY.yaml
```

测试样例：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Game-PROXY/cases.yaml
```

## 用途与适用策略

- **覆盖服务**：Steam 商店/社区/登录、PlayStation Store 与账号认证、Nintendo eShop/账号、Epic Games 商店及 Discord。
- **明确排除**：不包含各平台的大文件游戏下载 CDN（归入 [Game-DIRECT](../Game-DIRECT/README.md)）。
- **推荐策略**：`proxy`。
- **主文件与样例**：[Game-PROXY.yaml](Game-PROXY.yaml) · [cases.yaml](cases.yaml)

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范整理。
- **规则选择**：商店与账号接口采用精确 `domain` 或 `domain-suffix`；Discord 使用 `domain-keyword` 与 `discord.gg` 覆盖。

## 主配置接入示例

将以下片段加入主配置的 `rule-providers`（如已有同名配置项，追加列表项即可）：

```yaml
rule-providers:
  - name: Game-PROXY
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Game-PROXY/Game-PROXY.yaml
    policy: proxy
  - name: Game-DIRECT
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Game-DIRECT/Game-DIRECT.yaml
    policy: direct
```

## 校验样例说明

以下样例摘自 [cases.yaml](cases.yaml)：`store.steampowered.com`、`eshop.nintendo.net` 与 `discord.gg` 应命中；`cache1-hkg1.steamcontent.com`、`download.epicgames.com` 与 `mydiscord.com` 不应命中。
