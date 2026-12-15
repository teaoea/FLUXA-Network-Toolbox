# Game-DIRECT（游戏平台下载直连规则集）

覆盖 Steam、PlayStation、Nintendo 与 Epic Games 的游戏包体下载 CDN，节省代理流量并提升下载速度。推荐与 [Game-PROXY](../Game-PROXY/README.md) 配合使用。

订阅地址：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Game-DIRECT/Game-DIRECT.yaml
```

测试样例：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Game-DIRECT/cases.yaml
```

## 用途与适用策略

- **覆盖服务**：Steam 下载 CDN、PlayStation 游戏分发节点、Nintendo Switch 固件/游戏下载 CDN 与 Epic Games 下载节点。
- **明确排除**：不包含游戏商店页、社区、登录认证与语音社区（归入 [Game-PROXY](../Game-PROXY/README.md)）。
- **推荐策略**：`direct`。
- **主文件与样例**：[Game-DIRECT.yaml](Game-DIRECT.yaml) · [cases.yaml](cases.yaml)

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范整理。
- **规则选择**：仅收录明确的游戏分发 CDN 域名，确保游戏商店与账号验证仍可由代理规则集接管。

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

以下样例摘自 [cases.yaml](cases.yaml)：`cache1-hkg1.steamcontent.com`、`gst.prod.dl.playstation.net` 与 `download.epicgames.com` 应命中；`store.steampowered.com`、`steamcommunity.com` 与 `store.epicgames.com` 不应命中。
