# 哔哩哔哩去广告

## 概述

基于 FLUXA Core 原生声明式复写能力（JSON 与 gRPC Protobuf），移除哔哩哔哩移动端开屏广告、首页推荐流广告、视频详情页播放器下方横幅广告与相关推荐广告（同时覆盖 `ViewUnite` gRPC、旧版 `View` gRPC 与 REST JSON）、评论区顶部广告，支持可选隐藏搜索发现页热搜与推荐，不需要额外 JavaScript 脚本。

- **插件文件**：`plugin/Bilibili/Bilibili.plugin.yaml`
- **回归样例**：`plugin/Bilibili/cases.yaml`
- **订阅地址**：`https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Bilibili/Bilibili.plugin.yaml`

## 受影响域名

仅申请以下四个业务接口域名，不涉及登录、支付、弹幕或视频流 CDN 域名：

- `app.bilibili.com`
- `app.biliapi.net`
- `grpc.biliapi.net`
- `api.bilibili.com`

## 启用条件与 HTTPS 解密需求

1. 主配置需开启 `mitm.enabled: true` 与 `mitm.http2: true`（gRPC 依赖 HTTP/2），且未在主配置 `exclude_hosts` / `bypass` 中排除上述域名。
2. 客户端需已安装并信任由 FLUXA 生成的本地 MitM CA 证书。
3. 规则「隐藏搜索发现页热搜与推荐」默认关闭（`enable: false`），可按需在插件详情页中单独开启。

## 处理范围与隐私说明

- **纯声明式规则**：不包含任何 JS 脚本，不读取、存储或外传 Cookie、登录令牌及业务正文。
- 开屏接口在请求阶段直接返回空 JSON；首页推荐流、视频详情页（gRPC/JSON）与评论区仅过滤明确带广告标记的字段与卡片，保留普通视频、番剧、直播及未知卡片。

## 已知限制

- 不处理客户端本地已缓存的历史开屏素材，首次启用后需冷启动应用或等待缓存过期。
- 若客户端启用了 QUIC/HTTP3，建议在主配置中开启 `mitm.quic-fallback: true`，使 `grpc.biliapi.net` 回退至 HTTP/2 TLS 以便 gRPC 解密与复写。
- gRPC Protobuf 字段号可能随哔哩哔哩客户端大版本迭代微调；若新版客户端出现漏网广告，需结合实际抓包复核对应字段编号。

## 停用方式

- 在 FLUXA 策略页的「插件」列表中关闭「哔哩哔哩去广告」，或仅关闭其中单条复写规则。
- 修改插件状态后重新连接代理即可生效。

## 回归样例

离线回归用例维护于 [cases.yaml](cases.yaml)，覆盖常规开屏、品牌开屏、首页推荐流广告、视频详情页 gRPC（`ViewUnite` / `RelatesFeed` / `View`）与 JSON 广告、评论区广告、可选搜索热搜过滤以及账号接口负例保护。可通过以下命令在本地执行校验：

```bash
python3 scripts/validate_plugins.py
```
