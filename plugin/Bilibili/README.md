# 哔哩哔哩去广告

## 概述

用于处理开屏、首页推荐、视频详情和评论区广告，不处理账号登录。**需要 HTTPS 解密。** 视频详情同时涉及 JSON 和 gRPC Protobuf。隐藏搜索热搜与推荐的规则默认关闭，开启后也会隐藏普通推荐。

**订阅文件**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Bilibili/Bilibili.plugin.yaml
```

**测试样例**

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Bilibili/cases.yaml
```

**配套脚本**（由插件自动引用）

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Bilibili/bilibili_response.js
```

```text
https://raw.githubusercontent.com/teaoea/FLUXA-Network-Toolbox/main/plugin/Bilibili/bilibili_grpc.js
```

[全部插件](../../README.md#插件)

## 使用方式

1. 复制上方「订阅文件」代码块中的完整 HTTPS 链接。
2. 打开 FLUXA，进入「策略 → 插件」，新增插件订阅并粘贴该链接，下载完成后打开「哔哩哔哩去广告」开关。
3. 确认主配置已开启 HTTPS 解密、信任本机 CA 且已启用 `mitm.http2: true`，然后重新连接代理并刷新客户端。
4. **可配置项**（插件详情页「设置」区域原生控件，修改后在下次重连或重新发布配置时生效；另可在复写列表中手动开启默认关闭的「隐藏搜索发现页热搜与推荐」）：

| 控件名称 | 是否必填 | 默认值 | 用途与填写示例 |
| --- | --- | --- | --- |
| 移除首页横幅广告 | 选填 | 开启（`true`） | 过滤首页推荐流顶部轮播横幅中的广告项 |
| 移除评论区顶部广告 | 选填 | 开启（`true`） | 清理评论区置顶商业推广与广告 |
| 屏蔽关键词 | 选填 | 空（`[]`） | 隐藏首页推荐流中标题或 UP 主命中关键词的视频卡片，例如添加 `推广` |
5. **验证步骤**：冷启动哔哩哔哩，下拉刷新首页推荐流并打开任意视频详情页。预期开屏与推荐流中的商业广告卡片减少，账号登录及正常视频播放不受影响。

## 受影响域名

下表列出申请解密的主机及对应规则。请求是否被处理还取决于路径、方法和响应条件。

| 主机 | 对应功能 |
| --- | --- |
| `app.bilibili.com` | 常规开屏广告、品牌开屏广告、首页推荐流广告、视频详情页广告（ViewUnite gRPC）、视频详情页下拉推荐广告（ViewUnite gRPC）、视频详情页广告（旧版 View gRPC）、视频详情页广告（JSON）、隐藏搜索发现页热搜与推荐（默认关闭） |
| `app.biliapi.net` | 常规开屏广告、品牌开屏广告、首页推荐流广告、视频详情页广告（JSON）、隐藏搜索发现页热搜与推荐（默认关闭） |
| `grpc.biliapi.net` | 视频详情页广告（ViewUnite gRPC）、视频详情页下拉推荐广告（ViewUnite gRPC）、视频详情页广告（旧版 View gRPC） |
| `api.bilibili.com` | 评论区顶部广告（JSON） |

## 启用条件与 HTTPS 解密需求

1. 在 FLUXA 的插件订阅入口添加上方地址，确认域名范围后启用插件和复写。
2. 主配置需开启 `mitm.enabled: true`。请确认设备已信任自己生成的 FLUXA 本地 CA，目标主机没有被 `exclude_hosts` 或 `bypass` 排除。
3. gRPC 规则需要 HTTP/2，确认 `mitm.http2: true`。若使用 QUIC，可检查 `mitm.quic-fallback` 设置。

## 处理范围与隐私说明

- 声明式规则处理开屏接口的预设响应。
- `bilibili_grpc.js` 在视频详情页 gRPC 响应上运行，通过 `$fluxa.protobuf.editBase64`（`format: "grpc"`）分步安全清理播放器下方广告横幅与相关推荐广告卡；每步独立 `try/catch`，后一步因客户端结构变更失败时自动保留前一步已完成的清理结果并原样放行视频与评论数据，不中断加载。
- `bilibili_response.js` 在匹配的 JSON 响应上运行，仅根据接口结构移除明确的广告或推广条目。
- 脚本仅读取请求 URL 与响应正文，不读取凭据或请求头，无外部请求与持久化存储；解析失败或未命中广告项时返回空对象保留原响应。

## 已知限制

客户端更新可能改变 Protobuf 字段。未解密的 HTTP/3 流量和已缓存的开屏素材不会被这些规则处理。 下方离线样例用于核对规则行为，客户端实际效果需在目标版本上确认。

## 停用方式

在 FLUXA「策略」的插件列表中关闭「哔哩哔哩去广告」，重新连接并刷新相关页面。若曾出现异常，重复原操作，检查相关页面及账号登录是否正常。

## 回归样例

上方测试样例可在仓库根目录用 `python3 scripts/validate_plugins.py` 校验。

| 脱敏请求 | 预期结果 |
| --- | --- |
| `GET https://app.bilibili.com/x/v2/splash/list?mobi_app=iphone` | 命中「常规开屏广告」，返回预设响应 |
| `POST https://passport.bilibili.com/x/passport-login/web/login` | 账号登录保持原样 |
