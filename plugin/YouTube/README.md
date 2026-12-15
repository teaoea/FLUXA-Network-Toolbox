# YouTube 去广告

## 概述

结合 FLUXA Core 原生声明式复写（Protobuf / 请求拦截）与同步响应脚本 [youtube_response.js](youtube_response.js)，拦截 YouTube 广告统计与第三方广告请求、插播广告接口（`ad_break`），从 `/youtubei/v1/player` 的 Protobuf 与 JSON 响应中移除视频流广告位（`adPlacements`、`playerAds`、`adSlots`、`adBreakHeartbeatParams`）以阻断前贴片/中插广告流加载，同时开启后台播放与小窗/画中画能力，并递归清理首页、搜索页与播放页（`browse`、`search`、`next`）中的推广卡片。

- **插件文件**：`plugin/YouTube/YouTube.plugin.yaml`
- **配套脚本**：`plugin/YouTube/youtube_response.js`
- **回归样例**：`plugin/YouTube/cases.yaml`
- **订阅地址**：`https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/YouTube/YouTube.plugin.yaml`

## 受影响域名

仅申请以下五个接口与广告域名，不涉及 Google 账号登录（`accounts.google.com`）或视频媒体流（`googlevideo.com`）：

- `www.youtube.com`
- `m.youtube.com`
- `youtubei.googleapis.com`
- `googleads.g.doubleclick.net`
- `pagead2.googlesyndication.com`

## 启用条件与 HTTPS 解密需求

1. 主配置需开启 `mitm.enabled: true`，且未在主配置 `exclude_hosts` / `bypass` 中排除上述域名。
2. 客户端需已安装并信任由 FLUXA 生成的本地 MitM CA 证书。
3. 需同时启用复写与脚本开关；YouTube 客户端与浏览器默认优先使用 QUIC/HTTP3，建议在主配置中开启 `mitm.quic-fallback: true` 或在客户端关闭 QUIC，使 `/youtubei/v1/*` 回退至标准 HTTPS 以便解密和复写。

## 脚本用途与数据流说明

- **为何引入 JS**：
  - 声明式 `response.json` 的 `set` 不会自动创建缺失的父对象，而部分 `/youtubei/v1/player` JSON 响应默认不包含 `backgroundability` 或 `pip` 容器；JS 可安全补齐这些字段以稳定开启后台播放与画中画。
  - `browse`、`search`、`next` 的广告卡片在不同端与改版中嵌套层级多变，JS 可递归清理所有已知广告渲染器节点。
  - 原生 App 的 `application/x-protobuf` 二进制响应不被 Core JS 文本消费者接受，因此继续由原生 `response.protobuf` 规则处理。
- **数据流与隐私边界**：[youtube_response.js](youtube_response.js) 为纯同步函数表达式，仅读取 `input.body` 与 `input.request.url`，不访问 Cookie/Authorization 等请求头，不发起任何外部请求，不使用持久化存储，解析失败或无变更时直接返回 `{}` 保留原响应字节。

## 已知限制

- 不处理服务端直接拼接进正片媒体流中的 **SSAI 内嵌广告**；由于 `googlevideo.com` 使用随机 CDN 子域名且 FLUXA 复写规则要求精确主机名，本插件通过在 `/youtubei/v1/player` 清理广告位与拦截 `ad_break` 从源头阻断广告视频流请求。
- 原生移动客户端的 Protobuf 字段号可能随 YouTube 版本微调；离线校验保证规则语法、字段编号与 JS 逻辑正确，最终真机去广告与后台播放效果需以实机 MitM 验证为准。

## 停用方式

- 在 FLUXA 策略页的「插件」列表中关闭「YouTube 去广告」，或仅关闭其中单条复写规则（例如单独关闭 Protobuf 或 JSON 脚本规则），重新连接后生效。

## 回归样例

离线回归用例维护于 [cases.yaml](cases.yaml)，覆盖广告统计/第三方广告拦截、插播广告拦截、播放器 Protobuf 规则匹配、JSON 脚本补齐缺失后台播放容器及递归清理推广卡片，以及账号域名负例保护。

```bash
python3 scripts/validate_plugins.py
```
