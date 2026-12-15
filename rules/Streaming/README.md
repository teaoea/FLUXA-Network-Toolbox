# Streaming（海外流媒体独立规则集）

覆盖 YouTube、Netflix、Spotify、Disney+、TikTok、Max、Prime Video、Hulu、Twitch、Crunchyroll 等海外主流音视频流媒体，方便单独绑定解锁节点。

订阅地址：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Streaming/Streaming.yaml
```

测试样例：

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Streaming/cases.yaml
```

## 用途与适用策略

- **覆盖服务**：YouTube、Netflix、Spotify、Disney+、TikTok、HBO Max、Amazon Prime Video、Hulu、Twitch、Crunchyroll 与 SoundCloud 及其音视频 CDN。
- **明确排除**：不包含国内视频与音乐平台（如 Bilibili、抖音、网易云音乐、腾讯视频）。
- **推荐策略**：`proxy`（可在主配置中替换为具体的节点或策略组名称）。
- **主文件与样例**：[Streaming.yaml](Streaming.yaml) · [cases.yaml](cases.yaml)

## 来源与编写原则

- **来源**：本项目自维护，基于 FLUXA Core 远程规则集规范与 304 项受支持后缀白名单整理。
- **规则选择**：大型流媒体品牌域及专属 CDN 使用 `domain-keyword`；通用短词或易冲突名称（如 `max.com`、`hulu.com`、`youtu.be`）使用 `domain-suffix` 精确限定。

## 主配置接入示例

将以下片段加入主配置的 `rule-providers`（如已有同名配置项，追加列表项即可）：

```yaml
rule-providers:
  - name: Streaming
    url: https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/rules/Streaming/Streaming.yaml
    policy: proxy
```

## 校验样例说明

以下样例摘自 [cases.yaml](cases.yaml)：`rr1---sn-a5mlrn7z.googlevideo.com`、`youtu.be` 与 `www.netflix.com` 应命中；`myyoutube.com`、`max.cn` 与 `www.douyin.com` 不应命中。
